const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseOptionalDate } = require('../dist/lib/dateValidation');

test('optional date parser accepts date-only and ISO values but rejects malformed calendar dates', () => {
  assert.equal(parseOptionalDate(null), null);
  assert.equal(parseOptionalDate(''), null);
  assert.equal(parseOptionalDate('2026-02-28').toISOString(), '2026-02-28T00:00:00.000Z');
  assert.equal(parseOptionalDate('2026-02-28T12:00:00.000Z').toISOString(), '2026-02-28T00:00:00.000Z');
  for (const invalid of ['2026-02-30', '2026-13-01', 'not-a-date', '2026-02-28junk', 123]) {
    assert.throws(() => parseOptionalDate(invalid), (error) => error.statusCode === 400);
  }
});
