import express from 'express';
import crypto from 'crypto';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { participants } from '../lib/competition';
import { logAction } from '../middleware/audit';
import { createNotification, getStudentUserId } from '../lib/notifications';

const router = express.Router();

const CERTIFICATE_ASSET_KEYS = {
  signature: 'certificate_signature_data',
  template: 'certificate_template_data'
} as const;

function generateVerificationCode(year: number): string {
  const token = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `VER-${year}-${token}`;
}

// Public certificate verification endpoint (no auth required, minimal safe fields only)
router.get('/verify/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,40}$/.test(code)) {
    return res.status(400).json({ error: 'Invalid certificate ID or verification code format' });
  }

  try {
    const cert = db.prepare(`
      SELECT c.id, c.cert_id, c.verification_code, c.cert_type, c.issued_at, c.status, c.revoked_at, c.revoke_reason,
             s.name as holder_name,
             e.name as event_name,
             cat.name as category_name
      FROM certificates c
      JOIN students s ON s.id = c.student_id
      JOIN events e ON e.id = c.event_id
      JOIN categories cat ON cat.id = e.category_id
      WHERE UPPER(c.verification_code) = ? OR UPPER(c.cert_id) = ?
    `).get(code, code) as any;

    if (!cert) {
      return res.status(404).json({ error: 'No certificate matches that ID or verification code' });
    }

    const inst = db.prepare("SELECT value FROM system_settings WHERE key = 'institution_name'").get() as { value: string } | undefined;

    db.prepare(`
      INSERT INTO certificate_verifications (certificate_id, cert_id, verification_code, checked_by_user_id, action, status_snapshot, notes)
      VALUES (?, ?, ?, NULL, 'public_lookup', ?, ?)
    `).run(cert.id, cert.cert_id, cert.verification_code, cert.status || 'valid', 'Public certificate verification lookup');

    res.json({
      cert_id: cert.cert_id,
      verification_code: cert.verification_code,
      holder_name: cert.holder_name,
      event_name: cert.event_name,
      category_name: cert.category_name,
      award: cert.cert_type,
      issued_at: cert.issued_at,
      status: cert.status || 'valid',
      revoked_at: cert.revoked_at || null,
      revoke_reason: cert.status === 'revoked' ? (cert.revoke_reason || 'Revoked by administrator') : null,
      institution_name: inst?.value || 'Institution',
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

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
  const status = req.query.status as string;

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
    if (status) { query += ' AND c.status = ?'; params.push(status); }

    query += ' ORDER BY c.issued_at DESC, c.id DESC';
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
    if (!['participation', 'first', 'second', 'third', 'special'].includes(certType)) return res.status(400).json({ error: 'Invalid certificate type' });
    const event = db.prepare('SELECT results_finalized FROM events WHERE id = ?').get(eventId) as any;
    if (!event?.results_finalized) return res.status(409).json({ error: 'Finalize the event before issuing certificates' });
    if (!participants(eventId).some(p => p.student_id === Number(studentId))) return res.status(400).json({ error: 'Student is not an eligible participant' });
    if (certType === 'special' && req.user.role !== 'superadmin') return res.status(403).json({ error: 'Special certificates require a superadmin' });
    const position = ({ first: 1, second: 2, third: 3 } as Record<string, number>)[certType];
    if (position && !db.prepare('SELECT 1 FROM results WHERE event_id=? AND student_id=? AND finalized=1 AND position=?').get(eventId, studentId, position)) return res.status(400).json({ error: 'Certificate does not match the final result' });
    if (db.prepare('SELECT 1 FROM certificates WHERE event_id=? AND student_id=? AND cert_type=?').get(eventId, studentId, certType)) return res.status(409).json({ error: 'Certificate already issued' });

    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let randomStr = '';
    for (let i = 0; i < 6; i++) randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
    const cert_id = `CERT-${year}-${randomStr}`;
    const verification_code = generateVerificationCode(year);

    const insertedId = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO certificates (cert_id, verification_code, status, student_id, event_id, cert_type, issued_by)
        VALUES (?, ?, 'valid', ?, ?, ?, ?)
      `).run(cert_id, verification_code, studentId, eventId, certType, req.user.id);
      const cid = Number(info.lastInsertRowid);

      db.prepare(`
        INSERT INTO certificate_verifications (certificate_id, cert_id, verification_code, checked_by_user_id, action, status_snapshot, notes)
        VALUES (?, ?, ?, ?, 'issued', 'valid', ?)
      `).run(cid, cert_id, verification_code, req.user.id, `Issued ${certType} certificate`);
      return cid;
    })();

    const studentUserId = getStudentUserId(Number(studentId));
    const ev = db.prepare('SELECT name FROM events WHERE id = ?').get(eventId) as { name: string } | undefined;
    if (studentUserId) {
      createNotification({
        userId: studentUserId,
        type: 'certificate_available',
        title: 'Certificate Available',
        message: `Your ${certType} certificate for ${ev?.name || 'an event'} (${cert_id}) is ready to view and download.`,
        link: '/student/certificates',
        entityType: 'certificate',
        entityId: cert_id,
      });
    }

    logAction(req.user.id, 'CREATE', 'certificates', String(insertedId), `Issued ${certType} certificate ${cert_id} (${verification_code}) to student ${studentId} for event ${eventId}`);
    res.status(201).json({ id: insertedId, cert_id, verification_code });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// Admin explicit verification check
router.post('/:id/verify', authenticateToken, requireAdmin, (req: any, res) => {
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 300) : 'Verified by administrator';
  try {
    const cert = db.prepare('SELECT * FROM certificates WHERE id = ?').get(req.params.id) as any;
    if (!cert) return res.status(404).json({ error: 'Certificate not found' });

    db.prepare(`
      INSERT INTO certificate_verifications (certificate_id, cert_id, verification_code, checked_by_user_id, action, status_snapshot, notes)
      VALUES (?, ?, ?, ?, 'verified', ?, ?)
    `).run(cert.id, cert.cert_id, cert.verification_code, req.user.id, cert.status || 'valid', notes);

    logAction(req.user.id, 'VERIFY', 'certificates', String(cert.id), `Verified certificate ${cert.cert_id} (status: ${cert.status || 'valid'})`);
    res.json({ success: true, status: cert.status || 'valid' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Admin revoke certificate with reason
router.post('/:id/revoke', authenticateToken, requireAdmin, (req: any, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3) {
    return res.status(400).json({ error: 'A revocation reason (at least 3 characters) is required' });
  }

  try {
    const cert = db.prepare('SELECT * FROM certificates WHERE id = ?').get(req.params.id) as any;
    if (!cert) return res.status(404).json({ error: 'Certificate not found' });
    if (cert.status === 'revoked') return res.status(409).json({ error: 'Certificate is already revoked' });

    db.transaction(() => {
      db.prepare(`
        UPDATE certificates
        SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP, revoked_by = ?, revoke_reason = ?
        WHERE id = ?
      `).run(req.user.id, reason, cert.id);

      db.prepare(`
        INSERT INTO certificate_verifications (certificate_id, cert_id, verification_code, checked_by_user_id, action, status_snapshot, notes)
        VALUES (?, ?, ?, ?, 'revoked', 'revoked', ?)
      `).run(cert.id, cert.cert_id, cert.verification_code, req.user.id, reason);
    })();

    const studentUserId = getStudentUserId(cert.student_id);
    if (studentUserId) {
      createNotification({
        userId: studentUserId,
        type: 'certificate_revoked',
        title: 'Certificate Revoked',
        message: `Certificate ${cert.cert_id} was revoked. Reason: ${reason}`,
        link: '/student/certificates',
        entityType: 'certificate',
        entityId: cert.cert_id,
      });
    }

    logAction(req.user.id, 'REVOKE', 'certificates', String(cert.id), `Revoked certificate ${cert.cert_id}: ${reason}`);
    res.json({ success: true, status: 'revoked', revoke_reason: reason });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Admin restore a revoked certificate
router.post('/:id/restore', authenticateToken, requireAdmin, (req: any, res) => {
  const reason = typeof req.body?.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : 'Restored by administrator';
  try {
    const cert = db.prepare('SELECT * FROM certificates WHERE id = ?').get(req.params.id) as any;
    if (!cert) return res.status(404).json({ error: 'Certificate not found' });
    if (cert.status !== 'revoked') return res.status(409).json({ error: 'Certificate is not revoked' });

    db.transaction(() => {
      db.prepare(`
        UPDATE certificates
        SET status = 'valid', revoked_at = NULL, revoked_by = NULL, revoke_reason = NULL
        WHERE id = ?
      `).run(cert.id);

      db.prepare(`
        INSERT INTO certificate_verifications (certificate_id, cert_id, verification_code, checked_by_user_id, action, status_snapshot, notes)
        VALUES (?, ?, ?, ?, 'restored', 'valid', ?)
      `).run(cert.id, cert.cert_id, cert.verification_code, req.user.id, reason);
    })();

    logAction(req.user.id, 'RESTORE', 'certificates', String(cert.id), `Restored certificate ${cert.cert_id}: ${reason}`);
    res.json({ success: true, status: 'valid' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Admin certificate verification history
router.get('/:id/history', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const cert = db.prepare('SELECT id, cert_id, verification_code, status FROM certificates WHERE id = ?').get(req.params.id) as any;
    if (!cert) return res.status(404).json({ error: 'Certificate not found' });

    const history = db.prepare(`
      SELECT cv.*, u.username as checked_by_username
      FROM certificate_verifications cv
      LEFT JOIN users u ON u.id = cv.checked_by_user_id
      WHERE cv.certificate_id = ?
      ORDER BY cv.created_at DESC, cv.id DESC
    `).all(cert.id);

    res.json({ certificate: cert, history });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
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
      ORDER BY c.issued_at DESC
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
      SELECT c.cert_id, c.verification_code, c.status, c.revoked_at, c.revoke_reason,
             s.name as student_name, s.chest_number, e.name as event_name, cat.name as category_name, c.cert_type, c.issued_at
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
