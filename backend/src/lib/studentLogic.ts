import { db } from '../db/database';

export const DEPARTMENTS = [
  { code: 'CHE', name: 'COMPUTER HARDWARE ENGEENING' },
  { code: 'CE', name: 'CIVIL ENGINEERING' },
  { code: 'ME', name: 'MECHANICAL ENGINEERING' },
  { code: 'ELE', name: 'ELECTRICAL ENGINEERING' },
  { code: 'EEE', name: 'ELECTRONICS ENGINEERING' },
  { code: 'IE', name: 'INSTRUMENTATION ENGINEERING' }
];

export function getBranchClassification(deptCode: string, semester: number) {
  if (deptCode === 'CHE' && semester <= 2) {
    return {
      branchCode: 'CG',
      branchName: 'Computer Science and Technology'
    };
  }
  return { branchCode: null, branchName: null };
}

export function generateChestNumber(deptCode: string, semester: number): string {
  // Assume we are inside a database transaction
  const seqRow = db.prepare('SELECT last_sequence FROM chest_number_sequences WHERE department_code = ? AND semester = ?').get(deptCode, semester) as any;
  
  let nextSeq = 1;
  if (seqRow) {
    nextSeq = seqRow.last_sequence + 1;
    db.prepare('UPDATE chest_number_sequences SET last_sequence = ? WHERE department_code = ? AND semester = ?').run(nextSeq, deptCode, semester);
  } else {
    db.prepare('INSERT INTO chest_number_sequences (department_code, semester, last_sequence) VALUES (?, ?, ?)').run(deptCode, semester, nextSeq);
  }

  return `${deptCode}S${semester}${String(nextSeq).padStart(4, '0')}`;
}
