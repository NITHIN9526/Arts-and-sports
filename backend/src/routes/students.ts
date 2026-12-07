import express from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db/database';
import { authenticateToken, requireStudentManager, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { DEPARTMENTS, getBranchClassification, generateChestNumber } from '../lib/studentLogic';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

function getStudentHistoricalSummary(studentId: number) {
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM event_registrations WHERE student_id = ?) as eventRegistrations,
      (SELECT COUNT(*) FROM results WHERE student_id = ?) as results,
      (SELECT COUNT(*) FROM scores WHERE student_id = ?) as scores,
      (SELECT COUNT(*) FROM certificates WHERE student_id = ?) as certificates,
      (SELECT COUNT(*) FROM group_registrations WHERE leader_student_id = ?) as groupLeaderships,
      (SELECT COUNT(*) FROM group_members WHERE student_id = ?) as groupMemberships,
      (SELECT COUNT(*) FROM sports_teams WHERE captain_student_id = ?) as teamCaptaincies,
      (SELECT COUNT(*) FROM sports_team_members WHERE student_id = ?) as teamMemberships
  `).get(studentId, studentId, studentId, studentId, studentId, studentId, studentId, studentId) as Record<string, number>;

  const totalHistoricalRecords = Object.values(counts).reduce((sum, n) => sum + Number(n || 0), 0);
  return { ...counts, totalHistoricalRecords };
}

router.get('/next-chest', authenticateToken, requireStudentManager, (req, res) => {
  try {
    const last = db.prepare('SELECT chest_number FROM students ORDER BY chest_number DESC LIMIT 1').get() as { chest_number: string };
    let nextNum = 1;
    if (last && last.chest_number && last.chest_number.startsWith('C')) {
      const numPart = parseInt(last.chest_number.substring(1));
      if (!isNaN(numPart)) nextNum = numPart + 1;
    }
    const nextChest = 'C' + String(nextNum).padStart(3, '0');
    res.json({ chest_number: nextChest });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/export/csv', authenticateToken, requireStudentManager, (req: any, res) => {
  try {
    const students = db.prepare(`
      SELECT s.*, u.username, u.is_active
      FROM students s JOIN users u ON s.user_id = u.id
      WHERE (? IS NULL OR s.department_code = ?)
    `).all(req.user.departmentCode || null, req.user.departmentCode || null) as any[];

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=students.csv');

    const headers = ['student_id', 'prn', 'admission_number', 'name', 'username', 'department_code', 'division', 'semester', 'gender', 'phone', 'email', 'chest_number', 'is_active'];
    res.write(headers.join(',') + '\n');

    students.forEach(s => {
      const row = headers.map(h => {
        const val = s[h] || '';
        return `"${String(val).replace(/"/g, '""')}"`;
      });
      res.write(row.join(',') + '\n');
    });
    res.end();
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/me', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare(`
      SELECT s.*, u.username, u.must_change_password
      FROM students s
      JOIN users u ON s.user_id = u.id
      WHERE u.id = ?
    `).get(req.user.id) as any;

    if (!student) return res.status(404).json({ error: 'Student not found' });

    student.registered_events = db.prepare(`
      SELECT e.name, e.date, er.status
      FROM event_registrations er
      JOIN events e ON er.event_id = e.id
      WHERE er.student_id = ?
    `).all(student.id);

    student.results = db.prepare(`
      SELECT e.name as event_name, r.final_score as score, r.position, r.points_awarded as points
      FROM results r
      JOIN events e ON r.event_id = e.id
      WHERE r.student_id = ? AND r.finalized = 1
    `).all(student.id);

    student.certificates = db.prepare(`
      SELECT c.cert_id, e.name as event_name, c.cert_type, c.issued_at
      FROM certificates c
      JOIN events e ON c.event_id = e.id
      WHERE c.student_id = ?
    `).all(student.id);
    
    const cats = db.prepare(`
      SELECT c.name, SUM(r.points_awarded) as points
      FROM results r
      JOIN events e ON r.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE r.student_id = ? AND r.finalized = 1
      GROUP BY c.id
    `).all(student.id);
    
    student.points_breakdown = cats;

    res.json(student);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/me', authenticateToken, requireStudent, (req: any, res) => {
  const { phone, email, date_of_birth, gender } = req.body;
  try {
    const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as any;
    if (!student) return res.status(404).json({ error: 'Student not found' });
    
    db.prepare(`
      UPDATE students 
      SET phone = ?, email = ?, date_of_birth = ?, gender = ?
      WHERE id = ?
    `).run(phone || null, email || null, date_of_birth || null, gender || null, student.id);
    
    res.json({ success: true, message: 'Profile updated' });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/:id', authenticateToken, (req: any, res) => {
  try {
    const student = db.prepare(`
      SELECT s.*, u.username, u.is_active,
      (SELECT SUM(points_awarded) FROM results WHERE student_id = s.id AND finalized = 1) as total_points
      FROM students s
      JOIN users u ON s.user_id = u.id
      WHERE s.id = ?
    `).get(req.params.id) as any;

    if (!student) return res.status(404).json({ error: 'Student not found' });
    if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });

    if (req.user.role === 'tutor' && (!req.user.departmentCode || student.department_code !== req.user.departmentCode)) return res.status(403).json({ error: 'You can only access students in your assigned department' });

    if (req.user.role === 'student') {
      const myStudent = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as any;
      if (!myStudent || myStudent.id !== student.id) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }

    student.registered_events = db.prepare(`
      SELECT e.name, e.date, er.status
      FROM event_registrations er
      JOIN events e ON er.event_id = e.id
      WHERE er.student_id = ?
    `).all(student.id);

    student.results = db.prepare(`
      SELECT e.name as event_name, r.final_score as score, r.position, r.points_awarded as points
      FROM results r
      JOIN events e ON r.event_id = e.id
      WHERE r.student_id = ? AND r.finalized = 1
    `).all(student.id);

    student.certificates = db.prepare(`
      SELECT c.cert_id, e.name as event_name, c.cert_type, c.issued_at
      FROM certificates c
      JOIN events e ON c.event_id = e.id
      WHERE c.student_id = ?
    `).all(student.id);

    res.json(student);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/', authenticateToken, requireStudentManager, (req: any, res) => {
  const search = req.query.search as string;
  const classCourse = req.query.class_course as string;
  const semester = req.query.semester as string;
  const gender = req.query.gender as string;
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;

  try {
    let where = 'WHERE 1=1';
    const params: any[] = [];

    if (search) {
      where += ` AND (s.name LIKE ? OR s.student_id LIKE ? OR s.prn LIKE ? OR s.chest_number LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (classCourse) { where += ` AND s.class_course = ?`; params.push(classCourse); }
    if (semester) { where += ` AND s.semester = ?`; params.push(semester); }
    if (gender) { where += ` AND s.gender = ?`; params.push(gender); }
    const department = req.query.department as string;
    if (department) { where += ` AND s.department_code = ?`; params.push(department); }
    if (req.user.role === 'tutor') {
      if (!req.user.departmentCode) return res.status(403).json({ error: 'Tutor department is not configured' });
      where += ` AND s.department_code = ?`; params.push(req.user.departmentCode);
    }
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'active';
    if (statusFilter === 'inactive') {
      where += ` AND u.is_active = 0`;
    } else if (statusFilter !== 'all') {
      where += ` AND u.is_active = 1`;
    }

    const baseQuery = `
      FROM students s
      JOIN users u ON s.user_id = u.id
      ${where}
    `;

    const total = (db.prepare(`SELECT COUNT(*) as c ${baseQuery}`).get(...params) as any).c;
    const students = db.prepare(`
      SELECT s.*, u.username, u.is_active, u.must_change_password,
        COALESCE((SELECT SUM(points_awarded) FROM results WHERE student_id = s.id AND finalized = 1), 0) as total_points
      ${baseQuery}
      ORDER BY total_points DESC, s.name ASC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json({ data: students, total, page, limit });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireStudentManager, (req: any, res) => {
  let { name, prn, admission_number, class_course, division, semester, gender, date_of_birth, phone, email } = req.body;
  if (!name || !prn) return res.status(400).json({ error: 'Name and PRN are required' });
  name = name.toUpperCase();
  
  const semInt = parseInt(semester, 10);
  if (semester !== undefined && (isNaN(semInt) || semInt < 1 || semInt > 6)) {
    return res.status(400).json({ error: 'Semester must be between 1 and 6' });
  }

  // Ensure department is valid
  const deptCode = class_course?.toUpperCase() || 'CHE';
  const officialDept = DEPARTMENTS.find(d => d.code === deptCode);
  if (!officialDept) return res.status(400).json({ error: 'Select a valid department' });
  if (req.user.role === 'tutor' && officialDept.code !== req.user.departmentCode) return res.status(403).json({ error: 'You can only create students in your assigned department' });

  try {
    db.exec('BEGIN TRANSACTION');

    const year = new Date().getFullYear();
    const maxId = (db.prepare('SELECT MAX(id) as max FROM users').get() as any)?.max || 0;
    const studentId = `STU${year}${(maxId + 1).toString().padStart(3, '0')}`;
    
    let baseUser = name.split(' ')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
    let username = `${baseUser}${(maxId + 1).toString().padStart(3, '0')}`;

    // Generate custom chest number
    const finalChest = generateChestNumber(officialDept.code, semInt || 1);
    
    // Get branch classification
    const { branchCode, branchName } = getBranchClassification(officialDept.code, semInt || 1);

    const hash = bcrypt.hashSync('123', 10);
    const uRes = db.prepare('INSERT INTO users (username, password_hash, role, must_change_password) VALUES (?, ?, ?, 0)').run(username, hash, 'student');
    const userId = uRes.lastInsertRowid;

    const sRes = db.prepare(`
      INSERT INTO students (user_id, student_id, prn, admission_number, name, department_code, department_name, branch_code, branch_name, division, semester, gender, date_of_birth, phone, email, chest_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, studentId, prn, admission_number || null, name, officialDept.code, officialDept.name, branchCode, branchName, division || null, semInt || 1, gender || null, date_of_birth || null, phone || null, email || null, finalChest);

    db.exec('COMMIT');
    logAction(req.user.id, 'create_student', 'student', sRes.lastInsertRowid.toString(), `Created student ${name}`);
    res.status(201).json({ success: true, id: sRes.lastInsertRowid, username, chest_number: finalChest });
  } catch (e: any) {
    db.exec('ROLLBACK');
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireStudentManager, (req: any, res) => {
  let { name, prn, admission_number, class_course, division, semester, gender, date_of_birth, phone, email, chest_number, username } = req.body;
  if (!name || !prn) return res.status(400).json({ error: 'Name and PRN are required' });
  name = name.toUpperCase();
  
  const semInt = parseInt(semester, 10);
  if (semester !== undefined && (isNaN(semInt) || semInt < 1 || semInt > 6)) {
    return res.status(400).json({ error: 'Semester must be between 1 and 6' });
  }

  // Ensure department is valid
  const deptCode = class_course?.toUpperCase() || 'CHE';
  const officialDept = DEPARTMENTS.find(d => d.code === deptCode) || DEPARTMENTS[0];
  const { branchCode, branchName } = getBranchClassification(officialDept.code, semInt || 1);

  try {
    db.exec('BEGIN TRANSACTION');
    
    const student = db.prepare('SELECT user_id, department_code, semester, chest_number FROM students WHERE id = ?').get(req.params.id) as any;
    if (!student) { db.exec('ROLLBACK'); return res.status(404).json({ error: 'Not found' }); }
    if (req.user.role === 'tutor' && (student.department_code !== req.user.departmentCode || deptCode !== req.user.departmentCode)) { db.exec('ROLLBACK'); return res.status(403).json({ error: 'You can only manage students in your assigned department' }); }

    let finalChestNumber = student.chest_number;
    if (student.department_code !== officialDept.code || student.semester !== semInt) {
      finalChestNumber = generateChestNumber(officialDept.code, semInt || 1);
    }

    db.prepare(`
      UPDATE students SET name = ?, prn = ?, admission_number = ?, department_code = ?, department_name = ?, branch_code = ?, branch_name = ?, division = ?, semester = ?, gender = ?, date_of_birth = ?, phone = ?, email = ?, chest_number = ?
      WHERE id = ?
    `).run(name, prn, admission_number || null, officialDept.code, officialDept.name, branchCode, branchName, division || null, semInt || 1, gender || null, date_of_birth || null, phone || null, email || null, finalChestNumber, req.params.id);

    if (username) {
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run(username, student.user_id);
    }

    db.exec('COMMIT');
    logAction(req.user.id, 'update_student', 'student', req.params.id, `Updated student ${name}`);
    res.json({ success: true });
  } catch (e: any) {
    db.exec('ROLLBACK');
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireStudentManager, (req: any, res) => {
  const studentId = Number(req.params.id);
  if (!Number.isInteger(studentId) || studentId <= 0) {
    return res.status(400).json({ error: 'Invalid student ID' });
  }

  try {
    const student = db.prepare(`
      SELECT s.id, s.user_id, s.name, s.prn, s.department_code, u.is_active
      FROM students s
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `).get(studentId) as { id: number; user_id: number; name: string; prn: string; department_code: string; is_active: number } | undefined;

    if (!student) return res.status(404).json({ error: 'Student not found' });
    if (req.user.role === 'tutor' && (!req.user.departmentCode || student.department_code !== req.user.departmentCode)) {
      return res.status(403).json({ error: 'You can only manage students in your assigned department' });
    }
    if (!student.is_active) {
      return res.status(409).json({ error: 'Student is already deactivated', alreadyInactive: true });
    }

    const summary = db.transaction(() => {
      const history = getStudentHistoricalSummary(student.id);
      db.prepare('UPDATE users SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(student.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(student.user_id);
      logAction(
        req.user.id,
        'DELETE',
        'students',
        String(student.id),
        `Deactivated student ${student.name} (PRN: ${student.prn}); preserved ${history.totalHistoricalRecords} related record(s)`
      );
      return history;
    })();

    invalidateCachePrefix('points:');
    res.json({
      success: true,
      mode: 'deactivated',
      studentId: student.id,
      name: student.name,
      prn: student.prn,
      preservedRecords: summary,
      message: `${student.name} (PRN: ${student.prn}) deactivated. Historical records preserved.`,
    });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message || 'Failed to deactivate student' });
  }
});

router.post('/bulk-delete', authenticateToken, requireStudentManager, (req: any, res) => {
  const { studentIds } = req.body || {};
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ error: 'studentIds array is required' });
  }

  const normalizedIds = Array.from(new Set(studentIds.map(Number)));
  if (normalizedIds.some(id => !Number.isInteger(id) || id <= 0)) {
    return res.status(400).json({ error: 'All studentIds must be valid positive integers' });
  }

  try {
    const result = db.transaction(() => {
      let deactivatedCount = 0;
      let skippedInactive = 0;
      const deactivatedPrns: string[] = [];

      for (const id of normalizedIds) {
        const student = db.prepare(`
          SELECT s.id, s.user_id, s.name, s.prn, s.department_code, u.is_active
          FROM students s
          JOIN users u ON u.id = s.user_id
          WHERE s.id = ?
        `).get(id) as { id: number; user_id: number; name: string; prn: string; department_code: string; is_active: number } | undefined;

        if (!student) {
          throw Object.assign(new Error(`Student ID ${id} not found`), { statusCode: 404 });
        }
        if (req.user.role === 'tutor' && (!req.user.departmentCode || student.department_code !== req.user.departmentCode)) {
          throw Object.assign(new Error('You can only manage students in your assigned department'), { statusCode: 403 });
        }
        if (!student.is_active) {
          skippedInactive++;
          continue;
        }

        db.prepare('UPDATE users SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(student.user_id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(student.user_id);
        deactivatedCount++;
        deactivatedPrns.push(student.prn);
      }

      if (deactivatedCount === 0) {
        throw Object.assign(new Error('Selected student(s) are already deactivated'), { statusCode: 409 });
      }

      logAction(
        req.user.id,
        'DELETE',
        'students',
        normalizedIds.join(','),
        `Bulk deactivated ${deactivatedCount} student(s) (${deactivatedPrns.join(', ')})`
      );
      return { deactivatedCount, skippedInactive };
    })();

    invalidateCachePrefix('points:');
    res.json({
      success: true,
      mode: 'deactivated',
      count: result.deactivatedCount,
      skippedAlreadyInactive: result.skippedInactive,
      message: `Deactivated ${result.deactivatedCount} student(s). Historical records preserved.`,
    });
  } catch (e: any) {
    const status = e.statusCode || (e.message?.includes('assigned department') ? 403 : e.message?.includes('roster is locked') ? 409 : 500);
    res.status(status).json({ error: e.message || 'Failed to deactivate students' });
  }
});

