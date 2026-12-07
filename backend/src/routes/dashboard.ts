import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireStudent } from '../middleware/auth';
import { DEPARTMENTS } from '../lib/studentLogic';

const router = express.Router();

router.get('/', authenticateToken, (req: any, res) => {
  try {
    if (req.user.role === 'admin' || req.user.role === 'superadmin') {
      const entityCounts = db.prepare(`
        SELECT
          (SELECT COUNT(*) FROM students) as totalStudents,
          (SELECT COUNT(*) FROM admins) as totalAdmins,
          (SELECT COUNT(*) FROM judges) as totalJudges,
          (SELECT COUNT(*) FROM certificates) as certificatesIssued,
          (SELECT COUNT(*) FROM sports_teams WHERE status = 'active') as totalTeams,
          (SELECT COUNT(*) FROM sports_team_members tm JOIN sports_teams t ON t.id = tm.team_id WHERE t.status = 'active' AND tm.status = 'accepted') as totalTeamMembers
      `).get() as any;

      const totalStudents = entityCounts.totalStudents;
      const totalAdmins = entityCounts.totalAdmins;
      const totalJudges = entityCounts.totalJudges;
      const certificatesIssued = entityCounts.certificatesIssued;
      const totalTeams = entityCounts.totalTeams;
      const totalTeamMembers = entityCounts.totalTeamMembers;
      const totalDepartments = DEPARTMENTS.length;

      const eventAgg = db.prepare(`
        SELECT
          COUNT(*) as totalEvents,
          COALESCE(SUM(CASE WHEN c.name = 'Arts' THEN 1 ELSE 0 END), 0) as artEvents,
          COALESCE(SUM(CASE WHEN c.name = 'Sports' THEN 1 ELSE 0 END), 0) as sportsEvents,
          COALESCE(SUM(CASE WHEN c.name = 'Track & Field' THEN 1 ELSE 0 END), 0) as trackEvents,
          COALESCE(SUM(CASE WHEN e.status = 'upcoming' THEN 1 ELSE 0 END), 0) as upcomingEvents,
          COALESCE(SUM(CASE WHEN e.status = 'completed' THEN 1 ELSE 0 END), 0) as completedEvents
        FROM events e
        JOIN categories c ON e.category_id = c.id
        WHERE e.is_active = 1
      `).get() as any;

      const totalEvents = eventAgg.totalEvents;
      const artEvents = eventAgg.artEvents;
      const sportsEvents = eventAgg.sportsEvents;
      const trackEvents = eventAgg.trackEvents;
      const upcomingEvents = eventAgg.upcomingEvents;
      const completedEvents = eventAgg.completedEvents;

      const tourneyAgg = db.prepare(`
        SELECT
          COUNT(*) as totalTournaments,
          COALESCE(SUM(CASE WHEN status = 'ongoing' THEN 1 ELSE 0 END), 0) as ongoingTournaments,
          COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) as completedTournaments
        FROM tournaments
        WHERE status != 'cancelled'
      `).get() as any;

      const totalTournaments = tourneyAgg.totalTournaments;
      const ongoingTournaments = tourneyAgg.ongoingTournaments;
      const completedTournaments = tourneyAgg.completedTournaments;

      const recentActivity = db.prepare(`
        SELECT a.*, u.username
        FROM audit_logs a
        LEFT JOIN users u ON a.user_id = u.id
        ORDER BY a.created_at DESC LIMIT 10
      `).all();

      const rawTopStudents = db.prepare(`
        SELECT s.id as student_id, s.name as student_name, s.chest_number, s.department_code,
               COALESCE(SUM(r.points_awarded), 0) as total_points
        FROM students s
        LEFT JOIN results r ON r.student_id = s.id AND r.finalized = 1
        GROUP BY s.id ORDER BY total_points DESC, s.name ASC LIMIT 5
      `).all() as any[];
      const topStudents = rawTopStudents.map((row, idx) => ({ ...row, rank: idx + 1 }));

      const eventsByCategory = db.prepare(`
        SELECT c.name, COUNT(e.id) as count
        FROM categories c
        LEFT JOIN events e ON e.category_id = c.id AND e.is_active = 1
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

      const departmentParticipation = db.prepare(`
        SELECT s.department_code,
               COALESCE(MAX(s.department_name), s.department_code) as department_name,
               COUNT(DISTINCT s.id) as student_count,
               COUNT(DISTINCT CASE WHEN er.approval_status = 'approved' AND er.status IN ('registered','confirmed') THEN er.id END) as approved_registrations,
               COALESCE(tc.team_count, 0) as team_count,
               COALESCE(dp.total_points, 0) as total_points
        FROM students s
        LEFT JOIN event_registrations er ON er.student_id = s.id
        LEFT JOIN (
          SELECT department_code, COUNT(*) as team_count
          FROM sports_teams
          WHERE status = 'active'
          GROUP BY department_code
        ) tc ON tc.department_code = s.department_code
        LEFT JOIN (
          SELECT s2.department_code, SUM(r.points_awarded) as total_points
          FROM results r
          JOIN students s2 ON s2.id = r.student_id
          WHERE r.finalized = 1
          GROUP BY s2.department_code
        ) dp ON dp.department_code = s.department_code
        WHERE s.department_code IS NOT NULL
        GROUP BY s.department_code
        ORDER BY approved_registrations DESC, total_points DESC
      `).all();

      const teamStats = db.prepare(`
        SELECT t.sport,
               COUNT(DISTINCT t.id) as team_count,
               COUNT(DISTINCT CASE WHEN tm.status = 'accepted' THEN tm.id END) as member_count
        FROM sports_teams t
        LEFT JOIN sports_team_members tm ON tm.team_id = t.id
        WHERE t.status = 'active'
        GROUP BY t.sport
        ORDER BY team_count DESC, t.sport ASC
      `).all();

      const tournamentStandings = db.prepare(`
        SELECT t.id as tournament_id, t.name as tournament_name, t.sport, t.format, t.status,
               st.name as team_name, st.department_code,
               tt.matches_played, tt.wins, tt.draws, tt.losses, tt.points,
               (tt.goals_for - tt.goals_against) as goal_difference
        FROM tournament_teams tt
        JOIN tournaments t ON t.id = tt.tournament_id
        JOIN sports_teams st ON st.id = tt.team_id
        WHERE t.status IN ('ongoing', 'completed') AND tt.status = 'registered'
        ORDER BY t.id DESC, tt.points DESC, goal_difference DESC, tt.wins DESC
        LIMIT 12
      `).all();

      return res.json({
        totalStudents, totalDepartments, totalAdmins, totalJudges, totalEvents,
        artEvents, sportsEvents, trackEvents,
        upcomingEvents, completedEvents, certificatesIssued,
        totalTournaments, ongoingTournaments, completedTournaments,
        totalTeams, totalTeamMembers,
        recentActivity, topStudents, eventsByCategory, recentRegistrations,
        studentsByDepartment, studentsBySemester,
        departmentParticipation, teamStats, tournamentStandings,
      });
    }

    if (req.user.role === 'tutor') {
      const deptCode = req.user.departmentCode;
      if (!deptCode) return res.status(403).json({ error: 'Tutor department is not configured' });

      const totalStudents = (db.prepare('SELECT COUNT(*) as c FROM students WHERE department_code = ?').get(deptCode) as any).c;
      const pendingStudentApprovals = (db.prepare(`
        SELECT COUNT(*) as c FROM users u
        JOIN students s ON s.user_id = u.id
        WHERE u.role = 'student' AND u.approval_status = 'pending' AND s.department_code = ?
      `).get(deptCode) as any).c;

      const departmentRegistrations = (db.prepare(`
        SELECT COUNT(*) as c
        FROM event_registrations er
        JOIN students s ON s.id = er.student_id
        WHERE s.department_code = ? AND er.approval_status = 'approved' AND er.status IN ('registered','confirmed')
      `).get(deptCode) as any).c;

      const departmentPoints = (db.prepare(`
        SELECT COALESCE(SUM(r.points_awarded), 0) as c
        FROM results r
        JOIN students s ON s.id = r.student_id
        WHERE s.department_code = ? AND r.finalized = 1
      `).get(deptCode) as any).c;

      const departmentTeams = db.prepare(`
        SELECT t.*, sc.name as captain_name, sc.prn as captain_prn,
               (SELECT COUNT(*) FROM sports_team_members tm WHERE tm.team_id = t.id AND tm.status = 'accepted') as member_count,
               (SELECT COUNT(*) FROM sports_team_members tm WHERE tm.team_id = t.id AND tm.status = 'pending') as pending_count
        FROM sports_teams t
        JOIN students sc ON sc.id = t.captain_student_id
        WHERE t.department_code = ? AND t.status = 'active'
        ORDER BY t.created_at DESC
      `).all(deptCode);

      const departmentTournaments = db.prepare(`
        SELECT DISTINCT tr.id, tr.name, tr.sport, tr.format, tr.status,
               st.name as team_name, tt.matches_played, tt.wins, tt.draws, tt.losses, tt.points
        FROM tournament_teams tt
        JOIN tournaments tr ON tr.id = tt.tournament_id
        JOIN sports_teams st ON st.id = tt.team_id
        WHERE st.department_code = ? AND tt.status = 'registered' AND tr.status != 'cancelled'
        ORDER BY tr.created_at DESC
      `).all(deptCode);

      const participatingStudents = db.prepare(`
        SELECT s.id, s.name, s.prn, s.chest_number, s.semester,
               COUNT(DISTINCT CASE WHEN er.approval_status = 'approved' THEN er.id END) as events_count,
               COALESCE((SELECT SUM(r.points_awarded) FROM results r WHERE r.student_id = s.id AND r.finalized = 1), 0) as total_points
        FROM students s
        LEFT JOIN event_registrations er ON er.student_id = s.id
        WHERE s.department_code = ?
        GROUP BY s.id
        ORDER BY total_points DESC, events_count DESC, s.name ASC
        LIMIT 10
      `).all(deptCode);

      return res.json({
        departmentCode: deptCode,
        departmentName: req.user.departmentName,
        totalStudents,
        pendingStudentApprovals,
        departmentRegistrations,
        departmentPoints,
        departmentTeams,
        departmentTournaments,
        participatingStudents,
      });
    }

    if (req.user.role === 'judge') {
      const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number };
      if (!judge) return res.status(404).json({ error: 'Judge not found' });

      const assignedEvents = db.prepare(`
        SELECT e.*, c.name as category_name,
               (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.approval_status = 'approved' AND er.status IN ('registered','confirmed')) as participant_count,
               EXISTS(SELECT 1 FROM scores s WHERE s.event_id = e.id AND s.judge_id = ja.judge_id AND s.submitted = 1) as is_submitted
        FROM judge_assignments ja
        JOIN events e ON ja.event_id = e.id
        JOIN categories c ON c.id = e.category_id
        WHERE ja.judge_id = ? AND e.is_active = 1
        ORDER BY COALESCE(e.date, '9999-12-31') ASC
      `).all(judge.id) as any[];

      const upcomingEvents = assignedEvents.filter((e: any) => e.status === 'upcoming' || e.status === 'ongoing');

      const pendingScores = db.prepare(`
        SELECT COUNT(DISTINCT e.id) as c
        FROM judge_assignments ja
        JOIN events e ON ja.event_id = e.id
        WHERE ja.judge_id = ? AND e.is_active = 1 AND e.results_finalized = 0 AND e.status != 'cancelled' AND NOT EXISTS (
          SELECT 1 FROM scores s WHERE s.event_id = e.id AND s.judge_id = ja.judge_id AND s.submitted = 1
        )
      `).get(judge.id) as any;

      const submittedCount = db.prepare(`
        SELECT COUNT(DISTINCT event_id) as c FROM scores WHERE judge_id = ? AND submitted = 1
      `).get(judge.id) as any;

      const assignedMatches = db.prepare(`
        SELECT tm.*, t.name as tournament_name, t.sport, t.format,
               ta.name as team_a_name, tb.name as team_b_name, tw.name as winner_name
        FROM tournament_matches tm
        JOIN tournaments t ON t.id = tm.tournament_id
        LEFT JOIN sports_teams ta ON ta.id = tm.team_a_id
        LEFT JOIN sports_teams tb ON tb.id = tm.team_b_id
        LEFT JOIN sports_teams tw ON tw.id = tm.winner_team_id
        WHERE tm.official_id = ? AND t.status != 'cancelled' AND tm.status != 'bye'
        ORDER BY COALESCE(tm.match_date, '9999-12-31') ASC, COALESCE(tm.match_time, '23:59') ASC
      `).all(judge.id);

      return res.json({
        totalEvents: assignedEvents.length,
        assignedEvents,
        upcomingEvents,
        pendingScores: pendingScores.c,
        submittedCount: submittedCount.c,
        assignedMatches,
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

      const registrationsSummary = db.prepare(`
        SELECT
          COUNT(CASE WHEN approval_status = 'approved' AND status IN ('registered','confirmed') THEN 1 END) as approved,
          COUNT(CASE WHEN approval_status = 'pending' AND status != 'withdrawn' THEN 1 END) as pending,
          COUNT(CASE WHEN approval_status = 'rejected' THEN 1 END) as rejected,
          COUNT(*) as total
        FROM event_registrations
        WHERE student_id = ?
      `).get(student.id);

      const upcomingEvents = db.prepare(`
        SELECT e.*, er.approval_status, er.status as registration_status, c.name as category_name
        FROM event_registrations er
        JOIN events e ON er.event_id = e.id
        JOIN categories c ON c.id = e.category_id
        WHERE er.student_id = ? AND e.status IN ('upcoming','ongoing')
          AND er.status IN ('registered','confirmed','pending_group')
        ORDER BY COALESCE(e.date, '9999-12-31') ASC
      `).all(student.id);

      const results = db.prepare(`
        SELECT r.*, e.name as event_name, c.name as category_name
        FROM results r
        JOIN events e ON r.event_id = e.id
        JOIN categories c ON c.id = e.category_id
        WHERE r.student_id = ? AND r.finalized = 1
        ORDER BY r.finalized_at DESC LIMIT 5
      `).all(student.id);

      const certificatesCount = (db.prepare('SELECT COUNT(*) as c FROM certificates WHERE student_id = ?').get(student.id) as any).c;

      const allRanks = db.prepare(`
        SELECT student_id FROM results WHERE finalized = 1 GROUP BY student_id ORDER BY SUM(points_awarded) DESC
      `).all() as any[];
      const rankIdx = allRanks.findIndex(r => r.student_id === student.id);
      const rank = rankIdx !== -1 ? rankIdx + 1 : 0;

      const myTeams = db.prepare(`
        SELECT t.id, t.name, t.sport, t.department_code, tm.role as my_role,
               sc.name as captain_name,
               (SELECT COUNT(*) FROM sports_team_members m2 WHERE m2.team_id = t.id AND m2.status = 'accepted') as member_count
        FROM sports_team_members tm
        JOIN sports_teams t ON t.id = tm.team_id
        JOIN students sc ON sc.id = t.captain_student_id
        WHERE tm.student_id = ? AND tm.status = 'accepted' AND t.status = 'active'
        ORDER BY t.created_at DESC
      `).all(student.id);

      const pendingTeamInvitations = db.prepare(`
        SELECT tm.id, t.id as team_id, t.name as team_name, t.sport, t.department_code,
               sc.name as captain_name, tm.invited_at
        FROM sports_team_members tm
        JOIN sports_teams t ON t.id = tm.team_id
        JOIN students sc ON sc.id = t.captain_student_id
        WHERE tm.student_id = ? AND tm.status = 'pending' AND t.status = 'active'
        ORDER BY tm.invited_at DESC
      `).all(student.id);

      const upcomingMatches = db.prepare(`
        SELECT tm.id, tm.round_name, tm.match_date, tm.match_time, tm.venue, tm.status,
               t.id as tournament_id, t.name as tournament_name, t.sport,
               ta.name as team_a_name, tb.name as team_b_name, st.name as my_team_name
        FROM sports_team_members stm
        JOIN sports_teams st ON st.id = stm.team_id
        JOIN tournament_matches tm ON (tm.team_a_id = st.id OR tm.team_b_id = st.id)
        JOIN tournaments t ON t.id = tm.tournament_id
        LEFT JOIN sports_teams ta ON ta.id = tm.team_a_id
        LEFT JOIN sports_teams tb ON tb.id = tm.team_b_id
        WHERE stm.student_id = ? AND stm.status = 'accepted' AND st.status = 'active'
          AND t.status != 'cancelled' AND tm.status IN ('scheduled', 'live')
        ORDER BY COALESCE(tm.match_date, '9999-12-31') ASC, COALESCE(tm.match_time, '23:59') ASC
        LIMIT 8
      `).all(student.id);

      const personalActivity = db.prepare(`
        SELECT 'registration' as kind, e.name as title, er.approval_status as detail, er.registered_at as timestamp
        FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.student_id = ?
        UNION ALL
        SELECT 'team' as kind, st.name || ' (' || st.sport || ')' as title, stm.status as detail, COALESCE(stm.responded_at, stm.invited_at) as timestamp
        FROM sports_team_members stm JOIN sports_teams st ON st.id = stm.team_id WHERE stm.student_id = ?
        ORDER BY timestamp DESC LIMIT 10
      `).all(student.id, student.id);

      return res.json({
        profile: student,
        registeredEventsCount,
        registrationsSummary,
        upcomingEvents,
        upcomingMatches,
        myTeams,
        pendingTeamInvitations,
        results,
        totalPoints: student.total_points,
        rank,
        certificatesCount,
        personalActivity,
      });
    }

    res.status(400).json({ error: 'Invalid role' });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// GET /api/dashboard/student-timeline — Paginated personal activity timeline strictly for the authenticated student
router.get('/student-timeline', authenticateToken, requireStudent, (req: any, res) => {
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string, 10) || 10));
  const offset = (page - 1) * limit;

  try {
    const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number } | undefined;
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const unionSql = `
      SELECT 'reg-' || er.id as id, 'registration' as kind,
             'Registered for ' || e.name as title,
             c.name || ' event registration (' || er.status || ')' as description,
             er.registered_at as timestamp
      FROM event_registrations er
      JOIN events e ON e.id = er.event_id
      JOIN categories c ON c.id = e.category_id
      WHERE er.student_id = ?

      UNION ALL

      SELECT 'reg-dec-' || er.id as id,
             CASE WHEN er.approval_status = 'approved' THEN 'registration_approved' ELSE 'registration_rejected' END as kind,
             e.name || ' registration ' || er.approval_status as title,
             'Participation status: ' || er.approval_status as description,
             er.registered_at as timestamp
      FROM event_registrations er
      JOIN events e ON e.id = er.event_id
      WHERE er.student_id = ? AND er.approval_status IN ('approved', 'rejected')

      UNION ALL

      SELECT 'team-inv-' || stm.id as id, 'team_invitation' as kind,
             'Invited to ' || st.name as title,
             st.sport || ' (' || st.department_code || ') team invitation' as description,
             stm.invited_at as timestamp
      FROM sports_team_members stm
      JOIN sports_teams st ON st.id = stm.team_id
      WHERE stm.student_id = ? AND stm.role != 'captain'

      UNION ALL

      SELECT 'team-res-' || stm.id as id,
             CASE WHEN stm.status = 'accepted' THEN 'team_accepted' ELSE 'team_' || stm.status END as kind,
             CASE WHEN stm.status = 'accepted' THEN 'Joined ' || st.name
                  WHEN stm.status = 'rejected' THEN 'Declined ' || st.name
                  ELSE 'Team update: ' || st.name END as title,
             st.sport || ' membership status: ' || stm.status as description,
             stm.responded_at as timestamp
      FROM sports_team_members stm
      JOIN sports_teams st ON st.id = stm.team_id
      WHERE stm.student_id = ? AND stm.responded_at IS NOT NULL

      UNION ALL

      SELECT 'comp-' || r.id as id, 'result' as kind,
             CASE WHEN r.position IN (1,2,3) THEN 'Won #' || r.position || ' in ' || e.name
                  ELSE 'Participated in ' || e.name END as title,
             c.name || ' · Score ' || ROUND(r.final_score, 2) ||
             CASE WHEN r.points_awarded > 0 THEN ' · +' || r.points_awarded || ' pts earned' ELSE '' END as description,
             COALESCE(r.finalized_at, r.created_at) as timestamp
      FROM results r
      JOIN events e ON e.id = r.event_id
      JOIN categories c ON c.id = e.category_id
      WHERE r.student_id = ? AND r.finalized = 1

      UNION ALL

      SELECT 'cert-' || cert.id as id, 'certificate' as kind,
             'Certificate issued: ' || e.name as title,
             UPPER(cert.cert_type) || ' certificate (' || cert.cert_id || ')' as description,
             cert.issued_at as timestamp
      FROM certificates cert
      JOIN events e ON e.id = cert.event_id
      WHERE cert.student_id = ?
    `;

    const params = [student.id, student.id, student.id, student.id, student.id, student.id];
    const total = (db.prepare(`SELECT COUNT(*) as c FROM (${unionSql})`).get(...params) as any).c;
    const data = db.prepare(`
      SELECT * FROM (${unionSql})
      ORDER BY timestamp DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json({
      data,
      total,
      page,
      limit,
      hasMore: offset + data.length < total,
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
