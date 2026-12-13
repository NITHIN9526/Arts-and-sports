import { logEvent, describeError } from '../lib/logger';
import { prisma, closeDB, OFFICIAL_DEPARTMENTS } from '../db/database';
import { getBranchClassification, generateChestNumber } from '../lib/studentLogic';

export async function runDataMigration() {
  console.log('Starting data migration on PostgreSQL...');

  const students = await prisma.student.findMany({ orderBy: { id: 'asc' } });

  await prisma.$transaction(async (tx) => {
    await tx.chestNumberSequence.deleteMany();
    await tx.student.updateMany({ data: { chest_number: null } });

    for (const student of students) {
      let deptCode = (student.department_code || student.class_course || 'CHE').toUpperCase();
      if (deptCode.includes('COMPUTER') || deptCode.includes('CS') || deptCode.includes('BCA')) deptCode = 'CHE';
      else if (deptCode.includes('CIVIL')) deptCode = 'CE';
      else if (deptCode.includes('MECH')) deptCode = 'ME';
      else if (deptCode.includes('ELECTRONICS') || deptCode.includes('EEE')) deptCode = 'EEE';
      else if (deptCode.includes('ELEC') || deptCode.includes('ELE')) deptCode = 'ELE';
      else if (deptCode.includes('INSTRUMENT')) deptCode = 'IE';

      const officialDept = OFFICIAL_DEPARTMENTS.find((d) => d.code === deptCode) || OFFICIAL_DEPARTMENTS[0];
      const sem = student.semester || 1;
      const { branchCode, branchName } = getBranchClassification(officialDept.code, sem);
      const chest_number = await generateChestNumber(officialDept.code, sem, tx);

      await tx.student.update({
        where: { id: student.id },
        data: {
          department_code: officialDept.code,
          department_name: officialDept.name,
          branch_code: branchCode,
          branch_name: branchName,
          chest_number,
        },
      });

      console.log(`Migrated Student ${student.id} (${student.name}): ${chest_number}`);
    }
  });

  console.log('Migration completed.');
}

if (require.main === module) {
  runDataMigration()
    .catch((err) => {
      logEvent('error', 'student_migration_cli_failed', describeError(err));
      process.exitCode = 1;
    })
    .finally(() => closeDB());
}
