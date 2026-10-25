import fs from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
const secretFile = path.join(__dirname, '../data/.jwt-secret');
function loadSecret(): string {
  if (process.env.JWT_SECRET) {
    if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET is required in production');
  fs.mkdirSync(path.dirname(secretFile), { recursive: true });
  if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, randomBytes(48).toString('hex'), { mode: 0o600, flag: 'wx' });
  return fs.readFileSync(secretFile, 'utf8').trim();
}
export const JWT_SECRET = loadSecret();
