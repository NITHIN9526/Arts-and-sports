import { Prisma } from '@prisma/client';

export const MAX_INDIVIDUAL_ARTS_EVENTS = 4;
export const MAX_GROUP_ARTS_EVENTS = 2;
export const MAX_INDIVIDUAL_ATHLETICS_EVENTS = 3;
export const MAX_ATHLETICS_EVENTS = MAX_INDIVIDUAL_ATHLETICS_EVENTS;

export type ParticipationBucket = 'arts_individual' | 'arts_group' | 'athletics_individual' | null;

export const BUCKET_LIMITS: Record<Exclude<ParticipationBucket, null>, number> = {
  arts_individual: MAX_INDIVIDUAL_ARTS_EVENTS,
  arts_group: MAX_GROUP_ARTS_EVENTS,
  athletics_individual: MAX_INDIVIDUAL_ATHLETICS_EVENTS,
};

export interface StudentLimitTarget {
  id: number;
  name?: string;
}

export function isArtsCategory(categoryName: string | null | undefined): boolean {
  const normalized = String(categoryName || '').trim().toLowerCase();
  return Boolean(normalized) && /\barts?\b/i.test(normalized);
}

export function isAthleticsCategory(categoryName: string | null | undefined): boolean {
  const normalized = String(categoryName || '').trim().toLowerCase();
  return Boolean(normalized) && (/\bathletic/i.test(normalized) || /\btrack\b/i.test(normalized));
}

export function isRelayEvent(
  categoryName: string | null | undefined,
  eventName: string | null | undefined,
  groupSize: number | null | undefined
): boolean {
  if (!isAthleticsCategory(categoryName)) return false;
  const name = String(eventName || '').trim().toLowerCase();
  return /\brelay\b/i.test(name) || Number(groupSize || 1) > 1;
}

export function getRelayTeamSize(
  eventName: string | null | undefined,
  groupSize: number | null | undefined
): number {
  const gs = Number(groupSize || 1);
  if (Number.isInteger(gs) && gs > 1) return gs;
  const match = String(eventName || '').match(/\b(\d+)\s*x\s*\d+/i);
  if (match) {
    const n = parseInt(match[1], 10);
    if (Number.isInteger(n) && n > 1) return n;
  }
  return 4;
}

/**
 * Maps an event's category name, group_size, and event name to its participation-limit bucket.
 * Arts distinguishes individual (group_size <= 1) vs group (group_size > 1).
 * Athletics / Track & Field enforces a max-3 limit only on individual (non-relay) Athletics events.
 */
export function classifyEventBucket(
  categoryName: string | null | undefined,
  groupSize: number | null | undefined,
  eventName?: string | null | undefined
): ParticipationBucket {
  if (isArtsCategory(categoryName)) {
    return Number(groupSize || 1) > 1 ? 'arts_group' : 'arts_individual';
  }

  if (isAthleticsCategory(categoryName)) {
    if (isRelayEvent(categoryName, eventName, groupSize)) {
      return null;
    }
    return 'athletics_individual';
  }

  return null;
}

export function formatLimitError(bucket: Exclude<ParticipationBucket, null>, studentName?: string): string {
  const prefix = studentName
    ? `Participation limit reached for ${studentName}`
    : 'Participation limit reached';

  switch (bucket) {
    case 'arts_individual':
      return `${prefix}: maximum ${MAX_INDIVIDUAL_ARTS_EVENTS} individual Arts events allowed per student.`;
    case 'arts_group':
      return `${prefix}: maximum ${MAX_GROUP_ARTS_EVENTS} group Arts events allowed per student.`;
    case 'athletics_individual':
      return `${prefix}: maximum ${MAX_INDIVIDUAL_ATHLETICS_EVENTS} individual Athletics events allowed per student.`;
  }
}

/**
 * Locks student rows in ascending ID order inside an active transaction to prevent
 * concurrent registrations from bypassing per-student limits without introducing deadlocks.
 */
