import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';

const router = express.Router();

// Read-only audit trail for admins and superadmins; intentionally exposes no edit/delete endpoints.
router.get('/', authenticateToken, requireAdmin, (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 25));
  const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
  const entityType = typeof req.query.entity_type === 'string' ? req.query.entity_type.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const dateFrom = typeof req.query.date_from === 'string' ? req.query.date_from.trim() : '';
  const dateTo = typeof req.query.date_to === 'string' ? req.query.date_to.trim() : '';
  const offset = (page - 1) * limit;

  try {
    let whereClause = 'WHERE 1=1';
    const params: any[] = [];

    if (action) {
      whereClause += ' AND UPPER(a.action) = UPPER(?)';
      params.push(action);
    }
    if (entityType) {
      whereClause += ' AND a.entity_type = ?';
      params.push(entityType);
    }
    if (dateFrom) {
      whereClause += ' AND DATE(a.created_at) >= DATE(?)';
      params.push(dateFrom);
    }
    if (dateTo) {
      whereClause += ' AND DATE(a.created_at) <= DATE(?)';
      params.push(dateTo);
    }
    if (search) {
      whereClause += ' AND (a.details LIKE ? OR a.action LIKE ? OR a.entity_type LIKE ? OR a.entity_id LIKE ? OR u.username LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const base = `
      FROM audit_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ${whereClause}
    `;

    const countRes = db.prepare(`SELECT COUNT(*) as count ${base}`).get(...params) as { count: number };
    const logs = db.prepare(`
      SELECT a.id, a.user_id, a.action, a.entity_type, a.entity_id, a.details, a.created_at, u.username
      ${base}
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    const actions = (db.prepare('SELECT DISTINCT UPPER(action) as action FROM audit_logs ORDER BY action ASC').all() as { action: string }[]).map(r => r.action);
    const entityTypes = (db.prepare('SELECT DISTINCT entity_type FROM audit_logs WHERE entity_type IS NOT NULL ORDER BY entity_type ASC').all() as { entity_type: string }[]).map(r => r.entity_type);

    res.json({ logs, total: countRes.count, page, limit, actions, entityTypes });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;
