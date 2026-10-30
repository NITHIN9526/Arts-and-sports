import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { initDB } from './db/database';

import authRoutes from './routes/auth';
import studentRoutes from './routes/students';
import adminRoutes from './routes/admins';
import tutorRoutes from './routes/tutors';
import judgeRoutes from './routes/judges';
import categoryRoutes from './routes/categories';
import eventRoutes from './routes/events';
import registrationRoutes from './routes/registrations';
import scoreRoutes from './routes/scores';
import resultRoutes from './routes/results';
import pointRoutes from './routes/points';
import certificateRoutes from './routes/certificates';
import dashboardRoutes from './routes/dashboard';
import reportRoutes from './routes/reports';
import auditRoutes from './routes/audit';
import settingsRoutes from './routes/settings';
import groupRegistrationRoutes from './routes/group-registrations';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors({
  origin: (process.env.APP_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',')
}));
app.use(express.json({ limit: '10mb' }));

const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir));

app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, skipSuccessfulRequests: true, message: { error: 'Too many login attempts; try again later' } }));
app.use('/api/auth/register', rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, message: { error: 'Too many registrations; try again later' } }));
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/admins', adminRoutes);
app.use('/api/tutors', tutorRoutes);
app.use('/api/judges', judgeRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/scores', scoreRoutes);
app.use('/api/results', resultRoutes);
app.use('/api/points', pointRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/group-registrations', groupRegistrationRoutes);

app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

initDB();

export { app };
if (require.main === module) app.listen(PORT, process.env.HOST || '127.0.0.1', () => {
  console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
});

