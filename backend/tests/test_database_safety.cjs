const { test } = require('node:test');
const assert = require('node:assert/strict');
const { prepareTestDatabase } = require('./helpers/pg_setup.cjs');

test('test database setup refuses remote connection strings before destructive operations', async () => {
  const previousDatabase = process.env.DATABASE_URL;
  const previousTestDatabase = process.env.TEST_DATABASE_URL;
  try {
    delete process.env.DATABASE_URL;
    process.env.TEST_DATABASE_URL = 'postgresql://user:pass@remote.example/db';
    await assert.rejects(prepareTestDatabase('safety_guard'), /must be local/);
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabase;
    if (previousTestDatabase === undefined) delete process.env.TEST_DATABASE_URL;
    else process.env.TEST_DATABASE_URL = previousTestDatabase;
  }
});
