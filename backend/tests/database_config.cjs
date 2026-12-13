const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizePrismaUrl } = require('../dist/lib/databaseUrl');

test('Prisma always enables pgbouncer compatibility for Neon pooler URLs', () => {
  const enabled = new URL(normalizePrismaUrl('postgresql://user:pass@ep-example-pooler.region.aws.neon.tech/db?pgbouncer=false&sslmode=require'));
  assert.equal(enabled.searchParams.get('pgbouncer'), 'true');
  const unchanged = 'postgresql://user:pass@ep-direct.region.aws.neon.tech/db?pgbouncer=false';
  assert.equal(normalizePrismaUrl(unchanged), unchanged);
});
