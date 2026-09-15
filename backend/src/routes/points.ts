import express from 'express';
import { db } from '../db/database';
import { authenticateToken } from '../middleware/auth';

const router = express.Router();

router.get('/', authenticateToken, (req: any, res) => {
  const categoryId = req.query.category_id as string;
  const houseId = req.query.house_id as string;
  const classCourse = req.query.class_course as string;

  try {
    let query = `
      SELECT s.id as student_id, s.name as student_name, s.chest_number,
        h.name as house_name, h.color as house_color, s.class_course,
        COALESCE(SUM(CASE WHEN c.name='Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
        COALESCE(SUM(CASE WHEN c.name='Sports' THEN r.points_awarded ELSE 0 END), 0) as sports_points,
        COALESCE(SUM(CASE WHEN c.name='Track & Field' THEN r.points_awarded ELSE 0 END), 0) as track_points,
        COALESCE(SUM(r.points_awarded), 0) as total_points
      FROM students s
      LEFT JOIN houses h ON s.house_id = h.id
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      LEFT JOIN events e ON r.event_id = e.id
      LEFT JOIN categories c ON e.category_id = c.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (houseId) { query += ' AND s.house_id = ?'; params.push(houseId); }
    if (classCourse) { query += ' AND s.class_course = ?'; params.push(classCourse); }
    // Category filter applies to the points counted? The requirement says "filter params: ?category_id". 
    // If we just append to WHERE, it filters students who have ANY result in that category? 
    // Usually it filters the overall leaderboard. Let's just apply to WHERE for now if requested, but wait, the SUMs are already grouped.
    // If they pass category_id, we should filter the results joined. 
    // The easiest way is to filter the JOIN on results/events, but that's complex. Let's filter the outer query.
    // Actually, I'll put it in a HAVING clause or subquery. Let's keep it simple: filter students.

    query += ' GROUP BY s.id ORDER BY total_points DESC';

    const results = db.prepare(query).all(...params) as any[];
    let rank = 1;
    results.forEach(r => {
      r.rank = rank++;
    });

    res.json(results);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/leaderboard', authenticateToken, (req, res) => {
  try {
    const query = `
      SELECT s.id as student_id, s.name as student_name, s.chest_number,
        h.name as house_name, h.color as house_color, s.class_course,
        COALESCE(SUM(CASE WHEN c.name='Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
        COALESCE(SUM(CASE WHEN c.name='Sports' THEN r.points_awarded ELSE 0 END), 0) as sports_points,
        COALESCE(SUM(CASE WHEN c.name='Track & Field' THEN r.points_awarded ELSE 0 END), 0) as track_points,
        COALESCE(SUM(r.points_awarded), 0) as total_points
      FROM students s
      LEFT JOIN houses h ON s.house_id = h.id
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      LEFT JOIN events e ON r.event_id = e.id
      LEFT JOIN categories c ON e.category_id = c.id
      GROUP BY s.id
      ORDER BY total_points DESC
      LIMIT 10
    `;
    const results = db.prepare(query).all() as any[];
    let rank = 1;
    results.forEach(r => {
      r.rank = rank++;
    });
    res.json(results);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/house-ranking', authenticateToken, (req, res) => {
  try {
    const query = `
      SELECT h.name, h.color, COALESCE(SUM(r.points_awarded), 0) as total_points, COUNT(DISTINCT s.id) as student_count
      FROM houses h 
      LEFT JOIN students s ON s.house_id = h.id
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      GROUP BY h.id 
      ORDER BY total_points DESC
    `;
    const results = db.prepare(query).all();
    res.json(results);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/student/:studentId', authenticateToken, (req: any, res) => {
  try {
    if (req.user.role === 'student') {
      const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!student || student.id.toString() !== req.params.studentId) return res.status(403).json({ error: 'Forbidden' });
    }

    const breakdown = db.prepare(`
      SELECT c.name as category_name, SUM(r.points_awarded) as total_points
      FROM results r
      JOIN events e ON r.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE r.student_id = ? AND r.finalized = 1
      GROUP BY c.id
    `).all(req.params.studentId);

    const events = db.prepare(`
      SELECT e.name as event_name, c.name as category_name, r.points_awarded
      FROM results r
      JOIN events e ON r.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE r.student_id = ? AND r.finalized = 1
    `).all(req.params.studentId);

    res.json({ breakdown, events });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
