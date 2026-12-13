import { logEvent, describeError } from '../lib/logger';
import 'dotenv/config';
import { restoreDatabaseBackup, verifyBackupIntegrity, closeDB } from '../db/database';

async function main() {
  const sourcePath = process.argv[2];
  if (!sourcePath) {
    console.error('Usage: ts-node src/scripts/restore.ts <path-to-backup.dump|backup.sql> [--verify-only]');
    process.exitCode = 1;
    return;
  }

  const verifyOnly = process.argv.includes('--verify-only');
  const check = await verifyBackupIntegrity(sourcePath);
  console.log(`Backup integrity verified (${check.entryCount} entries): ${sourcePath}`);

  if (!verifyOnly) {
    await restoreDatabaseBackup(sourcePath, { clean: true });
    console.log(`PostgreSQL database restored from: ${sourcePath}`);
  }
}

main()
  .catch((err) => {
    logEvent('error', 'database_restore_cli_failed', describeError(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
