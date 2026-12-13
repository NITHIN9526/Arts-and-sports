import { reportRouteError } from '../lib/logger';
import express from 'express';
import { pool, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';

const router = express.Router();

// Read-only audit trail for admins and superadmins; intentionally exposes no edit/delete endpoints.
router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  const page = Math.min(1_000_000, Math.max(1, parseInt(req.query.page as string, 10) || 1));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 25));
  const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
  const entityType = typeof req.query.entity_type === 'string' ? req.query.entity_type.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const dateFrom = typeof req.query.date_from === 'string' ? req.query.date_from.trim() : '';
  const dateTo = typeof req.query.date_to === 'string' ? req.query.date_to.trim() : '';
  const offset = (page - 1) * limit;

  try {
    const conditions: string[] = ['1=1'];
    const params: any[] = [];

    if (action) {
      params.push(action);
      conditions.push(`UPPER(a.action) = UPPER($${params.length})`);
    }
    if (entityType) {
      params.push(entityType);
      conditions.push(`a.entity_type = $${params.length}`);
    }
    if (dateFrom) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
        return res.status(400).json({ error: 'Invalid date_from format (expected YYYY-MM-DD)' });
      }
      params.push(dateFrom);
      conditions.push(`a.created_at::date >= $${params.length}::date`);
    }
    if (dateTo) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
        return res.status(400).json({ error: 'Invalid date_to format (expected YYYY-MM-DD)' });
      }
      params.push(dateTo);
      conditions.push(`a.created_at::date <= $${params.length}::date`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(a.details ILIKE $${idx} OR a.action ILIKE $${idx} OR a.entity_type ILIKE $${idx} OR a.entity_id ILIKE $${idx} OR u.username ILIKE $${idx})`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const base = `FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id ${whereClause}`;

    const [countRes, logsRes, actionsRes, entityTypesRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS count ${base}`, params),
      pool.query(
        `SELECT a.id, a.user_id, a.action, a.entity_type, a.entity_id, a.details, a.created_at, u.username
         ${base}
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      pool.query('SELECT DISTINCT UPPER(action) AS action FROM audit_logs ORDER BY action ASC'),
      pool.query('SELECT DISTINCT entity_type FROM audit_logs WHERE entity_type IS NOT NULL ORDER BY entity_type ASC'),
    ]);

    res.json({
      logs: logsRes.rows,
      total: Number(countRes.rows[0]?.count || 0),
      page,
      limit,
      actions: actionsRes.rows.map((r) => r.action),
      entityTypes: entityTypesRes.rows.map((r) => r.entity_type),
    });
  } catch (e: any) {
    reportRouteError(res, e, 'audit_request_failed');
  }
});

export default router;
