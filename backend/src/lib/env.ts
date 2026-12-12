/**
 * Validates required production environment variables once, at startup, and
 * reports every problem in a single message instead of crashing on the first.
 * Imported first by src/index.ts so the error is easy to find in host logs.
 */
export function collectEnvProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const problems: string[] = [];

  if (!env.DATABASE_URL?.trim()) {
    problems.push('DATABASE_URL is missing (PostgreSQL connection string)');
  } else if (!/^postgres(ql)?:\/\//i.test(env.DATABASE_URL.trim())) {
    problems.push('DATABASE_URL must start with postgresql://');
  }

  if (!env.JWT_SECRET) {
    problems.push('JWT_SECRET is missing (at least 32 random characters)');
  } else if (env.JWT_SECRET.length < 32) {
    problems.push('JWT_SECRET must contain at least 32 characters');
  }

  const origins = (env.APP_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length === 0) {
    problems.push('APP_ORIGINS is missing (your frontend URL, for example https://my-app.vercel.app)');
  } else {
    for (const origin of origins) {
      try {
        const u = new URL(origin);
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol');
      } catch {
        problems.push(`APP_ORIGINS contains an invalid URL: ${origin}`);
      }
    }
  }
  return problems;
}

export function assertProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  const problems = collectEnvProblems(env);
  if (problems.length > 0) {
    throw new Error(`Invalid environment configuration:\n - ${problems.join('\n - ')}`);
  }
}

assertProductionEnv();
