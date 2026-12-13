const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function prepareTestDatabase(suiteName) {
  const baseUrl =
    process.env.TEST_DATABASE_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@127.0.0.1:5432/postgres';

  const parsed = new URL(baseUrl);
  const allowedLocalHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  if (!allowedLocalHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error('Test database must be local (localhost, 127.0.0.1, or ::1); refusing to create/drop a remote database');
  }
  const dbName = `sports_arts_test_${suiteName.replace(/[^a-z0-9_]/gi, '_').toLowerCase()}`;
  const adminUrl = new URL(parsed.toString());
  adminUrl.pathname = '/postgres';
  adminUrl.search = '';

  const adminPool = new Pool({ connectionString: adminUrl.toString() });
  try {
    await adminPool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [dbName]
    );
    await adminPool.query(`DROP DATABASE IF EXISTS "${dbName}"`);
    await adminPool.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await adminPool.end();
  }

  const suiteUrl = new URL(parsed.toString());
  suiteUrl.pathname = `/${dbName}`;
  suiteUrl.search = '?schema=public';
  process.env.DATABASE_URL = suiteUrl.toString();
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || 'test-only-secret-that-is-at-least-thirty-two-characters';

  const migrationsRoot = path.join(__dirname, '../../prisma/migrations');
  const migrationDirs = fs
    .readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const suitePool = new Pool({ connectionString: suiteUrl.toString() });
  try {
    for (const dir of migrationDirs) {
      const migrationPath = path.join(migrationsRoot, dir, 'migration.sql');
      if (fs.existsSync(migrationPath)) {
        const migrationSql = fs.readFileSync(migrationPath, 'utf8');
        await suitePool.query(migrationSql);
      }
    }
  } finally {
    await suitePool.end();
  }

  return suiteUrl.toString();
}

module.exports = { prepareTestDatabase };
