import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { notifyUsers, getStudentUserId } from '../lib/notifications';
import { invalidateCachePrefix } from '../lib/cache';

import { participants, assignedJudge, completeScores, rankScores } from '../lib/competition';
const router = express.Router();

router.get('/', authenticateToken, requireAdmin, (req, res) => {
  const search = req.query.search as string;
  const eventId = req.query.event_id as string;
  const department = req.query.department as string;
  const semester = req.query.semester as string;
  const categoryId = req.query.category_id as string;
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = (page - 1) * limit;

  try {
    let where = 'WHERE r.finalized = 1';
    const params: any[] = [];

    if (search) {
      where += ` AND (s.name LIKE ? OR s.prn LIKE ? OR e.name LIKE ? OR s.chest_number LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (eventId) { where += ` AND r.event_id = ?`; params.push(eventId); }
    if (department) { where += ` AND s.department_code = ?`; params.push(department); }
    if (semester) { where += ` AND s.semester = ?`; params.push(semester); }
    if (categoryId) { where += ` AND e.category_id = ?`; params.push(categoryId); }

    const baseQuery = `
      FROM results r
      JOIN students s ON r.student_id = s.id
      JOIN events e ON r.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      ${where}
    `;

    const total = (db.prepare(`SELECT COUNT(*) as c ${baseQuery}`).get(...params) as any).c;
    const results = db.prepare(`
      SELECT r.*, s.name as student_name, s.prn, s.chest_number, s.department_code as department, s.semester,
             e.name as event_name, c.name as category_name
      ${baseQuery}
      ORDER BY e.date DESC, r.position ASC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json({ data: results, total, page, limit });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/event/:eventId', authenticateToken, (req: any, res) => {
  try {
    const event = db.prepare('SELECT results_finalized FROM events WHERE id = ?').get(req.params.eventId) as { results_finalized: number };
    if (!event) return res.status(404).json({ error: 'Event not found' });

    if (event.results_finalized) {
      const results = db.prepare(`
        SELECT r.*, s.name as student_name, s.chest_number
        FROM results r
        JOIN students s ON r.student_id = s.id
        WHERE r.event_id = ?
        ORDER BY r.position ASC
      `).all(req.params.eventId);
      res.json(results);
    } else {
      if (req.user.role !== 'admin' && req.user.role !== 'superadmin' && req.user.role !== 'judge') {
        return res.status(403).json({ error: 'Results not finalized yet' });
      }
      
      if (req.user.role === 'judge' && !assignedJudge(req.user.id, req.params.eventId)) return res.status(403).json({ error: 'Not assigned to this event' });
      const raw = db.prepare(`
        SELECT s.student_id, st.name as student_name, st.chest_number, AVG(s.score) as avg_score
        FROM scores s
        JOIN students st ON s.student_id = st.id
        WHERE s.event_id = ? AND s.submitted = 1
        GROUP BY s.student_id
        ORDER BY avg_score DESC
      `).all(req.params.eventId);
      res.json(raw);
    }
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/event/:eventId/finalize', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.eventId) as any;
    if (!event) return res.status(404).json({ error: 'Event not found' });

    if (event.results_finalized) return res.status(409).json({ error: 'Results already finalized' });
    if (event.status === 'cancelled') return res.status(409).json({ error: 'Event cancelled' });
    if (!completeScores(event.id)) return res.status(400).json({ error: 'Every assigned judge must submit valid scores for every eligible participant' });
    const avgScores = db.prepare(`
      SELECT student_id, AVG(score) as avg_score
      FROM scores
      WHERE event_id = ? AND submitted = 1 AND judge_id IN (SELECT judge_id FROM judge_assignments WHERE event_id = scores.event_id)
      GROUP BY student_id
      ORDER BY avg_score DESC
    `).all(req.params.eventId) as any[];

    if (avgScores.length === 0) return res.status(400).json({ error: 'No scores submitted' });

    db.transaction(() => {
      const eligible = new Set(participants(event.id).map(p => p.student_id));
      db.prepare('DELETE FROM results WHERE event_id = ?').run(event.id);
      for (const s of rankScores(avgScores.filter(s => eligible.has(s.student_id)))) {
        const position = s.position;
        let points = 0;
        if (position === 1) points = event.first_place_points;
        else if (position === 2) points = event.second_place_points;
        else if (position === 3) points = event.third_place_points;
        points += event.participation_points;

        db.prepare(`
          INSERT INTO results (event_id, student_id, final_score, position, points_awarded, finalized, finalized_at)
          VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
          ON CONFLICT(event_id, student_id) DO UPDATE SET 
            final_score = excluded.final_score, position = excluded.position, points_awarded = excluded.points_awarded,
            finalized = 1, finalized_at = CURRENT_TIMESTAMP
        `).run(event.id, s.student_id, s.avg_score, position, points);

      }

      db.prepare("UPDATE events SET results_finalized = 1, status = 'completed' WHERE id = ?").run(event.id);
      logAction(req.user.id, 'UPDATE', 'events', event.id.toString(), `Finalized results for event ${event.id}`);
    })();
    invalidateCachePrefix('points:');

    const notifiedUserIds = participants(event.id)
      .map(p => getStudentUserId(p.student_id))
      .filter((id): id is number => id !== null);
    notifyUsers(notifiedUserIds, {
      type: 'results_announced',
      title: 'Event Results Announced',
      message: `Official results for ${event.name} have been finalized.`,
      link: '/student/results',
      entityType: 'event',
      entityId: event.id,
    });

    const results = db.prepare('SELECT * FROM results WHERE event_id = ? ORDER BY position ASC').all(event.id);
    res.json(results);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/me', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const results = db.prepare(`
      SELECT r.*, e.name as event_name, c.name as category_name
      FROM results r
      JOIN events e ON r.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE r.student_id = ? AND r.finalized = 1
    `).all(student.id);
    res.json(results);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/student/:studentId', authenticateToken, (req: any, res) => {
  try {
    if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    if (req.user.role === 'student') {
      const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!student || student.id.toString() !== req.params.studentId) return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'tutor') {
      const target = db.prepare('SELECT department_code FROM students WHERE id = ?').get(req.params.studentId) as any;
      if (!target || !req.user.departmentCode || target.department_code !== req.user.departmentCode) return res.status(403).json({ error: 'You can only access students in your assigned department' });
    }

    const results = db.prepare(`
      SELECT r.*, e.name as event_name, c.name as category_name
      FROM results r
      JOIN events e ON r.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE r.student_id = ? AND r.finalized = 1
    `).all(req.params.studentId);
    res.json(results);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

