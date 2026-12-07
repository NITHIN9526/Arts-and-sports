import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { createNotification, getStudentUserId } from '../lib/notifications';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, (req, res) => {
  const search = req.query.search as string;
  const eventId = req.query.event_id as string;
  const status = req.query.status as string;
  const department = req.query.department as string;
  const semester = req.query.semester as string;
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = (page - 1) * limit;

  try {
    let where = 'WHERE 1=1';
    const params: any[] = [];

    if (search) {
      where += ` AND (s.name LIKE ? OR s.prn LIKE ? OR e.name LIKE ? OR s.chest_number LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (eventId) { where += ` AND er.event_id = ?`; params.push(eventId); }
    if (status) { where += ` AND er.status = ?`; params.push(status); }
    if (department) { where += ` AND s.department_code = ?`; params.push(department); }
    if (semester) { where += ` AND s.semester = ?`; params.push(semester); }

    const baseQuery = `
      FROM event_registrations er
      JOIN students s ON er.student_id = s.id
      JOIN events e ON er.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      ${where}
    `;

    const total = (db.prepare(`SELECT COUNT(*) as c ${baseQuery}`).get(...params) as any).c;
    const regs = db.prepare(`
      SELECT er.*, s.name as student_name, s.prn, s.chest_number, s.department_code as department, s.semester,
             e.name as event_name, e.group_size as event_group_size, c.name as category_name
      ${baseQuery}
      ORDER BY er.registered_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json({ data: regs, total, page, limit });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/event/:eventId', authenticateToken, (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'superadmin' && req.user.role !== 'judge') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  
  if (req.user.role === 'judge') {
    const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number };
    const assign = db.prepare('SELECT 1 FROM judge_assignments WHERE judge_id = ? AND event_id = ?').get(judge?.id, req.params.eventId);
    if (!assign) return res.status(403).json({ error: 'Not assigned to this event' });
  }

  try {
    const regs = db.prepare(`
      SELECT er.*, s.name as student_name, s.chest_number
      FROM event_registrations er
      JOIN students s ON er.student_id = s.id
      WHERE er.event_id = ?
    `).all(req.params.eventId);
    res.json(regs);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/event/:eventId', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare('SELECT id, gender, semester, department_code FROM students WHERE user_id = ?').get(req.user.id) as { id: number, gender: string, semester: number, department_code: string };
    if (!student) return res.status(404).json({ error: 'Student profile not found' });

    const event = db.prepare('SELECT name, status, allowed_semesters, allowed_departments, max_participants, (SELECT COUNT(*) FROM event_registrations WHERE event_id = ?) as current_participants FROM events WHERE id = ?').get(req.params.eventId, req.params.eventId) as any;
    if (!event) return res.status(404).json({ error: 'Event not found' });
    
    const hasBoys = /\bboys\b/i.test(event.name);
    const hasGirls = /\bgirls\b/i.test(event.name);
    if (hasBoys && !hasGirls && student.gender !== 'male') return res.status(400).json({ error: 'This event is restricted to boys' });
    if (hasGirls && !hasBoys && student.gender !== 'female') return res.status(400).json({ error: 'This event is restricted to girls' });

    if (event.allowed_semesters) {
      try {
        const allowed = JSON.parse(event.allowed_semesters);
        if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(student.semester)) {
          return res.status(400).json({ error: `Event is restricted to specific semesters. You are in Semester ${student.semester || 1}.` });
        }
      } catch (e) {}
    }

    if (event.allowed_departments) {
      try {
        const allowedDepts = JSON.parse(event.allowed_departments);
        if (Array.isArray(allowedDepts) && allowedDepts.length > 0 && !allowedDepts.includes(student.department_code)) {
          return res.status(400).json({ error: `Event is restricted to specific departments. Your department (${student.department_code || 'None'}) is not eligible.` });
        }
      } catch (e) {}
    }

    if (event.status !== 'upcoming') return res.status(400).json({ error: 'Event is not upcoming' });
    if (event.current_participants >= event.max_participants) return res.status(400).json({ error: 'Event is full' });

    db.prepare(`
      INSERT INTO event_registrations (student_id, event_id, status, approval_status) 
      VALUES (?, ?, 'registered', 'pending')
      ON CONFLICT(student_id, event_id) DO UPDATE SET 
        status = 'registered', approval_status = 'pending',
        registered_at = CURRENT_TIMESTAMP
    `).run(student.id, req.params.eventId);
    
    logAction(req.user.id, 'CREATE', 'event_registrations', `${student.id}-${req.params.eventId}`, 'Registered for event');
    res.status(201).json({ success: true, approval_status: 'pending', message: 'Registration submitted. Wait for admin approval before participating.' });
  } catch (e: any) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(400).json({ error: 'Already registered' });
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/event/:eventId', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
    const reg = db.prepare('SELECT status FROM event_registrations WHERE student_id = ? AND event_id = ?').get(student?.id, req.params.eventId) as { status: string };
    
    if (!reg) return res.status(404).json({ error: 'Not registered' });
    if (reg.status !== 'registered') return res.status(400).json({ error: 'Cannot withdraw' });

    db.prepare("UPDATE event_registrations SET status = 'withdrawal_pending' WHERE student_id = ? AND event_id = ?").run(student.id, req.params.eventId);
    logAction(req.user.id, 'UPDATE', 'event_registrations', `${student.id}-${req.params.eventId}`, 'Requested withdrawal from event');
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/me', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
    if (!student) return res.status(404).json({ error: 'Student not found' });
    
    const regs = db.prepare(`
      SELECT er.*, e.name as event_name, e.date, c.name as category_name, gr.team_name
      FROM event_registrations er
      JOIN events e ON er.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      LEFT JOIN group_members gm ON gm.student_id = er.student_id
      LEFT JOIN group_registrations gr ON gr.id = gm.group_id AND gr.event_id = e.id
      WHERE er.student_id = ?
    `).all(student.id);
    res.json(regs);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/student/:studentId', authenticateToken, (req: any, res) => {
  try {
    if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'student') {
      const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!student || student.id.toString() !== req.params.studentId) return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'tutor') {
      const student = db.prepare('SELECT department_code FROM students WHERE id = ?').get(req.params.studentId) as any;
      if (!student || student.department_code !== req.user.departmentCode) return res.status(403).json({ error: 'You can only view registrations for students in your assigned department' });
    }

    const regs = db.prepare(`
      SELECT er.*, e.name as event_name, e.date, c.name as category_name, gr.team_name
      FROM event_registrations er
      JOIN events e ON er.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      LEFT JOIN group_members gm ON gm.student_id = er.student_id
      LEFT JOIN group_registrations gr ON gr.id = gm.group_id AND gr.event_id = e.id
      WHERE er.student_id = ?
    `).all(req.params.studentId);
    res.json(regs);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/event/:eventId/student/:studentId', authenticateToken, requireAdmin, (req: any, res) => {
  const { status, approval_status } = req.body;
  if (approval_status !== undefined) {
    if (!['approved', 'rejected'].includes(approval_status)) return res.status(400).json({ error: 'Approval status must be approved or rejected' });
    try {
      const result = db.prepare("UPDATE event_registrations SET approval_status = ? WHERE event_id = ? AND student_id = ? AND status NOT IN ('withdrawn','withdrawal_pending','pending_group')")
        .run(approval_status, req.params.eventId, req.params.studentId);
      if (!result.changes) return res.status(404).json({ error: 'Registration not found or not ready for approval' });
      const studentUserId = getStudentUserId(Number(req.params.studentId));
      const ev = db.prepare('SELECT name FROM events WHERE id = ?').get(req.params.eventId) as { name: string } | undefined;
      if (studentUserId) {
        createNotification({
          userId: studentUserId,
          type: approval_status === 'approved' ? 'registration_approved' : 'registration_rejected',
          title: `Event Registration ${approval_status === 'approved' ? 'Approved' : 'Rejected'}`,
          message: `Your registration for ${ev?.name || 'an event'} was ${approval_status}.`,
          link: '/student/registrations',
          entityType: 'event_registration',
          entityId: `${req.params.eventId}-${req.params.studentId}`,
        });
      }
      logAction(req.user.id, 'UPDATE', 'event_registrations', `${req.params.studentId}-${req.params.eventId}`, `Participation registration ${approval_status}`);
      invalidateCachePrefix('points:');
      return res.json({ success: true, approval_status });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  }
  if (!['registered','confirmed','withdrawn'].includes(status)) return res.status(400).json({ error: 'Invalid registration status' });
  try {
    db.prepare('UPDATE event_registrations SET status = ? WHERE event_id = ? AND student_id = ?')
      .run(status, req.params.eventId, req.params.studentId);
    invalidateCachePrefix('points:');
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

