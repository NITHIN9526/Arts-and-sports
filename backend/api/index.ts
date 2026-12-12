import { app, dbReady } from '../src/index';
import { logEvent, describeError } from '../src/lib/logger';

export default async function handler(req: any, res: any) {
  try {
    await dbReady;
  } catch (err) {
    // Database/bootstrap failure: log the reason and answer with a clear 503 instead of crashing.
    logEvent('error', 'startup_failed', describeError(err));
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Service unavailable: database is not ready. Check server logs.' }));
    return;
  }
  return app(req, res);
}
