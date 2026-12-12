const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectEnvProblems } = require('../dist/lib/env');
const { redact } = require('../dist/lib/logger');

test('env validation ignores non-production and reports every production problem at once', () => {
  assert.deepEqual(collectEnvProblems({ NODE_ENV: 'development' }), []);

  const problems = collectEnvProblems({ NODE_ENV: 'production' });
  assert.equal(problems.length, 3);
  assert.ok(problems.some((p) => p.startsWith('DATABASE_URL')));
  assert.ok(problems.some((p) => p.startsWith('JWT_SECRET')));
  assert.ok(problems.some((p) => p.startsWith('APP_ORIGINS')));

  assert.deepEqual(
    collectEnvProblems({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@host/db?sslmode=require',
      JWT_SECRET: 'x'.repeat(32),
      APP_ORIGINS: 'https://my-app.vercel.app',
    }),
    []
  );

  assert.ok(
    collectEnvProblems({
      NODE_ENV: 'production',
      DATABASE_URL: 'mysql://u:p@host/db',
      JWT_SECRET: 'short',
      APP_ORIGINS: 'not a url',
    }).length >= 3
  );
});

test('logger redacts connection strings from error messages', () => {
  const out = redact('connect failed for postgresql://user:secret@host/db?sslmode=require');
  assert.ok(!out.includes('secret'));
  assert.ok(out.includes('[redacted-url]'));
});
