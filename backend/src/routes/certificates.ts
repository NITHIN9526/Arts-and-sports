import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { participants } from '../lib/competition';
import { logAction } from '../middleware/audit';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, (req: any, res) => {
  const studentId = req.query.student_id as string;
  const eventId = req.query.event_id as string;
  const certType = req.query.cert_type as string;

  try {
    let query = `
      SELECT c.*, s.name as student_name, s.chest_number, e.name as event_name, cat.name as category_name
      FROM certificates c
      JOIN students s ON c.student_id = s.id
      JOIN events e ON c.event_id = e.id
      JOIN categories cat ON e.category_id = cat.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (studentId) { query += ' AND c.student_id = ?'; params.push(studentId); }
    if (eventId) { query += ' AND c.event_id = ?'; params.push(eventId); }
    if (certType) { query += ' AND c.cert_type = ?'; params.push(certType); }

    const certificates = db.prepare(query).all(...params);
    res.json(certificates);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, (req: any, res) => {
  const { studentId, eventId, certType } = req.body;
  if (!studentId || !eventId || !certType) return res.status(400).json({ error: 'Missing fields' });

  try {
    if (!['participation','first','second','third','special'].includes(certType)) return res.status(400).json({ error: 'Invalid certificate type' });
    const event = db.prepare('SELECT results_finalized FROM events WHERE id = ?').get(eventId) as any;
    if (!event?.results_finalized) return res.status(409).json({ error: 'Finalize the event before issuing certificates' });
    if (!participants(eventId).some(p => p.student_id === Number(studentId))) return res.status(400).json({ error: 'Student is not an eligible participant' });
    if (certType === 'special' && req.user.role !== 'superadmin') return res.status(403).json({ error: 'Special certificates require a superadmin' });
    const position = ({first:1, second:2, third:3} as Record<string,number>)[certType];
    if (position && !db.prepare('SELECT 1 FROM results WHERE event_id=? AND student_id=? AND finalized=1 AND position=?').get(eventId, studentId, position)) return res.status(400).json({ error: 'Certificate does not match the final result' });
    if (db.prepare('SELECT 1 FROM certificates WHERE event_id=? AND student_id=? AND cert_type=?').get(eventId, studentId, certType)) return res.status(409).json({ error: 'Certificate already issued' });
    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let randomStr = '';
    for (let i = 0; i < 6; i++) randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
    const cert_id = `CERT-${year}-${randomStr}`;

    const info = db.prepare(`
      INSERT INTO certificates (cert_id, student_id, event_id, cert_type, issued_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(cert_id, studentId, eventId, certType, req.user.id);

    logAction(req.user.id, 'CREATE', 'certificates', info.lastInsertRowid.toString(), `Issued ${certType} certificate to student ${studentId} for event ${eventId}`);
    res.status(201).json({ id: info.lastInsertRowid, cert_id });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/me', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const certificates = db.prepare(`
      SELECT c.*, e.name as event_name, cat.name as category_name
      FROM certificates c
      JOIN events e ON c.event_id = e.id
      JOIN categories cat ON e.category_id = cat.id
      WHERE c.student_id = ?
    `).all(student.id);
    res.json(certificates);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/student/:studentId', authenticateToken, (req: any, res) => {
  try {
    if (req.user.role === 'student') {
      const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!student || student.id.toString() !== req.params.studentId) return res.status(403).json({ error: 'Forbidden' });
    }

    const certificates = db.prepare(`
      SELECT c.*, e.name as event_name, cat.name as category_name
      FROM certificates c
      JOIN events e ON c.event_id = e.id
      JOIN categories cat ON e.category_id = cat.id
      WHERE c.student_id = ?
    `).all(req.params.studentId);
    res.json(certificates);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/:certId', authenticateToken, (req, res) => {
  try {
    const cert = db.prepare(`
      SELECT c.cert_id, s.name as student_name, s.chest_number, e.name as event_name, cat.name as category_name, c.cert_type, c.issued_at
      FROM certificates c
      JOIN students s ON c.student_id = s.id
      JOIN events e ON c.event_id = e.id
      JOIN categories cat ON e.category_id = cat.id
      WHERE c.cert_id = ?
    `).get(req.params.certId) as any;

    if (!cert) return res.status(404).json({ error: 'Not found' });

    const settings = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('institution_name') as { value: string };
    cert.institution_name = settings ? settings.value : 'Institution';

    res.json(cert);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id/mark-printed', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    db.prepare('UPDATE certificates SET is_printed = 1 WHERE id = ?').run(req.params.id);
    logAction(req.user.id, 'UPDATE', 'certificates', req.params.id, 'Marked certificate as printed');
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

