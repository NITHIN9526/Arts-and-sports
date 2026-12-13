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
  } else {
    try {
      const databaseUrl = new URL(env.DATABASE_URL.trim());
      if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol) || !databaseUrl.hostname) {
        throw new Error('invalid PostgreSQL URL');
      }
    } catch {
      problems.push('DATABASE_URL must be a valid PostgreSQL connection URL with a hostname');
    }
  }

  if (!env.JWT_SECRET) {
    problems.push('JWT_SECRET is missing (at least 32 random characters)');
  } else if (env.JWT_SECRET.trim().length < 32) {
    problems.push('JWT_SECRET must contain at least 32 non-whitespace characters');
  } else if (env.JWT_SECRET === 'change-this-to-a-random-64-char-secret-in-production-environments') {
    problems.push('JWT_SECRET is still set to the example placeholder; generate a unique random secret');
  }

  const origins = (env.APP_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length === 0) {
    problems.push('APP_ORIGINS is missing (your frontend URL, for example https://my-app.vercel.app)');
  } else {
    origins.forEach((origin, index) => {
      try {
        const u = new URL(origin);
        const configuredOrigin = origin.replace(/\/+$/, '');
        if (
          (u.protocol !== 'https:' && u.protocol !== 'http:') ||
          u.origin !== configuredOrigin ||
          u.username ||
          u.password ||
          u.search ||
          u.hash
        ) {
          throw new Error('invalid origin');
        }
      } catch {
        // Do not echo the configured value: it may contain embedded credentials.
        problems.push(`APP_ORIGINS entry ${index + 1} must be an origin URL without a path, query, or credentials`);
      }
    });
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
