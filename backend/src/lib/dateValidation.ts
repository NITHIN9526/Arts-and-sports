/** Parse an optional date-only value, rejecting malformed values instead of silently clearing data. */
export function parseOptionalDate(value: unknown): Date | null {
  if (value === undefined || value === null || value === '') return null;

  let raw: string;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw invalidDate();
    raw = value.toISOString();
  } else if (typeof value === 'string') {
    raw = value.trim();
  } else {
    throw invalidDate();
  }

  const match = raw.match(/^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2}))?$/);
  if (!match) throw invalidDate();

  const [year, month, day] = match[1].split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw invalidDate();
  }
  if (raw.includes('T') && Number.isNaN(Date.parse(raw))) throw invalidDate();
  return date;
}

function invalidDate(): Error & { statusCode: number } {
  return Object.assign(new Error('Date must be a valid YYYY-MM-DD date or ISO timestamp'), { statusCode: 400 });
}
