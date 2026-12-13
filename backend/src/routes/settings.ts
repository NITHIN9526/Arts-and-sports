import { reportInternalError, reportRouteError } from '../lib/logger';
import express from 'express';
import path from 'path';
import { prisma, createDatabaseBackup, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin, requireSuperAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

const EDITABLE_SETTING_KEYS = new Set([
  'institution_name',
  'academic_year',
  'default_team_max_members',
  'allow_team_leave',
  'allow_student_self_register',
  'supported_sports',
]);

router.get('/', authenticateToken, requireAdmin, async (_req, res) => {
  try {
    const settings = await prisma.systemSetting.findMany({
      where: { key: { notIn: ['legacy_student_default_pw_invalidated', 'legacy_pending_registrations_promoted'] } },
      select: { key: true, value: true },
    });
    const result = settings.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {} as Record<string, string | null>);
    res.json(result);
  } catch (e: any) {
    reportRouteError(res, e, 'settings_request_failed');
  }
});

router.put('/', authenticateToken, requireSuperAdmin, async (req: any, res) => {
  try {
    const settings = req.body && typeof req.body === 'object' ? req.body : {};
    const updates: Array<[string, string]> = [];

    for (const [key, value] of Object.entries(settings)) {
      if (value === undefined || value === null) continue;
      if (!EDITABLE_SETTING_KEYS.has(key)) {
        return res.status(400).json({ error: `Setting key "${key}" cannot be modified via this endpoint` });
      }
      const strVal = String(value).trim();
      if (key === 'default_team_max_members') {
        const parsed = Number(strVal);
        if (!Number.isInteger(parsed) || parsed < 2 || parsed > 50) {
          return res.status(400).json({ error: 'default_team_max_members must be an integer between 2 and 50' });
        }
      } else if (key === 'allow_team_leave' || key === 'allow_student_self_register') {
        if (strVal !== 'true' && strVal !== 'false') {
          return res.status(400).json({ error: `${key} must be "true" or "false"` });
        }
      }
      updates.push([key, strVal]);
    }

    await prisma.$transaction(async (tx) => {
      for (const [key, value] of updates) {
        await tx.systemSetting.upsert({
          where: { key },
          update: { value, updated_by: req.user.id },
          create: { key, value, updated_by: req.user.id },
        });
      }
      await logAction(req.user.id, 'UPDATE', 'system_settings', 'ALL', 'Updated settings', tx);
    });
    invalidateCachePrefix('teams:', 'points:');
    res.json({ success: true });
  } catch (e: any) {
    reportRouteError(res, e, 'settings_request_failed');
  }
});

router.post('/backup', authenticateToken, requireSuperAdmin, async (req: any, res) => {
  try {
    const backupPath = await createDatabaseBackup();
    const filename = path.basename(backupPath);
    await logAction(req.user.id, 'BACKUP', 'database', filename, `Created PostgreSQL backup ${filename}`);
    res.status(201).json({ success: true, filename });
  } catch (e: any) {
    reportInternalError(res, e, 'database_backup_failed');
  }
});

export default router;
