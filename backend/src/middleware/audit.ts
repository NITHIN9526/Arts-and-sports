import { Prisma } from '@prisma/client';
import { prisma } from '../db/database';

function sanitizeDetails(raw: string): string {
  return String(raw || '')
    .replace(/(password|token|jwt|secret|authorization)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .slice(0, 500);
}

export async function logAction(
  userId: number | null,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
  tx?: Prisma.TransactionClient
): Promise<void> {
  try {
    const client = tx ?? prisma;
    await client.auditLog.create({
      data: {
        user_id: userId,
        action: String(action).toUpperCase().slice(0, 64),
        entity_type: entityType,
        entity_id: entityId,
        details: sanitizeDetails(details),
      },
    });
  } catch (e) {
    console.error('Audit log error:', e);
  }
}
