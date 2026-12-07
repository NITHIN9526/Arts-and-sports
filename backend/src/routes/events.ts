import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

router.get('/', authenticateToken, (req: any, res) => {
  const categoryId = req.query.category_id as string;
  const status = req.query.status as string;
  const search = req.query.search as string;
  const type = req.query.type as string; // 'individual' or 'group'
  const department = req.query.department as string;
  const semester = req.query.semester as string;

  try {
    let query = `
      SELECT e.*, c.name as category_name, c.color as category_color,
        COALESCE(ja_counts.cnt, 0) as judge_count,
        COALESCE(er_counts.cnt, 0) as participant_count
      FROM events e
      JOIN categories c ON e.category_id = c.id
      LEFT JOIN (
        SELECT event_id, COUNT(*) as cnt
        FROM judge_assignments
        GROUP BY event_id
      ) ja_counts ON ja_counts.event_id = e.id
      LEFT JOIN (
        SELECT event_id, COUNT(*) as cnt
        FROM event_registrations
        WHERE status IN ('registered','confirmed','pending_group')
        GROUP BY event_id
      ) er_counts ON er_counts.event_id = e.id
      WHERE e.is_active = 1
    `;
    const params: any[] = [];

    if (categoryId) { query += ' AND e.category_id = ?'; params.push(categoryId); }
    if (status) { query += ' AND e.status = ?'; params.push(status); }
    if (search) { query += ' AND (e.name LIKE ? OR e.venue LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
    if (type === 'individual') { query += ' AND e.group_size <= 1'; }
    else if (type === 'group') { query += ' AND e.group_size > 1'; }

    if (req.user.role === 'judge') {
      query += ' AND e.id IN (SELECT event_id FROM judge_assignments ja JOIN judges j ON ja.judge_id = j.id WHERE j.user_id = ?)';
      params.push(req.user.id);
    }

    const events = db.prepare(query).all(...params) as any[];

    let finalEvents = events.map(e => {
      if (e.allowed_semesters) {
        try { e.allowed_semesters = JSON.parse(e.allowed_semesters); } catch { e.allowed_semesters = []; }
      }
      if (e.allowed_departments) {
        try { e.allowed_departments = JSON.parse(e.allowed_departments); } catch { e.allowed_departments = []; }
      }
      return e;
    });

    if (department) {
      finalEvents = finalEvents.filter(e => {
        if (!e.allowed_departments || e.allowed_departments.length === 0) return true; // Open to all
        return e.allowed_departments.includes(department);
      });
    }

    if (semester) {
      const semNum = parseInt(semester);
      finalEvents = finalEvents.filter(e => {
        if (!e.allowed_semesters || e.allowed_semesters.length === 0) return true; // Open to all
        return e.allowed_semesters.includes(semNum);
      });
    }

    if (req.user.role === 'student') {
      const student = db.prepare('SELECT id, gender FROM students WHERE user_id = ?').get(req.user.id) as { id: number, gender: string };
      if (student) {
        finalEvents = finalEvents.filter(e => {
          const hasBoys = /\bboys\b/i.test(e.name);
          const hasGirls = /\bgirls\b/i.test(e.name);
          if (hasBoys && !hasGirls && student.gender !== 'male') return false;
          if (hasGirls && !hasBoys && student.gender !== 'female') return false;
          return true;
        });

        const regs = db.prepare(
          `SELECT event_id, status, approval_status FROM event_registrations
           WHERE student_id = ? AND status NOT IN ('withdrawn')`
        ).all(student.id) as any[];
        const regMap = new Map(regs.map(r => [r.event_id, { status: r.status, approval_status: r.approval_status }]));
        finalEvents.forEach(e => {
          e.is_registered = regMap.has(e.id);
          e.registration_status = regMap.get(e.id)?.status || null;
          e.approval_status = regMap.get(e.id)?.approval_status || null;
        });
      }
    }

    if (req.query.page !== undefined || req.query.limit !== undefined) {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.max(1, Math.min(200, parseInt(String(req.query.limit || '20'), 10) || 20));
      const offset = (page - 1) * limit;
      return res.json({
        data: finalEvents.slice(offset, offset + limit),
        total: finalEvents.length,
        page,
        limit,
      });
    }

    res.json(finalEvents);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/:id', authenticateToken, (req: any, res) => {
  try {
    const event = db.prepare(`
      SELECT e.*, c.name as category_name
      FROM events e JOIN categories c ON e.category_id = c.id
      WHERE e.id = ?
    `).get(req.params.id) as any;
    
    if (!event) return res.status(404).json({ error: 'Not found' });

    if (event.allowed_semesters) {
      try { event.allowed_semesters = JSON.parse(event.allowed_semesters); } catch { event.allowed_semesters = []; }
    }
    if (event.allowed_departments) {
      try { event.allowed_departments = JSON.parse(event.allowed_departments); } catch { event.allowed_departments = []; }
    }

    const canViewRoster = ['admin', 'superadmin'].includes(req.user.role) ||
      (req.user.role === 'judge' && !!db.prepare(`
        SELECT 1 FROM judge_assignments ja
        JOIN judges j ON j.id = ja.judge_id
        WHERE ja.event_id = ? AND j.user_id = ?
      `).get(event.id, req.user.id));

    if (canViewRoster) {
      event.judges = db.prepare(`
        SELECT j.id, j.name
        FROM judge_assignments ja JOIN judges j ON ja.judge_id = j.id
        WHERE ja.event_id = ?
      `).all(event.id);
      event.participants = db.prepare(`
        SELECT s.id, s.name, s.chest_number, er.status as registration_status, er.approval_status
        FROM event_registrations er JOIN students s ON er.student_id = s.id
        WHERE er.event_id = ?
      `).all(event.id);
    } else {
      event.judges = [];
      event.participants = [];
    }

    if (event.results_finalized) {
      event.results_summary = db.prepare(`
        SELECT s.name, s.chest_number, r.final_score, r.position, r.points_awarded
        FROM results r JOIN students s ON r.student_id = s.id
        WHERE r.event_id = ? ORDER BY r.position ASC
      `).all(event.id);
    }

    res.json(event);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, category_id, date, time, venue, max_participants, group_size, allowed_semesters, allowed_departments, first_place_points, second_place_points, third_place_points, participation_points, academic_year, registration_deadline } = req.body;
  if (!name || !category_id) return res.status(400).json({ error: 'Name and category are required' });
  
  try {
    const yearRow = db.prepare("SELECT value FROM system_settings WHERE key = 'academic_year'").get() as { value: string } | undefined;
    const info = db.prepare(`
      INSERT INTO events (name, category_id, date, time, venue, max_participants, group_size, allowed_semesters, allowed_departments, first_place_points, second_place_points, third_place_points, participation_points, academic_year, registration_deadline, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(name, category_id, date, time, venue, max_participants ?? 50, group_size ?? 1, allowed_semesters ? JSON.stringify(allowed_semesters) : null, allowed_departments ? JSON.stringify(allowed_departments) : null, first_place_points ?? 5, second_place_points ?? 3, third_place_points ?? 1, participation_points ?? 0, academic_year || yearRow?.value || '2026-2027', registration_deadline || null, req.user.id);
    
    logAction(req.user.id, 'CREATE', 'events', info.lastInsertRowid.toString(), `Created event ${name}`);
    invalidateCachePrefix('points:');
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  if (db.prepare('SELECT 1 FROM scores WHERE event_id=?').get(req.params.id)) return res.status(409).json({ error: 'Event rules are locked after scoring begins' });
  const { name, category_id, date, time, venue, max_participants, group_size, allowed_semesters, allowed_departments, status, first_place_points, second_place_points, third_place_points, participation_points, academic_year, registration_deadline } = req.body;
  try {
    const info = db.prepare(`
      UPDATE events SET name = ?, category_id = ?, date = ?, time = ?, venue = ?, max_participants = ?, group_size = COALESCE(?, group_size), allowed_semesters = COALESCE(?, allowed_semesters), allowed_departments = COALESCE(?, allowed_departments), status = COALESCE(?, status),
        first_place_points = ?, second_place_points = ?, third_place_points = ?, participation_points = ?,
        academic_year = COALESCE(?, academic_year), registration_deadline = COALESCE(?, registration_deadline)
      WHERE id = ?
    `).run(name, category_id, date, time, venue, max_participants, group_size, allowed_semesters ? JSON.stringify(allowed_semesters) : null, allowed_departments ? JSON.stringify(allowed_departments) : null, status, first_place_points, second_place_points, third_place_points, participation_points, academic_year ?? null, registration_deadline ?? null, req.params.id);
    
    if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
    invalidateCachePrefix('points:');
    logAction(req.user.id, 'UPDATE', 'events', req.params.id, `Updated event ${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    db.prepare('UPDATE events SET is_active = 0 WHERE id = ?').run(req.params.id);
    invalidateCachePrefix('points:');
    logAction(req.user.id, 'DELETE', 'events', req.params.id, `Deactivated event ${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/bulk-delete', authenticateToken, requireAdmin, (req: any, res) => {
  const { eventIds } = req.body;
  if (!Array.isArray(eventIds) || eventIds.length === 0) {
    return res.status(400).json({ error: 'eventIds array is required' });
  }

  try {
    db.transaction(() => {
      for (const id of eventIds) {
        db.prepare('UPDATE events SET is_active = 0 WHERE id = ?').run(id);
      }
    })();
    logAction(req.user.id, 'DELETE', 'events', 'multiple', `Bulk deactivated ${eventIds.length} events`);
    invalidateCachePrefix('points:');
    res.json({ success: true, count: eventIds.length });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/:id/judges', authenticateToken, requireAdmin, (req: any, res) => {
  const { judgeId } = req.body;
  if (!judgeId) return res.status(400).json({ error: 'judgeId required' });
  try {
    const count = db.prepare('SELECT COUNT(*) as count FROM judge_assignments WHERE event_id = ?').get(req.params.id) as { count: number };
    if (count.count >= 5) return res.status(400).json({ error: 'Maximum 5 judges allowed' });

    db.prepare('INSERT INTO judge_assignments (judge_id, event_id) VALUES (?, ?)').run(judgeId, req.params.id);
    logAction(req.user.id, 'CREATE', 'judge_assignments', `${judgeId}-${req.params.id}`, `Assigned judge ${judgeId} to event ${req.params.id}`);
    res.status(201).json({ success: true });
  } catch (e: any) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(400).json({ error: 'Already assigned' });
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id/judges/:judgeId', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    db.prepare('DELETE FROM judge_assignments WHERE event_id = ? AND judge_id = ?').run(req.params.id, req.params.judgeId);
    logAction(req.user.id, 'DELETE', 'judge_assignments', `${req.params.judgeId}-${req.params.id}`, `Removed judge ${req.params.judgeId} from event ${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

