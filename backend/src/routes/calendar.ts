import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

const VALID_TYPES = ['arts', 'sports', 'track', 'tournament', 'deadline', 'general'] as const;

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function parseMinutes(t?: string | null): number | null {
  if (!t || !/^\d{2}:\d{2}$/.test(t.trim())) return null;
  const [hh, mm] = t.trim().split(':').map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function timesOverlap(s1: number, e1: number, s2: number, e2: number): boolean {
  return s1 < e2 && s2 < e1;
}

function checkVenueScheduleOverlap(params: {
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  venue?: string | null;
  excludeCalendarId?: number;
}): string | null {
  const cleanVenue = params.venue?.trim().toLowerCase();
  const startMin = parseMinutes(params.startTime);
  if (!cleanVenue || startMin === null) return null;
  const endMin = parseMinutes(params.endTime) ?? (startMin + 60);

  const calConflicts = db.prepare(`
    SELECT id, title, start_time, end_time
    FROM calendar_events
    WHERE is_active = 1 AND event_date = ? AND LOWER(TRIM(venue)) = ? ${params.excludeCalendarId ? 'AND id != ?' : ''}
  `).all(...(params.excludeCalendarId ? [params.date, cleanVenue, params.excludeCalendarId] : [params.date, cleanVenue])) as any[];

  for (const row of calConflicts) {
    const rs = parseMinutes(row.start_time);
    if (rs === null) continue;
    const re = parseMinutes(row.end_time) ?? (rs + 60);
    if (timesOverlap(startMin, endMin, rs, re)) {
      return `Schedule overlaps with calendar event "${row.title}" at ${params.venue} (${row.start_time})`;
    }
  }

  const evConflicts = db.prepare(`
    SELECT id, name, time
    FROM events
    WHERE is_active = 1 AND status != 'cancelled' AND date = ? AND LOWER(TRIM(venue)) = ?
  `).all(params.date, cleanVenue) as any[];
  for (const row of evConflicts) {
    const rs = parseMinutes(row.time);
    if (rs === null) continue;
    if (timesOverlap(startMin, endMin, rs, rs + 60)) {
      return `Schedule overlaps with event "${row.name}" at ${params.venue} (${row.time})`;
    }
  }

  const matchConflicts = db.prepare(`
    SELECT tm.id, tm.round_name, tm.match_time, t.name as tournament_name
    FROM tournament_matches tm
    JOIN tournaments t ON t.id = tm.tournament_id
    WHERE t.status != 'cancelled' AND tm.status NOT IN ('bye','cancelled') AND tm.match_date = ? AND LOWER(TRIM(tm.venue)) = ?
  `).all(params.date, cleanVenue) as any[];
  for (const row of matchConflicts) {
    const rs = parseMinutes(row.match_time);
    if (rs === null) continue;
    if (timesOverlap(startMin, endMin, rs, rs + 60)) {
      return `Schedule overlaps with match "${row.tournament_name} (${row.round_name})" at ${params.venue} (${row.match_time})`;
    }
  }

  return null;
}

function mapCategoryToType(categoryName: string): string {
  const lower = (categoryName || '').toLowerCase();
  if (lower.includes('art')) return 'arts';
  if (lower.includes('track')) return 'track';
  if (lower.includes('sport')) return 'sports';
  return 'general';
}

// GET /api/calendar — Unified centralized calendar of Arts events, Sports tournaments/matches, deadlines, and custom calendar entries
router.get('/', authenticateToken, (req: any, res) => {
  const department = typeof req.query.department === 'string' ? req.query.department.trim().toUpperCase() : '';
  const eventType = typeof req.query.event_type === 'string' ? req.query.event_type.trim().toLowerCase() : '';
  const exactDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const fromDate = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const toDate = typeof req.query.to === 'string' ? req.query.to.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  try {
    const items: any[] = [];

    // 1. Custom calendar entries
    const calRows = db.prepare(`
      SELECT * FROM calendar_events
      WHERE is_active = 1
      ORDER BY event_date ASC, COALESCE(start_time, '23:59') ASC
    `).all() as any[];

    for (const c of calRows) {
      items.push({
        uid: `cal-${c.id}`,
        source: 'calendar',
        calendar_id: c.id,
        title: c.title,
        event_type: c.event_type,
        department_code: c.department_code || null,
        allowed_departments: c.department_code ? [c.department_code] : [],
        date: c.event_date,
        end_date: c.end_date || c.event_date,
        start_time: c.start_time || null,
        end_time: c.end_time || null,
        venue: c.venue || null,
        description: c.description || null,
        status: 'scheduled',
        editable: true,
      });
    }

    // 2. Competition events & registration deadlines
    const evRows = db.prepare(`
      SELECT e.*, c.name as category_name
      FROM events e
      JOIN categories c ON c.id = e.category_id
      WHERE e.is_active = 1 AND e.status != 'cancelled'
    `).all() as any[];

    for (const e of evRows) {
      let allowedDepts: string[] = [];
      if (e.allowed_departments) {
        try {
          const parsed = JSON.parse(e.allowed_departments);
          if (Array.isArray(parsed)) allowedDepts = parsed;
        } catch { /* ignore */ }
      }
      const mappedType = mapCategoryToType(e.category_name);
      if (e.date) {
        items.push({
          uid: `event-${e.id}`,
          source: 'event',
          event_id: e.id,
          title: e.name,
          event_type: mappedType,
          category_name: e.category_name,
          department_code: allowedDepts.length === 1 ? allowedDepts[0] : null,
          allowed_departments: allowedDepts,
          date: e.date,
          end_date: e.date,
          start_time: e.time || null,
          end_time: null,
          venue: e.venue || null,
          description: `${e.category_name} · Max ${e.max_participants} participants`,
          status: e.status,
          editable: false,
        });
      }
      if (e.registration_deadline) {
        items.push({
          uid: `deadline-${e.id}`,
          source: 'deadline',
          event_id: e.id,
          title: `Registration Deadline: ${e.name}`,
          event_type: 'deadline',
          category_name: e.category_name,
          department_code: allowedDepts.length === 1 ? allowedDepts[0] : null,
          allowed_departments: allowedDepts,
          date: e.registration_deadline,
          end_date: e.registration_deadline,
          start_time: '23:59',
          end_time: null,
          venue: e.venue || 'Online Portal',
          description: `Final date to register for ${e.name}`,
          status: e.status,
          editable: false,
        });
      }
    }

    // 3. Tournament schedules & matches
    const matchRows = db.prepare(`
      SELECT tm.*, t.name as tournament_name, t.sport, t.format, t.department_scope,
             ta.name as team_a_name, ta.department_code as team_a_dept,
             tb.name as team_b_name, tb.department_code as team_b_dept
      FROM tournament_matches tm
      JOIN tournaments t ON t.id = tm.tournament_id
      LEFT JOIN sports_teams ta ON ta.id = tm.team_a_id
      LEFT JOIN sports_teams tb ON tb.id = tm.team_b_id
      WHERE t.status != 'cancelled' AND tm.status NOT IN ('bye','cancelled') AND tm.match_date IS NOT NULL
    `).all() as any[];

    for (const m of matchRows) {
      const depts = [m.team_a_dept, m.team_b_dept].filter(Boolean);
      items.push({
        uid: `match-${m.id}`,
        source: 'tournament_match',
        tournament_id: m.tournament_id,
        match_id: m.id,
        title: `${m.tournament_name}: ${m.team_a_name || 'TBD'} vs ${m.team_b_name || 'TBD'}`,
        event_type: 'tournament',
        sport: m.sport,
        department_code: depts.length === 1 ? depts[0] : null,
        allowed_departments: depts,
        date: m.match_date,
        end_date: m.match_date,
        start_time: m.match_time || null,
        end_time: null,
        venue: m.venue || null,
        description: `${m.sport} · ${m.round_name}`,
        status: m.status,
        editable: false,
      });
    }

    // Also include tournament start dates that have no matches scheduled yet
    const tourneyRows = db.prepare(`
      SELECT t.*
      FROM tournaments t
      WHERE t.status != 'cancelled' AND t.start_date IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM tournament_matches tm WHERE tm.tournament_id = t.id AND tm.match_date IS NOT NULL)
    `).all() as any[];
    for (const t of tourneyRows) {
      let scope: string[] = [];
      if (t.department_scope) {
        try {
          const parsed = JSON.parse(t.department_scope);
          if (Array.isArray(parsed)) scope = parsed;
        } catch { /* ignore */ }
      }
      items.push({
        uid: `tourney-${t.id}`,
        source: 'tournament',
        tournament_id: t.id,
        title: `${t.name} (${t.sport})`,
        event_type: 'tournament',
        sport: t.sport,
        department_code: scope.length === 1 ? scope[0] : null,
        allowed_departments: scope,
        date: t.start_date,
        end_date: t.end_date || t.start_date,
        start_time: null,
        end_time: null,
        venue: t.venue || null,
        description: `${t.format} tournament`,
        status: t.status,
        editable: false,
      });
    }

    const filtered = items.filter(item => {
      if (eventType && item.event_type !== eventType) return false;
      if (department) {
        const depts: string[] = item.allowed_departments || [];
        if (depts.length > 0 && !depts.includes(department)) return false;
      }
      if (exactDate && item.date !== exactDate) return false;
      if (fromDate && item.date < fromDate) return false;
      if (toDate && item.date > toDate) return false;
      if (search) {
        const hay = `${item.title} ${item.venue || ''} ${item.description || ''} ${item.event_type}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    filtered.sort((a, b) =>
      String(a.date).localeCompare(String(b.date)) ||
      String(a.start_time || '23:59').localeCompare(String(b.start_time || '23:59')) ||
      String(a.title).localeCompare(String(b.title))
    );

    res.json(filtered);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/calendar — Admin creates a calendar event with date/time & venue overlap validation
router.post('/', authenticateToken, requireAdmin, (req: any, res) => {
  const { title, event_type, department_code, event_date, end_date, start_time, end_time, venue, description } = req.body || {};

  if (typeof title !== 'string' || title.trim().length < 2) {
    return res.status(400).json({ error: 'Event title is required' });
  }
  if (!VALID_TYPES.includes(event_type)) {
    return res.status(400).json({ error: 'Invalid calendar event type' });
  }
  if (typeof event_date !== 'string' || !isValidIsoDate(event_date.trim())) {
    return res.status(400).json({ error: 'Valid event_date (YYYY-MM-DD) is required' });
  }
  if (end_date) {
    if (typeof end_date !== 'string' || !isValidIsoDate(end_date.trim())) {
      return res.status(400).json({ error: 'Invalid end_date format (YYYY-MM-DD)' });
    }
    if (end_date.trim() < event_date.trim()) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date' });
    }
  }
  if (start_time && parseMinutes(start_time) === null) {
    return res.status(400).json({ error: 'Invalid start_time (expected HH:MM)' });
  }
  if (end_time && parseMinutes(end_time) === null) {
    return res.status(400).json({ error: 'Invalid end_time (expected HH:MM)' });
  }
  if (start_time && end_time && parseMinutes(end_time)! <= parseMinutes(start_time)!) {
    return res.status(400).json({ error: 'End time must be after start time' });
  }

  const overlapError = checkVenueScheduleOverlap({
    date: event_date.trim(),
    startTime: start_time,
    endTime: end_time,
    venue,
  });
  if (overlapError) {
    return res.status(409).json({ error: overlapError });
  }

  try {
    const yearRow = db.prepare("SELECT value FROM system_settings WHERE key = 'academic_year'").get() as { value: string } | undefined;
    const info = db.prepare(`
      INSERT INTO calendar_events (title, event_type, department_code, event_date, end_date, start_time, end_time, venue, description, academic_year, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      title.trim(),
      event_type,
      department_code ? String(department_code).trim().toUpperCase() : null,
      event_date.trim(),
      end_date ? end_date.trim() : event_date.trim(),
      start_time?.trim() || null,
      end_time?.trim() || null,
      venue?.trim() || null,
      description?.trim() || null,
      yearRow?.value || '2026-2027',
      req.user.id
    );

    logAction(req.user.id, 'CREATE', 'calendar_events', String(info.lastInsertRowid), `Scheduled calendar item "${title.trim()}" on ${event_date.trim()}`);
    const created = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// PUT /api/calendar/:id — Admin updates a calendar event
router.put('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const existing = db.prepare('SELECT * FROM calendar_events WHERE id = ? AND is_active = 1').get(req.params.id) as any;
    if (!existing) return res.status(404).json({ error: 'Calendar event not found' });

    const { title, event_type, department_code, event_date, end_date, start_time, end_time, venue, description } = req.body || {};
    const nextTitle = typeof title === 'string' && title.trim() ? title.trim() : existing.title;
    const nextType = event_type !== undefined ? event_type : existing.event_type;
    if (!VALID_TYPES.includes(nextType)) return res.status(400).json({ error: 'Invalid calendar event type' });

    const nextDate = event_date !== undefined ? String(event_date).trim() : existing.event_date;
    if (!isValidIsoDate(nextDate)) return res.status(400).json({ error: 'Invalid event_date (YYYY-MM-DD)' });

    const nextEndDate = end_date !== undefined ? (end_date ? String(end_date).trim() : nextDate) : existing.end_date;
    if (nextEndDate && (!isValidIsoDate(nextEndDate) || nextEndDate < nextDate)) {
      return res.status(400).json({ error: 'End date must be valid and on or after event_date' });
    }

    const nextStart = start_time !== undefined ? (start_time?.trim() || null) : existing.start_time;
    const nextEnd = end_time !== undefined ? (end_time?.trim() || null) : existing.end_time;
    if (nextStart && parseMinutes(nextStart) === null) return res.status(400).json({ error: 'Invalid start_time' });
    if (nextEnd && parseMinutes(nextEnd) === null) return res.status(400).json({ error: 'Invalid end_time' });
    if (nextStart && nextEnd && parseMinutes(nextEnd)! <= parseMinutes(nextStart)!) {
      return res.status(400).json({ error: 'End time must be after start time' });
    }

    const nextVenue = venue !== undefined ? (venue?.trim() || null) : existing.venue;
    const overlapError = checkVenueScheduleOverlap({
      date: nextDate,
      startTime: nextStart,
      endTime: nextEnd,
      venue: nextVenue,
      excludeCalendarId: existing.id,
    });
    if (overlapError) return res.status(409).json({ error: overlapError });

    db.prepare(`
      UPDATE calendar_events
      SET title = ?, event_type = ?, department_code = ?, event_date = ?, end_date = ?,
          start_time = ?, end_time = ?, venue = ?, description = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      nextTitle,
      nextType,
      department_code !== undefined ? (department_code ? String(department_code).trim().toUpperCase() : null) : existing.department_code,
      nextDate,
      nextEndDate,
      nextStart,
      nextEnd,
      nextVenue,
      description !== undefined ? (description?.trim() || null) : existing.description,
      existing.id
    );

    logAction(req.user.id, 'UPDATE', 'calendar_events', String(existing.id), `Updated calendar event "${nextTitle}"`);
    res.json(db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(existing.id));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/calendar/:id — Admin removes a calendar event
router.delete('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const info = db.prepare('UPDATE calendar_events SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND is_active = 1').run(req.params.id);
    if (!info.changes) return res.status(404).json({ error: 'Calendar event not found' });
    logAction(req.user.id, 'DELETE', 'calendar_events', String(req.params.id), `Removed calendar event #${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
