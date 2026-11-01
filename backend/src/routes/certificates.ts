import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { participants } from '../lib/competition';
import { logAction } from '../middleware/audit';

const router = express.Router();


const CERTIFICATE_ASSET_KEYS = {
  signature: 'certificate_signature_data',
  template: 'certificate_template_data'
} as const;

// Certificate artwork is stored as data URLs so no public upload directory is exposed.
router.get('/assets', authenticateToken, requireAdmin, (_req, res) => {
  try {
    const rows = db.prepare('SELECT key, value FROM system_settings WHERE key IN (?, ?)')
      .all(CERTIFICATE_ASSET_KEYS.signature, CERTIFICATE_ASSET_KEYS.template) as { key: string; value: string }[];
    const assets: Record<string, string | null> = { signature: null, template: null };
    for (const row of rows) {
      if (row.key === CERTIFICATE_ASSET_KEYS.signature) assets.signature = row.value;
      if (row.key === CERTIFICATE_ASSET_KEYS.template) assets.template = row.value;
    }
    res.json(assets);
  } catch {
    res.status(500).json({ error: 'Could not load certificate assets' });
  }
});

router.put('/assets/:assetType', authenticateToken, requireAdmin, (req: any, res) => {
  const key = CERTIFICATE_ASSET_KEYS[req.params.assetType as keyof typeof CERTIFICATE_ASSET_KEYS];
  const imageData = req.body?.imageData;
  if (!key) return res.status(400).json({ error: 'Unknown certificate asset type' });
  if (typeof imageData !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageData)) {
    return res.status(400).json({ error: 'Upload a PNG, JPG or WebP image' });
  }
  if (imageData.length > 900_000) return res.status(413).json({ error: 'Image is too large. Please use an image under 650 KB.' });
  try {
    db.prepare(`INSERT INTO system_settings (key, value, updated_by, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP`)
      .run(key, imageData, req.user.id);
    logAction(req.user.id, 'UPDATE', 'certificate_asset', req.params.assetType, `Updated certificate ${req.params.assetType}`);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Could not save certificate asset' });
  }
});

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
    if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    if (req.user.role === 'student') {
      const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!student || student.id.toString() !== req.params.studentId) return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'tutor') {
      const target = db.prepare('SELECT department_code FROM students WHERE id = ?').get(req.params.studentId) as any;
      if (!target || !req.user.departmentCode || target.department_code !== req.user.departmentCode) return res.status(403).json({ error: 'You can only access students in your assigned department' });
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

