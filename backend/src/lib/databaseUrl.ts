/** Normalize Prisma's runtime URL for Neon PgBouncer-backed endpoints. */
export function normalizePrismaUrl(rawUrl: string): string {
  if (!/-pooler\./i.test(rawUrl)) return rawUrl;
  const parsed = new URL(rawUrl);
  // A caller-supplied pgbouncer=false must not silently disable pooler compatibility.
  parsed.searchParams.set('pgbouncer', 'true');
  return parsed.toString();
}
