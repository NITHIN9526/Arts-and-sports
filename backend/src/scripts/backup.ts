import { logEvent, describeError } from '../lib/logger';
import 'dotenv/config';
import { createDatabaseBackup, closeDB } from '../db/database';

async function main() {
  const targetPath = process.argv[2];
  const backupPath = await createDatabaseBackup(targetPath);
  console.log(`PostgreSQL backup created and verified: ${backupPath}`);
}

main()
  .catch((err) => {
    logEvent('error', 'database_backup_cli_failed', describeError(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
