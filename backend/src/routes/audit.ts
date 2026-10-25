import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireSuperAdmin } from '../middleware/auth';

const router = express.Router();

router.get('/', authenticateToken, requireSuperAdmin, (req, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const action = req.query.action as string;
  const entityType = req.query.entity_type as string;
  const offset = (page - 1) * limit;

  try {
    let whereClause = 'WHERE 1=1';
    const params: any[] = [];
    
    if (action) {
      whereClause += ' AND a.action = ?';
      params.push(action);
    }
    if (entityType) {
      whereClause += ' AND a.entity_type = ?';
      params.push(entityType);
    }

    const countRes = db.prepare(`SELECT COUNT(*) as count FROM audit_logs a ${whereClause}`).get(...params) as { count: number };
    const logs = db.prepare(`
      SELECT a.*, u.username
      FROM audit_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ${whereClause}
      ORDER BY a.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json({ logs, total: countRes.count, page, limit });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

