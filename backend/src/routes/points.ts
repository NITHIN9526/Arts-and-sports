import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { DEPARTMENTS } from '../lib/studentLogic';
import { getCached, setCached } from '../lib/cache';

const router = express.Router();

function getDefaultAcademicYear(): string {
  const row = db.prepare("SELECT value FROM system_settings WHERE key = 'academic_year'").get() as { value: string } | undefined;
  return row?.value || '2026-2027';
}

// GET /api/points/departments/filters — available academic years, categories, and events for leaderboard filters
router.get('/departments/filters', authenticateToken, (_req, res) => {
  try {
    const cacheKey = 'points:dept-filters';
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.set('Cache-Control', 'private, max-age=30');
      return res.json(cached);
    }

    const defaultYear = getDefaultAcademicYear();
    const eventYears = db.prepare(`
      SELECT DISTINCT COALESCE(academic_year, ?) as year FROM events WHERE is_active = 1
      UNION
      SELECT DISTINCT COALESCE(academic_year, ?) as year FROM tournaments WHERE status != 'cancelled'
    `).all(defaultYear, defaultYear) as { year: string }[];

    const years = Array.from(new Set([defaultYear, ...eventYears.map(r => r.year).filter(Boolean)])).sort().reverse();
    const categories = db.prepare('SELECT id, name, color FROM categories WHERE is_active = 1 ORDER BY name ASC').all();
    const events = db.prepare(`
      SELECT e.id, e.name, e.category_id, c.name as category_name, COALESCE(e.academic_year, ?) as academic_year
      FROM events e JOIN categories c ON c.id = e.category_id
      WHERE e.is_active = 1
      ORDER BY e.name ASC
    `).all(defaultYear);

    const payload = { years, defaultYear, categories, events };
    setCached(cacheKey, payload, 30_000);
    res.set('Cache-Control', 'private, max-age=30');
    res.json(payload);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/points/departments — College-wide department leaderboard (Arts vs Sports separated)
router.get('/departments', authenticateToken, (req: any, res) => {
  const academicYear = typeof req.query.academic_year === 'string' ? req.query.academic_year.trim() : '';
  const eventId = req.query.event_id ? Number(req.query.event_id) : null;
  const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
  const cacheKey = `points:depts:${academicYear}:${eventId || ''}:${categoryId || ''}`;
  const cached = getCached<any[]>(cacheKey);
  if (cached) {
    res.set('Cache-Control', 'private, max-age=15');
    return res.json(cached);
  }
  const defaultYear = getDefaultAcademicYear();

  try {
    let selectedCategoryName = '';
    if (categoryId) {
      const cat = db.prepare('SELECT name FROM categories WHERE id = ?').get(categoryId) as { name: string } | undefined;
      selectedCategoryName = cat?.name || '';
    }

    let eventWhere = 'r.finalized = 1 AND e.is_active = 1';
    const eventParams: any[] = [];
    if (academicYear) {
      eventWhere += ' AND COALESCE(e.academic_year, ?) = ?';
      eventParams.push(defaultYear, academicYear);
    }
    if (eventId) {
      eventWhere += ' AND e.id = ?';
      eventParams.push(eventId);
    }
    if (categoryId) {
      eventWhere += ' AND e.category_id = ?';
      eventParams.push(categoryId);
    }

    const eventAgg = db.prepare(`
      SELECT s.department_code,
             COALESCE(SUM(CASE WHEN c.name = 'Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
             COALESCE(SUM(CASE WHEN c.name IN ('Sports', 'Track & Field') THEN r.points_awarded ELSE 0 END), 0) as sports_event_points,
             COALESCE(SUM(CASE WHEN c.name = 'Track & Field' THEN r.points_awarded ELSE 0 END), 0) as track_points,
             COALESCE(SUM(CASE WHEN c.name NOT IN ('Arts', 'Sports', 'Track & Field') THEN r.points_awarded ELSE 0 END), 0) as other_points,
             COUNT(DISTINCT CASE WHEN r.position = 1 THEN r.id END) as first_places,
             COUNT(DISTINCT CASE WHEN r.position = 2 THEN r.id END) as second_places,
             COUNT(DISTINCT CASE WHEN r.position = 3 THEN r.id END) as third_places
      FROM results r
      JOIN students s ON s.id = r.student_id
      JOIN events e ON e.id = r.event_id
      JOIN categories c ON c.id = e.category_id
      WHERE ${eventWhere} AND s.department_code IS NOT NULL
      GROUP BY s.department_code
    `).all(...eventParams) as any[];
    const eventMap = new Map(eventAgg.map(r => [r.department_code, r]));

    // Include tournament sports points unless filtering specifically to a single event or Arts category
    const includeTournaments = !eventId && (!selectedCategoryName || selectedCategoryName === 'Sports');
    const tourneyMap = new Map<string, { tournament_points: number; tournament_wins: number; tournaments_played: number }>();
    if (includeTournaments) {
      let tWhere = "tr.status != 'cancelled' AND tt.status = 'registered'";
      const tParams: any[] = [];
      if (academicYear) {
        tWhere += ' AND COALESCE(tr.academic_year, ?) = ?';
        tParams.push(defaultYear, academicYear);
      }
      const tAgg = db.prepare(`
        SELECT st.department_code,
               COALESCE(SUM(tt.points), 0) as tournament_points,
               COUNT(DISTINCT CASE WHEN tr.winner_team_id = st.id THEN tr.id END) as tournament_wins,
               COUNT(DISTINCT tt.tournament_id) as tournaments_played
        FROM tournament_teams tt
        JOIN tournaments tr ON tr.id = tt.tournament_id
        JOIN sports_teams st ON st.id = tt.team_id
        WHERE ${tWhere}
        GROUP BY st.department_code
      `).all(...tParams) as any[];
      for (const row of tAgg) tourneyMap.set(row.department_code, row);
    }

    // Participation & student counts
    let regWhere = "er.approval_status = 'approved' AND er.status IN ('registered','confirmed') AND e.is_active = 1";
    const regParams: any[] = [];
    if (academicYear) {
      regWhere += ' AND COALESCE(e.academic_year, ?) = ?';
      regParams.push(defaultYear, academicYear);
    }
    if (eventId) {
      regWhere += ' AND e.id = ?';
      regParams.push(eventId);
    }
    if (categoryId) {
      regWhere += ' AND e.category_id = ?';
      regParams.push(categoryId);
    }

    const partAgg = db.prepare(`
      SELECT s.department_code,
             COUNT(DISTINCT s.id) as active_participants,
             COUNT(DISTINCT er.id) as event_registrations
      FROM event_registrations er
      JOIN students s ON s.id = er.student_id
      JOIN events e ON e.id = er.event_id
      WHERE ${regWhere} AND s.department_code IS NOT NULL
      GROUP BY s.department_code
    `).all(...regParams) as any[];
    const partMap = new Map(partAgg.map(r => [r.department_code, r]));

    const studentCounts = db.prepare(`
      SELECT s.department_code, COUNT(s.id) as student_count
      FROM students s JOIN users u ON u.id = s.user_id
      WHERE u.is_active = 1 AND s.department_code IS NOT NULL
      GROUP BY s.department_code
    `).all() as { department_code: string; student_count: number }[];
    const stuMap = new Map(studentCounts.map(r => [r.department_code, r.student_count]));

    const teamCounts = db.prepare(`
      SELECT department_code,
             COUNT(DISTINCT id) as team_count
      FROM sports_teams
      WHERE status = 'active'
      GROUP BY department_code
    `).all() as { department_code: string; team_count: number }[];
    const teamMap = new Map(teamCounts.map(r => [r.department_code, r.team_count]));

    const rows = DEPARTMENTS.map(dept => {
      const ev = eventMap.get(dept.code) || {};
      const tr = tourneyMap.get(dept.code) || { tournament_points: 0, tournament_wins: 0, tournaments_played: 0 };
      const pt = partMap.get(dept.code) || { active_participants: 0, event_registrations: 0 };

      const artsPoints = Number(ev.arts_points || 0);
      const sportsEventPoints = Number(ev.sports_event_points || 0);
      const tournamentPoints = Number(tr.tournament_points || 0);
      const sportsPoints = sportsEventPoints + tournamentPoints;
      const otherPoints = Number(ev.other_points || 0);
      const totalPoints = artsPoints + sportsPoints + otherPoints;
      const medalsCount = Number(ev.first_places || 0) + Number(ev.second_places || 0) + Number(ev.third_places || 0);

      return {
        department_code: dept.code,
        department_name: dept.name,
        student_count: stuMap.get(dept.code) || 0,
        active_participants: Number(pt.active_participants || 0),
        event_registrations: Number(pt.event_registrations || 0),
        team_count: teamMap.get(dept.code) || 0,
        arts_points: artsPoints,
        sports_event_points: sportsEventPoints,
        track_points: Number(ev.track_points || 0),
        tournament_points: tournamentPoints,
        sports_points: sportsPoints,
        total_points: totalPoints,
        first_places: Number(ev.first_places || 0),
        second_places: Number(ev.second_places || 0),
        third_places: Number(ev.third_places || 0),
        medals_count: medalsCount,
        tournament_wins: Number(tr.tournament_wins || 0),
        achievements_count: medalsCount + Number(tr.tournament_wins || 0),
        participation_count: Number(pt.event_registrations || 0) + Number(teamMap.get(dept.code) || 0),
      };
    });

    rows.sort((a, b) =>
      b.total_points - a.total_points ||
      b.achievements_count - a.achievements_count ||
      b.participation_count - a.participation_count ||
      a.department_code.localeCompare(b.department_code)
    );

    let rank = 0;
    const ranked = rows.map((row, i) => {
      if (i === 0 || row.total_points !== rows[i - 1].total_points) rank = i + 1;
      return { ...row, rank };
    });

    setCached(cacheKey, ranked, 30_000);
    res.set('Cache-Control', 'private, max-age=15');
    res.json(ranked);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/points/departments/:departmentCode — Detailed department performance
router.get('/departments/:departmentCode', authenticateToken, (req: any, res) => {
  const code = String(req.params.departmentCode || '').trim().toUpperCase();
  const dept = DEPARTMENTS.find(d => d.code === code);
  if (!dept) return res.status(404).json({ error: 'Department not found' });

  const academicYear = typeof req.query.academic_year === 'string' ? req.query.academic_year.trim() : '';
  const defaultYear = getDefaultAcademicYear();

  try {
    let yearClause = '';
    const yearParams: any[] = [];
    if (academicYear) {
      yearClause = ' AND COALESCE(e.academic_year, ?) = ?';
      yearParams.push(defaultYear, academicYear);
    }

    const summary = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN c.name = 'Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
        COALESCE(SUM(CASE WHEN c.name IN ('Sports', 'Track & Field') THEN r.points_awarded ELSE 0 END), 0) as sports_event_points,
        COUNT(DISTINCT CASE WHEN r.position = 1 THEN r.id END) as first_places,
        COUNT(DISTINCT CASE WHEN r.position = 2 THEN r.id END) as second_places,
        COUNT(DISTINCT CASE WHEN r.position = 3 THEN r.id END) as third_places
      FROM results r
      JOIN students s ON s.id = r.student_id
      JOIN events e ON e.id = r.event_id
      JOIN categories c ON c.id = e.category_id
      WHERE r.finalized = 1 AND e.is_active = 1 AND s.department_code = ? ${yearClause}
    `).get(code, ...yearParams) as any;

    const topStudents = db.prepare(`
      SELECT s.id as student_id, s.name as student_name, s.chest_number, s.semester,
             COALESCE(SUM(CASE WHEN c.name = 'Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
             COALESCE(SUM(CASE WHEN c.name IN ('Sports', 'Track & Field') THEN r.points_awarded ELSE 0 END), 0) as sports_points,
             COALESCE(SUM(r.points_awarded), 0) as total_points
      FROM students s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      LEFT JOIN events e ON e.id = r.event_id ${academicYear ? 'AND COALESCE(e.academic_year, ?) = ?' : ''}
      LEFT JOIN categories c ON c.id = e.category_id
      WHERE u.is_active = 1 AND s.department_code = ?
      GROUP BY s.id
      ORDER BY total_points DESC, s.name ASC
      LIMIT 15
    `).all(...(academicYear ? [defaultYear, academicYear, code] : [code]));

    const achievements = db.prepare(`
      SELECT r.id, r.position, r.points_awarded, r.finalized_at,
             s.name as student_name, s.chest_number,
             e.name as event_name, c.name as category_name
      FROM results r
      JOIN students s ON s.id = r.student_id
      JOIN events e ON e.id = r.event_id
      JOIN categories c ON c.id = e.category_id
      WHERE r.finalized = 1 AND s.department_code = ? AND r.position IN (1, 2, 3) ${yearClause}
      ORDER BY r.finalized_at DESC, r.position ASC
      LIMIT 30
    `).all(code, ...yearParams);

    const teams = db.prepare(`
      SELECT t.id, t.name, t.sport, sc.name as captain_name,
             (SELECT COUNT(*) FROM sports_team_members tm WHERE tm.team_id = t.id AND tm.status = 'accepted') as member_count,
             COALESCE((SELECT SUM(tt.points) FROM tournament_teams tt WHERE tt.team_id = t.id), 0) as tournament_points,
             COALESCE((SELECT SUM(tt.wins) FROM tournament_teams tt WHERE tt.team_id = t.id), 0) as tournament_wins
      FROM sports_teams t
      JOIN students sc ON sc.id = t.captain_student_id
      WHERE t.department_code = ? AND t.status = 'active'
      ORDER BY tournament_points DESC, t.sport ASC
    `).all(code) as any[];

    const tournamentPoints = teams.reduce((acc, t) => acc + Number(t.tournament_points || 0), 0);
    const artsPoints = Number(summary?.arts_points || 0);
    const sportsPoints = Number(summary?.sports_event_points || 0) + tournamentPoints;

    res.json({
      department_code: dept.code,
      department_name: dept.name,
      arts_points: artsPoints,
      sports_event_points: Number(summary?.sports_event_points || 0),
      tournament_points: tournamentPoints,
      sports_points: sportsPoints,
      total_points: artsPoints + sportsPoints,
      first_places: Number(summary?.first_places || 0),
      second_places: Number(summary?.second_places || 0),
      third_places: Number(summary?.third_places || 0),
      topStudents,
      achievements,
      teams,
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/', authenticateToken, requireAdmin, (req: any, res) => {
  const classCourse = req.query.department_code as string;

  try {
    let query = `
      SELECT s.id as student_id, s.name as student_name, s.chest_number,
        s.department_code as class_course,
        COALESCE(SUM(CASE WHEN c.name='Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
        COALESCE(SUM(CASE WHEN c.name='Sports' THEN r.points_awarded ELSE 0 END), 0) as sports_points,
        COALESCE(SUM(CASE WHEN c.name='Track & Field' THEN r.points_awarded ELSE 0 END), 0) as track_points,
        COALESCE(SUM(r.points_awarded), 0) as total_points
      FROM students s
      LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
      LEFT JOIN events e ON r.event_id = e.id
      LEFT JOIN categories c ON e.category_id = c.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (classCourse) { query += ' AND s.department_code = ?'; params.push(classCourse); }
    query += ' GROUP BY s.id ORDER BY total_points DESC';

    const results = db.prepare(query).all(...params) as any[];
    let rank = 1;
    results.forEach(r => {
      r.rank = rank++;
    });

    if (req.query.page !== undefined || req.query.limit !== undefined) {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.max(1, Math.min(200, parseInt(String(req.query.limit || '50'), 10) || 50));
      const offset = (page - 1) * limit;
      return res.json({ data: results.slice(offset, offset + limit), total: results.length, page, limit });
    }

    res.json(results);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/leaderboard', authenticateToken, (req, res) => {
  try {
    const query = `
      SELECT s.id as student_id, s.name as student_name, s.chest_number,
        s.department_code as class_course,
        COALESCE(SUM(CASE WHEN c.name='Arts' THEN r.points_awarded ELSE 0 END), 0) as arts_points,
        COALESCE(SUM(CASE WHEN c.name='Sports' THEN r.points_awarded ELSE 0 END), 0) as sports_points,
        COALESCE(SUM(CASE WHEN c.name='Track & Field' THEN r.points_awarded ELSE 0 END), 0) as track_points,
        COALESCE(SUM(r.points_awarded), 0) as total_points
      FROM students s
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
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;
