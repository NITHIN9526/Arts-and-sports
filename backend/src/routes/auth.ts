import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { prisma, pool, isUniqueViolation, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { DEPARTMENTS, getBranchClassification, generateChestNumber } from '../lib/studentLogic';
import { JWT_SECRET } from '../config';

const router = Router();

function parseOptionalDate(val: any): Date | null {
  if (!val || typeof val !== 'string' || !val.trim()) return null;
  const s = val.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

router.post('/login', async (req: any, res: Response) => {
  const { username, password } = req.body || {};
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  if (!cleanUsername || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Missing username or password' });
  }

  try {
    let user = await prisma.user.findUnique({ where: { username: cleanUsername } });

    if (!user) {
      const student = await prisma.student.findFirst({
        where: { prn: { equals: cleanUsername, mode: 'insensitive' } },
        select: { user_id: true },
      });
      if (student) {
        user = await prisma.user.findUnique({ where: { id: student.user_id } });
      }
    }

    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
    if (user.role === 'student' && user.approval_status === 'pending') {
      return res.status(403).json({
        error: 'Your registration is waiting for admin approval. You can log in after your account is approved.',
      });
    }
    if (user.role === 'student' && user.approval_status === 'rejected') {
      return res.status(403).json({
        error: 'Your student registration was not approved. Please contact the administrator.',
      });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'Your account is disabled. Please contact the administrator.' });
    }

    const tutorProfile = await prisma.tutor.findUnique({
      where: { user_id: user.id },
      select: { name: true, department_code: true, department_name: true },
    });

    const effectiveRole = tutorProfile ? 'tutor' : user.role;
    let name = tutorProfile?.name || user.username;

    if (effectiveRole === 'superadmin' || effectiveRole === 'admin') {
      const p = await prisma.admin.findUnique({ where: { user_id: user.id }, select: { name: true } });
      if (p) name = p.name;
    } else if (effectiveRole === 'judge') {
      const p = await prisma.judge.findUnique({ where: { user_id: user.id }, select: { name: true } });
      if (p) name = p.name;
    } else if (effectiveRole === 'student') {
      const p = await prisma.student.findUnique({ where: { user_id: user.id }, select: { name: true } });
      if (p) name = p.name;
    }

    const payload = {
      id: user.id,
      username: user.username,
      role: effectiveRole,
      name,
      mustChangePassword: user.must_change_password ? 1 : 0,
      ...(tutorProfile ? { departmentCode: tutorProfile.department_code, departmentName: tutorProfile.department_name } : {}),
    };

    const sessionId = randomUUID();
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d', jwtid: sessionId });
    const nowMs = BigInt(Date.now());
    const expiresAtMs = BigInt(Date.now() + 7 * 86400000);

    await prisma.$transaction([
      prisma.session.deleteMany({ where: { expires_at: { lte: nowMs } } }),
      prisma.session.create({ data: { id: sessionId, user_id: user.id, expires_at: expiresAtMs } }),
    ]);

    await logAction(user.id, 'login', 'user', user.id.toString(), 'User logged in');
    res.json({ token, user: payload });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Login failed' });
  }
});

