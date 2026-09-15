import express from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireJudge } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, (req, res) => {
  try {
    const judges = db.prepare(`
      SELECT j.*, u.username, u.is_active 
      FROM judges j 
      JOIN users u ON j.user_id = u.id
    `).all() as any[];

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
    res.status(500).json({ error: e.message });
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
    res.status(500).json({ error: e.message });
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
    res.status(500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireAdmin, async (req: any, res) => {
  const { name, email, phone, username, password } = req.body;
  if (!name || !username) return res.status(400).json({ error: 'Name and username are required' });
  
  try {
    const pwd = password || 'Judge@123';
    const hash = await bcrypt.hash(pwd, 10);
    
    db.transaction(() => {
      const userRes = db.prepare('INSERT INTO users (username, email, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?)').run(username, email, hash, 'judge', 1);
      const userId = userRes.lastInsertRowid;
      db.prepare('INSERT INTO judges (user_id, name, email, phone) VALUES (?, ?, ?, ?)').run(userId, name, email, phone);
      logAction(req.user.id, 'CREATE', 'judges', userId.toString(), `Created judge ${username}`);
    })();
    res.status(201).json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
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
    res.status(500).json({ error: e.message });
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
    res.status(500).json({ error: e.message });
  }
});

export default router;
