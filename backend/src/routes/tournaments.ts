import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { getTeamMemberUserIds, notifyUsers } from '../lib/notifications';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

function parseScope(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getRoundName(roundNum: number, totalRounds: number): string {
  const remaining = totalRounds - roundNum;
  if (remaining === 0) return 'Final';
  if (remaining === 1) return 'Semi-Final';
  if (remaining === 2) return 'Quarter-Final';
  return `Round ${roundNum}`;
}

function recomputeTournamentStandings(tournamentId: number) {
  const tournament = db.prepare('SELECT win_points, draw_points, loss_points FROM tournaments WHERE id = ?').get(tournamentId) as any;
  if (!tournament) return;

  const teams = db.prepare("SELECT team_id FROM tournament_teams WHERE tournament_id = ? AND status = 'registered'").all(tournamentId) as { team_id: number }[];
  const stats = new Map<number, { mp: number; w: number; d: number; l: number; gf: number; ga: number; pts: number }>();
  for (const t of teams) {
    stats.set(t.team_id, { mp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });
  }

  const completed = db.prepare(`
    SELECT team_a_id, team_b_id, score_a, score_b, winner_team_id, is_draw
    FROM tournament_matches
    WHERE tournament_id = ? AND status = 'completed' AND team_a_id IS NOT NULL AND team_b_id IS NOT NULL
  `).all(tournamentId) as any[];

  for (const m of completed) {
    const a = stats.get(m.team_a_id);
    const b = stats.get(m.team_b_id);
    const sa = Number(m.score_a ?? 0);
    const sb = Number(m.score_b ?? 0);
    if (a) {
      a.mp += 1; a.gf += sa; a.ga += sb;
      if (m.is_draw) { a.d += 1; a.pts += tournament.draw_points; }
      else if (m.winner_team_id === m.team_a_id) { a.w += 1; a.pts += tournament.win_points; }
      else { a.l += 1; a.pts += tournament.loss_points; }
    }
    if (b) {
      b.mp += 1; b.gf += sb; b.ga += sa;
      if (m.is_draw) { b.d += 1; b.pts += tournament.draw_points; }
      else if (m.winner_team_id === m.team_b_id) { b.w += 1; b.pts += tournament.win_points; }
      else { b.l += 1; b.pts += tournament.loss_points; }
    }
  }

  const updateStmt = db.prepare(`
    UPDATE tournament_teams
    SET matches_played = ?, wins = ?, draws = ?, losses = ?, goals_for = ?, goals_against = ?, points = ?
    WHERE tournament_id = ? AND team_id = ?
  `);
  for (const [teamId, s] of stats.entries()) {
    updateStmt.run(s.mp, s.w, s.d, s.l, s.gf, s.ga, s.pts, tournamentId, teamId);
  }
}

function hydrateTournament(t: any) {
  const registeredTeams = db.prepare(`
    SELECT tt.*, st.name as team_name, st.department_code, st.department_name,
           sc.name as captain_name, sc.prn as captain_prn,
           (tt.goals_for - tt.goals_against) as goal_difference
    FROM tournament_teams tt
    JOIN sports_teams st ON st.id = tt.team_id
    JOIN students sc ON sc.id = st.captain_student_id
    WHERE tt.tournament_id = ? AND tt.status = 'registered'
    ORDER BY tt.points DESC, goal_difference DESC, tt.goals_for DESC, tt.wins DESC, st.name ASC
  `).all(t.id);

  const matches = db.prepare(`
    SELECT tm.*,
           ta.name as team_a_name, ta.department_code as team_a_dept,
           tb.name as team_b_name, tb.department_code as team_b_dept,
           tw.name as winner_name,
           COALESCE(j.name, tm.official_name) as resolved_official_name
    FROM tournament_matches tm
    LEFT JOIN sports_teams ta ON ta.id = tm.team_a_id
    LEFT JOIN sports_teams tb ON tb.id = tm.team_b_id
    LEFT JOIN sports_teams tw ON tw.id = tm.winner_team_id
    LEFT JOIN judges j ON j.id = tm.official_id
    WHERE tm.tournament_id = ?
    ORDER BY tm.round_number ASC, tm.match_number ASC
  `).all(t.id);

  return {
    ...t,
    department_scope: parseScope(t.department_scope),
    team_count: registeredTeams.length,
    match_count: matches.length,
    teams: registeredTeams,
    standings: registeredTeams,
    matches,
  };
}

// GET /api/tournaments — paginated tournament listing
router.get('/', authenticateToken, (req: any, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const sport = typeof req.query.sport === 'string' ? req.query.sport.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const format = typeof req.query.format === 'string' ? req.query.format.trim() : '';
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
  const offset = (page - 1) * limit;

  try {
    let where = "WHERE t.status != 'cancelled'";
    const params: any[] = [];
    if (status === 'all') {
      where = 'WHERE 1=1';
    } else if (status) {
      where = 'WHERE t.status = ?';
      params.push(status);
    }
    if (sport) { where += ' AND t.sport = ?'; params.push(sport); }
    if (format) { where += ' AND t.format = ?'; params.push(format); }
    if (search) { where += ' AND (t.name LIKE ? OR t.sport LIKE ? OR t.venue LIKE ?)'; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }

    const total = (db.prepare(`SELECT COUNT(*) as c FROM tournaments t ${where}`).get(...params) as any).c;
    const rows = db.prepare(`
      SELECT t.*,
             w.name as winner_team_name, w.department_code as winner_department,
             ru.name as runner_up_team_name,
             (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.tournament_id = t.id AND tt.status = 'registered') as team_count,
             (SELECT COUNT(*) FROM tournament_matches tm WHERE tm.tournament_id = t.id) as match_count,
             (SELECT COUNT(*) FROM tournament_matches tm WHERE tm.tournament_id = t.id AND tm.status = 'completed') as completed_match_count
      FROM tournaments t
      LEFT JOIN sports_teams w ON w.id = t.winner_team_id
      LEFT JOIN sports_teams ru ON ru.id = t.runner_up_team_id
      ${where}
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as any[];

    res.json({
      data: rows.map(r => ({ ...r, department_scope: parseScope(r.department_scope) })),
      total,
      page,
      limit,
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/tournaments/matches/upcoming — cross-tournament upcoming & completed matches
router.get('/matches/schedule', authenticateToken, (req: any, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 50));
  try {
    let where = "WHERE t.status != 'cancelled' AND tm.status != 'bye'";
    const params: any[] = [];
    if (status) { where += ' AND tm.status = ?'; params.push(status); }

    if (req.user.role === 'judge') {
      const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number } | undefined;
      if (!judge) return res.json([]);
      where += ' AND tm.official_id = ?';
      params.push(judge.id);
    }

    const rows = db.prepare(`
      SELECT tm.*, t.name as tournament_name, t.sport, t.format,
             ta.name as team_a_name, ta.department_code as team_a_dept,
             tb.name as team_b_name, tb.department_code as team_b_dept,
             tw.name as winner_name,
             COALESCE(j.name, tm.official_name) as resolved_official_name
      FROM tournament_matches tm
      JOIN tournaments t ON t.id = tm.tournament_id
      LEFT JOIN sports_teams ta ON ta.id = tm.team_a_id
      LEFT JOIN sports_teams tb ON tb.id = tm.team_b_id
      LEFT JOIN sports_teams tw ON tw.id = tm.winner_team_id
      LEFT JOIN judges j ON j.id = tm.official_id
      ${where}
      ORDER BY COALESCE(tm.match_date, '9999-12-31') ASC, COALESCE(tm.match_time, '23:59') ASC, tm.round_number ASC, tm.match_number ASC
      LIMIT ?
    `).all(...params, limit);

    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/tournaments/:id — full tournament detail with standings and bracket/matches
router.get('/:id', authenticateToken, (req, res) => {
  try {
    const t = db.prepare(`
      SELECT t.*, w.name as winner_team_name, w.department_code as winner_department,
             ru.name as runner_up_team_name
      FROM tournaments t
      LEFT JOIN sports_teams w ON w.id = t.winner_team_id
      LEFT JOIN sports_teams ru ON ru.id = t.runner_up_team_id
      WHERE t.id = ?
    `).get(req.params.id) as any;
    if (!t) return res.status(404).json({ error: 'Tournament not found' });
    res.json(hydrateTournament(t));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/tournaments — Admin creates a tournament
router.post('/', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, sport, format, department_scope, start_date, end_date, venue, max_teams, win_points, draw_points, loss_points } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2) return res.status(400).json({ error: 'Tournament name is required' });
  if (typeof sport !== 'string' || !sport.trim()) return res.status(400).json({ error: 'Sport is required' });
  if (!['knockout', 'league'].includes(format)) return res.status(400).json({ error: 'Format must be knockout or league' });

  const maxTeamsInt = Math.max(2, Math.min(64, parseInt(String(max_teams ?? 16), 10) || 16));
  const winPts = parseInt(String(win_points ?? 3), 10);
  const drawPts = parseInt(String(draw_points ?? 1), 10);
  const lossPts = parseInt(String(loss_points ?? 0), 10);
  const scopeJson = Array.isArray(department_scope) && department_scope.length > 0
    ? JSON.stringify(department_scope.map((d: any) => String(d).trim().toUpperCase()).filter(Boolean))
    : null;

  try {
    const info = db.prepare(`
      INSERT INTO tournaments (name, sport, format, department_scope, start_date, end_date, venue, status, max_teams, win_points, draw_points, loss_points, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'registration_open', ?, ?, ?, ?, ?)
    `).run(name.trim(), sport.trim(), format, scopeJson, start_date || null, end_date || null, venue?.trim() || null, maxTeamsInt, isNaN(winPts) ? 3 : winPts, isNaN(drawPts) ? 1 : drawPts, isNaN(lossPts) ? 0 : lossPts, req.user.id);

    logAction(req.user.id, 'CREATE', 'tournaments', String(info.lastInsertRowid), `Created ${format} tournament ${name.trim()} (${sport.trim()})`);
    const created = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(hydrateTournament(created));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// PUT /api/tournaments/:id — Admin updates tournament metadata
router.put('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(req.params.id) as any;
    if (!t) return res.status(404).json({ error: 'Tournament not found' });

    const { name, start_date, end_date, venue, status, max_teams, department_scope } = req.body || {};
    const nextStatus = ['draft', 'registration_open', 'ongoing', 'completed', 'cancelled'].includes(status) ? status : t.status;
    const nextScope = department_scope === undefined
      ? t.department_scope
      : (Array.isArray(department_scope) && department_scope.length > 0 ? JSON.stringify(department_scope) : null);

    db.prepare(`
      UPDATE tournaments
      SET name = COALESCE(?, name),
          start_date = COALESCE(?, start_date),
          end_date = COALESCE(?, end_date),
          venue = COALESCE(?, venue),
          status = ?,
          max_teams = COALESCE(?, max_teams),
          department_scope = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(name?.trim() || null, start_date ?? null, end_date ?? null, venue ?? null, nextStatus, max_teams ?? null, nextScope, t.id);

    logAction(req.user.id, 'UPDATE', 'tournaments', String(t.id), `Updated tournament ${t.name}`);
    const updated = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(t.id);
    res.json(hydrateTournament(updated));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/tournaments/:id — Cancel tournament
router.delete('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(req.params.id) as any;
    if (!t) return res.status(404).json({ error: 'Tournament not found' });
    db.prepare("UPDATE tournaments SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(t.id);
    logAction(req.user.id, 'CANCEL', 'tournaments', String(t.id), `Cancelled tournament ${t.name}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/tournaments/:id/teams — Register an eligible sports team
router.post('/:id/teams', authenticateToken, (req: any, res) => {
  const teamId = Number(req.body?.team_id ?? req.body?.teamId);
  if (!Number.isInteger(teamId) || teamId <= 0) return res.status(400).json({ error: 'Valid team_id is required' });

  try {
    const tournament = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(req.params.id) as any;
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    if (!['draft', 'registration_open'].includes(tournament.status)) {
      return res.status(409).json({ error: 'Tournament registration is closed' });
    }
    const existingMatches = (db.prepare('SELECT COUNT(*) as c FROM tournament_matches WHERE tournament_id = ?').get(tournament.id) as any).c;
    if (existingMatches > 0) {
      return res.status(409).json({ error: 'Cannot register teams after fixtures are generated' });
    }

    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ? AND status = ?').get(teamId, 'active') as any;
    if (!team) return res.status(404).json({ error: 'Active sports team not found' });

    // Authorization: Admin/Superadmin, department Tutor, or the team's Captain
    if (req.user.role === 'tutor') {
      if (team.department_code !== req.user.departmentCode) {
        return res.status(403).json({ error: 'Tutors can only register teams from their own department' });
      }
    } else if (req.user.role === 'student') {
      const me = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number } | undefined;
      if (!me || me.id !== team.captain_student_id) {
        return res.status(403).json({ error: 'Only the team captain, department tutor, or admin can register this team' });
      }
    } else if (!['admin', 'superadmin'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (team.sport.toLowerCase() !== tournament.sport.toLowerCase()) {
      return res.status(400).json({ error: `Team sport (${team.sport}) does not match tournament sport (${tournament.sport})` });
    }

    const scope = parseScope(tournament.department_scope);
    if (scope.length > 0 && !scope.includes(team.department_code)) {
      return res.status(400).json({ error: `Department ${team.department_code} is not permitted in this tournament` });
    }

    const count = (db.prepare("SELECT COUNT(*) as c FROM tournament_teams WHERE tournament_id = ? AND status = 'registered'").get(tournament.id) as any).c;
    if (count >= tournament.max_teams) {
      return res.status(409).json({ error: 'Tournament has reached maximum team capacity' });
    }

    const existing = db.prepare('SELECT id, status FROM tournament_teams WHERE tournament_id = ? AND team_id = ?').get(tournament.id, team.id) as any;
    if (existing) {
      if (existing.status === 'registered') return res.status(409).json({ error: 'Team is already registered in this tournament' });
      db.prepare("UPDATE tournament_teams SET status = 'registered', seed = ?, registered_at = CURRENT_TIMESTAMP WHERE id = ?").run(count + 1, existing.id);
    } else {
      db.prepare("INSERT INTO tournament_teams (tournament_id, team_id, seed, status) VALUES (?, ?, ?, 'registered')").run(tournament.id, team.id, count + 1);
    }

    logAction(req.user.id, 'REGISTER', 'tournament_teams', `${tournament.id}-${team.id}`, `Registered team ${team.name} in ${tournament.name}`);
    res.status(201).json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/tournaments/:id/teams/:teamId — Withdraw team before fixtures are generated
router.delete('/:id/teams/:teamId', authenticateToken, (req: any, res) => {
  try {
    const tournament = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(req.params.id) as any;
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    const existingMatches = (db.prepare('SELECT COUNT(*) as c FROM tournament_matches WHERE tournament_id = ?').get(tournament.id) as any).c;
    if (existingMatches > 0) return res.status(409).json({ error: 'Cannot withdraw after fixtures have been generated' });

    const team = db.prepare('SELECT * FROM sports_teams WHERE id = ?').get(req.params.teamId) as any;
    if (!team) return res.status(404).json({ error: 'Team not found' });

    if (req.user.role === 'tutor' && team.department_code !== req.user.departmentCode) return res.status(403).json({ error: 'Forbidden' });
    if (req.user.role === 'student') {
      const me = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.id) as { id: number } | undefined;
      if (!me || me.id !== team.captain_student_id) return res.status(403).json({ error: 'Forbidden' });
    } else if (!['admin', 'superadmin', 'tutor'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const info = db.prepare("UPDATE tournament_teams SET status = 'withdrawn' WHERE tournament_id = ? AND team_id = ? AND status = 'registered'").run(tournament.id, team.id);
    if (!info.changes) return res.status(404).json({ error: 'Team registration not found' });

    logAction(req.user.id, 'WITHDRAW', 'tournament_teams', `${tournament.id}-${team.id}`, `Withdrew team ${team.name}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/tournaments/:id/generate-fixtures — Auto-generate knockout or league fixtures
router.post('/:id/generate-fixtures', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const tournament = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(req.params.id) as any;
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    if (tournament.status === 'cancelled' || tournament.status === 'completed') {
      return res.status(409).json({ error: 'Cannot generate fixtures for a completed or cancelled tournament' });
    }

    const existingMatches = (db.prepare('SELECT COUNT(*) as c FROM tournament_matches WHERE tournament_id = ?').get(tournament.id) as any).c;
    if (existingMatches > 0) {
      return res.status(409).json({ error: 'Fixtures have already been generated for this tournament' });
    }

    const regTeams = db.prepare(`
      SELECT tt.team_id, st.name
      FROM tournament_teams tt
      JOIN sports_teams st ON st.id = tt.team_id
      WHERE tt.tournament_id = ? AND tt.status = 'registered'
      ORDER BY tt.seed ASC, tt.id ASC
    `).all(tournament.id) as { team_id: number; name: string }[];

    if (regTeams.length < 2) {
      return res.status(400).json({ error: 'At least 2 registered teams are required to generate fixtures' });
    }

    const teamIds = regTeams.map(t => t.team_id);

    db.transaction(() => {
      if (tournament.format === 'knockout') {
        let size = 2;
        while (size < teamIds.length) size *= 2;
        const totalRounds = Math.log2(size);
        const padded: (number | null)[] = [...teamIds];
        while (padded.length < size) padded.push(null);

        // Create rounds top-down (from Final back to Round 1) so next_match_id is known immediately
        const roundMatchIds: number[][] = [];
        for (let r = totalRounds; r >= 1; r--) {
          const matchesInRound = Math.pow(2, totalRounds - r);
          const rName = getRoundName(r, totalRounds);
          const ids: number[] = [];
          const nextRoundIds = roundMatchIds[0] || [];

          for (let m = 0; m < matchesInRound; m++) {
            const nextMatchId = r < totalRounds ? nextRoundIds[Math.floor(m / 2)] : null;
            const nextSlot = r < totalRounds ? (m % 2 === 0 ? 'A' : 'B') : null;
            const info = db.prepare(`
              INSERT INTO tournament_matches (
                tournament_id, round_number, round_name, match_number,
                match_date, venue, status, next_match_id, next_slot
              ) VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)
            `).run(tournament.id, r, rName, m + 1, tournament.start_date || null, tournament.venue || null, nextMatchId, nextSlot);
            ids.push(Number(info.lastInsertRowid));
          }
          roundMatchIds.unshift(ids);
        }

        // Populate Round 1 pairings (1 vs size, 2 vs size-1, etc.) and auto-advance BYEs
        const firstRoundIds = roundMatchIds[0];
        for (let i = 0; i < firstRoundIds.length; i++) {
          const matchId = firstRoundIds[i];
          const teamA = padded[i];
          const teamB = padded[size - 1 - i];

          if (teamA && !teamB) {
            db.prepare(`
              UPDATE tournament_matches
              SET team_a_id = ?, team_b_id = NULL, winner_team_id = ?, status = 'bye'
              WHERE id = ?
            `).run(teamA, teamA, matchId);

            const mRow = db.prepare('SELECT next_match_id, next_slot FROM tournament_matches WHERE id = ?').get(matchId) as any;
            if (mRow?.next_match_id) {
              const col = mRow.next_slot === 'A' ? 'team_a_id' : 'team_b_id';
              db.prepare(`UPDATE tournament_matches SET ${col} = ? WHERE id = ?`).run(teamA, mRow.next_match_id);
            }
          } else if (!teamA && teamB) {
            db.prepare(`
              UPDATE tournament_matches
              SET team_a_id = ?, team_b_id = NULL, winner_team_id = ?, status = 'bye'
              WHERE id = ?
            `).run(teamB, teamB, matchId);

            const mRow = db.prepare('SELECT next_match_id, next_slot FROM tournament_matches WHERE id = ?').get(matchId) as any;
            if (mRow?.next_match_id) {
              const col = mRow.next_slot === 'A' ? 'team_a_id' : 'team_b_id';
              db.prepare(`UPDATE tournament_matches SET ${col} = ? WHERE id = ?`).run(teamB, mRow.next_match_id);
            }
          } else {
            db.prepare('UPDATE tournament_matches SET team_a_id = ?, team_b_id = ? WHERE id = ?').run(teamA, teamB, matchId);
          }
        }
      } else {
        // League Round-Robin (Circle Method)
        const list: (number | null)[] = [...teamIds];
        if (list.length % 2 === 1) list.push(null);
        const n = list.length;
        const rounds = n - 1;
        let matchCounter = 1;

        for (let r = 1; r <= rounds; r++) {
          for (let i = 0; i < n / 2; i++) {
            const a = list[i];
            const b = list[n - 1 - i];
            if (a !== null && b !== null) {
              db.prepare(`
                INSERT INTO tournament_matches (
                  tournament_id, round_number, round_name, match_number,
                  team_a_id, team_b_id, match_date, venue, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')
              `).run(tournament.id, r, `Matchday ${r}`, matchCounter++, a, b, tournament.start_date || null, tournament.venue || null);
            }
          }
          // Rotate all except index 0
          const last = list.pop()!;
          list.splice(1, 0, last);
        }
      }

      db.prepare("UPDATE tournaments SET status = 'ongoing', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(tournament.id);
      logAction(req.user.id, 'GENERATE_FIXTURES', 'tournaments', String(tournament.id), `Generated ${tournament.format} fixtures for ${tournament.name}`);
    })();

    const allUserIds = teamIds.flatMap(tid => getTeamMemberUserIds(tid));
    notifyUsers(allUserIds, {
      type: 'tournament_schedule',
      title: 'Tournament Fixtures Published',
      message: `Fixtures for ${tournament.name} (${tournament.sport}) are now available.`,
      link: '/student/tournaments',
      entityType: 'tournament',
      entityId: tournament.id,
    });

    const updated = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(tournament.id);
    res.status(201).json(hydrateTournament(updated));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// PUT /api/tournaments/:id/matches/:matchId — Schedule match date, time, venue, official
router.put('/:id/matches/:matchId', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const match = db.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').get(req.params.matchId, req.params.id) as any;
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.status === 'completed' || match.status === 'bye') {
      return res.status(409).json({ error: 'Cannot reschedule a completed or bye match' });
    }

    const { match_date, match_time, venue, official_id, official_name, status } = req.body || {};
    let resolvedOfficialId = match.official_id;
    let resolvedOfficialName = official_name !== undefined ? (official_name?.trim() || null) : match.official_name;

    if (official_id !== undefined) {
      if (official_id === null || official_id === '') {
        resolvedOfficialId = null;
      } else {
        const judge = db.prepare('SELECT id, name FROM judges WHERE id = ? AND is_active = 1').get(official_id) as any;
        if (!judge) return res.status(404).json({ error: 'Active judge/official not found' });
        resolvedOfficialId = judge.id;
        resolvedOfficialName = judge.name;
      }
    }

    const nextStatus = ['scheduled', 'live', 'cancelled'].includes(status) ? status : match.status;

    db.prepare(`
      UPDATE tournament_matches
      SET match_date = ?, match_time = ?, venue = ?, official_id = ?, official_name = ?, status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      match_date !== undefined ? (match_date || null) : match.match_date,
      match_time !== undefined ? (match_time || null) : match.match_time,
      venue !== undefined ? (venue?.trim() || null) : match.venue,
      resolvedOfficialId,
      resolvedOfficialName,
      nextStatus,
      match.id
    );

    const userIds = [
      ...(match.team_a_id ? getTeamMemberUserIds(match.team_a_id) : []),
      ...(match.team_b_id ? getTeamMemberUserIds(match.team_b_id) : []),
    ];
    notifyUsers(userIds, {
      type: 'match_update',
      title: 'Match Schedule Updated',
      message: `${match.round_name || 'Match'} updated${match_date ? ` for ${match_date}` : ''}${match_time ? ` at ${match_time}` : ''}${venue ? ` (${venue})` : ''}.`,
      link: '/student/tournaments',
      entityType: 'tournament_match',
      entityId: match.id,
    });

    logAction(req.user.id, 'UPDATE', 'tournament_matches', String(match.id), `Updated schedule/official for match ${match.id}`);
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(req.params.id);
    res.json(hydrateTournament(t));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/tournaments/:id/matches/:matchId/result — Enter match score and update standings/bracket
router.post('/:id/matches/:matchId/result', authenticateToken, (req: any, res) => {
  try {
    const tournament = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(req.params.id) as any;
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });

    const match = db.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').get(req.params.matchId, req.params.id) as any;
    if (!match) return res.status(404).json({ error: 'Match not found' });

    // Permission: Admin/Superadmin or assigned Judge/Official
    if (req.user.role === 'judge') {
      const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number } | undefined;
      if (!judge || match.official_id !== judge.id) {
        return res.status(403).json({ error: 'You are not assigned as an official for this match' });
      }
    } else if (!['admin', 'superadmin'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (!match.team_a_id || !match.team_b_id) {
      return res.status(409).json({ error: 'Both teams must be determined before entering a match result' });
    }
    if (match.status === 'bye' || match.status === 'cancelled') {
      return res.status(409).json({ error: 'Cannot submit result for a bye or cancelled match' });
    }

    const scoreA = Number(req.body?.score_a);
    const scoreB = Number(req.body?.score_b);
    if (!Number.isInteger(scoreA) || scoreA < 0 || !Number.isInteger(scoreB) || scoreB < 0) {
      return res.status(400).json({ error: 'Scores must be non-negative integers' });
    }

    let winnerTeamId: number | null = null;
    let isDraw = 0;

    if (scoreA > scoreB) {
      winnerTeamId = match.team_a_id;
    } else if (scoreB > scoreA) {
      winnerTeamId = match.team_b_id;
    } else {
      if (tournament.format === 'knockout') {
        const tieWinner = Number(req.body?.winner_team_id);
        if (tieWinner !== match.team_a_id && tieWinner !== match.team_b_id) {
          return res.status(400).json({ error: 'Knockout matches tied on score require selecting a tie-breaker winner' });
        }
        winnerTeamId = tieWinner;
      } else {
        isDraw = 1;
      }
    }

    db.transaction(() => {
      db.prepare(`
        UPDATE tournament_matches
        SET score_a = ?, score_b = ?, winner_team_id = ?, is_draw = ?, status = 'completed', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(scoreA, scoreB, winnerTeamId, isDraw, match.id);

      recomputeTournamentStandings(tournament.id);

      if (tournament.format === 'knockout') {
        if (match.next_match_id && winnerTeamId) {
          const col = match.next_slot === 'A' ? 'team_a_id' : 'team_b_id';
          db.prepare(`UPDATE tournament_matches SET ${col} = ? WHERE id = ?`).run(winnerTeamId, match.next_match_id);
        } else if (!match.next_match_id && winnerTeamId) {
          const runnerUpId = winnerTeamId === match.team_a_id ? match.team_b_id : match.team_a_id;
          db.prepare(`
            UPDATE tournaments
            SET winner_team_id = ?, runner_up_team_id = ?, status = 'completed', updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(winnerTeamId, runnerUpId, tournament.id);
        }
      } else {
        const remaining = (db.prepare("SELECT COUNT(*) as c FROM tournament_matches WHERE tournament_id = ? AND status NOT IN ('completed','bye','cancelled')").get(tournament.id) as any).c;
        if (remaining === 0) {
          const topTwo = db.prepare(`
            SELECT team_id, (goals_for - goals_against) as gd
            FROM tournament_teams
            WHERE tournament_id = ? AND status = 'registered'
            ORDER BY points DESC, gd DESC, goals_for DESC, wins DESC
            LIMIT 2
          `).all(tournament.id) as { team_id: number }[];
          db.prepare(`
            UPDATE tournaments
            SET winner_team_id = ?, runner_up_team_id = ?, status = 'completed', updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(topTwo[0]?.team_id || null, topTwo[1]?.team_id || null, tournament.id);
        }
      }

      logAction(req.user.id, 'RESULT', 'tournament_matches', String(match.id), `Recorded match result ${scoreA}-${scoreB}`);
    })();
    invalidateCachePrefix('points:');

    const userIds = [
      ...getTeamMemberUserIds(match.team_a_id),
      ...getTeamMemberUserIds(match.team_b_id),
    ];
    notifyUsers(userIds, {
      type: 'match_result',
      title: 'Match Result Posted',
      message: `${tournament.name} (${match.round_name}): final score ${scoreA} - ${scoreB}.`,
      link: '/student/tournaments',
      entityType: 'tournament',
      entityId: tournament.id,
    });

    const updated = db.prepare(`
      SELECT t.*, w.name as winner_team_name, w.department_code as winner_department, ru.name as runner_up_team_name
      FROM tournaments t
      LEFT JOIN sports_teams w ON w.id = t.winner_team_id
      LEFT JOIN sports_teams ru ON ru.id = t.runner_up_team_id
      WHERE t.id = ?
    `).get(tournament.id);
    res.json(hydrateTournament(updated));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
