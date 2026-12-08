import { prisma } from '../db/database';

export interface NotificationInput {
  userId: number;
  type: string;
  title: string;
  message: string;
  link?: string;
  entityType?: string;
  entityId?: string | number;
}

export async function createNotification(input: NotificationInput): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        user_id: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        link: input.link || null,
        entity_type: input.entityType || null,
        entity_id: input.entityId !== undefined && input.entityId !== null ? String(input.entityId) : null,
      },
    });
  } catch (err) {
    console.error('Notification write failed:', err);
  }
}

export async function notifyUsers(userIds: number[], payload: Omit<NotificationInput, 'userId'>): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return;

  try {
    await prisma.notification.createMany({
      data: uniqueIds.map((uid) => ({
        user_id: uid,
        type: payload.type,
        title: payload.title,
        message: payload.message,
        link: payload.link || null,
        entity_type: payload.entityType || null,
        entity_id: payload.entityId !== undefined && payload.entityId !== null ? String(payload.entityId) : null,
      })),
    });
  } catch (err) {
    console.error('Bulk notification write failed:', err);
  }
}

export async function getStudentUserId(studentId: number): Promise<number | null> {
  const row = await prisma.student.findUnique({
    where: { id: studentId },
    select: { user_id: true },
  });
  return row ? row.user_id : null;
}

export async function getTeamMemberUserIds(teamId: number): Promise<number[]> {
  const rows = await prisma.sportsTeamMember.findMany({
    where: {
      team_id: teamId,
      status: 'accepted',
      student: { user: { is_active: true } },
    },
    select: { student: { select: { user_id: true } } },
  });
  return rows.map((r) => r.student.user_id);
}
