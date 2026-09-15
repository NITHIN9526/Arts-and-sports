import { db } from '../db/database';

export function logAction(userId: number, action: string, entityType: string, entityId: string, details: string) {
  try {
    db.prepare('INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)')
      .run(userId, action, entityType, entityId, details);
  } catch (e) {
    console.error('Audit log error:', e);
  }
}