export async function lockStudents(tx: Prisma.TransactionClient, studentIds: number[]): Promise<number[]> {
  const sortedIds = Array.from(
    new Set(studentIds.filter((id) => Number.isInteger(id) && id > 0))
  ).sort((a, b) => a - b);

  if (sortedIds.length > 0) {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM students WHERE id IN (${Prisma.join(sortedIds)}) ORDER BY id FOR UPDATE`
    );
  }
  return sortedIds;
}

/**
 * Counts valid, active event registrations per participation bucket for the given students.
 * Cancelled/withdrawn/rejected registrations, cancelled/inactive events or groups, and relay events are excluded.
 */
export async function getStudentBucketCounts(
  tx: Prisma.TransactionClient,
  studentIds: number[],
  excludeEventId?: number
): Promise<Map<number, Record<Exclude<ParticipationBucket, null>, number>>> {
  const counts = new Map<number, Record<Exclude<ParticipationBucket, null>, number>>();
  const uniqueIds = Array.from(new Set(studentIds.filter((id) => Number.isInteger(id) && id > 0)));
  for (const id of uniqueIds) {
    counts.set(id, { arts_individual: 0, arts_group: 0, athletics_individual: 0 });
  }
  if (uniqueIds.length === 0) return counts;

  const excludeClause =
    excludeEventId !== undefined && Number.isInteger(excludeEventId)
      ? Prisma.sql`AND e.id != ${excludeEventId}`
      : Prisma.empty;

  const rows = await tx.$queryRaw<
    Array<{
      student_id: number;
      group_size: number;
      event_name: string;
      category_name: string;
    }>
  >(
    Prisma.sql`
      SELECT er.student_id, e.group_size, e.name AS event_name, c.name AS category_name
      FROM event_registrations er
      JOIN events e ON e.id = er.event_id
      JOIN categories c ON c.id = e.category_id
      WHERE er.student_id IN (${Prisma.join(uniqueIds)})
        AND er.status NOT IN ('withdrawn', 'cancelled')
        AND er.approval_status != 'rejected'
        AND e.is_active = true
        AND e.status != 'cancelled'
        ${excludeClause}
        AND (
          er.group_reg_id IS NULL
          OR EXISTS (
            SELECT 1 FROM group_registrations gr
            WHERE gr.id = er.group_reg_id AND gr.status != 'cancelled'
          )
        )
    `
  );

  for (const row of rows) {
    const bucket = classifyEventBucket(row.category_name, row.group_size, row.event_name);
    if (!bucket) continue;
    const studentCounts = counts.get(row.student_id);
    if (studentCounts) {
      studentCounts[bucket] += 1;
    }
  }

  return counts;
}

export async function checkParticipationLimits(
  tx: Prisma.TransactionClient,
  params: {
    students: StudentLimitTarget[];
    categoryName: string | null | undefined;
    groupSize: number | null | undefined;
    eventName?: string | null | undefined;
    excludeEventId?: number;
    lock?: boolean;
  }
): Promise<{ ok: true } | { ok: false; bucket: Exclude<ParticipationBucket, null>; studentId: number; error: string }> {
  const bucket = classifyEventBucket(params.categoryName, params.groupSize, params.eventName);
  const studentIds = params.students.map((s) => s.id);

  if (params.lock) {
    await lockStudents(tx, studentIds);
  }

  if (!bucket) return { ok: true };

  const counts = await getStudentBucketCounts(tx, studentIds, params.excludeEventId);
  const maxAllowed = BUCKET_LIMITS[bucket];

  for (const s of params.students) {
    const current = counts.get(s.id)?.[bucket] ?? 0;
    if (current >= maxAllowed) {
      return {
        ok: false,
        bucket,
        studentId: s.id,
        error: formatLimitError(bucket, s.name),
      };
    }
  }

  return { ok: true };
}
