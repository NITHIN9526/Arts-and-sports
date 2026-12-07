import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { DEPARTMENTS } from '../lib/studentLogic';
import { createNotification, getStudentUserId, getTeamMemberUserIds, notifyUsers } from '../lib/notifications';
import { getCached, setCached, invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

const DEFAULT_SPORTS = [
  'Football', 'Cricket', 'Volleyball', 'Basketball', 'Badminton',
  'Table Tennis', 'Kabaddi', 'Throwball', 'Chess', 'Athletics Relay'
];

function getTeamSettings() {
  const rows = db.prepare(
    "SELECT key, value FROM system_settings WHERE key IN ('default_team_max_members', 'allow_team_leave', 'supported_sports')"
  ).all() as { key: string; value: string }[];
  const map = new Map(rows.map(r => [r.key, r.value]));
  let sports = DEFAULT_SPORTS;
  try {
    const parsed = JSON.parse(map.get('supported_sports') || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) sports = parsed;
  } catch { /* fallback to default */ }
  const defaultMaxMembers = Math.max(2, Math.min(50, parseInt(map.get('default_team_max_members') || '15', 10) || 15));
  const allowTeamLeave = map.get('allow_team_leave') !== 'false';
  return { sports, defaultMaxMembers, allowTeamLeave };
}

function getStudentByUserId(userId: number) {
  return db.prepare(`
    SELECT s.id, s.user_id, s.name, s.prn, s.chest_number, s.department_code, s.department_name, s.semester
    FROM students s
    JOIN users u ON u.id = s.user_id
    WHERE s.user_id = ? AND u.is_active = 1
  `).get(userId) as any;
}

function hydrateTeam(team: any) {
  const members = db.prepare(`
    SELECT tm.id, tm.team_id, tm.student_id, tm.role, tm.status, tm.invited_at, tm.responded_at,
           s.name as student_name, s.prn, s.chest_number, s.department_code, s.semester
    FROM sports_team_members tm
    JOIN students s ON s.id = tm.student_id
    WHERE tm.team_id = ? AND tm.status IN ('accepted', 'pending')
    ORDER BY CASE tm.role WHEN 'captain' THEN 0 ELSE 1 END,
             CASE tm.status WHEN 'accepted' THEN 0 ELSE 1 END,
             s.name ASC
  `).all(team.id) as any[];
  const acceptedCount = members.filter(m => m.status === 'accepted').length;
  const pendingCount = members.filter(m => m.status === 'pending').length;
  return {
    ...team,
    allow_member_leave: Boolean(team.allow_member_leave),
    member_count: acceptedCount,
    pending_count: pendingCount,
    members,
  };
}

function canManageTeam(user: any, team: any): boolean {
  if (user.role === 'admin' || user.role === 'superadmin') return true;
  if (user.role === 'tutor') return Boolean(user.departmentCode && user.departmentCode === team.department_code);
  if (user.role === 'student') {
    const me = getStudentByUserId(user.id);
    return Boolean(me && me.id === team.captain_student_id);
  }
  return false;
}

// GET /api/teams/sports — configurable sports list + team rules
router.get('/sports', authenticateToken, (_req, res) => {
  const cacheKey = 'teams:sports';
  const cached = getCached<any>(cacheKey);
  if (cached) {
    res.set('Cache-Control', 'private, max-age=30');
    return res.json(cached);
  }
  const settings = getTeamSettings();
  const payload = {
    ...settings,
    departments: DEPARTMENTS,
  };
  setCached(cacheKey, payload, 60_000);
  res.set('Cache-Control', 'private, max-age=30');
  res.json(payload);
});

// GET /api/teams/my — teams where logged-in student is an accepted member or captain
router.get('/my', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const me = getStudentByUserId(req.user.id);
    if (!me) return res.status(404).json({ error: 'Student profile not found' });

    const teams = db.prepare(`
      SELECT DISTINCT t.*, sc.name as captain_name, sc.prn as captain_prn, sc.chest_number as captain_chest,
             tm.role as my_role, tm.status as my_status
      FROM sports_teams t
      JOIN sports_team_members tm ON tm.team_id = t.id
      JOIN students sc ON sc.id = t.captain_student_id
      WHERE tm.student_id = ? AND tm.status = 'accepted' AND t.status = 'active'
      ORDER BY t.created_at DESC
    `).all(me.id) as any[];

    res.json(teams.map(hydrateTeam));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/teams/my-invitations — pending invitations for logged-in student
router.get('/my-invitations', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const me = getStudentByUserId(req.user.id);
    if (!me) return res.status(404).json({ error: 'Student profile not found' });

    const rows = db.prepare(`
      SELECT tm.id as member_id, tm.team_id, tm.invited_at, tm.status,
             t.name as team_name, t.sport, t.department_code, t.department_name, t.max_members,
             sc.name as captain_name, sc.prn as captain_prn, sc.chest_number as captain_chest,
             (SELECT COUNT(*) FROM sports_team_members m2 WHERE m2.team_id = t.id AND m2.status = 'accepted') as member_count
      FROM sports_team_members tm
      JOIN sports_teams t ON t.id = tm.team_id
      JOIN students sc ON sc.id = t.captain_student_id
      WHERE tm.student_id = ? AND tm.status = 'pending' AND t.status = 'active'
      ORDER BY tm.invited_at DESC
    `).all(me.id);

    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/teams/lookup-prn/:prn — safe PRN lookup for team invitation UX
router.get('/lookup-prn/:prn', authenticateToken, (req: any, res) => {
  if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const prn = String(req.params.prn || '').trim();
  if (!/^[A-Za-z0-9-]{3,32}$/.test(prn)) {
    return res.status(400).json({ error: 'Invalid PRN format' });
  }

  try {
    const student = db.prepare(`
      SELECT s.id, s.name, s.prn, s.department_code, s.department_name, s.semester, s.chest_number
      FROM students s
      JOIN users u ON u.id = s.user_id
      WHERE s.prn = ? AND u.is_active = 1 AND u.approval_status = 'approved'
    `).get(prn) as any;

    if (!student) return res.status(404).json({ error: 'No active approved student found with this PRN' });

    if (req.user.role === 'tutor' && student.department_code !== req.user.departmentCode) {
      return res.status(403).json({ error: 'Student belongs to a different department' });
    }
    if (req.user.role === 'student') {
      const me = getStudentByUserId(req.user.id);
      if (!me || student.department_code !== me.department_code) {
        return res.status(403).json({ error: 'You can only invite students from your own department' });
      }
      return res.json({
        id: student.id,
        name: student.name,
        prn: student.prn,
        department_code: student.department_code,
        semester: student.semester,
      });
    }

    res.json(student);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/teams — paginated list of sports teams
router.get('/', authenticateToken, (req: any, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const sport = typeof req.query.sport === 'string' ? req.query.sport.trim() : '';
  const department = typeof req.query.department === 'string' ? req.query.department.trim().toUpperCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'active';
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
  const offset = (page - 1) * limit;

  try {
    let where = 'WHERE 1=1';
    const params: any[] = [];

    if (status && status !== 'all') {
      where += ' AND t.status = ?';
      params.push(status);
    }
    if (sport) {
      where += ' AND t.sport = ?';
      params.push(sport);
    }
    if (search) {
      where += ' AND (t.name LIKE ? OR t.sport LIKE ? OR sc.name LIKE ? OR sc.prn LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    if (req.user.role === 'tutor') {
      if (!req.user.departmentCode) return res.status(403).json({ error: 'Tutor department is not configured' });
      where += ' AND t.department_code = ?';
      params.push(req.user.departmentCode);
    } else if (req.user.role === 'student') {
      const me = getStudentByUserId(req.user.id);
      if (!me) return res.status(404).json({ error: 'Student profile not found' });
      where += ' AND t.department_code = ?';
      params.push(me.department_code);
    } else if (department) {
      where += ' AND t.department_code = ?';
      params.push(department);
    }

    const base = `
      FROM sports_teams t
      JOIN students sc ON sc.id = t.captain_student_id
      ${where}
    `;
    const total = (db.prepare(`SELECT COUNT(*) as c ${base}`).get(...params) as any).c;
    const rows = db.prepare(`
      SELECT t.*, sc.name as captain_name, sc.prn as captain_prn, sc.chest_number as captain_chest
      ${base}
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as any[];

    res.json({ data: rows.map(hydrateTeam), total, page, limit });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/teams/:id — team detail with members
router.get('/:id', authenticateToken, (req: any, res) => {
  try {
    const team = db.prepare(`
      SELECT t.*, sc.name as captain_name, sc.prn as captain_prn, sc.chest_number as captain_chest
      FROM sports_teams t
      JOIN students sc ON sc.id = t.captain_student_id
      WHERE t.id = ?
    `).get(req.params.id) as any;
    if (!team) return res.status(404).json({ error: 'Team not found' });

    if (req.user.role === 'tutor' && team.department_code !== req.user.departmentCode) {
      return res.status(403).json({ error: 'Forbidden for teams outside your department' });
    }
    if (req.user.role === 'student') {
      const me = getStudentByUserId(req.user.id);
      if (!me || me.department_code !== team.department_code) {
        return res.status(403).json({ error: 'Forbidden for teams outside your department' });
      }
    }

    res.json(hydrateTeam(team));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/teams — create a department sports team
router.post('/', authenticateToken, (req: any, res) => {
  if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const { name, sport, department_code, captain_prn, max_members, allow_member_leave } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return res.status(400).json({ error: 'Team name must be between 2 and 80 characters' });
  }
  if (typeof sport !== 'string' || sport.trim().length < 2 || sport.trim().length > 50) {
    return res.status(400).json({ error: 'Valid sport is required' });
  }

  const settings = getTeamSettings();
  const maxMembers = max_members !== undefined
    ? Math.max(2, Math.min(50, parseInt(String(max_members), 10) || settings.defaultMaxMembers))
    : settings.defaultMaxMembers;
  const allowLeave = allow_member_leave === undefined ? (settings.allowTeamLeave ? 1 : 0) : (allow_member_leave ? 1 : 0);

  try {
    let deptCode = '';
    let deptName = '';
    let captain: any = null;

    if (req.user.role === 'student') {
      const me = getStudentByUserId(req.user.id);
      if (!me) return res.status(404).json({ error: 'Student profile not found' });
      if (!me.department_code) return res.status(400).json({ error: 'Your student profile has no department assigned' });
      deptCode = me.department_code;
      deptName = me.department_name || DEPARTMENTS.find(d => d.code === deptCode)?.name || deptCode;
      captain = me;
    } else {
      const requestedDept = typeof department_code === 'string' ? department_code.trim().toUpperCase() : '';
      if (req.user.role === 'tutor') {
        if (!req.user.departmentCode) return res.status(403).json({ error: 'Tutor department is not configured' });
        if (requestedDept && requestedDept !== req.user.departmentCode) {
          return res.status(403).json({ error: 'Tutors can only create teams in their assigned department' });
        }
        deptCode = req.user.departmentCode;
      } else {
        deptCode = requestedDept;
      }
      const deptObj = DEPARTMENTS.find(d => d.code === deptCode);
      if (!deptObj) return res.status(400).json({ error: 'Select a valid department' });
      deptName = deptObj.name;

      if (typeof captain_prn !== 'string' || !captain_prn.trim()) {
        return res.status(400).json({ error: 'Captain PRN is required' });
      }
      captain = db.prepare(`
        SELECT s.* FROM students s
        JOIN users u ON u.id = s.user_id
        WHERE s.prn = ? AND u.is_active = 1 AND u.approval_status = 'approved'
      `).get(captain_prn.trim()) as any;
      if (!captain) return res.status(404).json({ error: 'No active approved student found with that captain PRN' });
      if (captain.department_code !== deptCode) {
        return res.status(400).json({ error: `Captain must belong to ${deptCode}` });
      }
    }

    const cleanSport = sport.trim();
    const cleanName = name.trim();

    // Prevent captain from leading or belonging to two active teams in the same sport
    const existingMembership = db.prepare(`
      SELECT t.name
      FROM sports_team_members tm
      JOIN sports_teams t ON t.id = tm.team_id
      WHERE tm.student_id = ? AND tm.status = 'accepted' AND t.status = 'active' AND LOWER(t.sport) = LOWER(?)
    `).get(captain.id, cleanSport) as { name: string } | undefined;
    if (existingMembership) {
      return res.status(409).json({ error: `${captain.name} is already a member of active ${cleanSport} team "${existingMembership.name}"` });
    }

    const createdId = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO sports_teams (name, sport, department_code, department_name, captain_student_id, max_members, allow_member_leave, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(cleanName, cleanSport, deptCode, deptName, captain.id, maxMembers, allowLeave, req.user.id);
      const teamId = Number(info.lastInsertRowid);

      db.prepare(`
        INSERT INTO sports_team_members (team_id, student_id, role, status, invited_by, responded_at)
        VALUES (?, ?, 'captain', 'accepted', ?, CURRENT_TIMESTAMP)
      `).run(teamId, captain.id, req.user.id);

      logAction(req.user.id, 'CREATE', 'sports_teams', String(teamId), `Created ${cleanSport} team ${cleanName} (${deptCode})`);
      return teamId;
    })();

    if (req.user.role !== 'student' && captain.user_id !== req.user.id) {
      createNotification({
        userId: captain.user_id,
        type: 'team_created',
        title: 'Assigned as Team Captain',
        message: `You have been appointed captain of ${cleanName} (${cleanSport} - ${deptCode}).`,
        link: '/student/teams',
        entityType: 'sports_team',
        entityId: createdId,
      });
    }

    const team = db.prepare(`
      SELECT t.*, sc.name as captain_name, sc.prn as captain_prn, sc.chest_number as captain_chest
      FROM sports_teams t
      JOIN students sc ON sc.id = t.captain_student_id
      WHERE t.id = ?
    `).get(createdId);
    invalidateCachePrefix('points:');
    res.status(201).json(hydrateTeam(team));
  } catch (e: any) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'A team with this name already exists for that department and sport' });
    }
    res.status(500).json({ error: e.message });
  }
});

// PUT /api/teams/:id — update team details, size limit, leave rule, or captain
router.put('/:id', authenticateToken, (req: any, res) => {
  try {
    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ?').get(req.params.id) as any;
    if (!team) return res.status(404).json({ error: 'Team not found' });
    if (!canManageTeam(req.user, team)) return res.status(403).json({ error: 'Forbidden' });

    const { name, max_members, allow_member_leave, status, captain_prn } = req.body || {};
    const acceptedCount = (db.prepare("SELECT COUNT(*) as c FROM sports_team_members WHERE team_id = ? AND status = 'accepted'").get(team.id) as any).c;

    let nextMax = team.max_members;
    if (max_members !== undefined) {
      const parsed = parseInt(String(max_members), 10);
      if (isNaN(parsed) || parsed < 2 || parsed > 50) return res.status(400).json({ error: 'Team size limit must be between 2 and 50' });
      if (parsed < acceptedCount) return res.status(400).json({ error: `Team size limit cannot be below current accepted member count (${acceptedCount})` });
      nextMax = parsed;
    }

    let nextCaptainId = team.captain_student_id;
    let newCaptainUserId: number | null = null;
    if (captain_prn !== undefined && (req.user.role === 'admin' || req.user.role === 'superadmin' || req.user.role === 'tutor')) {
      const candidate = db.prepare(`
        SELECT s.id, s.user_id, s.department_code FROM students s
        JOIN users u ON u.id = s.user_id
        WHERE s.prn = ? AND u.is_active = 1 AND u.approval_status = 'approved'
      `).get(String(captain_prn).trim()) as any;
      if (!candidate) return res.status(404).json({ error: 'Captain student PRN not found' });
      if (candidate.department_code !== team.department_code) {
        return res.status(400).json({ error: `Captain must belong to ${team.department_code}` });
      }
      const inTeam = db.prepare("SELECT status FROM sports_team_members WHERE team_id = ? AND student_id = ?").get(team.id, candidate.id) as any;
      if (!inTeam || inTeam.status !== 'accepted') {
        return res.status(400).json({ error: 'New captain must already be an accepted member of the team' });
      }
      nextCaptainId = candidate.id;
      newCaptainUserId = candidate.user_id;
    }

    const nextName = typeof name === 'string' && name.trim() ? name.trim() : team.name;
    const nextAllowLeave = allow_member_leave !== undefined ? (allow_member_leave ? 1 : 0) : team.allow_member_leave;
    const nextStatus = (status === 'active' || status === 'inactive') && ['admin', 'superadmin', 'tutor'].includes(req.user.role)
      ? status
      : team.status;

    db.transaction(() => {
      db.prepare(`
        UPDATE sports_teams
        SET name = ?, max_members = ?, allow_member_leave = ?, status = ?, captain_student_id = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(nextName, nextMax, nextAllowLeave, nextStatus, nextCaptainId, team.id);

      if (nextCaptainId !== team.captain_student_id) {
        db.prepare("UPDATE sports_team_members SET role = 'member' WHERE team_id = ? AND student_id = ?").run(team.id, team.captain_student_id);
        db.prepare("UPDATE sports_team_members SET role = 'captain' WHERE team_id = ? AND student_id = ?").run(team.id, nextCaptainId);
      }
      logAction(req.user.id, 'UPDATE', 'sports_teams', String(team.id), `Updated team ${nextName}`);
    })();

    if (newCaptainUserId && nextCaptainId !== team.captain_student_id) {
      createNotification({
        userId: newCaptainUserId,
        type: 'team_captain_assigned',
        title: 'Captain Role Assigned',
        message: `You are now the captain of ${nextName} (${team.sport}).`,
        link: '/student/teams',
        entityType: 'sports_team',
        entityId: team.id,
      });
    }

    const updated = db.prepare(`
      SELECT t.*, sc.name as captain_name, sc.prn as captain_prn, sc.chest_number as captain_chest
      FROM sports_teams t JOIN students sc ON sc.id = t.captain_student_id WHERE t.id = ?
    `).get(team.id);
    res.json(hydrateTeam(updated));
  } catch (e: any) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Another team in this department and sport already uses that name' });
    }
    res.status(500).json({ error: e.message });
  }
});

// POST /api/teams/:id/invite — invite a student by PRN
router.post('/:id/invite', authenticateToken, (req: any, res) => {
  const prn = typeof req.body?.prn === 'string' ? req.body.prn.trim() : '';
  if (!prn) return res.status(400).json({ error: 'Student PRN is required' });

  try {
    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ? AND status = ?').get(req.params.id, 'active') as any;
    if (!team) return res.status(404).json({ error: 'Active team not found' });
    if (!canManageTeam(req.user, team)) {
      return res.status(403).json({ error: 'Only the team captain, department tutor, or admin can invite members' });
    }

    const student = db.prepare(`
      SELECT s.*, u.is_active, u.approval_status
      FROM students s
      JOIN users u ON u.id = s.user_id
      WHERE s.prn = ?
    `).get(prn) as any;

    if (!student || !student.is_active || student.approval_status !== 'approved') {
      return res.status(404).json({ error: 'No active approved student found with that PRN' });
    }
    if (student.department_code !== team.department_code) {
      return res.status(403).json({ error: `Student belongs to ${student.department_code || 'another department'}, but this team is restricted to ${team.department_code}` });
    }

    const acceptedCount = (db.prepare("SELECT COUNT(*) as c FROM sports_team_members WHERE team_id = ? AND status = 'accepted'").get(team.id) as any).c;
    if (acceptedCount >= team.max_members) {
      return res.status(409).json({ error: `Team has reached its maximum size limit (${team.max_members})` });
    }

    const existingInThisTeam = db.prepare('SELECT * FROM sports_team_members WHERE team_id = ? AND student_id = ?').get(team.id, student.id) as any;
    if (existingInThisTeam) {
      if (existingInThisTeam.status === 'accepted') {
        return res.status(409).json({ error: 'Student is already a member of this team' });
      }
      if (existingInThisTeam.status === 'pending') {
        return res.status(409).json({ error: 'An invitation is already pending for this student' });
      }
    }

    // Prevent membership in multiple active teams of the same sport
    const otherTeam = db.prepare(`
      SELECT t.name
      FROM sports_team_members tm
      JOIN sports_teams t ON t.id = tm.team_id
      WHERE tm.student_id = ? AND tm.team_id != ? AND tm.status = 'accepted' AND t.status = 'active' AND LOWER(t.sport) = LOWER(?)
    `).get(student.id, team.id, team.sport) as { name: string } | undefined;
    if (otherTeam) {
      return res.status(409).json({ error: `${student.name} is already a member of ${team.sport} team "${otherTeam.name}"` });
    }

    if (existingInThisTeam) {
      db.prepare(`
        UPDATE sports_team_members
        SET status = 'pending', role = 'member', invited_by = ?, invited_at = CURRENT_TIMESTAMP, responded_at = NULL
        WHERE id = ?
      `).run(req.user.id, existingInThisTeam.id);
    } else {
      db.prepare(`
        INSERT INTO sports_team_members (team_id, student_id, role, status, invited_by)
        VALUES (?, ?, 'member', 'pending', ?)
      `).run(team.id, student.id, req.user.id);
    }

    createNotification({
      userId: student.user_id,
      type: 'team_invitation',
      title: 'Sports Team Invitation',
      message: `You were invited to join ${team.name} (${team.sport} · ${team.department_code}).`,
      link: '/student/teams',
      entityType: 'sports_team',
      entityId: team.id,
    });

    logAction(req.user.id, 'INVITE', 'sports_team_members', `${team.id}-${student.id}`, `Invited PRN ${student.prn} to team ${team.name}`);
    res.status(201).json({ success: true, message: `Invitation sent to ${student.name}` });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/teams/:id/respond — invited student accepts or rejects invitation
router.post('/:id/respond', authenticateToken, requireStudent, (req: any, res) => {
  const action = req.body?.action;
  if (action !== 'accept' && action !== 'reject') {
    return res.status(400).json({ error: 'action must be "accept" or "reject"' });
  }

  try {
    const me = getStudentByUserId(req.user.id);
    if (!me) return res.status(404).json({ error: 'Student profile not found' });

    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ? AND status = ?').get(req.params.id, 'active') as any;
    if (!team) return res.status(404).json({ error: 'Active team not found' });

    const membership = db.prepare('SELECT * FROM sports_team_members WHERE team_id = ? AND student_id = ?').get(team.id, me.id) as any;
    if (!membership || membership.status !== 'pending') {
      return res.status(404).json({ error: 'No pending invitation found for this team' });
    }

    if (action === 'accept') {
      if (me.department_code !== team.department_code) {
        return res.status(403).json({ error: 'Your department does not match this team' });
      }
      const acceptedCount = (db.prepare("SELECT COUNT(*) as c FROM sports_team_members WHERE team_id = ? AND status = 'accepted'").get(team.id) as any).c;
      if (acceptedCount >= team.max_members) {
        return res.status(409).json({ error: 'This team is already full' });
      }
      const conflictTeam = db.prepare(`
        SELECT t.name
        FROM sports_team_members tm
        JOIN sports_teams t ON t.id = tm.team_id
        WHERE tm.student_id = ? AND tm.team_id != ? AND tm.status = 'accepted' AND t.status = 'active' AND LOWER(t.sport) = LOWER(?)
      `).get(me.id, team.id, team.sport) as { name: string } | undefined;
      if (conflictTeam) {
        return res.status(409).json({ error: `You already belong to active ${team.sport} team "${conflictTeam.name}"` });
      }
    }

    const nextStatus = action === 'accept' ? 'accepted' : 'rejected';
    db.prepare(`
      UPDATE sports_team_members
      SET status = ?, responded_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(nextStatus, membership.id);

    const captainUserId = getStudentUserId(team.captain_student_id);
    if (captainUserId) {
      createNotification({
        userId: captainUserId,
        type: action === 'accept' ? 'team_invite_accepted' : 'team_invite_rejected',
        title: `Team Invitation ${action === 'accept' ? 'Accepted' : 'Rejected'}`,
        message: `${me.name} (${me.prn}) ${action === 'accept' ? 'joined' : 'declined'} ${team.name}.`,
        link: '/student/teams',
        entityType: 'sports_team',
        entityId: team.id,
      });
    }

    logAction(req.user.id, 'UPDATE', 'sports_team_members', String(membership.id), `Student ${nextStatus} invitation for team ${team.name}`);
    res.json({ success: true, status: nextStatus });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/teams/:id/leave — member leaves team according to configurable rules
router.post('/:id/leave', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const me = getStudentByUserId(req.user.id);
    if (!me) return res.status(404).json({ error: 'Student profile not found' });

    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ? AND status = ?').get(req.params.id, 'active') as any;
    if (!team) return res.status(404).json({ error: 'Active team not found' });

    const settings = getTeamSettings();
    if (!settings.allowTeamLeave || !team.allow_member_leave) {
      return res.status(403).json({ error: 'Leaving teams is currently disabled by policy' });
    }
    if (team.captain_student_id === me.id) {
      return res.status(400).json({ error: 'Team captains cannot leave without reassigning captaincy or deleting the team' });
    }

    const membership = db.prepare("SELECT id FROM sports_team_members WHERE team_id = ? AND student_id = ? AND status = 'accepted'").get(team.id, me.id) as any;
    if (!membership) return res.status(404).json({ error: 'You are not an active member of this team' });

    db.prepare("UPDATE sports_team_members SET status = 'left', responded_at = CURRENT_TIMESTAMP WHERE id = ?").run(membership.id);

    const captainUserId = getStudentUserId(team.captain_student_id);
    if (captainUserId) {
      createNotification({
        userId: captainUserId,
        type: 'team_member_left',
        title: 'Team Member Left',
        message: `${me.name} left ${team.name}.`,
        link: '/student/teams',
        entityType: 'sports_team',
        entityId: team.id,
      });
    }

    logAction(req.user.id, 'LEAVE', 'sports_team_members', String(membership.id), `Student left team ${team.name}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/teams/:id/members/:studentId — captain/admin/tutor removes a member or cancels pending invite
router.delete('/:id/members/:studentId', authenticateToken, (req: any, res) => {
  try {
    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ?').get(req.params.id) as any;
    if (!team) return res.status(404).json({ error: 'Team not found' });
    if (!canManageTeam(req.user, team)) {
      return res.status(403).json({ error: 'Only the team captain, department tutor, or admin can remove members' });
    }

    const targetStudentId = Number(req.params.studentId);
    if (targetStudentId === team.captain_student_id) {
      return res.status(400).json({ error: 'Cannot remove the team captain directly' });
    }

    const membership = db.prepare("SELECT * FROM sports_team_members WHERE team_id = ? AND student_id = ? AND status IN ('accepted','pending')").get(team.id, targetStudentId) as any;
    if (!membership) return res.status(404).json({ error: 'Member or pending invitation not found' });

    db.prepare("UPDATE sports_team_members SET status = 'removed', responded_at = CURRENT_TIMESTAMP WHERE id = ?").run(membership.id);

    const studentUserId = getStudentUserId(targetStudentId);
    if (studentUserId) {
      createNotification({
        userId: studentUserId,
        type: 'team_member_removed',
        title: membership.status === 'pending' ? 'Team Invitation Cancelled' : 'Removed from Sports Team',
        message: membership.status === 'pending'
          ? `Your pending invitation to ${team.name} was cancelled.`
          : `You were removed from ${team.name} (${team.sport}).`,
        link: '/student/teams',
        entityType: 'sports_team',
        entityId: team.id,
      });
    }

    logAction(req.user.id, 'REMOVE', 'sports_team_members', `${team.id}-${targetStudentId}`, `Removed student ${targetStudentId} from team ${team.name}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/teams/:id — deactivate/delete team (prevent if in active tournament)
router.delete('/:id', authenticateToken, (req: any, res) => {
  try {
    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ?').get(req.params.id) as any;
    if (!team) return res.status(404).json({ error: 'Team not found' });
    if (!canManageTeam(req.user, team)) return res.status(403).json({ error: 'Forbidden' });

    const inTournament = db.prepare("SELECT 1 FROM tournament_teams WHERE team_id = ? AND status = 'registered'").get(team.id);
    if (inTournament) {
      return res.status(409).json({ error: 'Withdraw the team from registered tournaments before deactivating it' });
    }

    const memberUserIds = getTeamMemberUserIds(team.id);

    db.prepare("UPDATE sports_teams SET status = 'inactive', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(team.id);
    notifyUsers(memberUserIds, {
      type: 'team_disbanded',
      title: 'Team Deactivated',
      message: `${team.name} (${team.sport}) has been deactivated.`,
      link: '/student/teams',
      entityType: 'sports_team',
      entityId: team.id,
    });

    logAction(req.user.id, 'DEACTIVATE', 'sports_teams', String(team.id), `Deactivated team ${team.name}`);
    invalidateCachePrefix('points:');
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
