import express from 'express';
import { prisma, pool, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { notifyUsers, getStudentUserId } from '../lib/notifications';
import { invalidateCachePrefix } from '../lib/cache';
import { participants, assignedJudge, completeScores, rankScores } from '../lib/competition';

const router = express.Router();

function formatResultRow(r: any) {
  return {
    ...r,
    final_score: Number(r.final_score ?? 0),
    points_awarded: Number(r.points_awarded ?? 0),
    finalized: r.finalized ? 1 : 0,
  };
}

router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  const search = req.query.search as string;
  const eventId = req.query.event_id as string;
  const department = req.query.department as string;
  const semester = req.query.semester as string;
  const categoryId = req.query.category_id as string;
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(10000, Math.max(1, parseInt(req.query.limit as string, 10) || 50));
  const offset = (page - 1) * limit;

  try {
    const conditions: string[] = ['r.finalized = true'];
    const params: any[] = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(s.name ILIKE $${idx} OR s.prn ILIKE $${idx} OR e.name ILIKE $${idx} OR s.chest_number ILIKE $${idx})`);
    }
    if (eventId) {
      const evNum = Number(eventId);
      if (!Number.isInteger(evNum) || evNum <= 0) return res.status(400).json({ error: 'Invalid event_id' });
      params.push(evNum);
      conditions.push(`r.event_id = $${params.length}`);
    }
    if (department) {
      params.push(department);
      conditions.push(`s.department_code = $${params.length}`);
    }
    if (semester) {
      const semNum = Number(semester);
      if (!Number.isInteger(semNum) || semNum <= 0) return res.status(400).json({ error: 'Invalid semester' });
      params.push(semNum);
      conditions.push(`s.semester = $${params.length}`);
    }
    if (categoryId) {
      const catNum = Number(categoryId);
      if (!Number.isInteger(catNum) || catNum <= 0) return res.status(400).json({ error: 'Invalid category_id' });
      params.push(catNum);
      conditions.push(`e.category_id = $${params.length}`);
    }

    const baseQuery = `
      FROM results r
      JOIN students s ON r.student_id = s.id
      JOIN events e ON r.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE ${conditions.join(' AND ')}
    `;

    const [totalRes, rowsRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS c ${baseQuery}`, params),
      pool.query(
        `SELECT r.*, s.name AS student_name, s.prn, s.chest_number, s.department_code AS department, s.semester,
                e.name AS event_name, c.name AS category_name
         ${baseQuery}
         ORDER BY e.date DESC, r.position ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
    ]);

    res.json({
      data: rowsRes.rows.map(formatResultRow),
      total: Number(totalRes.rows[0]?.c || 0),
      page,
      limit,
    });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/event/:eventId', authenticateToken, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ error: 'Invalid event ID' });
  try {
    const event = await prisma.event.findUnique({ where: { id: eventId }, select: { results_finalized: true } });
    if (!event) return res.status(404).json({ error: 'Event not found' });

    if (req.user.role === 'judge' && !(await assignedJudge(req.user.id, eventId))) {
      return res.status(403).json({ error: 'Not assigned to this event' });
    }

    if (event.results_finalized) {
      const { rows } = await pool.query(
        `SELECT r.*, s.name AS student_name, s.chest_number
         FROM results r
         JOIN students s ON r.student_id = s.id
         WHERE r.event_id = $1
         ORDER BY r.position ASC`,
        [eventId]
      );
      res.json(rows.map(formatResultRow));
    } else {
      if (!['admin', 'superadmin', 'judge'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Results not finalized yet' });
      }

      const { rows: raw } = await pool.query(
        `SELECT s.student_id, st.name AS student_name, st.chest_number, AVG(s.score)::float8 AS avg_score
         FROM scores s
         JOIN students st ON s.student_id = st.id
         WHERE s.event_id = $1 AND s.submitted = true
         GROUP BY s.student_id, st.name, st.chest_number
         ORDER BY avg_score DESC`,
        [eventId]
      );
      res.json(raw);
    }
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/event/:eventId/finalize', authenticateToken, requireAdmin, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  if (!Number.isInteger(eventId) || eventId <= 0) {
    return res.status(400).json({ error: 'Invalid event ID' });
  }
  try {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event || !event.is_active) return res.status(404).json({ error: 'Event not found' });

    if (event.results_finalized) return res.status(409).json({ error: 'Results already finalized' });
    if (event.status === 'cancelled') return res.status(409).json({ error: 'Event cancelled' });
    if (!(await completeScores(event.id))) {
      return res.status(400).json({ error: 'Every assigned judge must submit valid scores for every eligible participant' });
    }

    const { rows: avgScores } = await pool.query(
      `SELECT student_id, AVG(score)::float8 AS avg_score
       FROM scores
       WHERE event_id = $1 AND submitted = true
         AND judge_id IN (SELECT judge_id FROM judge_assignments WHERE event_id = scores.event_id)
       GROUP BY student_id
       ORDER BY avg_score DESC`,
      [event.id]
    );
    if (avgScores.length === 0) return res.status(400).json({ error: 'No scores submitted' });

    const eligiblePeople = await participants(event.id);
    const eligibleSet = new Set(eligiblePeople.map((p) => p.student_id));
    const ranked = rankScores(avgScores.filter((s) => eligibleSet.has(s.student_id)));

    await prisma.$transaction(async (tx) => {
      const lockRes = await tx.event.updateMany({
        where: { id: event.id, results_finalized: false, is_active: true, status: { not: 'cancelled' } },
        data: { results_finalized: true, status: 'completed' },
      });
      if (lockRes.count === 0) {
        throw Object.assign(new Error('Results already finalized'), { statusCode: 409 });
      }

      await tx.result.deleteMany({ where: { event_id: event.id } });
      for (const s of ranked) {
        const position = s.position;
        let points = 0;
        if (position === 1) points = event.first_place_points;
        else if (position === 2) points = event.second_place_points;
        else if (position === 3) points = event.third_place_points;
        points += event.participation_points;

        await tx.result.upsert({
          where: { event_id_student_id: { event_id: event.id, student_id: s.student_id } },
          update: {
            final_score: s.avg_score,
            position,
            points_awarded: points,
            finalized: true,
            finalized_at: new Date(),
          },
          create: {
            event_id: event.id,
            student_id: s.student_id,
            final_score: s.avg_score,
            position,
            points_awarded: points,
            finalized: true,
            finalized_at: new Date(),
          },
        });
      }

      await logAction(req.user.id, 'UPDATE', 'events', String(event.id), `Finalized results for event ${event.id}`, tx);
    });

    invalidateCachePrefix('points:');

    const userIds = await Promise.all(eligiblePeople.map((p) => getStudentUserId(p.student_id)));
    const notifiedUserIds = userIds.filter((id): id is number => id !== null);
    await notifyUsers(notifiedUserIds, {
      type: 'results_announced',
      title: 'Event Results Announced',
      message: `Official results for ${event.name} have been finalized.`,
      link: '/student/results',
      entityType: 'event',
      entityId: event.id,
    });

    const finalResults = await prisma.result.findMany({
      where: { event_id: event.id },
      orderBy: { position: 'asc' },
    });
    res.json(finalResults.map(formatResultRow));
  } catch (e: any) {
    const code = e?.statusCode || (isRosterLockedError(e) ? 409 : 500);
    res.status(code).json({ error: e.message });
  }
});

router.get('/me', authenticateToken, requireStudent, async (req: any, res) => {
  try {
    const student = await prisma.student.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const { rows } = await pool.query(
      `SELECT r.*, e.name AS event_name, c.name AS category_name
       FROM results r
       JOIN events e ON r.event_id = e.id
       JOIN categories c ON e.category_id = c.id
       WHERE r.student_id = $1 AND r.finalized = true`,
      [student.id]
    );
    res.json(rows.map(formatResultRow));
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/student/:studentId', authenticateToken, async (req: any, res) => {
  const targetStudentId = Number(req.params.studentId);
  if (!Number.isInteger(targetStudentId) || targetStudentId <= 0) return res.status(400).json({ error: 'Invalid student ID' });
  try {
    if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'student') {
      const student = await prisma.student.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
      if (!student || student.id !== targetStudentId) return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'tutor') {
      const target = await prisma.student.findUnique({ where: { id: targetStudentId }, select: { department_code: true } });
      if (!target || !req.user.departmentCode || target.department_code !== req.user.departmentCode) {
        return res.status(403).json({ error: 'You can only access students in your assigned department' });
      }
    }

    const { rows } = await pool.query(
      `SELECT r.*, e.name AS event_name, c.name AS category_name
       FROM results r
       JOIN events e ON r.event_id = e.id
       JOIN categories c ON e.category_id = c.id
       WHERE r.student_id = $1 AND r.finalized = true`,
      [targetStudentId]
    );
    res.json(rows.map(formatResultRow));
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

export default router;
