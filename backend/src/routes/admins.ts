import express from 'express';
import bcrypt from 'bcryptjs';
import { prisma, pool, isUniqueViolation, isRosterLockedError } from '../db/database';
import { authenticateToken, requireSuperAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

router.get('/', authenticateToken, requireSuperAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.*, u.username, CASE WHEN u.is_active THEN 1 ELSE 0 END AS is_active
       FROM admins a
       JOIN users u ON a.user_id = u.id
       WHERE u.role = 'admin' AND NOT EXISTS (SELECT 1 FROM tutors t WHERE t.user_id = u.id)`
    );
    res.json(rows);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireSuperAdmin, async (req: any, res: any) => {
  const { name, email, phone, username, password } = req.body || {};
  if (!name || !username) return res.status(400).json({ error: 'Name and username are required' });

  try {
    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM users u
       WHERE u.role = 'admin' AND u.is_active = true
         AND NOT EXISTS (SELECT 1 FROM tutors t WHERE t.user_id = u.id)`
    );
    if (Number(countRows[0]?.count || 0) >= 2) {
      return res.status(400).json({ error: 'Maximum limit of 2 active admins reached' });
    }

    const pwd = password || 'Admin@123';
    const hash = await bcrypt.hash(pwd, 10);

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: String(username).trim(),
          email: email || null,
          password_hash: hash,
          role: 'admin',
          must_change_password: true,
        },
      });
      await tx.admin.create({
        data: {
          user_id: user.id,
          name: String(name).trim(),
          email: email || null,
          phone: phone || null,
        },
      });
      await logAction(req.user.id, 'CREATE', 'admins', user.id.toString(), `Created admin ${username}`, tx);
    });

    res.status(201).json({ success: true });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'Username or email already exists' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });
  try {
    const { rows } = await pool.query(
      `SELECT a.*, u.username, CASE WHEN u.is_active THEN 1 ELSE 0 END AS is_active
       FROM admins a
       JOIN users u ON a.user_id = u.id
       WHERE a.id = $1`,
      [id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireSuperAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });
  const { name, email, phone, username } = req.body || {};

  try {
    const admin = await prisma.admin.findUnique({ where: { id }, select: { user_id: true } });
    if (!admin) return res.status(404).json({ error: 'Not found' });

    await prisma.$transaction(async (tx) => {
      await tx.admin.update({
        where: { id },
        data: { name, email: email ?? null, phone: phone ?? null },
      });
      if (username) {
        await tx.user.update({
          where: { id: admin.user_id },
          data: { username, email: email ?? null },
        });
      }
      await logAction(req.user.id, 'UPDATE', 'admins', String(id), `Updated admin ${id}`, tx);
    });
    res.json({ success: true });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'Username or email already exists' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireSuperAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });

  try {
    const admin = await prisma.admin.findUnique({ where: { id }, select: { user_id: true } });
    if (!admin) return res.status(404).json({ error: 'Not found' });

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: admin.user_id }, data: { is_active: false } });
      await tx.session.deleteMany({ where: { user_id: admin.user_id } });
      await logAction(req.user.id, 'DELETE', 'admins', String(id), `Deactivated admin ${id}`, tx);
    });
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

export default router;
