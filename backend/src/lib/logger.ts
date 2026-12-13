/**
 * Minimal structured logger. One JSON line per event so hosting dashboards
 * (Vercel, Render, etc.) can search and filter. Never pass request bodies,
 * passwords, tokens, or connection strings to these helpers.
 */
const CONNECTION_STRING = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"']+/gi;
const SENSITIVE_KEY = /(password|token|jwt|secret|authorization|connection.?string|database.?url)/i;

export function redact(text: unknown): string {
  return String(text ?? '')
    .replace(CONNECTION_STRING, '[redacted-url]')
    .replace(/\b(password|token|jwt|secret|authorization)\b\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]');
}

function sanitizeLogValue(value: unknown, key = '', depth = 0): unknown {
  if (SENSITIVE_KEY.test(key)) return '[redacted]';
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeLogValue(item, '', depth + 1));
  if (value && typeof value === 'object' && depth < 4) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([childKey, childValue]) => [
        childKey,
        sanitizeLogValue(childValue, childKey, depth + 1),
      ])
    );
  }
  if (typeof value === 'bigint') return value.toString();
  return value;
}

export function logEvent(level: 'info' | 'warn' | 'error', event: string, fields: Record<string, unknown> = {}): void {
  const safeFields = sanitizeLogValue(fields) as Record<string, unknown>;
  const line = JSON.stringify({ level, event, time: new Date().toISOString(), ...safeFields });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function describeError(err: any): Record<string, unknown> {
  return {
    errorName: err?.name || 'Error',
    errorCode: err?.code,
    errorMessage: redact(err?.message).slice(0, 500),
  };
}

/** Log unexpected route failures without exposing implementation details to clients. */
export function reportInternalError(
  res: { status: (code: number) => { json: (body: unknown) => unknown } },
  err: unknown,
  event: string,
  clientMessage = 'Internal server error'
): unknown {
  logEvent('error', event, describeError(err));
  return res.status(500).json({ error: clientMessage });
}

/** Preserve explicit application 4xx errors, but never expose unexpected 5xx details. */
export function reportRouteError(
  res: { status: (code: number) => { json: (body: unknown) => unknown } },
  err: any,
  event: string
): unknown {
  const status = Number(err?.statusCode);
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return res.status(status).json({ error: typeof err.message === 'string' ? err.message : 'Request failed' });
  }
  if (typeof err?.message === 'string' && /roster is locked/i.test(err.message)) {
    return res.status(409).json({ error: err.message });
  }
  return reportInternalError(res, err, event);
}
