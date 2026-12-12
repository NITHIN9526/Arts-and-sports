/**
 * Minimal structured logger. One JSON line per event so hosting dashboards
 * (Vercel, Render, etc.) can search and filter. Never pass request bodies,
 * passwords, tokens, or connection strings to these helpers.
 */
const CONNECTION_STRING = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"']+/gi;

export function redact(text: unknown): string {
  return String(text ?? '').replace(CONNECTION_STRING, '[redacted-url]');
}

export function logEvent(level: 'info' | 'warn' | 'error', event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ level, event, time: new Date().toISOString(), ...fields });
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
