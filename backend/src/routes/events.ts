import express from 'express';
import { prisma, pool, formatDateOnly, isUniqueViolation, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

function parseOptionalDate(val: any): Date | null {
  if (!val || typeof val !== 'string' || !val.trim()) return null;
  const s = val.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function formatEventRow(e: any) {
  const out: any = {
    ...e,
    date: formatDateOnly(e.date),
    registration_deadline: formatDateOnly(e.registration_deadline),
    results_finalized: e.results_finalized ? 1 : 0,
    is_active: e.is_active ? 1 : 0,
    judge_count: e.judge_count !== undefined ? Number(e.judge_count) : undefined,
    participant_count: e.participant_count !== undefined ? Number(e.participant_count) : undefined,
  };
  if (out.allowed_semesters && typeof out.allowed_semesters === 'string') {
    try {
      out.allowed_semesters = JSON.parse(out.allowed_semesters);
    } catch {
      out.allowed_semesters = [];
    }
  }
  if (out.allowed_departments && typeof out.allowed_departments === 'string') {
    try {
      out.allowed_departments = JSON.parse(out.allowed_departments);
    } catch {
      out.allowed_departments = [];
    }
  }
  return out;
}

router.get('/', authenticateToken, async (req: any, res) => {
  const categoryId = req.query.category_id as string;
  const status = req.query.status as string;
  const search = req.query.search as string;
  const type = req.query.type as string;
  const department = req.query.department as string;
  const semester = req.query.semester as string;

  try {
    const conditions: string[] = ['e.is_active = true'];
    const params: any[] = [];

    if (categoryId) {
      const catNum = Number(categoryId);
      if (!isNaN(catNum)) {
        params.push(catNum);
        conditions.push(`e.category_id = $${params.length}`);
      }
    }
    if (status) {
      params.push(status);
      conditions.push(`e.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(e.name ILIKE $${idx} OR e.venue ILIKE $${idx})`);
    }
    if (type === 'individual') conditions.push('e.group_size <= 1');
    else if (type === 'group') conditions.push('e.group_size > 1');

    if (req.user.role === 'judge') {
      params.push(req.user.id);
      conditions.push(
        `e.id IN (SELECT event_id FROM judge_assignments ja JOIN judges j ON ja.judge_id = j.id WHERE j.user_id = $${params.length})`
      );
    }

    const { rows: events } = await pool.query(
      `SELECT e.*, c.name AS category_name, c.color AS category_color,
              COALESCE(ja_counts.cnt, 0)::int AS judge_count,
              COALESCE(er_counts.cnt, 0)::int AS participant_count
       FROM events e
       JOIN categories c ON e.category_id = c.id
       LEFT JOIN (
         SELECT event_id, COUNT(*)::int AS cnt
         FROM judge_assignments
         GROUP BY event_id
       ) ja_counts ON ja_counts.event_id = e.id
       LEFT JOIN (
         SELECT event_id, COUNT(*)::int AS cnt
         FROM event_registrations
         WHERE status IN ('registered','confirmed','pending_group')
           AND approval_status != 'rejected'
         GROUP BY event_id
       ) er_counts ON er_counts.event_id = e.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY e.id ASC`,
      params
    );

    let finalEvents = events.map(formatEventRow);

    if (department) {
      finalEvents = finalEvents.filter((e) => {
        if (!e.allowed_departments || e.allowed_departments.length === 0) return true;
        return e.allowed_departments.includes(department);
      });
    }

    if (semester) {
      const semNum = parseInt(semester, 10);
      finalEvents = finalEvents.filter((e) => {
        if (!e.allowed_semesters || e.allowed_semesters.length === 0) return true;
        return e.allowed_semesters.includes(semNum);
      });
    }

    if (req.user.role === 'student') {
      const student = await prisma.student.findUnique({
        where: { user_id: Number(req.user.id) },
        select: { id: true, gender: true },
      });
      if (student) {
        finalEvents = finalEvents.filter((e) => {
          const hasBoys = /\bboys\b/i.test(e.name);
          const hasGirls = /\bgirls\b/i.test(e.name);
          if (hasBoys && !hasGirls && student.gender !== 'male') return false;
          if (hasGirls && !hasBoys && student.gender !== 'female') return false;
          return true;
        });

        const regs = await prisma.eventRegistration.findMany({
          where: { student_id: student.id, NOT: { status: 'withdrawn' } },
          select: { event_id: true, status: true, approval_status: true },
        });
        const regMap = new Map(regs.map((r) => [r.event_id, { status: r.status, approval_status: r.approval_status }]));
        finalEvents.forEach((e) => {
          e.is_registered = regMap.has(e.id);
          e.registration_status = regMap.get(e.id)?.status || null;
          e.approval_status = regMap.get(e.id)?.approval_status || null;
        });
      }
    }

    if (req.query.page !== undefined || req.query.limit !== undefined) {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.max(1, Math.min(200, parseInt(String(req.query.limit || '20'), 10) || 20));
      const offset = (page - 1) * limit;
      return res.json({
        data: finalEvents.slice(offset, offset + limit),
        total: finalEvents.length,
        page,
        limit,
      });
    }

    res.json(finalEvents);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/:id', authenticateToken, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });

  try {
    const { rows } = await pool.query(
      `SELECT e.*, c.name AS category_name
       FROM events e
       JOIN categories c ON e.category_id = c.id
       WHERE e.id = $1`,
      [id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    const event = formatEventRow(rows[0]);

    let isAssignedJudge = false;
    if (req.user.role === 'judge') {
      const { rows: jaRows } = await pool.query(
        `SELECT 1 FROM judge_assignments ja
         JOIN judges j ON j.id = ja.judge_id
         WHERE ja.event_id = $1 AND j.user_id = $2`,
        [event.id, req.user.id]
      );
      isAssignedJudge = jaRows.length > 0;
    }

    const canViewRoster = ['admin', 'superadmin'].includes(req.user.role) || (req.user.role === 'judge' && isAssignedJudge);

    if (canViewRoster) {
      const [judgesRes, partsRes] = await Promise.all([
        pool.query(
          `SELECT j.id, j.name
           FROM judge_assignments ja
           JOIN judges j ON ja.judge_id = j.id
           WHERE ja.event_id = $1`,
          [event.id]
        ),
        pool.query(
          `SELECT s.id, s.name, s.chest_number, er.status AS registration_status, er.approval_status
           FROM event_registrations er
           JOIN students s ON er.student_id = s.id
           WHERE er.event_id = $1`,
          [event.id]
        ),
      ]);
      event.judges = judgesRes.rows;
      event.participants = partsRes.rows;
    } else {
      event.judges = [];
      event.participants = [];
    }

    if (event.results_finalized) {
      const { rows: resRows } = await pool.query(
        `SELECT s.name, s.chest_number, r.final_score, r.position, r.points_awarded
         FROM results r
         JOIN students s ON r.student_id = s.id
         WHERE r.event_id = $1
         ORDER BY r.position ASC`,
        [event.id]
      );
      event.results_summary = resRows;
    }

    res.json(event);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, async (req: any, res) => {
  const {
    name,
    category_id,
    date,
    time,
    venue,
    max_participants,
    group_size,
    allowed_semesters,
    allowed_departments,
    first_place_points,
    second_place_points,
    third_place_points,
    participation_points,
    academic_year,
    registration_deadline,
  } = req.body || {};
  if (!name || !category_id) return res.status(400).json({ error: 'Name and category are required' });

  try {
    const yearRow = await prisma.systemSetting.findUnique({ where: { key: 'academic_year' }, select: { value: true } });
    const created = await prisma.event.create({
      data: {
        name,
        category_id: Number(category_id),
        date: parseOptionalDate(date),
        time: time ?? null,
        venue: venue ?? null,
        max_participants: max_participants ?? 50,
        group_size: group_size ?? 1,
        allowed_semesters: allowed_semesters ? JSON.stringify(allowed_semesters) : null,
        allowed_departments: allowed_departments ? JSON.stringify(allowed_departments) : null,
        first_place_points: first_place_points ?? 5,
        second_place_points: second_place_points ?? 3,
        third_place_points: third_place_points ?? 1,
        participation_points: participation_points ?? 0,
        academic_year: academic_year || yearRow?.value || '2026-2027',
        registration_deadline: parseOptionalDate(registration_deadline),
        created_by: req.user.id,
      },
    });

    await logAction(req.user.id, 'CREATE', 'events', String(created.id), `Created event ${name}`);
    invalidateCachePrefix('points:');
    res.status(201).json({ id: created.id });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });

  try {
    const existingScore = await prisma.score.findFirst({ where: { event_id: id }, select: { id: true } });
    if (existingScore) return res.status(409).json({ error: 'Event rules are locked after scoring begins' });

    const existing = await prisma.event.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Not found' });

    const {
      name,
      category_id,
      date,
      time,
      venue,
      max_participants,
      group_size,
      allowed_semesters,
      allowed_departments,
      status,
      first_place_points,
      second_place_points,
      third_place_points,
      participation_points,
      academic_year,
      registration_deadline,
    } = req.body || {};

    await prisma.event.update({
      where: { id },
      data: {
        name,
        category_id: category_id !== undefined ? Number(category_id) : existing.category_id,
        date: date !== undefined ? parseOptionalDate(date) : existing.date,
        time: time !== undefined ? time : existing.time,
        venue: venue !== undefined ? venue : existing.venue,
        max_participants: max_participants ?? existing.max_participants,
        group_size: group_size ?? existing.group_size,
        allowed_semesters: allowed_semesters !== undefined ? (allowed_semesters ? JSON.stringify(allowed_semesters) : null) : existing.allowed_semesters,
        allowed_departments: allowed_departments !== undefined ? (allowed_departments ? JSON.stringify(allowed_departments) : null) : existing.allowed_departments,
        status: status ?? existing.status,
        first_place_points: first_place_points ?? existing.first_place_points,
        second_place_points: second_place_points ?? existing.second_place_points,
        third_place_points: third_place_points ?? existing.third_place_points,
        participation_points: participation_points ?? existing.participation_points,
        academic_year: academic_year ?? existing.academic_year,
        registration_deadline: registration_deadline !== undefined ? parseOptionalDate(registration_deadline) : existing.registration_deadline,
      },
    });

    invalidateCachePrefix('points:');
    await logAction(req.user.id, 'UPDATE', 'events', String(id), `Updated event ${id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Not found' });
  try {
    await prisma.event.update({ where: { id }, data: { is_active: false } });
    invalidateCachePrefix('points:');
    await logAction(req.user.id, 'DELETE', 'events', String(id), `Deactivated event ${id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/bulk-delete', authenticateToken, requireAdmin, async (req: any, res) => {
  const { eventIds } = req.body || {};
  if (!Array.isArray(eventIds) || eventIds.length === 0) {
    return res.status(400).json({ error: 'eventIds array is required' });
  }
  const ids = eventIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);

  try {
    await prisma.event.updateMany({ where: { id: { in: ids } }, data: { is_active: false } });
    await logAction(req.user.id, 'DELETE', 'events', 'multiple', `Bulk deactivated ${ids.length} events`);
    invalidateCachePrefix('points:');
    res.json({ success: true, count: ids.length });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/:id/judges', authenticateToken, requireAdmin, async (req: any, res) => {
  const eventId = Number(req.params.id);
  const judgeId = Number(req.body?.judgeId);
  if (!judgeId) return res.status(400).json({ error: 'judgeId required' });

  try {
    const count = await prisma.judgeAssignment.count({ where: { event_id: eventId } });
    if (count >= 5) return res.status(400).json({ error: 'Maximum 5 judges allowed' });

    await prisma.judgeAssignment.create({ data: { judge_id: judgeId, event_id: eventId } });
    await logAction(req.user.id, 'CREATE', 'judge_assignments', `${judgeId}-${eventId}`, `Assigned judge ${judgeId} to event ${eventId}`);
    res.status(201).json({ success: true });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(400).json({ error: 'Already assigned' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id/judges/:judgeId', authenticateToken, requireAdmin, async (req: any, res) => {
  const eventId = Number(req.params.id);
  const judgeId = Number(req.params.judgeId);
  try {
    await prisma.judgeAssignment.deleteMany({ where: { event_id: eventId, judge_id: judgeId } });
    await logAction(req.user.id, 'DELETE', 'judge_assignments', `${judgeId}-${eventId}`, `Removed judge ${judgeId} from event ${eventId}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

export default router;
