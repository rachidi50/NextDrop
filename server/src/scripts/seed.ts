import { MongoMemoryReplSet } from 'mongodb-memory-server';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDb } from '../config/db.js';
import { env, SERVER_ROOT } from '../config/env.js';
import { resetDemo } from './demo-data.js';

let own: MongoMemoryReplSet | undefined;
try {
  await connectDb(env.MONGODB_URI, 1);
} catch (e) {
  if (!env.usesLocalDb) throw e;
  // The dev database is not running: start it just for this.
  await mongoose.disconnect();
  const dbPath = path.join(SERVER_ROOT, '.data', 'mongo');
  fs.mkdirSync(dbPath, { recursive: true });
  own = await MongoMemoryReplSet.create({ replSet: { name: 'nd0', count: 1, storageEngine: 'wiredTiger' }, instanceOpts: [{ port: 27027, dbPath, storageEngine: 'wiredTiger' }] });
  await connectDb();
}
console.log('Demo data loaded:', await resetDemo());
await mongoose.disconnect();
await own?.stop({ doCleanup: false });
