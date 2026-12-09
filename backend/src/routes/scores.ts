import express from 'express';
import { prisma, pool } from '../db/database';
import { authenticateToken, requireAdmin, requireJudge } from '../middleware/auth';
import { participants, assignedJudge, completeScores } from '../lib/competition';
import { logAction } from '../middleware/audit';

const router = express.Router();
router.use(authenticateToken);

router.get('/event/:eventId/judge', requireJudge, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ error: 'Invalid event ID' });
  try {
    const judge = await assignedJudge(req.user.id, eventId);
    if (!judge) return res.status(403).json({ error: 'Not assigned to this event' });

    const [people, scores] = await Promise.all([
      participants(eventId),
      prisma.score.findMany({
        where: { event_id: eventId, judge_id: judge.id },
        select: { student_id: true, score: true, remarks: true, submitted: true },
      }),
    ]);

    const scoreMap = new Map(scores.map((s) => [s.student_id, s]));
    res.json(
      people.map((p) => {
        const s = scoreMap.get(p.student_id);
        return s
          ? { ...p, score: s.score, remarks: s.remarks, submitted: s.submitted ? 1 : 0 }
          : { ...p };
      })
    );
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

async function save(req: any, res: any, rows: any) {
  const eventId = Number(req.params.eventId);
  if (!Number.isInteger(eventId) || eventId <= 0) {
    return res.status(400).json({ error: 'Invalid event ID' });
  }
  try {
    const judge = await assignedJudge(req.user.id, eventId);
    if (!judge) return res.status(403).json({ error: 'Not assigned to this event' });

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event || !event.is_active || event.results_finalized || event.status === 'cancelled') {
      return res.status(409).json({ error: 'Event is closed' });
    }

    const lockedScore = await prisma.score.findFirst({
      where: { event_id: eventId, judge_id: judge.id, submitted: true },
      select: { id: true },
    });
    if (lockedScore) return res.status(409).json({ error: 'Submitted scores are locked' });

    if (!Array.isArray(rows) || !rows.length || new Set(rows.map((r: any) => Number(r.student_id))).size !== rows.length) {
      return res.status(400).json({ error: 'Supply unique participant scores' });
    }

    const eligible = new Set((await participants(eventId)).map((p) => p.student_id));
    for (const row of rows) {
      const sid = Number(row.student_id);
      if (
        !Number.isInteger(sid) ||
        !eligible.has(sid) ||
        (row.score !== null && (typeof row.score !== 'number' || !Number.isFinite(row.score) || row.score < 0 || row.score > 100)) ||
        (row.remarks != null && (typeof row.remarks !== 'string' || row.remarks.length > 2000))
      ) {
        return res.status(400).json({ error: 'Invalid participant, score (0–100), or remarks' });
      }
    }

    await prisma.$transaction(async (tx) => {
      for (const row of rows) {
        await tx.score.upsert({
          where: {
            event_id_student_id_judge_id: {
              event_id: eventId,
              student_id: Number(row.student_id),
              judge_id: judge.id,
            },
          },
          update: { score: row.score, remarks: row.remarks || '' },
          create: {
            event_id: eventId,
            student_id: Number(row.student_id),
            judge_id: judge.id,
            score: row.score,
            remarks: row.remarks || '',
            submitted: false,
          },
        });
      }
    });

    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
}

router.put('/event/:eventId/judge', requireJudge, (req: any, res) => save(req, res, req.body?.scores));
router.put('/event/:eventId/student/:studentId', requireJudge, (req: any, res) =>
  save(req, res, [{ ...req.body, student_id: Number(req.params.studentId) }])
);

router.post('/event/:eventId/submit', requireJudge, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  try {
    const judge = await assignedJudge(req.user.id, eventId);
    if (!judge) return res.status(403).json({ error: 'Not assigned to this event' });

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.results_finalized || event.status === 'cancelled') {
      return res.status(409).json({ error: 'Event is closed' });
    }

    if (!(await completeScores(eventId, judge.id))) {
      return res.status(400).json({ error: 'Save a valid score for every eligible participant first' });
    }

    await prisma.score.updateMany({
      where: { event_id: eventId, judge_id: judge.id },
      data: { submitted: true, submitted_at: new Date() },
    });
    await logAction(req.user.id, 'SUBMIT', 'scores', String(eventId), 'Judge submitted scores');
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/event/:eventId/judge-status', requireAdmin, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ error: 'Invalid event ID' });
  try {
    const [people, judgesRes, submittedRes] = await Promise.all([
      participants(eventId),
      pool.query(
        `SELECT j.id, j.name
         FROM judges j
         JOIN judge_assignments a ON a.judge_id = j.id
         WHERE a.event_id = $1 AND j.is_active = true`,
        [eventId]
      ),
      pool.query(
        `SELECT judge_id, student_id
         FROM scores
         WHERE event_id = $1 AND submitted = true AND score BETWEEN 0 AND 100`,
        [eventId]
      ),
    ]);

    const submittedByJudge = new Map<number, Set<number>>();
    for (const row of submittedRes.rows) {
      if (!submittedByJudge.has(row.judge_id)) submittedByJudge.set(row.judge_id, new Set());
      submittedByJudge.get(row.judge_id)!.add(row.student_id);
    }

    const eligibleSet = new Set(people.map((p) => p.student_id));
    res.json(
      judgesRes.rows.map((j) => {
        const stuSet = submittedByJudge.get(j.id) || new Set<number>();
        let n = 0;
        for (const sid of eligibleSet) {
          if (stuSet.has(sid)) n++;
        }
        return {
          judge_name: j.name,
          submitted_count: n,
          total_participants: people.length,
          is_all_submitted: people.length > 0 && n === people.length,
        };
      })
    );
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/event/:eventId', async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ error: 'Invalid event ID' });
  if (!['admin', 'superadmin', 'judge'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    if (req.user.role === 'judge' && !(await assignedJudge(req.user.id, eventId))) {
      return res.status(403).json({ error: 'Not assigned' });
    }

    const [people, scoresRes] = await Promise.all([
      participants(eventId),
      pool.query(
        `SELECT s.student_id, s.judge_id, j.name AS judge_name, s.score,
                CASE WHEN s.submitted THEN 1 ELSE 0 END AS submitted
         FROM scores s
         JOIN judges j ON j.id = s.judge_id
         JOIN judge_assignments a ON a.judge_id = s.judge_id AND a.event_id = s.event_id
         WHERE s.event_id = $1`,
        [eventId]
      ),
    ]);

    const byStudent = new Map<number, any[]>();
    for (const row of scoresRes.rows) {
      if (!byStudent.has(row.student_id)) byStudent.set(row.student_id, []);
      byStudent.get(row.student_id)!.push({
        judge_id: row.judge_id,
        judge_name: row.judge_name,
        score: row.score,
        submitted: row.submitted,
      });
    }

    res.json(
      people.map((p) => {
        const scores = byStudent.get(p.student_id) || [];
        const submitted = scores.filter((s) => s.submitted && s.score !== null);
        return {
          ...p,
          judge_scores: scores,
          avg_score: submitted.length ? submitted.reduce((n, s) => n + Number(s.score), 0) / submitted.length : null,
        };
      })
    );
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
