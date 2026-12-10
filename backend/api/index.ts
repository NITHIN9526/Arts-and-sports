import { app, dbReady } from '../src/index';

export default async function handler(req: any, res: any) {
  await dbReady;
  return app(req, res);
}
