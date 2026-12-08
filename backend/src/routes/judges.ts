import express from 'express';
import bcrypt from 'bcryptjs';
import { prisma, pool, isUniqueViolation, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin, requireJudge } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  const search = req.query.search as string;
  const status = req.query.status as string;

  try {
    const conditions: string[] = ['1=1'];
    const params: any[] = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(j.name ILIKE $${idx} OR j.phone ILIKE $${idx} OR j.email ILIKE $${idx} OR u.username ILIKE $${idx})`);
    }
    if (status === 'active') conditions.push('u.is_active = true');
    if (status === 'inactive') conditions.push('u.is_active = false');

    const { rows: judges } = await pool.query(
      `SELECT j.id, j.user_id, j.name, j.email, j.phone, j.created_at, j.updated_at,
              u.username,
              CASE WHEN u.is_active THEN 1 ELSE 0 END AS is_active
       FROM judges j
       JOIN users u ON j.user_id = u.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY j.name ASC`,
      params
    );

    const { rows: assignments } = await pool.query(
      `SELECT ja.judge_id, e.id AS event_id, e.name AS event_name, c.name AS category_name
       FROM judge_assignments ja
       JOIN events e ON ja.event_id = e.id
       JOIN categories c ON e.category_id = c.id`
    );

    for (const judge of judges) {
      judge.assigned_events = assignments.filter((a) => a.judge_id === judge.id);
    }
    res.json(judges);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/my/events', authenticateToken, requireJudge, async (req: any, res) => {
  try {
    const judge = await prisma.judge.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
    if (!judge) return res.status(404).json({ error: 'Judge profile not found' });

    const { rows } = await pool.query(
      `SELECT e.*, c.name AS category_name,
              CASE WHEN e.results_finalized THEN 1 ELSE 0 END AS results_finalized,
              CASE WHEN e.is_active THEN 1 ELSE 0 END AS is_active,
              (SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_id = e.id AND er.approval_status = 'approved' AND er.status IN ('registered','confirmed')) AS participant_count
       FROM judge_assignments ja
       JOIN events e ON ja.event_id = e.id
       JOIN categories c ON e.category_id = c.id
       WHERE ja.judge_id = $1`,
      [judge.id]
    );
    res.json(rows);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/available-users', authenticateToken, requireAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, username, email, username AS name, role
       FROM users
       WHERE role NOT IN ('admin', 'superadmin', 'student')
         AND is_active = true
         AND id NOT IN (SELECT user_id FROM judges)`
    );
    res.json(rows);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/my/profile', authenticateToken, requireJudge, async (req: any, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT j.id, j.name, j.email, j.phone, u.username
       FROM judges j
       JOIN users u ON u.id = j.user_id
       WHERE j.user_id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Judge profile not found' });
    res.json(rows[0]);
  } catch {
    res.status(500).json({ error: 'Failed to load judge profile' });
  }
});

router.put('/my/profile', authenticateToken, requireJudge, async (req: any, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  if (!name || !email || !phone) return res.status(400).json({ error: 'Name, email and phone number are required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  if (!/^[+\d][\d\s().-]{5,19}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid phone number' });

  try {
    const judge = await prisma.judge.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
    if (!judge) return res.status(404).json({ error: 'Judge profile not found' });

    await prisma.$transaction(async (tx) => {
      await tx.judge.update({
        where: { id: judge.id },
        data: { name, email: email || null, phone: phone || null },
      });
      await tx.user.update({
        where: { id: Number(req.user.id) },
        data: { email: email || null },
      });
      await logAction(req.user.id, 'UPDATE', 'judge_profile', String(judge.id), 'Judge updated own profile', tx);
    });
    res.json({ success: true, profile: { name, email, phone } });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'That email address is already in use' });
    res.status(500).json({ error: 'Failed to update judge profile' });
  }
});

