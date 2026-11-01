import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

// ─── Helper: get student row from logged-in user ─────────────────────────────
function getMyStudent(userId: number): { id: number; gender: string; department_code: string; semester: number } | undefined {
  return db.prepare('SELECT id, gender, department_code, semester FROM students WHERE user_id = ?').get(userId) as any;
}

// ─── POST /group-registrations/event/:eventId ─────────────────────────────────
// Leader creates a group and invites members by PRN list
router.post('/event/:eventId', authenticateToken, requireStudent, (req: any, res) => {
  const { prns, team_name } = req.body; // array of PRN strings (excluding leader)
  if (!Array.isArray(prns)) return res.status(400).json({ error: 'prns must be an array' });

  try {
    const leader = getMyStudent(req.user.id);
    if (!leader) return res.status(404).json({ error: 'Student profile not found' });

    const event = db.prepare(`
      SELECT e.*, c.name as category_name 
      FROM events e 
      JOIN categories c ON e.category_id = c.id 
      WHERE e.id = ? AND e.is_active = 1
    `).get(req.params.eventId) as any;
    if (!event) return res.status(404).json({ error: 'Event not found' });
    if (event.group_size <= 1) return res.status(400).json({ error: 'This is not a group event' });
    if (event.status !== 'upcoming') return res.status(400).json({ error: 'Event is not upcoming' });

    if (event.allowed_semesters) {
      try {
        const allowed = JSON.parse(event.allowed_semesters);
        if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(leader.semester)) {
          return res.status(400).json({ error: `Event is restricted to specific semesters. You (leader) are in Semester ${leader.semester || 1}.` });
        }
      } catch (e) {}
    }

    if (event.allowed_departments) {
      try {
        const allowedDepts = JSON.parse(event.allowed_departments);
        if (Array.isArray(allowedDepts) && allowedDepts.length > 0 && !allowedDepts.includes(leader.department_code)) {
          return res.status(400).json({ error: `Event is restricted to specific departments. Your department (${leader.department_code || 'None'}) is not eligible.` });
        }
      } catch (e) {}
    }

    const expectedMemberCount = event.group_size - 1; // leader is already 1
    if (prns.length !== expectedMemberCount) {
      return res.status(400).json({ error: `You must invite exactly ${expectedMemberCount} member(s) (group size is ${event.group_size})` });
    }

    if (team_name) {
      const existingTeam = db.prepare('SELECT id FROM group_registrations WHERE event_id = ? AND team_name = ? COLLATE NOCASE').get(req.params.eventId, team_name.trim());
      if (existingTeam) return res.status(400).json({ error: 'This team name is already taken for this event' });
    }

    // Check leader isn't already registered or in a group for this event
    const existingReg = db.prepare('SELECT id FROM event_registrations WHERE student_id = ? AND event_id = ?').get(leader.id, req.params.eventId);
    if (existingReg) return res.status(400).json({ error: 'You are already registered or have a pending group for this event' });

    // Resolve PRNs → student rows
    // Resolve PRNs → student rows
    const memberStudents: { id: number; name: string; prn: string; department_code: string; semester: number }[] = [];
    for (const prn of prns) {
      const s = db.prepare('SELECT id, name, prn, department_code, semester FROM students WHERE prn = ?').get(prn.trim()) as any;
      if (!s) return res.status(400).json({ error: `No student found with PRN: ${prn}` });
      if (s.id === leader.id) return res.status(400).json({ error: 'You cannot invite yourself' });
      
      if (event.allowed_semesters) {
        try {
          const allowed = JSON.parse(event.allowed_semesters);
          if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(s.semester)) {
            return res.status(400).json({ error: `Event is restricted to specific semesters. ${s.name} is in Semester ${s.semester || 1}.` });
          }
        } catch (e) {}
      }

      if (event.allowed_departments) {
        try {
          const allowedDepts = JSON.parse(event.allowed_departments);
          if (Array.isArray(allowedDepts) && allowedDepts.length > 0 && !allowedDepts.includes(s.department_code)) {
            return res.status(400).json({ error: `Event is restricted to specific departments. ${s.name}'s department (${s.department_code || 'None'}) is not eligible.` });
          }
        } catch (e) {}
      }
      
      memberStudents.push(s);
    }

    // Check for duplicate PRNs
    const memberIds = memberStudents.map(m => m.id);
    if (new Set(memberIds).size !== memberIds.length) {
      return res.status(400).json({ error: 'Duplicate PRNs in invitation list' });
    }

    // Check none of the members are already registered for this event
    for (const m of memberStudents) {
      const r = db.prepare('SELECT id FROM event_registrations WHERE student_id = ? AND event_id = ?').get(m.id, req.params.eventId);
      if (r) return res.status(400).json({ error: `${m.name} is already registered or has a pending invite for this event` });
    }

    // Check total participant capacity
    const currentCount = (db.prepare('SELECT COUNT(*) as c FROM event_registrations WHERE event_id = ?').get(req.params.eventId) as any).c;
    if (currentCount + event.group_size > event.max_participants) {
      return res.status(400).json({ error: 'Not enough spots available for your group' });
    }

    db.transaction(() => {
      // Create group registration record
      const groupRes = db.prepare(
        'INSERT INTO group_registrations (event_id, leader_student_id, team_name, status) VALUES (?, ?, ?, ?)'
      ).run(req.params.eventId, leader.id, team_name ? team_name.trim() : null, 'pending');
      const groupId = groupRes.lastInsertRowid;

      // Add leader as accepted member + event_registration (pending_group)
      db.prepare('INSERT INTO group_members (group_id, student_id, status) VALUES (?, ?, ?)').run(groupId, leader.id, 'accepted');
      db.prepare("INSERT INTO event_registrations (student_id, event_id, status, approval_status) VALUES (?, ?, ?, 'pending')").run(leader.id, req.params.eventId, 'pending_group');

      // Add invited members as pending + event_registration (pending_group)
      for (const m of memberStudents) {
        db.prepare('INSERT INTO group_members (group_id, student_id, status) VALUES (?, ?, ?)').run(groupId, m.id, 'pending');
        db.prepare("INSERT INTO event_registrations (student_id, event_id, status, approval_status) VALUES (?, ?, ?, 'pending')").run(m.id, req.params.eventId, 'pending_group');
      }
    })();

    logAction(req.user.id, 'CREATE', 'group_registrations', req.params.eventId, `Created group for event ${req.params.eventId}`);
    res.status(201).json({ success: true });
  } catch (e: any) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(400).json({ error: 'You already have a group registration for this event' });
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// ─── GET /group-registrations/my-invitations ──────────────────────────────────
// Student sees all their pending group invitations
router.get('/my-invitations', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = getMyStudent(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const invitations = db.prepare(`
      SELECT 
        gm.id as member_id,
        gr.id as group_id,
        gr.event_id,
        gr.team_name,
        e.name as event_name,
        e.date as event_date,
        e.group_size,
        c.name as category_name,
        sl.name as leader_name,
        sl.chest_number as leader_chest,
        gm.status,
        gm.invited_at
      FROM group_members gm
      JOIN group_registrations gr ON gm.group_id = gr.id
      JOIN events e ON gr.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      JOIN students sl ON gr.leader_student_id = sl.id
      WHERE gm.student_id = ? AND gm.status = 'pending' AND gr.status = 'pending'
    `).all(student.id) as any[];

    // For each invitation, attach the list of other members
    const result = invitations.map((inv: any) => {
      const members = db.prepare(`
        SELECT s.name, s.chest_number, gm.status
        FROM group_members gm
        JOIN students s ON gm.student_id = s.id
        WHERE gm.group_id = ?
      `).all(inv.group_id);
      return { ...inv, members };
    });

    res.json(result);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// ─── POST /group-registrations/:groupId/respond ───────────────────────────────
// Member accepts or declines a group invitation
router.post('/:groupId/respond', authenticateToken, requireStudent, (req: any, res) => {
  const { action } = req.body; // 'accept' | 'decline'
  if (action !== 'accept' && action !== 'decline') {
    return res.status(400).json({ error: 'action must be "accept" or "decline"' });
  }

  try {
    const student = getMyStudent(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const group = db.prepare('SELECT * FROM group_registrations WHERE id = ?').get(req.params.groupId) as any;
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (group.status !== 'pending') return res.status(400).json({ error: 'This group registration is no longer pending' });

    const myMembership = db.prepare('SELECT * FROM group_members WHERE group_id = ? AND student_id = ?').get(req.params.groupId, student.id) as any;
    if (!myMembership) return res.status(403).json({ error: 'You are not a member of this group' });
    if (myMembership.status !== 'pending') return res.status(400).json({ error: 'You have already responded to this invitation' });

    db.transaction(() => {
      if (action === 'decline') {
        // Cancel the entire group — mark group as cancelled
        db.prepare('UPDATE group_registrations SET status = ? WHERE id = ?').run('cancelled', group.id);

        // Remove all pending_group event_registrations for this group
        const members = db.prepare('SELECT student_id FROM group_members WHERE group_id = ?').all(group.id) as any[];
        for (const m of members) {
          db.prepare("DELETE FROM event_registrations WHERE student_id = ? AND event_id = ? AND status = 'pending_group'").run(m.student_id, group.event_id);
        }

        // Mark member as declined for the record
        db.prepare("UPDATE group_members SET status = 'declined', responded_at = CURRENT_TIMESTAMP WHERE group_id = ? AND student_id = ?")
          .run(group.id, student.id);
      } else {
        // Accept this member
        db.prepare("UPDATE group_members SET status = 'accepted', responded_at = CURRENT_TIMESTAMP WHERE group_id = ? AND student_id = ?")
          .run(group.id, student.id);

        // Check if all members have accepted
        const pendingCount = (db.prepare("SELECT COUNT(*) as c FROM group_members WHERE group_id = ? AND status = 'pending'").get(group.id) as any).c;
        if (pendingCount === 0) {
          // All accepted — finalize group
          db.prepare("UPDATE group_registrations SET status = 'complete' WHERE id = ?").run(group.id);

          // Update all pending_group event_registrations to registered
          const members = db.prepare('SELECT student_id FROM group_members WHERE group_id = ?').all(group.id) as any[];
          for (const m of members) {
            db.prepare("UPDATE event_registrations SET status = 'registered' WHERE student_id = ? AND event_id = ? AND status = 'pending_group'").run(m.student_id, group.event_id);
          }
        }
      }
    })();

    logAction(req.user.id, 'UPDATE', 'group_members', req.params.groupId, `${action}d group invitation for event ${group.event_id}`);
    res.json({ success: true, action });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// ─── DELETE /group-registrations/:groupId ─────────────────────────────────────
// Leader cancels their group registration
router.delete('/:groupId', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = getMyStudent(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const group = db.prepare('SELECT * FROM group_registrations WHERE id = ?').get(req.params.groupId) as any;
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (group.leader_student_id !== student.id) return res.status(403).json({ error: 'Only the group leader can cancel the registration' });
    if (group.status === 'cancelled') return res.status(400).json({ error: 'Group is already cancelled' });

    db.transaction(() => {
      db.prepare('UPDATE group_registrations SET status = ? WHERE id = ?').run('cancelled', group.id);
      const members = db.prepare('SELECT student_id FROM group_members WHERE group_id = ?').all(group.id) as any[];
      for (const m of members) {
        db.prepare("DELETE FROM event_registrations WHERE student_id = ? AND event_id = ? AND status = 'pending_group'").run(m.student_id, group.event_id);
      }
    })();

    logAction(req.user.id, 'DELETE', 'group_registrations', req.params.groupId, `Leader cancelled group for event ${group.event_id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// ─── GET /group-registrations/event/:eventId (admin) ─────────────────────────
router.get('/event/:eventId', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const groups = db.prepare(`
      SELECT gr.*, s.name as leader_name, s.chest_number as leader_chest
      FROM group_registrations gr
      JOIN students s ON gr.leader_student_id = s.id
      WHERE gr.event_id = ?
      ORDER BY gr.created_at DESC
    `).all(req.params.eventId) as any[];

    const result = groups.map((g: any) => {
      const members = db.prepare(`
        SELECT s.name, s.chest_number, s.prn, gm.status
        FROM group_members gm
        JOIN students s ON gm.student_id = s.id
        WHERE gm.group_id = ?
      `).all(g.id);
      return { ...g, members };
    });

    res.json(result);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// ─── GET /group-registrations/my-groups ──────────────────────────────────────
// Student sees groups they lead (with member statuses)
router.get('/my-groups', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const student = getMyStudent(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const groups = db.prepare(`
      SELECT gr.*, e.name as event_name, e.date as event_date, e.group_size, c.name as category_name
      FROM group_registrations gr
      JOIN events e ON gr.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE gr.leader_student_id = ? AND gr.status != 'cancelled'
    `).all(student.id) as any[];

    const result = groups.map((g: any) => {
      const members = db.prepare(`
        SELECT s.name, s.chest_number, gm.status, gm.student_id
        FROM group_members gm
        JOIN students s ON gm.student_id = s.id
        WHERE gm.group_id = ?
      `).all(g.id);
      return { ...g, members };
    });

    res.json(result);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// ─── GET /group-registrations/lookup-prn/:prn ───────────────────────────────
// Look up a student name by PRN (for the invitation form UX)
router.get('/lookup-prn/:prn', authenticateToken, requireStudent, (req: any, res) => {
  try {
    const prn = String(req.params.prn || '').trim();
    if (!/^[A-Za-z0-9-]{4,32}$/.test(prn)) return res.status(400).json({ error: 'Invalid PRN format' });
    const student = db.prepare('SELECT id, name FROM students WHERE prn = ?').get(prn) as any;
    if (!student) return res.status(404).json({ error: 'No student found with this PRN' });
    res.json(student);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

