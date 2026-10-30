import express from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { DEPARTMENTS } from '../lib/studentLogic';

const router = express.Router();

router.get('/departments', authenticateToken, requireAdmin, (_req, res) => {
  res.json(DEPARTMENTS);
});

router.get('/', authenticateToken, requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT t.id, t.user_id, t.name, t.email, t.phone, t.department_code,
           t.department_name, t.created_at, u.username, u.is_active
    FROM tutors t JOIN users u ON u.id = t.user_id
    ORDER BY t.department_name, t.name
  `).all();
  res.json(rows);
});

router.post('/', authenticateToken, requireAdmin, async (req: any, res) => {
  const { name, username, email, phone, department_code, password } = req.body || {};
  if (typeof name !== 'string' || !name.trim() || typeof username !== 'string' || !username.trim() || typeof department_code !== 'string') {
    return res.status(400).json({ error: 'Name, username and department are required' });
  }
  const department = DEPARTMENTS.find(d => d.code === department_code.trim().toUpperCase());
  if (!department) return res.status(400).json({ error: 'Select a valid department' });
  const temporaryPassword = password || 'Tutor@123456';
  if (typeof temporaryPassword !== 'string' || temporaryPassword.length < 12) {
    return res.status(400).json({ error: 'Tutor password must be at least 12 characters' });
  }
  try {
    const hash = await bcrypt.hash(temporaryPassword, 10);
    const created = db.transaction(() => {
      const user = db.prepare(`
        INSERT INTO users (username, email, password_hash, role, must_change_password)
        VALUES (?, ?, ?, 'admin', 1)
      `).run(username.trim(), email || null, hash);
      const userId = Number(user.lastInsertRowid);
      const profile = db.prepare(`
        INSERT INTO tutors (user_id, name, email, phone, department_code, department_name)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(userId, name.trim(), email || null, phone || null, department.code, department.name);
      logAction(req.user.id, 'CREATE', 'tutors', String(profile.lastInsertRowid), `Created tutor ${username.trim()} for ${department.code}`);
      return { id: Number(profile.lastInsertRowid), user_id: userId };
    })();
    res.status(201).json({ success: true, ...created, username: username.trim(), temporary_password: temporaryPassword, department_code: department.code, department_name: department.name });
  } catch (error: any) {
    res.status(error.code === 'SQLITE_CONSTRAINT_UNIQUE' ? 409 : 500).json({ error: error.code === 'SQLITE_CONSTRAINT_UNIQUE' ? 'Username or email already exists' : 'Failed to create tutor' });
  }
});

router.put('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  const { name, email, phone, department_code, is_active } = req.body || {};
  const department = DEPARTMENTS.find(d => d.code === String(department_code || '').toUpperCase());
  if (department_code && !department) return res.status(400).json({ error: 'Select a valid department' });
  const tutor = db.prepare('SELECT user_id FROM tutors WHERE id = ?').get(req.params.id) as any;
  if (!tutor) return res.status(404).json({ error: 'Tutor not found' });
  try {
    db.transaction(() => {
      db.prepare(`UPDATE tutors SET name = COALESCE(?, name), email = ?, phone = ?, department_code = COALESCE(?, department_code), department_name = COALESCE(?, department_name) WHERE id = ?`)
        .run(name?.trim() || null, email || null, phone || null, department?.code || null, department?.name || null, req.params.id);
      if (typeof is_active === 'boolean') {
        db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, tutor.user_id);
        if (!is_active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(tutor.user_id);
      }
      logAction(req.user.id, 'UPDATE', 'tutors', String(req.params.id), 'Updated tutor profile');
    })();
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update tutor' });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, (req: any, res) => {
  const tutor = db.prepare('SELECT user_id FROM tutors WHERE id = ?').get(req.params.id) as any;
  if (!tutor) return res.status(404).json({ error: 'Tutor not found' });
  db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(tutor.user_id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(tutor.user_id);
  logAction(req.user.id, 'DEACTIVATE', 'tutors', String(req.params.id), 'Deactivated tutor');
  res.json({ success: true });
});

export default router;
