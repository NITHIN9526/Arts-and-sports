import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';

const router = express.Router();

router.get('/students', authenticateToken, requireAdmin, (req, res) => {
  try {
    const query = `
      SELECT s.id, s.student_id, s.name, s.chest_number, s.class_course, h.name as house_name,
        COALESCE(SUM(r.points_awarded), 0) as total_points,
        (SELECT COUNT(*) FROM event_registrations WHERE student_id = s.id) as event_count
      FROM students s
      LEFT JOIN houses h ON s.house_id = h.id
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      GROUP BY s.id
      ORDER BY total_points DESC
    `;
    const results = db.prepare(query).all() as any[];
    let rank = 1;
    results.forEach(r => r.rank = rank++);
    res.json(results);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/events', authenticateToken, requireAdmin, (req, res) => {
  try {
    const events = db.prepare(`
      SELECT e.*, c.name as category_name,
        (SELECT COUNT(*) FROM judge_assignments ja WHERE ja.event_id = e.id) as judge_count,
        (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id) as participant_count
      FROM events e
      JOIN categories c ON e.category_id = c.id
    `).all();
    res.json(events);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/results', authenticateToken, requireAdmin, (req, res) => {
  try {
    const results = db.prepare(`
      SELECT r.*, e.name as event_name, s.name as student_name, s.chest_number
      FROM results r
      JOIN events e ON r.event_id = e.id
      JOIN students s ON r.student_id = s.id
      WHERE r.finalized = 1
      ORDER BY e.name ASC, r.position ASC
    `).all();
    res.json(results);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/points', authenticateToken, requireAdmin, (req, res) => {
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
    `;
    const results = db.prepare(query).all() as any[];
    let rank = 1;
    results.forEach(r => r.rank = rank++);
    res.json(results);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/certificates', authenticateToken, requireAdmin, (req, res) => {
  try {
    const certificates = db.prepare(`
      SELECT c.*, s.name as student_name, s.chest_number, e.name as event_name
      FROM certificates c
      JOIN students s ON c.student_id = s.id
      JOIN events e ON c.event_id = e.id
    `).all();
    res.json(certificates);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/judges', authenticateToken, requireAdmin, (req, res) => {
  try {
    const judges = db.prepare(`
      SELECT j.id, j.name, j.email, j.phone, j.is_active,
        (SELECT COUNT(*) FROM judge_assignments ja WHERE ja.judge_id = j.id) as assigned_events_count
      FROM judges j
    `).all();
    res.json(judges);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/house-ranking', authenticateToken, requireAdmin, (req, res) => {
  try {
    const results = db.prepare(`
      SELECT h.name, h.color, COALESCE(SUM(r.points_awarded), 0) as total_points, COUNT(DISTINCT s.id) as student_count
      FROM houses h 
      LEFT JOIN students s ON s.house_id = h.id
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      GROUP BY h.id 
      ORDER BY total_points DESC
    `).all();
    res.json(results);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
