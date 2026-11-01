import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

import { db } from '../db/database';
import { JWT_SECRET } from '../config';
export { JWT_SECRET };

export interface AuthRequest extends Request {
  user: { id: number; username: string; role: string; name: string; mustChangePassword: boolean; departmentCode?: string; departmentName?: string };
}

export function authenticateToken(req: any, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    const session = db.prepare('SELECT user_id FROM sessions WHERE id = ? AND expires_at > ?').get(decoded.jti, Date.now()) as any;
    const user = db.prepare('SELECT id, username, role, is_active, must_change_password FROM users WHERE id = ?').get(decoded.id) as any;
    const tutor = db.prepare('SELECT department_code, department_name, name FROM tutors WHERE user_id = ?').get(decoded.id) as any;
    if (!session || session.user_id !== decoded.id || !user?.is_active) return res.status(401).json({ error: 'Session expired or account disabled' });
    req.user = { ...decoded, ...user, role: tutor ? 'tutor' : user.role, departmentCode: tutor?.department_code, departmentName: tutor?.department_name, mustChangePassword: tutor ? false : !!user.must_change_password };
    if (!tutor && user.role !== 'student' && user.must_change_password && !['/change-password', '/logout'].includes(req.path)) {
      return res.status(403).json({ error: 'Change your password before continuing' });
    }
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

export function requireRole(...roles: string[]) {
  return (req: any, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}

export const requireAdmin = requireRole('admin', 'superadmin');
export const requireSuperAdmin = requireRole('superadmin');
export const requireJudge = (req: any, res: Response, next: NextFunction) => {
  if (!req.user || req.user.role !== 'judge') return res.status(403).json({ error: 'Forbidden' });
  // The judge must complete their contact details before using judge features.
  // Keep the self-profile endpoint accessible so they can finish setup.
  if (req.path === '/my/profile') return next();
  const profile = db.prepare('SELECT name, email, phone FROM judges WHERE user_id = ?').get(req.user.id) as any;
  if (!profile || !String(profile.name || '').trim() || !String(profile.email || '').trim() || !String(profile.phone || '').trim()) {
    return res.status(403).json({ error: 'Complete your judge profile (name, email and phone number) before continuing.', code: 'JUDGE_PROFILE_INCOMPLETE' });
  }
  next();
};
export const requireStudent = requireRole('student');
export const requireStudentManager = requireRole('admin', 'superadmin', 'tutor');

