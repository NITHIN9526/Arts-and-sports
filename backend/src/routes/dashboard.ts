import express from 'express';
import { db } from '../db/database';
import { authenticateToken } from '../middleware/auth';

const router = express.Router();

router.get('/', authenticateToken, (req: any, res) => {
  try {
    if (req.user.role === 'admin' || req.user.role === 'superadmin') {
      const totalStudents = (db.prepare('SELECT COUNT(*) as c FROM students').get() as any).c;
      const totalAdmins = (db.prepare('SELECT COUNT(*) as c FROM admins').get() as any).c;
      const totalJudges = (db.prepare('SELECT COUNT(*) as c FROM judges').get() as any).c;
      const totalEvents = (db.prepare('SELECT COUNT(*) as c FROM events').get() as any).c;
      
      const artEvents = (db.prepare(`SELECT COUNT(*) as c FROM events e JOIN categories c ON e.category_id = c.id WHERE c.name = 'Arts'`).get() as any).c;
      const sportsEvents = (db.prepare(`SELECT COUNT(*) as c FROM events e JOIN categories c ON e.category_id = c.id WHERE c.name = 'Sports'`).get() as any).c;
      const trackEvents = (db.prepare(`SELECT COUNT(*) as c FROM events e JOIN categories c ON e.category_id = c.id WHERE c.name = 'Track & Field'`).get() as any).c;
      
      const upcomingEvents = (db.prepare(`SELECT COUNT(*) as c FROM events WHERE status = 'upcoming'`).get() as any).c;
      const completedEvents = (db.prepare(`SELECT COUNT(*) as c FROM events WHERE status = 'completed'`).get() as any).c;
      const certificatesIssued = (db.prepare(`SELECT COUNT(*) as c FROM certificates`).get() as any).c;
      
      const recentActivity = db.prepare(`
        SELECT a.*, u.username
        FROM audit_logs a
        LEFT JOIN users u ON a.user_id = u.id
        ORDER BY a.created_at DESC LIMIT 10
      `).all();

      const topStudents = db.prepare(`
        SELECT s.name as student_name, COALESCE(SUM(r.points_awarded), 0) as total_points
        FROM students s
        LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
        GROUP BY s.id ORDER BY total_points DESC LIMIT 5
      `).all();

      const eventsByCategory = db.prepare(`
        SELECT c.name, COUNT(e.id) as count
        FROM categories c
        LEFT JOIN events e ON e.category_id = c.id
        GROUP BY c.id
      `).all();

      const recentRegistrations = db.prepare(`
        SELECT er.*, s.name as student_name, e.name as event_name
        FROM event_registrations er
        JOIN students s ON er.student_id = s.id
        JOIN events e ON er.event_id = e.id
        ORDER BY er.registered_at DESC LIMIT 5
      `).all();

      const studentsByDepartment = db.prepare(`
        SELECT department_code as name, COUNT(id) as count
        FROM students
        WHERE department_code IS NOT NULL
        GROUP BY department_code
      `).all();

      const studentsBySemester = db.prepare(`
        SELECT 'Semester ' || semester as name, COUNT(id) as count
        FROM students
        GROUP BY semester
      `).all();

      return res.json({
        totalStudents, totalAdmins, totalJudges, totalEvents,
        artEvents, sportsEvents, trackEvents,
        upcomingEvents, completedEvents, certificatesIssued,
        recentActivity, topStudents, eventsByCategory, recentRegistrations,
        studentsByDepartment, studentsBySemester
      });
    }

    if (req.user.role === 'judge') {
      const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!judge) return res.status(404).json({ error: 'Judge not found' });

      const assignedEvents = db.prepare(`
        SELECT e.*, (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id) as participant_count
        FROM judge_assignments ja JOIN events e ON ja.event_id = e.id WHERE ja.judge_id = ?
      `).all(judge.id);

      const upcomingEvents = assignedEvents.filter((e: any) => e.status === 'upcoming');
      
      const pendingScores = db.prepare(`
        SELECT COUNT(DISTINCT e.id) as c
        FROM judge_assignments ja
        JOIN events e ON ja.event_id = e.id
        WHERE ja.judge_id = ? AND e.status = 'completed' AND NOT EXISTS (
          SELECT 1 FROM scores s WHERE s.event_id = e.id AND s.judge_id = ja.judge_id AND s.submitted = 1
        )
      `).get(judge.id) as any;

      const submittedCount = db.prepare(`
        SELECT COUNT(DISTINCT event_id) as c FROM scores WHERE judge_id = ? AND submitted = 1
      `).get(judge.id) as any;

      return res.json({
        assignedEvents,
        upcomingEvents,
        pendingScores: pendingScores.c,
        submittedCount: submittedCount.c
      });
    }

    if (req.user.role === 'student') {
      const student = db.prepare(`
        SELECT s.*,
          COALESCE((SELECT SUM(points_awarded) FROM results WHERE student_id = s.id AND finalized = 1), 0) as total_points
        FROM students s WHERE s.user_id = ?
      `).get(req.user.id) as any;
      
      if (!student) return res.status(404).json({ error: 'Student not found' });

      const registeredEventsCount = (db.prepare(
        `SELECT COUNT(*) as c FROM event_registrations WHERE student_id = ? AND status IN ('registered','confirmed','pending_group')`
      ).get(student.id) as any).c;
      
      const upcomingEvents = db.prepare(`
        SELECT e.* FROM event_registrations er
        JOIN events e ON er.event_id = e.id
        WHERE er.student_id = ? AND e.status = 'upcoming'
          AND er.status IN ('registered','confirmed','pending_group')
      `).all(student.id);

      const results = db.prepare(`
        SELECT r.*, e.name as event_name FROM results r
        JOIN events e ON r.event_id = e.id
        WHERE r.student_id = ? AND r.finalized = 1
        ORDER BY r.finalized_at DESC LIMIT 5
      `).all(student.id);

      const certificatesCount = (db.prepare('SELECT COUNT(*) as c FROM certificates WHERE student_id = ?').get(student.id) as any).c;

      // Rank calculation
      const allRanks = db.prepare(`
        SELECT student_id FROM results WHERE finalized = 1 GROUP BY student_id ORDER BY SUM(points_awarded) DESC
      `).all() as any[];
      const rankIdx = allRanks.findIndex(r => r.student_id === student.id);
      const rank = rankIdx !== -1 ? rankIdx + 1 : 0;

      return res.json({
        profile: student,
        registeredEventsCount,
        upcomingEvents,
        results,
        totalPoints: student.total_points,
        rank,
        certificatesCount
      });
    }

    res.status(400).json({ error: 'Invalid role' });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

