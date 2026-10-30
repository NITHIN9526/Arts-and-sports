import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { DEPARTMENTS, getBranchClassification, generateChestNumber } from '../lib/studentLogic';

const router = Router();
import { JWT_SECRET } from '../config';
import { randomUUID } from 'crypto';

router.post('/login', (req: any, res: Response) => {
  const { username, password } = req.body;
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) return res.status(400).json({ error: 'Missing username or password' });

  let user = db.prepare('SELECT * FROM users WHERE username = ? AND is_active = 1').get(username) as any;
  
  if (!user) {
    const student = db.prepare('SELECT user_id FROM students WHERE prn = ?').get(username) as any;
    if (student) {
      user = db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(student.user_id) as any;
    }
  }

  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  const valid = bcrypt.compareSync(password, user.password_hash);
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

  const tutorProfile = db.prepare('SELECT name, department_code, department_name FROM tutors WHERE user_id = ?').get(user.id) as any;
  const effectiveRole = tutorProfile ? 'tutor' : user.role;
  let name = tutorProfile?.name || user.username;
  if (effectiveRole === 'superadmin' || effectiveRole === 'admin') {
    const p = db.prepare('SELECT name FROM admins WHERE user_id = ?').get(user.id) as any;
    if (p) name = p.name;
  } else if (effectiveRole === 'judge') {
    const p = db.prepare('SELECT name FROM judges WHERE user_id = ?').get(user.id) as any;
    if (p) name = p.name;
  } else if (effectiveRole === 'student') {
    const p = db.prepare('SELECT name FROM students WHERE user_id = ?').get(user.id) as any;
    if (p) name = p.name;
  }

  const payload = {
    id: user.id,
    username: user.username,
    role: effectiveRole,
    name,
    mustChangePassword: user.must_change_password,
    ...(tutorProfile ? { departmentCode: tutorProfile.department_code, departmentName: tutorProfile.department_name } : {})
  };

  const sessionId = randomUUID();
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d', jwtid: sessionId });
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(sessionId, user.id, Date.now() + 7 * 86400000);

  logAction(user.id, 'login', 'user', user.id.toString(), 'User logged in');

  res.json({ token, user: payload });
});

router.post('/register', (req: any, res: Response) => {
  let { name, prn, admission_number, class_course, division, semester, gender, date_of_birth, phone, email } = req.body;
  
  if (!name || !prn) return res.status(400).json({ error: 'Name and PRN are required' });
  if (typeof name !== 'string' || typeof prn !== 'string') return res.status(400).json({ error: 'Name and PRN must be text' });
  const setting = db.prepare("SELECT value FROM system_settings WHERE key = 'allow_student_self_register'").get() as any;
  if (setting?.value === 'false') return res.status(403).json({ error: 'Self registration is disabled' });
  name = name.toUpperCase();
  
  const semInt = parseInt(semester, 10);
  if (isNaN(semInt) || semInt < 1 || semInt > 6) {
    return res.status(400).json({ error: 'Semester must be between 1 and 6' });
  }

  try {
    db.exec('BEGIN TRANSACTION');

    const baseUsername = name.split(' ')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
    const maxId = (db.prepare('SELECT MAX(id) as max FROM users').get() as any)?.max || 0;
    const username = `${baseUsername}${(maxId + 1).toString().padStart(3, '0')}`;

    const year = new Date().getFullYear();
    const studentId = `STU${year}${(maxId + 1).toString().padStart(3, '0')}`;

    // Ensure department is valid
    const deptCode = class_course?.toUpperCase() || 'CHE';
    const officialDept = DEPARTMENTS.find(d => d.code === deptCode) || DEPARTMENTS[0];
    const { branchCode, branchName } = getBranchClassification(officialDept.code, semInt);
    
    const chest_number = generateChestNumber(officialDept.code, semInt);

    // Always use default password '123' for registration, no password change required
    const hash = bcrypt.hashSync('123', 10);
    
    // must_change_password = 0
    const userResult = db.prepare('INSERT INTO users (username, password_hash, role, must_change_password) VALUES (?, ?, ?, 0)').run(username, hash, 'student');
    const userId = userResult.lastInsertRowid;

    db.prepare(`
      INSERT INTO students (user_id, student_id, prn, admission_number, name, department_code, department_name, branch_code, branch_name, class_course, division, semester, gender, date_of_birth, phone, email, chest_number) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, studentId, prn, admission_number || null, name, officialDept.code, officialDept.name, branchCode, branchName, class_course || null, division || null, semInt, gender || null, date_of_birth || null, phone || null, email || null, chest_number);

    db.exec('COMMIT');
    res.json({ success: true, message: 'Registration successful', username });
  } catch (e: any) {
    db.exec('ROLLBACK');
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/logout', authenticateToken, (req: any, res: Response) => {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(req.user.jti);
  logAction(req.user.id, 'logout', 'user', req.user.id.toString(), 'User logged out');
  res.json({ success: true, message: 'Logged out successfully' });
});

router.post('/change-password', authenticateToken, (req: any, res: Response) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Missing fields' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id) as any;
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid current password' });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(hash, req.user.id);

  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(req.user.id, req.user.jti);
  logAction(req.user.id, 'change_password', 'user', req.user.id.toString(), 'User changed password');
  res.json({ success: true, message: 'Password updated' });
});

router.post('/admin-reset-password/:userId', authenticateToken, requireAdmin, (req: any, res: Response) => {
  const userId = req.params.userId;
  const target = db.prepare('SELECT role FROM users WHERE id = ?').get(userId) as any;
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.role === 'superadmin' || (target.role === 'admin' && req.user.role !== 'superadmin')) return res.status(403).json({ error: 'Cannot reset this privileged account' });
  const resetPassword = target.role === 'student' ? '123' : req.body.newPassword;
  if (target.role !== 'student' && (typeof resetPassword !== 'string' || resetPassword.length < 12)) return res.status(400).json({ error: 'Supply a temporary password of at least 12 characters' });
  const hash = bcrypt.hashSync(resetPassword, 10);
  
  const result = db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(hash, userId);
  if (result.changes === 0) return res.status(404).json({ error: 'User not found' });

  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  logAction(req.user.id, 'admin_reset_password', 'user', userId, 'Admin reset user password');
  res.json({ success: true, message: target.role === 'student' ? 'Password reset to default' : 'Temporary password set' });
});

export default router;

