import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  try {
    const houses = db.prepare('SELECT * FROM houses').all();
    res.json(houses);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, color } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const result = db.prepare('INSERT INTO houses (name, color) VALUES (?, ?)').run(name, color || '#3B82F6');
    logAction(req.user.id, 'CREATE', 'houses', result.lastInsertRowid.toString(), `Created house ${name}`);
    res.status(201).json({ id: result.lastInsertRowid, name, color: color || '#3B82F6' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, color } = req.body;
  try {
    const info = db.prepare('UPDATE houses SET name = ?, color = ? WHERE id = ?').run(name, color, req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'House not found' });
    logAction(req.user.id, 'UPDATE', 'houses', req.params.id, `Updated house ${name}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
