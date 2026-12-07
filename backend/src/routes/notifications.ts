import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { notifyUsers } from '../lib/notifications';
import { logAction } from '../middleware/audit';

const router = express.Router();

// GET /api/notifications — current user's notification history + unread count
router.get('/', authenticateToken, (req: any, res) => {
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 25));
  const offset = (page - 1) * limit;
  const unreadOnly = req.query.unread === 'true';
  const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';

  try {
    let where = 'WHERE user_id = ?';
    const params: any[] = [req.user.id];
    if (unreadOnly) where += ' AND is_read = 0';
    if (type) {
      where += ' AND type = ?';
      params.push(type);
    }

    const total = (db.prepare(`SELECT COUNT(*) as c FROM notifications ${where}`).get(...params) as any).c;
    const unreadCount = (db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user.id) as any).c;
    const data = db.prepare(`
      SELECT * FROM notifications
      ${where}
      ORDER BY created_at DESC, id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json({ data, total, unreadCount, page, limit });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// PUT /api/notifications/read-all
router.put('/read-all', authenticateToken, (req: any, res) => {
  try {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// PUT /api/notifications/:id/read
router.put('/:id/read', authenticateToken, (req: any, res) => {
  try {
    const info = db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    if (!info.changes) return res.status(404).json({ error: 'Notification not found' });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/notifications/announce — Admin / Superadmin broadcast announcements
router.post('/announce', authenticateToken, requireAdmin, (req: any, res) => {
  const { title, message, target_role, department_code, link } = req.body || {};
  if (typeof title !== 'string' || !title.trim() || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Title and message are required' });
  }
  if (title.trim().length > 150 || message.trim().length > 1000) {
    return res.status(400).json({ error: 'Announcement text exceeds length limits' });
  }

  try {
    let userIds: number[] = [];
    const roleFilter = typeof target_role === 'string' ? target_role.trim() : 'all';
    const deptFilter = typeof department_code === 'string' ? department_code.trim().toUpperCase() : '';

    if (deptFilter && (roleFilter === 'student' || roleFilter === 'all')) {
      const studentUsers = db.prepare(`
        SELECT u.id FROM users u
        JOIN students s ON s.user_id = u.id
        WHERE u.is_active = 1 AND s.department_code = ?
      `).all(deptFilter) as { id: number }[];
      userIds = studentUsers.map(u => u.id);
    } else if (roleFilter === 'tutor') {
      const tutorUsers = db.prepare(`
        SELECT u.id FROM users u
        JOIN tutors t ON t.user_id = u.id
        WHERE u.is_active = 1 ${deptFilter ? 'AND t.department_code = ?' : ''}
      `).all(...(deptFilter ? [deptFilter] : [])) as { id: number }[];
      userIds = tutorUsers.map(u => u.id);
    } else if (['student', 'judge', 'admin', 'superadmin'].includes(roleFilter)) {
      const rows = db.prepare(`
        SELECT u.id FROM users u
        WHERE u.is_active = 1 AND u.role = ?
        AND NOT EXISTS (SELECT 1 FROM tutors t WHERE t.user_id = u.id)
      `).all(roleFilter) as { id: number }[];
      userIds = rows.map(r => r.id);
    } else {
      const rows = db.prepare('SELECT id FROM users WHERE is_active = 1').all() as { id: number }[];
      userIds = rows.map(r => r.id);
    }

    notifyUsers(userIds, {
      type: 'announcement',
      title: title.trim(),
      message: message.trim(),
      link: typeof link === 'string' && link.trim() ? link.trim() : undefined,
      entityType: 'announcement',
      entityId: req.user.id,
    });

    logAction(req.user.id, 'ANNOUNCE', 'notifications', String(userIds.length), `Sent announcement: ${title.trim()}`);
    res.status(201).json({ success: true, recipients: userIds.length });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
