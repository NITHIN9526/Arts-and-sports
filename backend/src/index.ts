import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { initDB } from './db/database';

import authRoutes from './routes/auth';
import studentRoutes from './routes/students';
import adminRoutes from './routes/admins';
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
import houseRoutes from './routes/houses';
import groupRegistrationRoutes from './routes/group-registrations';

const app = express();
const PORT = 3001;

app.use(cors({
  origin: (origin, cb) => {
    // Allow localhost, local IPs (192.168.x.x, 10.x.x.x, 172.16-31.x.x), and no-origin (curl/mobile)
    if (!origin) return cb(null, true);
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin);
    cb(null, isLocal);
  },
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));

const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir));

app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/admins', adminRoutes);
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
app.use('/api/houses', houseRoutes);
app.use('/api/group-registrations', groupRegistrationRoutes);

app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

initDB();

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
