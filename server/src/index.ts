import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDb } from './config/db.js';
import { env } from './config/env.js';
import { SubscriptionPlan } from './models/index.js';
import { startSocket } from './realtime/socket.js';
import { ensurePlatform, resetDemo } from './scripts/demo-data.js';
import { startJobs } from './services/jobs.js';

// Last safety net: one failed background task is logged and must not stop the night for everyone.
process.on('unhandledRejection', (e) => console.error('Unhandled rejection', e));

await connectDb();
const firstRun = !(await SubscriptionPlan.exists({}));
await ensurePlatform();
if (env.DEMO_MODE && firstRun) { console.log('Empty database: loading demo data…'); await resetDemo(); }

const http = createServer(createApp());
startSocket(http);
const jobs = startJobs();
http.listen(env.PORT, () => {
  console.log(`API ready on http://localhost:${env.PORT}`);
  console.log(`App address used in QR codes: ${env.PUBLIC_APP_URL}`);
  if (env.DEMO_MODE) console.log('DEMO MODE: payments are simulated and demo sign-in is open.');
});
const stop = () => { clearInterval(jobs); http.close(() => mongoose.disconnect().then(() => process.exit(0))); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
