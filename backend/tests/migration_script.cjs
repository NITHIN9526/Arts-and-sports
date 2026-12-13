const { test } = require('node:test');
const assert = require('node:assert/strict');
const { directUrl } = require('../scripts/migrate-deploy.js');

test('migration URL conversion removes Neon pooler and pgbouncer flags', () => {
  const converted = new URL(directUrl({
    DATABASE_URL: 'postgresql://user:pass@ep-example-pooler.region.aws.neon.tech/db?sslmode=require&pgbouncer=true&schema=public',
  }));
  assert.equal(converted.hostname, 'ep-example.region.aws.neon.tech');
  assert.equal(converted.searchParams.has('pgbouncer'), false);
  assert.equal(converted.searchParams.get('sslmode'), 'require');
  assert.equal(converted.searchParams.get('schema'), 'public');
});

test('explicit direct URL takes precedence and never carries pgbouncer mode', () => {
  const converted = new URL(directUrl({
    DIRECT_URL: 'postgresql://user:pass@ep-direct.region.aws.neon.tech/db?pgbouncer=true',
    DATABASE_URL: 'postgresql://user:pass@ep-pooler.region.aws.neon.tech/db',
  }));
  assert.equal(converted.hostname, 'ep-direct.region.aws.neon.tech');
  assert.equal(converted.searchParams.has('pgbouncer'), false);
});
