import express from 'express';
import path from 'path';
import { prisma, createDatabaseBackup, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin, requireSuperAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, async (_req, res) => {
  try {
    const settings = await prisma.systemSetting.findMany({ select: { key: true, value: true } });
    const result = settings.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {} as Record<string, string | null>);
    res.json(result);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.put('/', authenticateToken, requireSuperAdmin, async (req: any, res) => {
  try {
    const settings = req.body || {};
    await prisma.$transaction(async (tx) => {
      for (const [key, value] of Object.entries(settings)) {
        if (value === undefined || value === null) continue;
        await tx.systemSetting.upsert({
          where: { key },
          update: { value: String(value), updated_by: req.user.id },
          create: { key, value: String(value), updated_by: req.user.id },
        });
      }
      await logAction(req.user.id, 'UPDATE', 'system_settings', 'ALL', 'Updated settings', tx);
    });
    invalidateCachePrefix('teams:', 'points:');
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/backup', authenticateToken, requireSuperAdmin, async (req: any, res) => {
  try {
    const backupPath = await createDatabaseBackup();
    const filename = path.basename(backupPath);
    await logAction(req.user.id, 'BACKUP', 'database', filename, `Created PostgreSQL backup ${filename}`);
    res.status(201).json({ success: true, filename });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Database backup failed' });
  }
});

export default router;
