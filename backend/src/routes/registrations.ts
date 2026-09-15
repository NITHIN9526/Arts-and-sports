import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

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
    res.status(500).json({ error: e.message });
  }
});

router.post('/event/:eventId', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare('SELECT id, gender FROM students WHERE user_id = ?').get(req.user.id) as { id: number, gender: string };
    if (!student) return res.status(404).json({ error: 'Student profile not found' });

    const event = db.prepare('SELECT name, status, max_participants, (SELECT COUNT(*) FROM event_registrations WHERE event_id = ?) as current_participants FROM events WHERE id = ?').get(req.params.eventId, req.params.eventId) as any;
    if (!event) return res.status(404).json({ error: 'Event not found' });
    
    const hasBoys = /\bboys\b/i.test(event.name);
    const hasGirls = /\bgirls\b/i.test(event.name);
    if (hasBoys && !hasGirls && student.gender !== 'male') return res.status(400).json({ error: 'This event is restricted to boys' });
    if (hasGirls && !hasBoys && student.gender !== 'female') return res.status(400).json({ error: 'This event is restricted to girls' });

    if (event.status !== 'upcoming') return res.status(400).json({ error: 'Event is not upcoming' });
    if (event.current_participants >= event.max_participants) return res.status(400).json({ error: 'Event is full' });

    db.prepare('INSERT INTO event_registrations (student_id, event_id, status) VALUES (?, ?, ?)')
      .run(student.id, req.params.eventId, 'registered');
    
    logAction(req.user.id, 'CREATE', 'event_registrations', `${student.id}-${req.params.eventId}`, 'Registered for event');
    res.status(201).json({ success: true });
  } catch (e: any) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(400).json({ error: 'Already registered' });
    res.status(500).json({ error: e.message });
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
    res.status(500).json({ error: e.message });
  }
});

router.get('/me', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
    if (!student) return res.status(404).json({ error: 'Student not found' });
    
    const regs = db.prepare(`
      SELECT er.*, e.name as event_name, e.date, c.name as category_name
      FROM event_registrations er
      JOIN events e ON er.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE er.student_id = ?
    `).all(student.id);
    res.json(regs);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/student/:studentId', authenticateToken, (req: any, res) => {
  try {
    if (req.user.role === 'student') {
      const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!student || student.id.toString() !== req.params.studentId) return res.status(403).json({ error: 'Forbidden' });
    }

    const regs = db.prepare(`
      SELECT er.*, e.name as event_name, e.date, c.name as category_name
      FROM event_registrations er
      JOIN events e ON er.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE er.student_id = ?
    `).all(req.params.studentId);
    res.json(regs);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/event/:eventId/student/:studentId', authenticateToken, requireAdmin, (req: any, res) => {
  const { status } = req.body;
  if (!status) return res.status(400).json({ error: 'Status required' });
  try {
    db.prepare('UPDATE event_registrations SET status = ? WHERE event_id = ? AND student_id = ?')
      .run(status, req.params.eventId, req.params.studentId);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
