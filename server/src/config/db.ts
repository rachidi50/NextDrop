import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDb(uri = env.MONGODB_URI, attempts = 60) {
  mongoose.set('strictQuery', true);
  // Mongoose caches the outcome of its own index setup, so a failure while the database is starting would stick. Run it here instead.
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  // This limit also applies to every later query. A hosted database needs time to ride out a slow connection or a failover.
  const serverSelectionTimeoutMS = /127\.0\.0\.1|localhost/.test(uri) ? 2000 : 15_000;
  for (let i = 1; ; i++) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS });
      // Unique indexes carry business guarantees (idempotency, duplicate merging), so wait for them.
      for (const m of Object.values(mongoose.models)) { await m.createCollection(); await m.createIndexes(); }
      return;
    } catch (e) {
      if (i >= attempts) throw e;
      if (i === 1) console.log('Waiting for MongoDB…');
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

export type Session = mongoose.ClientSession;

/** Runs work in a MongoDB transaction. All money movements go through here. */
export async function inTransaction<T>(work: (s: Session) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let out!: T;
    await session.withTransaction(async () => {
      out = await work(session);
    });
    return out;
  } finally {
    await session.endSession();
  }
}