router.post('/register', async (req: any, res: Response) => {
  let { name, prn, admission_number, class_course, division, semester, gender, date_of_birth, phone, email } = req.body || {};

  if (!name || !prn) return res.status(400).json({ error: 'Name and PRN are required' });
  if (typeof name !== 'string' || typeof prn !== 'string') return res.status(400).json({ error: 'Name and PRN must be text' });

  try {
    const setting = await prisma.systemSetting.findUnique({ where: { key: 'allow_student_self_register' } });
    if (setting?.value === 'false') return res.status(403).json({ error: 'Self registration is disabled' });

    const cleanName = name.trim().toUpperCase();
    const cleanPrn = prn.trim();
    const semInt = parseInt(semester, 10);
    if (isNaN(semInt) || semInt < 1 || semInt > 6) {
      return res.status(400).json({ error: 'Semester must be between 1 and 6' });
    }

    const existingPrn = await prisma.student.findFirst({
      where: { prn: { equals: cleanPrn, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existingPrn) {
      return res.status(409).json({ error: `A student with PRN "${cleanPrn}" is already registered` });
    }

    const deptCode = class_course?.toUpperCase() || 'CHE';
    const officialDept = DEPARTMENTS.find((d) => d.code === deptCode) || DEPARTMENTS[0];
    const { branchCode, branchName } = getBranchClassification(officialDept.code, semInt);
    const hash = bcrypt.hashSync('123', 10);
    const year = new Date().getFullYear();

    const username = await prisma.$transaction(async (tx) => {
      const chest_number = await generateChestNumber(officialDept.code, semInt, tx);
      const baseUsername = cleanName.split(' ')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
      const tempUsername = `__pending_${randomUUID()}`;

      const createdUser = await tx.user.create({
        data: {
          username: tempUsername,
          password_hash: hash,
          role: 'student',
          must_change_password: false,
          is_active: false,
          approval_status: 'pending',
        },
      });

      const seq = String(createdUser.id).padStart(3, '0');
      let finalUsername = `${baseUsername}${seq}`;
      let suffix = 1;
      while (await tx.user.findUnique({ where: { username: finalUsername }, select: { id: true } })) {
        finalUsername = `${baseUsername}${seq}${suffix++}`;
      }

      await tx.user.update({
        where: { id: createdUser.id },
        data: { username: finalUsername },
      });

      const studentId = `STU${year}${seq}`;
      await tx.student.create({
        data: {
          user_id: createdUser.id,
          student_id: studentId,
          prn: cleanPrn,
          admission_number: admission_number || null,
          name: cleanName,
          department_code: officialDept.code,
          department_name: officialDept.name,
          branch_code: branchCode,
          branch_name: branchName,
          class_course: class_course || null,
          division: division || null,
          semester: semInt,
          gender: gender || null,
          date_of_birth: parseOptionalDate(date_of_birth),
          phone: phone || null,
          email: email || null,
          chest_number,
        },
      });

      return finalUsername;
    });

    res.status(201).json({
      success: true,
      message: 'Registration submitted. Please wait for admin approval before logging in.',
      username,
    });
  } catch (e: any) {
    if (isUniqueViolation(e)) {
      return res.status(409).json({ error: 'Duplicate PRN, admission number, or username already exists' });
    }
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

// Admin review queue for student self-registration requests.
router.get('/student-approval-requests', authenticateToken, requireAdmin, async (_req: any, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id AS user_id, u.username, u.created_at, s.id AS student_id, s.student_id AS student_code,
              s.prn, s.name, s.department_code, s.department_name, s.semester, s.phone, s.email
       FROM users u
       JOIN students s ON s.user_id = u.id
       WHERE u.role = 'student' AND u.approval_status = 'pending'
       ORDER BY u.created_at ASC`
    );
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/student-approval-requests/:userId', authenticateToken, requireAdmin, async (req: any, res: Response) => {
  const { status } = req.body || {};
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status must be approved or rejected' });
  }
  const targetUserId = Number(req.params.userId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return res.status(404).json({ error: 'Pending student request not found' });
  }
  try {
    const target = await prisma.user.findFirst({
      where: { id: targetUserId, role: 'student', approval_status: 'pending' },
      select: { id: true },
    });
    if (!target) return res.status(404).json({ error: 'Pending student request not found' });

    await prisma.user.update({
      where: { id: target.id },
      data: {
        approval_status: status,
        is_active: status === 'approved',
      },
    });
    await logAction(
      req.user.id,
      status === 'approved' ? 'approve_student_account' : 'reject_student_account',
      'user',
      String(target.id),
      `Student account ${status}`
    );
    res.json({
      success: true,
      message: status === 'approved' ? 'Student account approved' : 'Student registration rejected',
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/logout', authenticateToken, async (req: any, res: Response) => {
  try {
    await prisma.session.deleteMany({ where: { id: String(req.user.jti) } });
    await logAction(req.user.id, 'logout', 'user', req.user.id.toString(), 'User logged out');
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/change-password', authenticateToken, async (req: any, res: Response) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Current and new passwords are required' });
  }
  if (newPassword.length < 12 || newPassword.length > 128) {
    return res.status(400).json({ error: 'New password must be between 12 and 128 characters' });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ error: 'Choose a password different from your current password' });
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: Number(req.user.id) } });
    if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid current password' });
    }

    const hash = bcrypt.hashSync(newPassword, 12);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: Number(req.user.id) },
        data: { password_hash: hash, must_change_password: false },
      }),
      prisma.session.deleteMany({
        where: { user_id: Number(req.user.id), NOT: { id: String(req.user.jti) } },
      }),
    ]);

    await logAction(req.user.id, 'change_password', 'user', req.user.id.toString(), 'User changed password');
    res.json({ success: true, message: 'Password updated' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/admin-reset-password/:userId', authenticateToken, requireAdmin, async (req: any, res: Response) => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) return res.status(404).json({ error: 'User not found' });

  try {
    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.role === 'superadmin' || (target.role === 'admin' && req.user.role !== 'superadmin')) {
      return res.status(403).json({ error: 'Cannot reset this privileged account' });
    }

    const resetPassword = target.role === 'student' ? '123' : req.body?.newPassword;
    if (target.role !== 'student' && (typeof resetPassword !== 'string' || resetPassword.length < 12)) {
      return res.status(400).json({ error: 'Supply a temporary password of at least 12 characters' });
    }
    const hash = bcrypt.hashSync(resetPassword, 10);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { password_hash: hash, must_change_password: true },
      }),
      prisma.session.deleteMany({ where: { user_id: userId } }),
    ]);

    await logAction(req.user.id, 'admin_reset_password', 'user', String(userId), 'Admin reset user password');
    res.json({ success: true, message: target.role === 'student' ? 'Password reset to default' : 'Temporary password set' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
