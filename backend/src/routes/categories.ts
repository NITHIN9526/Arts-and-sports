import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { getCached, setCached, invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  try {
    const cacheKey = 'categories:active';
    const cached = getCached<any[]>(cacheKey);
    if (cached) {
      res.set('Cache-Control', 'private, max-age=30');
      return res.json(cached);
    }
    const categories = db.prepare('SELECT * FROM categories WHERE is_active = 1').all() as any[];
    setCached(cacheKey, categories, 60_000);
    res.set('Cache-Control', 'private, max-age=30');
    res.json(categories);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, description, color, icon } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const result = db.prepare('INSERT INTO categories (name, description, color, icon) VALUES (?, ?, ?, ?)').run(name, description, color, icon);
    invalidateCachePrefix('categories:', 'points:');
    logAction(req.user.id, 'CREATE', 'categories', result.lastInsertRowid.toString(), `Created category ${name}`);
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, description, color, icon } = req.body;
  try {
    const info = db.prepare('UPDATE categories SET name = ?, description = ?, color = ?, icon = ? WHERE id = ?').run(name, description, color, icon, req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
    invalidateCachePrefix('categories:', 'points:');
    logAction(req.user.id, 'UPDATE', 'categories', req.params.id, `Updated category ${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const info = db.prepare('UPDATE categories SET is_active = 0 WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
    invalidateCachePrefix('categories:', 'points:');
    logAction(req.user.id, 'DELETE', 'categories', req.params.id, `Deactivated category ${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

