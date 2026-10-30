import express from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db/database';
import { authenticateToken, requireSuperAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';

const router = express.Router();

router.get('/', authenticateToken, requireSuperAdmin, (req, res) => {
  try {
    const admins = db.prepare(`
      SELECT a.*, u.username, u.is_active 
      FROM admins a 
      JOIN users u ON a.user_id = u.id 
      WHERE u.role = 'admin' AND NOT EXISTS (SELECT 1 FROM tutors t WHERE t.user_id = u.id)
    `).all();
    res.json(admins);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.post('/', authenticateToken, requireSuperAdmin, async (req: any, res: any) => {
  const { name, email, phone, username, password } = req.body;
  if (!name || !username) return res.status(400).json({ error: 'Name and username are required' });
  
  try {
    const countRes = db.prepare(`SELECT COUNT(*) as count FROM users u WHERE role = 'admin' AND is_active = 1 AND NOT EXISTS (SELECT 1 FROM tutors t WHERE t.user_id = u.id)`).get() as { count: number };
    if (countRes.count >= 2) return res.status(400).json({ error: 'Maximum limit of 2 active admins reached' });

    const pwd = password || 'Admin@123';
    const hash = await bcrypt.hash(pwd, 10);
    
    db.transaction(() => {
      const userRes = db.prepare('INSERT INTO users (username, email, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?)').run(username, email, hash, 'admin', 1);
      const userId = userRes.lastInsertRowid;
      db.prepare('INSERT INTO admins (user_id, name, email, phone) VALUES (?, ?, ?, ?)').run(userId, name, email, phone);
      logAction(req.user.id, 'CREATE', 'admins', userId.toString(), `Created admin ${username}`);
    })();
    res.status(201).json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.get('/:id', authenticateToken, requireSuperAdmin, (req, res) => {
  try {
    const admin = db.prepare(`
      SELECT a.*, u.username, u.is_active 
      FROM admins a 
      JOIN users u ON a.user_id = u.id 
      WHERE a.id = ?
    `).get(req.params.id);
    if (!admin) return res.status(404).json({ error: 'Not found' });
    res.json(admin);
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.put('/:id', authenticateToken, requireSuperAdmin, (req: any, res) => {
  const { name, email, phone, username } = req.body;
  try {
    const admin = db.prepare('SELECT user_id FROM admins WHERE id = ?').get(req.params.id) as { user_id: number };
    if (!admin) return res.status(404).json({ error: 'Not found' });

    db.transaction(() => {
      db.prepare('UPDATE admins SET name = ?, email = ?, phone = ? WHERE id = ?').run(name, email, phone, req.params.id);
      if (username) {
        db.prepare('UPDATE users SET username = ?, email = ? WHERE id = ?').run(username, email, admin.user_id);
      }
      logAction(req.user.id, 'UPDATE', 'admins', req.params.id, `Updated admin ${req.params.id}`);
    })();
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/:id', authenticateToken, requireSuperAdmin, (req: any, res) => {
  try {
    const admin = db.prepare('SELECT user_id FROM admins WHERE id = ?').get(req.params.id) as { user_id: number };
    if (!admin) return res.status(404).json({ error: 'Not found' });

    db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(admin.user_id);
    logAction(req.user.id, 'DELETE', 'admins', req.params.id, `Deactivated admin ${req.params.id}`);
    res.json({ success: true });
  } catch (e: any) {
    res.status(e.message?.includes('roster is locked') ? 409 : 500).json({ error: e.message });
  }
});

export default router;

