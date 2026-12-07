import { db } from '../db/database';

function sanitizeDetails(raw: string): string {
  return String(raw || '')
    .replace(/(password|token|jwt|secret|authorization)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .slice(0, 500);
}

export function logAction(userId: number, action: string, entityType: string, entityId: string, details: string) {
  try {
    db.prepare('INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)')
      .run(userId, String(action).toUpperCase().slice(0, 64), entityType, entityId, sanitizeDetails(details));
  } catch (e) {
    console.error('Audit log error:', e);
  }
}
