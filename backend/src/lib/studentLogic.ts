import { Prisma } from '@prisma/client';
import { prisma } from '../db/database';

export const DEPARTMENTS = [
  { code: 'CHE', name: 'COMPUTER HARDWARE ENGINEERING' },
  { code: 'CE', name: 'CIVIL ENGINEERING' },
  { code: 'ME', name: 'MECHANICAL ENGINEERING' },
  { code: 'ELE', name: 'ELECTRICAL ENGINEERING' },
  { code: 'EEE', name: 'ELECTRONICS ENGINEERING' },
  { code: 'IE', name: 'INSTRUMENTATION ENGINEERING' },
];

export function getBranchClassification(deptCode: string, semester: number) {
  if (deptCode === 'CHE' && semester <= 2) {
    return {
      branchCode: 'CG',
      branchName: 'Computer Science and Technology',
    };
  }
  return { branchCode: null, branchName: null };
}

export async function generateChestNumber(
  deptCode: string,
  semester: number,
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<string> {
  const seqRow = await tx.chestNumberSequence.upsert({
    where: {
      department_code_semester: {
        department_code: deptCode,
        semester,
      },
    },
    update: {
      last_sequence: { increment: 1 },
    },
    create: {
      department_code: deptCode,
      semester,
      last_sequence: 1,
    },
  });

  return `${deptCode}S${semester}${String(seqRow.last_sequence).padStart(4, '0')}`;
}
