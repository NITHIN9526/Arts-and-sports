import express from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db/database';
import { authenticateToken, requireStudentManager, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { DEPARTMENTS, getBranchClassification, generateChestNumber } from '../lib/studentLogic';

const router = express.Router();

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

    const headers = ['student_id', 'prn', 'admission_number', 'name', 'username', 'class_course', 'division', 'semester', 'gender', 'chest_number'];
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
    if (req.query.status === 'active') { where += ` AND u.is_active = 1`; }
    if (req.query.status === 'inactive') { where += ` AND u.is_active = 0`; }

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
  try {
    const student = db.prepare('SELECT user_id, department_code FROM students WHERE id = ?').get(req.params.id) as { user_id: number; department_code: string };
    if (student && req.user.role === 'tutor' && student.department_code !== req.user.departmentCode) return res.status(403).json({ error: 'You can only manage students in your assigned department' });
    if (!student) return res.status(404).json({ error: 'Not found' });

    db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(student.user_id);
    logAction(req.user.id, 'DELETE', 'students', req.params.id, `Deactivated student ${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/bulk-delete', authenticateToken, requireStudentManager, (req: any, res) => {
  const { studentIds } = req.body;
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ error: 'studentIds array is required' });
  }

  try {
    db.transaction(() => {
      for (const id of studentIds) {
        const student = db.prepare('SELECT user_id, department_code FROM students WHERE id = ?').get(id) as { user_id: number; department_code: string };
        if (student && req.user.role === 'tutor' && student.department_code !== req.user.departmentCode) throw new Error('You can only manage students in your assigned department');
        if (student) {
          db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(student.user_id);
        }
      }
    })();
    logAction(req.user.id, 'DELETE', 'students', 'multiple', `Bulk deactivated ${studentIds.length} students`);
    res.json({ success: true, count: studentIds.length });
  } catch (e: any) {
    const status = e.message?.includes('assigned department') ? 403 : e.message?.includes('roster is locked') ? 409 : 500;
    res.status(status).json({ error: e.message });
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

router.post('/import', authenticateToken, requireStudentManager, async (req: any, res) => {
  const { students } = req.body;
  if (!Array.isArray(students)) return res.status(400).json({ error: 'students array required' });

  const errors: string[] = [];
  let created = 0;
  const hash = await bcrypt.hash('123', 10);
  const year = new Date().getFullYear();

  for (const s of students) {
    try {
      if (!s.name) throw new Error('Name missing');
      
      const countRes = db.prepare('SELECT COUNT(*) as count FROM students').get() as { count: number };
      const seq = String(countRes.count + 1).padStart(3, '0');
      const student_id = `STU${year}${seq}`;

      let usernameBase = s.name.split(' ')[0].toLowerCase() + seq;
      let username = usernameBase;
      let usernameSuffix = 1;
      while (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
        username = `${usernameBase}${usernameSuffix}`;
        usernameSuffix++;
      }

      // Ensure department is valid
      const deptCode = s.class_course?.toUpperCase() || 'CHE';
      const officialDept = DEPARTMENTS.find(d => d.code === deptCode) || DEPARTMENTS[0];
      if (req.user.role === 'tutor' && officialDept.code !== req.user.departmentCode) throw new Error('You can only import students in your assigned department');
      const { branchCode, branchName } = getBranchClassification(officialDept.code, parseInt(s.semester) || 1);

      db.transaction(() => {
        let chest_number = s.chest_number;
        if (!chest_number) {
          chest_number = generateChestNumber(officialDept.code, parseInt(s.semester) || 1);
        }

        const userRes = db.prepare('INSERT INTO users (username, email, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?)').run(username, s.email, hash, 'student', 1);
        db.prepare(`
          INSERT INTO students (user_id, student_id, admission_number, name, department_code, department_name, branch_code, branch_name, class_course, division, semester, gender, date_of_birth, phone, email, chest_number)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(userRes.lastInsertRowid, student_id, s.admission_number, s.name, officialDept.code, officialDept.name, branchCode, branchName, s.class_course, s.division, parseInt(s.semester) || 1, s.gender, s.date_of_birth, s.phone, s.email, chest_number);
      })();
      created++;
    } catch (e: any) {
      errors.push(`Failed for ${s.name}: ${e.message}`);
    }
  }
  logAction(req.user.id, 'CREATE', 'students', 'multiple', `Imported ${created} students`);
  res.json({ created, errors });
});

export default router;

