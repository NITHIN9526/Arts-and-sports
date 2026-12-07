import { db } from '../db/database';

export interface NotificationInput {
  userId: number;
  type: string;
  title: string;
  message: string;
  link?: string;
  entityType?: string;
  entityId?: string | number;
}

export function createNotification(input: NotificationInput) {
  try {
    db.prepare(`
      INSERT INTO notifications (user_id, type, title, message, link, entity_type, entity_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.userId,
      input.type,
      input.title,
      input.message,
      input.link || null,
      input.entityType || null,
      input.entityId !== undefined && input.entityId !== null ? String(input.entityId) : null
    );
  } catch (err) {
    console.error('Notification write failed:', err);
  }
}

export function notifyUsers(userIds: number[], payload: Omit<NotificationInput, 'userId'>) {
  const uniqueIds = Array.from(new Set(userIds.filter(id => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return;
  const stmt = db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, link, entity_type, entity_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertMany = db.transaction((ids: number[]) => {
    for (const uid of ids) {
      stmt.run(
        uid,
        payload.type,
        payload.title,
        payload.message,
        payload.link || null,
        payload.entityType || null,
        payload.entityId !== undefined && payload.entityId !== null ? String(payload.entityId) : null
      );
    }
  });
  try {
    insertMany(uniqueIds);
  } catch (err) {
    console.error('Bulk notification write failed:', err);
  }
}

export function getStudentUserId(studentId: number): number | null {
  const row = db.prepare('SELECT user_id FROM students WHERE id = ?').get(studentId) as { user_id: number } | undefined;
  return row ? row.user_id : null;
}

export function getTeamMemberUserIds(teamId: number): number[] {
  const rows = db.prepare(`
    SELECT s.user_id
    FROM sports_team_members tm
    JOIN students s ON s.id = tm.student_id
    JOIN users u ON u.id = s.user_id
    WHERE tm.team_id = ? AND tm.status = 'accepted' AND u.is_active = 1
  `).all(teamId) as { user_id: number }[];
  return rows.map(r => r.user_id);
}
