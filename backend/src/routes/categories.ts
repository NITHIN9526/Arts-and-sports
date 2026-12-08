import express from 'express';
import { prisma, isRosterLockedError, isUniqueViolation } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { getCached, setCached, invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

router.get('/', authenticateToken, async (_req, res) => {
  try {
    const cacheKey = 'categories:active';
    const cached = getCached<any[]>(cacheKey);
    if (cached) {
      res.set('Cache-Control', 'private, max-age=30');
      return res.json(cached);
    }
    const rows = await prisma.category.findMany({
      where: { is_active: true },
      orderBy: { id: 'asc' },
    });
    const categories = rows.map((c) => ({ ...c, is_active: c.is_active ? 1 : 0 }));
    setCached(cacheKey, categories, 60_000);
    res.set('Cache-Control', 'private, max-age=30');
    res.json(categories);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, async (req: any, res) => {
  const { name, description, color, icon } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const created = await prisma.category.create({
      data: {
        name,
        description: description ?? null,
        color: color || '#8B5CF6',
        icon: icon || 'star',
      },
    });
    invalidateCachePrefix('categories:', 'points:');
    await logAction(req.user.id, 'CREATE', 'categories', String(created.id), `Created category ${name}`);
    res.status(201).json({ id: created.id });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'Category already exists' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });
  const { name, description, color, icon } = req.body || {};

  try {
    const existing = await prisma.category.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return res.status(404).json({ error: 'Not found' });

    await prisma.category.update({
      where: { id },
      data: { name, description: description ?? null, color, icon },
    });
    invalidateCachePrefix('categories:', 'points:');
    await logAction(req.user.id, 'UPDATE', 'categories', String(id), `Updated category ${id}`);
    res.json({ success: true });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'Category name already exists' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });
  try {
    const existing = await prisma.category.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return res.status(404).json({ error: 'Not found' });

    await prisma.category.update({ where: { id }, data: { is_active: false } });
    invalidateCachePrefix('categories:', 'points:');
    await logAction(req.user.id, 'DELETE', 'categories', String(id), `Deactivated category ${id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

export default router;
