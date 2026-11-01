import express from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireJudge } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, (req, res) => {
  const search = req.query.search as string;
  const status = req.query.status as string; // 'active' or 'inactive'
  
  try {
    let where = 'WHERE 1=1';
    const params: any[] = [];
    
    if (search) {
      where += ` AND (j.name LIKE ? OR j.phone LIKE ? OR j.email LIKE ? OR u.username LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status === 'active') { where += ` AND u.is_active = 1`; }
    if (status === 'inactive') { where += ` AND u.is_active = 0`; }

    const judges = db.prepare(`
      SELECT j.*, u.username, u.is_active 
      FROM judges j 
      JOIN users u ON j.user_id = u.id
      ${where}
      ORDER BY j.name ASC
    `).all(...params) as any[];

    const assignments = db.prepare(`
      SELECT ja.judge_id, e.id as event_id, e.name as event_name, c.name as category_name
      FROM judge_assignments ja
      JOIN events e ON ja.event_id = e.id
      JOIN categories c ON e.category_id = c.id
    `).all() as any[];

    for (const judge of judges) {
      judge.assigned_events = assignments.filter(a => a.judge_id === judge.id);
    }
    res.json(judges);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/my/events', authenticateToken, requireJudge, (req: any, res) => {
  try {
    const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number };
    if (!judge) return res.status(404).json({ error: 'Judge profile not found' });

    const events = db.prepare(`
      SELECT e.*, c.name as category_name,
        (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id) as participant_count
      FROM judge_assignments ja
      JOIN events e ON ja.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE ja.judge_id = ?
    `).all(judge.id);

    res.json(events);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/available-users', authenticateToken, requireAdmin, (req, res) => {
  try {
    const users = db.prepare(`
      SELECT id, username, email, username as name, role
      FROM users
      WHERE role NOT IN ('admin', 'superadmin', 'student')
        AND is_active = 1
        AND id NOT IN (SELECT user_id FROM judges)
    `).all();
    res.json(users);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

// Judges can view and update only their own contact profile.
router.get('/my/profile', authenticateToken, requireJudge, (req: any, res) => {
  try {
    const profile = db.prepare(`
      SELECT j.id, j.name, j.email, j.phone, u.username
      FROM judges j JOIN users u ON u.id = j.user_id
      WHERE j.user_id = ?
    `).get(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Judge profile not found' });
    res.json(profile);
  } catch {
    res.status(500).json({ error: 'Failed to load judge profile' });
  }
});

router.put('/my/profile', authenticateToken, requireJudge, (req: any, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
  if (!name || !email || !phone) return res.status(400).json({ error: 'Name, email and phone number are required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  if (!/^[+\d][\d\s().-]{5,19}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid phone number' });
  try {
    const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number } | undefined;
    if (!judge) return res.status(404).json({ error: 'Judge profile not found' });
    db.transaction(() => {
      db.prepare('UPDATE judges SET name = ?, email = ?, phone = ? WHERE id = ?').run(name, email || null, phone || null, judge.id);
      db.prepare('UPDATE users SET email = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(email || null, req.user.id);
      logAction(req.user.id, 'UPDATE', 'judge_profile', String(judge.id), 'Judge updated own profile');
    })();
    res.json({ success: true, profile: { name, email, phone } });
  } catch (e: any) {
    if (String(e.code || '').includes('CONSTRAINT')) return res.status(409).json({ error: 'That email address is already in use' });
    res.status(500).json({ error: 'Failed to update judge profile' });
  }
});

router.get('/:id', authenticateToken, requireAdmin, (req, res) => {
  try {
    const judge = db.prepare(`
      SELECT j.*, u.username, u.is_active 
      FROM judges j 
      JOIN users u ON j.user_id = u.id 
      WHERE j.id = ?
    `).get(req.params.id) as any;
    if (!judge) return res.status(404).json({ error: 'Not found' });

    judge.assigned_events = db.prepare(`
      SELECT e.id, e.name, c.name as category_name
      FROM judge_assignments ja
      JOIN events e ON ja.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE ja.judge_id = ?
    `).all(judge.id);

    res.json(judge);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, async (req: any, res) => {
  const { name, email, phone, username, password, user_id } = req.body;
  if (!user_id && (!name || !username)) return res.status(400).json({ error: 'Name and username are required for new users' });
  
  try {
    db.transaction(() => {
      let finalUserId = user_id;
      
      if (user_id) {
        // Check if user exists, is not student, and not already a judge
        const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(user_id) as any;
        if (!user) throw new Error('User not found');
        if (user.role !== 'judge') throw new Error('Only existing judge accounts can be linked');
        
        const existingJudge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(user_id);
        if (existingJudge) throw new Error('User is already a judge');

        // Update role if needed
        if (user.role !== 'judge') {
          db.prepare('UPDATE users SET role = ? WHERE id = ?').run('judge', user_id);
        }
      } else {
        const pwd = password || 'Judge@123';
        const hash = bcrypt.hashSync(pwd, 10);
        const userRes = db.prepare('INSERT INTO users (username, email, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?)').run(username, email, hash, 'judge', 1);
        finalUserId = userRes.lastInsertRowid;
      }
      
      // We need name for judge profile even if picking existing user
      // If user_id provided but no name, we might try to use user.name but users table doesn't have name field currently.
      // Wait, users table only has id, username, email, etc. So name from frontend is required.
      if (!name) throw new Error('Judge name is required');

      db.prepare('INSERT INTO judges (user_id, name, email, phone) VALUES (?, ?, ?, ?)').run(finalUserId, name, email, phone);
      logAction(req.user.id, 'CREATE', 'judges', finalUserId.toString(), `Created/Linked judge for user ${finalUserId}`);
    })();
    res.status(201).json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, email, phone, username } = req.body;
  try {
    const judge = db.prepare('SELECT user_id FROM judges WHERE id = ?').get(req.params.id) as { user_id: number };
    if (!judge) return res.status(404).json({ error: 'Not found' });

    db.transaction(() => {
      db.prepare('UPDATE judges SET name = ?, email = ?, phone = ? WHERE id = ?').run(name, email, phone, req.params.id);
      if (username) {
        db.prepare('UPDATE users SET username = ?, email = ? WHERE id = ?').run(username, email, judge.user_id);
      }
      logAction(req.user.id, 'UPDATE', 'judges', req.params.id, `Updated judge ${req.params.id}`);
    })();
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const judge = db.prepare('SELECT user_id FROM judges WHERE id = ?').get(req.params.id) as { user_id: number };
    if (!judge) return res.status(404).json({ error: 'Not found' });

    db.transaction(() => {
      db.prepare('UPDATE judges SET is_active = 0 WHERE id = ?').run(req.params.id);
      db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(judge.user_id);
      logAction(req.user.id, 'DELETE', 'judges', req.params.id, `Deactivated judge ${req.params.id}`);
    })();
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/:id/assignments', authenticateToken, requireAdmin, (req: any, res) => {
  const { eventIds } = req.body;
  if (!Array.isArray(eventIds)) return res.status(400).json({ error: 'eventIds must be an array' });

  try {
    const judge = db.prepare('SELECT id FROM judges WHERE id = ?').get(req.params.id);
    if (!judge) return res.status(404).json({ error: 'Judge not found' });

    db.transaction(() => {
      db.prepare('DELETE FROM judge_assignments WHERE judge_id = ?').run(req.params.id);
      if (eventIds.length > 0) {
        const stmt = db.prepare('INSERT INTO judge_assignments (judge_id, event_id) VALUES (?, ?)');
        for (const eventId of eventIds) {
          stmt.run(req.params.id, eventId);
        }
      }
      logAction(req.user.id, 'UPDATE', 'judge_assignments', req.params.id, `Updated assignments for judge ${req.params.id}`);
    })();
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

