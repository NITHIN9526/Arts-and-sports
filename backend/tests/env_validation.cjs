const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectEnvProblems } = require('../dist/lib/env');
const { redact, logEvent } = require('../dist/lib/logger');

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


test('production origins must be exact origins (trailing slash is allowed) and invalid values are not echoed', () => {
  const base = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pass@localhost/db',
    JWT_SECRET: 'x'.repeat(32),
  };
  assert.deepEqual(collectEnvProblems({ ...base, APP_ORIGINS: 'https://college.example/' }), []);
  const invalid = collectEnvProblems({ ...base, APP_ORIGINS: 'https://user:private@college.example/path?token=secret' });
  assert.equal(invalid.length, 1);
  assert.ok(!invalid[0].includes('private'));
  assert.ok(!invalid[0].includes('secret'));
});


test('logger redacts sensitive fields and bearer tokens', () => {
  const originalError = console.error;
  let line = '';
  console.error = (value) => { line = String(value); };
  try {
    logEvent('error', 'test_redaction', {
      password: 'do-not-log-this',
      authorization: 'Bearer abc.def.ghi',
      detail: 'failed for postgresql://user:secret@db.example/app',
    });
  } finally {
    console.error = originalError;
  }
  assert.ok(!line.includes('do-not-log-this'));
  assert.ok(!line.includes('abc.def.ghi'));
  assert.ok(!line.includes('user:secret'));
  assert.ok(line.includes('[redacted]'));
});


test('production DATABASE_URL must be a parseable PostgreSQL URL', () => {
  const base = { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32), APP_ORIGINS: 'https://college.example' };
  assert.deepEqual(collectEnvProblems({ ...base, DATABASE_URL: 'postgresql://user:pass@db.example/app' }), []);
  const problems = collectEnvProblems({ ...base, DATABASE_URL: 'postgresql://not a url' });
  assert.ok(problems.some((problem) => problem.startsWith('DATABASE_URL must be a valid PostgreSQL connection URL')));
});


test('production rejects the shipped example JWT placeholder', () => {
  const problems = collectEnvProblems({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pass@db.example/app',
    JWT_SECRET: 'change-this-to-a-random-64-char-secret-in-production-environments',
    APP_ORIGINS: 'https://college.example',
  });
  assert.ok(problems.some((problem) => problem.includes('example placeholder')));
});
