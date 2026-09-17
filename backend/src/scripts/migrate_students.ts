import { db } from '../db/database';

const DEPARTMENTS = [
  { code: 'CHE', name: 'COMPUTER HARDWARE ENGEENING' },
  { code: 'CE', name: 'CIVIL ENGINEERING' },
  { code: 'ME', name: 'MECHANICAL ENGINEERING' },
  { code: 'ELE', name: 'ELECTRICAL ENGINEERING' },
  { code: 'EEE', name: 'ELECTRONICS ENGINEERING' },
  { code: 'IE', name: 'INSTRUMENTATION ENGINEERING' }
];

export function runDataMigration() {
  console.log("Starting data migration...");
  
  const students = db.prepare('SELECT * FROM students').all() as any[];
  
  db.transaction(() => {
    // 1. Clear old sequence table and chest numbers so we can start fresh cleanly
    db.prepare('DELETE FROM chest_number_sequences').run();
    db.prepare('UPDATE students SET chest_number = NULL').run();

    for (const student of students) {
      let deptCode = student.department_code || student.class_course || 'CHE'; // Default to CHE if unknown
      
      // Attempt to map arbitrary department strings
      deptCode = deptCode.toUpperCase();
      if (deptCode.includes('COMPUTER') || deptCode.includes('CS') || deptCode.includes('BCA')) deptCode = 'CHE';
      else if (deptCode.includes('CIVIL')) deptCode = 'CE';
      else if (deptCode.includes('MECH')) deptCode = 'ME';
      else if (deptCode.includes('ELECTRONICS') || deptCode.includes('EEE')) deptCode = 'EEE';
      else if (deptCode.includes('ELEC') || deptCode.includes('ELE')) deptCode = 'ELE';
      else if (deptCode.includes('INSTRUMENT')) deptCode = 'IE';
      
      // Verify it's in our official list
      const officialDept = DEPARTMENTS.find(d => d.code === deptCode) || DEPARTMENTS[0];
      
      let branchCode = null;
      let branchName = null;
      
      const sem = student.semester || 1;
      
      if (officialDept.code === 'CHE' && sem <= 2) {
        branchCode = 'CG';
        branchName = 'Computer Science and Technology';
      }

      // Generate sequence
      const seqRow = db.prepare('SELECT last_sequence FROM chest_number_sequences WHERE department_code = ? AND semester = ?').get(officialDept.code, sem) as any;
      
      let nextSeq = 1;
      if (seqRow) {
        nextSeq = seqRow.last_sequence + 1;
        db.prepare('UPDATE chest_number_sequences SET last_sequence = ? WHERE department_code = ? AND semester = ?').run(nextSeq, officialDept.code, sem);
      } else {
        db.prepare('INSERT INTO chest_number_sequences (department_code, semester, last_sequence) VALUES (?, ?, ?)').run(officialDept.code, sem, nextSeq);
      }

      const chest_number = `${officialDept.code}S${sem}${String(nextSeq).padStart(4, '0')}`;

      db.prepare(`
        UPDATE students 
        SET department_code = ?, department_name = ?, branch_code = ?, branch_name = ?, chest_number = ?
        WHERE id = ?
      `).run(officialDept.code, officialDept.name, branchCode, branchName, chest_number, student.id);
      
      console.log(`Migrated Student ${student.id} (${student.name}): ${chest_number}`);
    }
  })();
  
  console.log("Migration completed.");
}

runDataMigration();
