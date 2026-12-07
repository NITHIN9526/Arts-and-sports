import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudentManager } from '../middleware/auth';

const router = express.Router();

function sendRows(req: any, res: any, rows: any[]) {
  if (req.query.page !== undefined || req.query.limit !== undefined) {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.max(1, Math.min(500, parseInt(String(req.query.limit || '50'), 10) || 50));
    const offset = (page - 1) * limit;
    return res.json({ data: rows.slice(offset, offset + limit), total: rows.length, page, limit });
  }
  return res.json(rows);
}

router.get('/students', authenticateToken, requireAdmin, (req, res) => {
  try {
    const query = `
      SELECT s.id, s.student_id, s.prn, s.name, s.chest_number, s.department_code as class_course, s.semester,
        COALESCE(SUM(r.points_awarded), 0) as total_points,
        COALESCE(er_counts.event_count, 0) as event_count
      FROM students s
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      LEFT JOIN (
        SELECT student_id, COUNT(*) as event_count
        FROM event_registrations
        GROUP BY student_id
      ) er_counts ON er_counts.student_id = s.id
      GROUP BY s.id
      ORDER BY total_points DESC
    `;
    const results = db.prepare(query).all() as any[];
    let rank = 1;
    results.forEach(r => r.rank = rank++);
    sendRows(req, res, results);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/events', authenticateToken, requireAdmin, (req, res) => {
  try {
    const events = db.prepare(`
      SELECT e.*, c.name as category_name,
        COALESCE(ja_counts.judge_count, 0) as judge_count,
        COALESCE(er_counts.participant_count, 0) as participant_count
      FROM events e
      JOIN categories c ON e.category_id = c.id
      LEFT JOIN (
        SELECT event_id, COUNT(*) as judge_count
        FROM judge_assignments
        GROUP BY event_id
      ) ja_counts ON ja_counts.event_id = e.id
      LEFT JOIN (
        SELECT event_id, COUNT(*) as participant_count
        FROM event_registrations
        GROUP BY event_id
      ) er_counts ON er_counts.event_id = e.id
    `).all() as any[];
    sendRows(req, res, events);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/results', authenticateToken, requireAdmin, (req, res) => {
  try {
    const results = db.prepare(`
      SELECT r.*, e.name as event_name, s.name as student_name, s.chest_number, s.department_code as department
      FROM results r
      JOIN events e ON r.event_id = e.id
      JOIN students s ON r.student_id = s.id
      WHERE r.finalized = 1
      ORDER BY e.name ASC, r.position ASC
    `).all();
    res.json(results);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/points', authenticateToken, requireStudentManager, (req: any, res) => {
  const dept = req.user.role === 'tutor'
    ? req.user.departmentCode
    : (typeof req.query.department === 'string' ? req.query.department.trim().toUpperCase() : '');

  try {
    let where = 'WHERE 1=1';
    const params: any[] = [];
    if (dept) {
      where += ' AND s.department_code = ?';
      params.push(dept);
    }

    const query = `
      SELECT s.id as student_id, s.name as student_name, s.prn, s.chest_number,
        s.department_code as class_course, s.department_name,
        COALESCE(SUM(CASE WHEN c.name='Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
        COALESCE(SUM(CASE WHEN c.name='Sports' THEN r.points_awarded ELSE 0 END), 0) as sports_points,
        COALESCE(SUM(CASE WHEN c.name='Track & Field' THEN r.points_awarded ELSE 0 END), 0) as track_points,
        COALESCE(SUM(r.points_awarded), 0) as total_points
      FROM students s
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      LEFT JOIN events e ON r.event_id = e.id
      LEFT JOIN categories c ON e.category_id = c.id
      ${where}
      GROUP BY s.id
      ORDER BY total_points DESC, s.name ASC
    `;
    const results = db.prepare(query).all(...params) as any[];
    let rank = 1;
    results.forEach(r => r.rank = rank++);
    res.json(results);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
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
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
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
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// ── Upgrade Analytics & Report Endpoints ──────────────────────────────────────

router.get('/department-participation', authenticateToken, requireStudentManager, (req: any, res) => {
  const dept = req.user.role === 'tutor' ? req.user.departmentCode : '';
  try {
    const rows = db.prepare(`
      SELECT s.department_code,
             COALESCE(MAX(s.department_name), s.department_code) as department_name,
             COUNT(DISTINCT s.id) as total_students,
             COUNT(DISTINCT CASE WHEN er.approval_status = 'approved' AND er.status IN ('registered','confirmed') THEN er.student_id END) as active_event_participants,
             COUNT(DISTINCT CASE WHEN er.approval_status = 'approved' AND er.status IN ('registered','confirmed') THEN er.id END) as approved_registrations,
             (SELECT COUNT(*) FROM sports_teams st WHERE st.department_code = s.department_code AND st.status = 'active') as sports_teams,
             (SELECT COUNT(DISTINCT tm.student_id) FROM sports_team_members tm JOIN sports_teams st2 ON st2.id = tm.team_id WHERE st2.department_code = s.department_code AND st2.status = 'active' AND tm.status = 'accepted') as team_players,
             COALESCE((SELECT SUM(r.points_awarded) FROM results r JOIN students s4 ON s4.id = r.student_id WHERE s4.department_code = s.department_code AND r.finalized = 1), 0) as total_points
      FROM students s
      LEFT JOIN event_registrations er ON er.student_id = s.id
      WHERE s.department_code IS NOT NULL ${dept ? 'AND s.department_code = ?' : ''}
      GROUP BY s.department_code
      ORDER BY total_points DESC, approved_registrations DESC
    `).all(...(dept ? [dept] : []));
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/team-stats', authenticateToken, requireStudentManager, (req: any, res) => {
  const dept = req.user.role === 'tutor'
    ? req.user.departmentCode
    : (typeof req.query.department === 'string' ? req.query.department.trim().toUpperCase() : '');
  try {
    let where = "WHERE t.status = 'active'";
    const params: any[] = [];
    if (dept) {
      where += ' AND t.department_code = ?';
      params.push(dept);
    }

    const rows = db.prepare(`
      SELECT t.id, t.name as team_name, t.sport, t.department_code, t.department_name,
             sc.name as captain_name, sc.prn as captain_prn, t.max_members,
             COUNT(DISTINCT CASE WHEN tm.status = 'accepted' THEN tm.id END) as accepted_members,
             COUNT(DISTINCT CASE WHEN tm.status = 'pending' THEN tm.id END) as pending_invites,
             (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.team_id = t.id AND tt.status = 'registered') as tournaments_entered,
             COALESCE((SELECT SUM(tt.wins) FROM tournament_teams tt WHERE tt.team_id = t.id), 0) as tournament_wins
      FROM sports_teams t
      JOIN students sc ON sc.id = t.captain_student_id
      LEFT JOIN sports_team_members tm ON tm.team_id = t.id
      ${where}
      GROUP BY t.id
      ORDER BY t.sport ASC, t.department_code ASC, t.name ASC
    `).all(...params);
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/tournament-results', authenticateToken, requireStudentManager, (_req, res) => {
  try {
    const rows = db.prepare(`
      SELECT tr.id, tr.name as tournament_name, tr.sport, tr.format, tr.status,
             tr.start_date, tr.end_date, tr.venue,
             (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.tournament_id = tr.id AND tt.status = 'registered') as registered_teams,
             (SELECT COUNT(*) FROM tournament_matches tm WHERE tm.tournament_id = tr.id AND tm.status = 'completed') as completed_matches,
             (SELECT COUNT(*) FROM tournament_matches tm WHERE tm.tournament_id = tr.id AND tm.status != 'bye') as total_matches,
             w.name as winner_team, w.department_code as winner_department,
             ru.name as runner_up_team, ru.department_code as runner_up_department
      FROM tournaments tr
      LEFT JOIN sports_teams w ON w.id = tr.winner_team_id
      LEFT JOIN sports_teams ru ON ru.id = tr.runner_up_team_id
      WHERE tr.status != 'cancelled'
      ORDER BY tr.created_at DESC
    `).all();
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/student-performance', authenticateToken, requireStudentManager, (req: any, res) => {
  const dept = req.user.role === 'tutor'
    ? req.user.departmentCode
    : (typeof req.query.department === 'string' ? req.query.department.trim().toUpperCase() : '');
  try {
    let where = 'WHERE u.is_active = 1';
    const params: any[] = [];
    if (dept) {
      where += ' AND s.department_code = ?';
      params.push(dept);
    }

    const rows = db.prepare(`
      SELECT s.id, s.student_id, s.prn, s.name, s.chest_number, s.department_code, s.semester,
             COUNT(DISTINCT CASE WHEN er.approval_status = 'approved' THEN er.event_id END) as events_participated,
             COUNT(DISTINCT CASE WHEN r.position = 1 AND r.finalized = 1 THEN r.id END) as first_places,
             COUNT(DISTINCT CASE WHEN r.position = 2 AND r.finalized = 1 THEN r.id END) as second_places,
             COUNT(DISTINCT CASE WHEN r.position = 3 AND r.finalized = 1 THEN r.id END) as third_places,
             COALESCE(res_sum.total_points, 0) as total_points,
             COALESCE(cert_cnt.certificates_count, 0) as certificates_count,
             COALESCE(team_cnt.active_teams, 0) as active_teams
      FROM students s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN event_registrations er ON er.student_id = s.id
      LEFT JOIN results r ON r.student_id = s.id
      LEFT JOIN (
        SELECT student_id, SUM(points_awarded) as total_points
        FROM results WHERE finalized = 1
        GROUP BY student_id
      ) res_sum ON res_sum.student_id = s.id
      LEFT JOIN (
        SELECT student_id, COUNT(*) as certificates_count
        FROM certificates
        GROUP BY student_id
      ) cert_cnt ON cert_cnt.student_id = s.id
      LEFT JOIN (
        SELECT tm.student_id, COUNT(*) as active_teams
        FROM sports_team_members tm
        JOIN sports_teams st ON st.id = tm.team_id
        WHERE tm.status = 'accepted' AND st.status = 'active'
        GROUP BY tm.student_id
      ) team_cnt ON team_cnt.student_id = s.id
      ${where}
      GROUP BY s.id
      ORDER BY total_points DESC, events_participated DESC, s.name ASC
    `).all(...params) as any[];
    sendRows(req, res, rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