router.get('/:id', authenticateToken, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });
  try {
    const { rows } = await pool.query(
      `SELECT j.id, j.user_id, j.name, j.email, j.phone, j.created_at, j.updated_at,
              u.username,
              CASE WHEN u.is_active THEN 1 ELSE 0 END AS is_active
       FROM judges j
       JOIN users u ON j.user_id = u.id
       WHERE j.id = $1`,
      [id]
    );
    const judge = rows[0];
    if (!judge) return res.status(404).json({ error: 'Not found' });

    const { rows: assignedEvents } = await pool.query(
      `SELECT e.id, e.name, c.name AS category_name
       FROM judge_assignments ja
       JOIN events e ON ja.event_id = e.id
       JOIN categories c ON e.category_id = c.id
       WHERE ja.judge_id = $1`,
      [judge.id]
    );
    judge.assigned_events = assignedEvents;
    res.json(judge);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, async (req: any, res) => {
  const { name, email, phone, username, password, user_id } = req.body || {};
  if (!user_id && (!name || !username)) {
    return res.status(400).json({ error: 'Name and username are required for new users' });
  }

  try {
    await prisma.$transaction(async (tx) => {
      let finalUserId = user_id ? Number(user_id) : 0;

      if (user_id) {
        const user = await tx.user.findUnique({ where: { id: finalUserId }, select: { id: true, role: true } });
        if (!user) throw new Error('User not found');
        if (user.role !== 'judge') throw new Error('Only existing judge accounts can be linked');

        const existingJudge = await tx.judge.findUnique({ where: { user_id: finalUserId }, select: { id: true } });
        if (existingJudge) throw new Error('User is already a judge');
      } else {
        const pwd = password || 'Judge@123';
        const hash = bcrypt.hashSync(pwd, 10);
        const createdUser = await tx.user.create({
          data: {
            username: String(username).trim(),
            email: email || null,
            password_hash: hash,
            role: 'judge',
            must_change_password: true,
          },
        });
        finalUserId = createdUser.id;
      }

      if (!name) throw new Error('Judge name is required');
      await tx.judge.create({
        data: { user_id: finalUserId, name: String(name).trim(), email: email || null, phone: phone || null },
      });
      await logAction(req.user.id, 'CREATE', 'judges', String(finalUserId), `Created/Linked judge for user ${finalUserId}`, tx);
    });
    res.status(201).json({ success: true });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'Username or email already exists' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });
  const { name, email, phone, username } = req.body || {};

  try {
    const judge = await prisma.judge.findUnique({ where: { id }, select: { user_id: true } });
    if (!judge) return res.status(404).json({ error: 'Not found' });

    await prisma.$transaction(async (tx) => {
      await tx.judge.update({
        where: { id },
        data: { name, email: email ?? null, phone: phone ?? null },
      });
      if (username) {
        await tx.user.update({
          where: { id: judge.user_id },
          data: { username, email: email ?? null },
        });
      }
      await logAction(req.user.id, 'UPDATE', 'judges', String(id), `Updated judge ${id}`, tx);
    });
    res.json({ success: true });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'Username or email already exists' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });

  try {
    const judge = await prisma.judge.findUnique({ where: { id }, select: { user_id: true } });
    if (!judge) return res.status(404).json({ error: 'Not found' });

    await prisma.$transaction(async (tx) => {
      await tx.judge.update({ where: { id }, data: { is_active: false } });
      await tx.user.update({ where: { id: judge.user_id }, data: { is_active: false } });
      await tx.session.deleteMany({ where: { user_id: judge.user_id } });
      await logAction(req.user.id, 'DELETE', 'judges', String(id), `Deactivated judge ${id}`, tx);
    });
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/:id/assignments', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  const { eventIds } = req.body || {};
  if (!Array.isArray(eventIds)) return res.status(400).json({ error: 'eventIds must be an array' });
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Judge not found' });

  try {
    const judge = await prisma.judge.findUnique({ where: { id }, select: { id: true } });
    if (!judge) return res.status(404).json({ error: 'Judge not found' });

    await prisma.$transaction(async (tx) => {
      await tx.judgeAssignment.deleteMany({ where: { judge_id: id } });
      if (eventIds.length > 0) {
        await tx.judgeAssignment.createMany({
          data: eventIds.map((eventId: any) => ({ judge_id: id, event_id: Number(eventId) })),
        });
      }
      await logAction(req.user.id, 'UPDATE', 'judge_assignments', String(id), `Updated assignments for judge ${id}`, tx);
    });
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

export default router;
