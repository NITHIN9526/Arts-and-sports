#!/usr/bin/env node
/**
 * Applies Prisma migrations using a DIRECT (non-pooled) connection.
 *
 * Why: migrations take advisory locks, which fail or hang through PgBouncer-style
 * poolers (for example Neon's "-pooler" hosts). This script picks the direct URL:
 *   1. DIRECT_URL if set
 *   2. otherwise DATABASE_URL, with Neon's "-pooler" host suffix removed
 *
 * Skipped when both DATABASE_URL and DIRECT_URL are missing (for example a CI build that only compiles)
 * or when SKIP_DB_MIGRATE=true.
 */
const { spawnSync } = require('child_process');

function directUrl(env = process.env) {
  const explicit = (env.DIRECT_URL || '').trim();
  const source = explicit || (env.DATABASE_URL || '').trim();
  if (!source) return '';

  const parsed = new URL(source);
  // Neon's direct hostname is the pooled hostname without the -pooler suffix.
  if (!explicit) parsed.hostname = parsed.hostname.replace(/-pooler(?=\.)/i, '');
  // Prisma's pgbouncer mode is only for the pooled runtime URL, never migrations.
  parsed.searchParams.delete('pgbouncer');
  return parsed.toString();
}

if (require.main === module) {
  if (process.env.SKIP_DB_MIGRATE === 'true') {
    console.log('[migrate] SKIP_DB_MIGRATE=true, skipping prisma migrate deploy');
    process.exit(0);
  }

  const url = directUrl();
  if (!url) {
    console.log('[migrate] DATABASE_URL is not set, skipping prisma migrate deploy');
    process.exit(0);
  }

  const bin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const result = spawnSync(bin, ['prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) {
    console.error('[migrate] prisma migrate deploy failed. Check DATABASE_URL (or DIRECT_URL) and that the database is reachable.');
  }
  process.exit(result.status === null ? 1 : result.status);
}

module.exports = { directUrl };