router.post('/:id/reset-password', authenticateToken, requireStudentManager, async (req: any, res) => {
  try {
    const student = db.prepare('SELECT user_id, department_code FROM students WHERE id = ?').get(req.params.id) as { user_id: number; department_code: string };
    if (student && req.user.role === 'tutor' && student.department_code !== req.user.departmentCode) return res.status(403).json({ error: 'You can only manage students in your assigned department' });
    if (!student) return res.status(404).json({ error: 'Not found' });
    const hash = await bcrypt.hash('123', 10);
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(hash, student.user_id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(student.user_id);
    logAction(req.user.id, 'UPDATE', 'users', student.user_id.toString(), 'Reset student password');
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

interface ValidatedImportRow {
  rowNumber: number;
  name: string;
  prn: string;
  department_code: string;
  department_name: string;
  semester: number;
  division: string | null;
  gender: string | null;
  admission_number: string | null;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  status: 'valid_new' | 'existing_prn' | 'invalid';
  reasons: string[];
  existing_student_id?: number;
  existing_name?: string;
  existing_department?: string;
}

function validateImportRows(rawRows: any[], user: any): ValidatedImportRow[] {
  const seenPrns = new Set<string>();
  return rawRows.map((raw, idx) => {
    const rowNumber = idx + 1;
    const reasons: string[] = [];

    const name = typeof raw?.name === 'string' ? raw.name.trim().toUpperCase() : '';
    const prn = typeof raw?.prn === 'string' || typeof raw?.prn === 'number' ? String(raw.prn).trim() : '';
    const rawDept = String(raw?.department_code || raw?.department || raw?.class_course || '').trim().toUpperCase();
    const semRaw = raw?.semester !== undefined && raw?.semester !== '' ? Number(raw.semester) : 1;
    const genderRaw = raw?.gender ? String(raw.gender).trim().toLowerCase() : null;
    const emailRaw = raw?.email ? String(raw.email).trim() : null;

    if (!name || name.length < 2) reasons.push('Student name is required');
    if (!prn || !/^[A-Za-z0-9-]{3,32}$/.test(prn)) reasons.push('Valid PRN (3-32 alphanumeric/dash chars) is required');

    const officialDept = DEPARTMENTS.find(d => d.code === rawDept || d.name.toUpperCase() === rawDept);
    if (!officialDept) {
      reasons.push(`Invalid or missing department (${rawDept || 'empty'})`);
    } else if (user.role === 'tutor' && officialDept.code !== user.departmentCode) {
      reasons.push(`Tutor restricted to ${user.departmentCode} (row has ${officialDept.code})`);
    }

    if (!Number.isInteger(semRaw) || semRaw < 1 || semRaw > 6) {
      reasons.push('Semester must be between 1 and 6');
    }
    if (genderRaw && !['male', 'female', 'other'].includes(genderRaw)) {
      reasons.push('Gender must be male, female, or other');
    }
    if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      reasons.push('Invalid email format');
    }

    const prnKey = prn.toUpperCase();
    if (prn && seenPrns.has(prnKey)) {
      reasons.push(`Duplicate PRN in import batch: ${prn}`);
    } else if (prn) {
      seenPrns.add(prnKey);
    }

    const existing = prn
      ? (db.prepare('SELECT id, name, department_code FROM students WHERE UPPER(prn) = UPPER(?)').get(prn) as any)
      : null;

    if (existing && user.role === 'tutor' && existing.department_code !== user.departmentCode) {
      reasons.push(`Existing PRN belongs to ${existing.department_code}, outside your department`);
    }

    let status: 'valid_new' | 'existing_prn' | 'invalid' = 'valid_new';
    if (reasons.length > 0) status = 'invalid';
    else if (existing) status = 'existing_prn';

    return {
      rowNumber,
      name,
      prn,
      department_code: officialDept?.code || rawDept,
      department_name: officialDept?.name || '',
      semester: Number.isInteger(semRaw) ? semRaw : 1,
      division: raw?.division ? String(raw.division).trim() : null,
      gender: genderRaw,
      admission_number: raw?.admission_number ? String(raw.admission_number).trim() : null,
      phone: raw?.phone ? String(raw.phone).trim() : null,
      email: emailRaw,
      date_of_birth: raw?.date_of_birth ? String(raw.date_of_birth).trim() : null,
      status,
      reasons,
      existing_student_id: existing?.id,
      existing_name: existing?.name,
      existing_department: existing?.department_code,
    };
  });
}

// POST /api/students/import/preview — Validate CSV/Excel rows without modifying database
router.post('/import/preview', authenticateToken, requireStudentManager, (req: any, res) => {
  const { students } = req.body || {};
  if (!Array.isArray(students)) return res.status(400).json({ error: 'students array required' });
  if (students.length > 1000) return res.status(400).json({ error: 'Maximum 1000 rows per import batch' });

  const validated = validateImportRows(students, req.user);
  res.json({
    total: validated.length,
    validCount: validated.filter(r => r.status === 'valid_new').length,
    existingCount: validated.filter(r => r.status === 'existing_prn').length,
    invalidCount: validated.filter(r => r.status === 'invalid').length,
    rows: validated,
  });
});

// POST /api/students/import — Transactional bulk student import with overwrite confirmation guard
router.post('/import', authenticateToken, requireStudentManager, async (req: any, res) => {
  const { students, updateExisting = false, confirmOverwrite = false } = req.body || {};
  if (!Array.isArray(students)) return res.status(400).json({ error: 'students array required' });
  if (students.length > 1000) return res.status(400).json({ error: 'Maximum 1000 rows per import batch' });
  if (updateExisting && confirmOverwrite !== true) {
    return res.status(400).json({ error: 'Explicit overwrite confirmation is required before updating existing students' });
  }

  const validated = validateImportRows(students, req.user);
  const hash = await bcrypt.hash('123', 10);
  const year = new Date().getFullYear();

  const errors: { rowNumber: number; prn: string; name: string; reason: string }[] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;

  try {
    db.transaction(() => {
      for (const row of validated) {
        if (row.status === 'invalid') {
          errors.push({ rowNumber: row.rowNumber, prn: row.prn, name: row.name, reason: row.reasons.join('; ') });
          continue;
        }

        if (row.status === 'existing_prn' && row.existing_student_id) {
          if (!updateExisting) {
            skipped++;
            errors.push({ rowNumber: row.rowNumber, prn: row.prn, name: row.name, reason: 'Duplicate PRN already exists (skipped without overwrite confirmation)' });
            continue;
          }
          const { branchCode, branchName } = getBranchClassification(row.department_code, row.semester);
          db.prepare(`
            UPDATE students
            SET name = ?, admission_number = COALESCE(?, admission_number),
                division = COALESCE(?, division), semester = ?, gender = COALESCE(?, gender),
                phone = COALESCE(?, phone), email = COALESCE(?, email),
                branch_code = ?, branch_name = ?
            WHERE id = ?
          `).run(
            row.name, row.admission_number, row.division, row.semester,
            row.gender, row.phone, row.email, branchCode, branchName, row.existing_student_id
          );
          updated++;
          continue;
        }

        const maxUserId = ((db.prepare('SELECT MAX(id) as m FROM users').get() as any)?.m || 0) + 1;
        const seq = String(maxUserId).padStart(3, '0');
        const studentId = `STU${year}${seq}`;
        const baseUser = row.name.split(' ')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
        let username = `${baseUser}${seq}`;
        let suffix = 1;
        while (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
          username = `${baseUser}${seq}${suffix++}`;
        }

        const { branchCode, branchName } = getBranchClassification(row.department_code, row.semester);
        const chestNumber = generateChestNumber(row.department_code, row.semester);

        const userRes = db.prepare(
          'INSERT INTO users (username, email, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, 0)'
        ).run(username, row.email, hash, 'student');

        db.prepare(`
          INSERT INTO students (user_id, student_id, prn, admission_number, name, department_code, department_name, branch_code, branch_name, class_course, division, semester, gender, date_of_birth, phone, email, chest_number)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          userRes.lastInsertRowid, studentId, row.prn, row.admission_number, row.name,
          row.department_code, row.department_name, branchCode, branchName,
          row.department_code, row.division, row.semester, row.gender, row.date_of_birth,
          row.phone, row.email, chestNumber
        );
        created++;
      }
    })();

    logAction(req.user.id, 'IMPORT', 'students', 'batch', `Imported ${created} created, ${updated} updated, ${skipped} skipped, ${errors.length} errors`);
    res.json({ created, updated, skipped, errors });
  } catch (e: any) {
    res.status(e.code === 'SQLITE_CONSTRAINT_UNIQUE' ? 409 : 500).json({ error: e.message });
  }
});

// POST /api/students/bulk-update — Transactional bulk update of semester, division, or status
router.post('/bulk-update', authenticateToken, requireStudentManager, (req: any, res) => {
  const { studentIds, semester, division, is_active } = req.body || {};
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ error: 'studentIds array is required' });
  }

  let semInt: number | undefined;
  if (semester !== undefined && semester !== '') {
    semInt = parseInt(String(semester), 10);
    if (isNaN(semInt) || semInt < 1 || semInt > 6) {
      return res.status(400).json({ error: 'Semester must be between 1 and 6' });
    }
  }

  try {
    let updatedCount = 0;
    db.transaction(() => {
      for (const id of studentIds) {
        const student = db.prepare('SELECT id, user_id, department_code, semester, chest_number FROM students WHERE id = ?').get(id) as any;
        if (!student) continue;
        if (req.user.role === 'tutor' && student.department_code !== req.user.departmentCode) {
          throw new Error('You can only update students in your assigned department');
        }

        if (semInt !== undefined && semInt !== student.semester) {
          const { branchCode, branchName } = getBranchClassification(student.department_code, semInt);
          const nextChest = generateChestNumber(student.department_code, semInt);
          db.prepare('UPDATE students SET semester = ?, branch_code = ?, branch_name = ?, chest_number = ? WHERE id = ?')
            .run(semInt, branchCode, branchName, nextChest, student.id);
        }
        if (division !== undefined) {
          db.prepare('UPDATE students SET division = ? WHERE id = ?').run(division ? String(division).trim() : null, student.id);
        }
        if (typeof is_active === 'boolean') {
          db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, student.user_id);
          if (!is_active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(student.user_id);
        }
        updatedCount++;
      }
    })();

    logAction(req.user.id, 'BULK_UPDATE', 'students', String(updatedCount), `Bulk updated ${updatedCount} student(s)`);
    res.json({ success: true, count: updatedCount });
  } catch (e: any) {
    const status = e.message?.includes('assigned department') ? 403 : 500;
    res.status(status).json({ error: e.message });
  }
});

export default router;

