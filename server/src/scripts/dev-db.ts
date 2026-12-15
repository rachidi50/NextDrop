/** Local single-node replica set, so transactions work without installing MongoDB. Data lives in server/.data. */
import fs from 'node:fs';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { env, SERVER_ROOT } from '../config/env.js';

if (!env.usesLocalDb) {
  console.log('MONGODB_URI is set: the bundled database is not needed.');
  setInterval(() => {}, 1 << 30);
} else {
  const dbPath = path.join(SERVER_ROOT, '.data', 'mongo');
  fs.mkdirSync(dbPath, { recursive: true });
  const rs = await MongoMemoryReplSet.create({
    replSet: { name: 'nd0', count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ port: 27027, dbPath, storageEngine: 'wiredTiger' }],
  });
  console.log(`MongoDB ready on 127.0.0.1:27027 (data: ${path.relative(process.cwd(), dbPath)})`);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await rs.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
