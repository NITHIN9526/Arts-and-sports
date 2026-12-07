import express from 'express';
import path from 'path';
import { db, createDatabaseBackup } from '../db/database';
import { authenticateToken, requireAdmin, requireSuperAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, (req, res) => {
  try {
    const settings = db.prepare('SELECT key, value FROM system_settings').all();
    const result = (settings as any[]).reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {} as any);
    res.json(result);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/', authenticateToken, requireSuperAdmin, (req: any, res) => {
  try {
    const settings = req.body;
    const stmt = db.prepare('INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP');
    db.transaction(() => {
      for (const [key, value] of Object.entries(settings)) {
        stmt.run(key, String(value), req.user.id);
      }
    })();
    invalidateCachePrefix('teams:', 'points:');
    logAction(req.user.id, 'UPDATE', 'system_settings', 'ALL', 'Updated settings');
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/backup', authenticateToken, requireSuperAdmin, async (req: any, res) => {
  try {
    const backupPath = await createDatabaseBackup();
    const filename = path.basename(backupPath);
    logAction(req.user.id, 'BACKUP', 'database', filename, `Created database backup ${filename}`);
    res.status(201).json({ success: true, filename });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Database backup failed' });
  }
});

export default router;

