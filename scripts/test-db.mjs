// Checks that the database address in .env works. Never prints the password.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const mongoose = createRequire(new URL('../server/package.json', import.meta.url))('mongoose');
process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 20000 });
  console.log('Connected to', mongoose.connection.name);
} catch (e) { console.log('Connection FAILED:', e.message.slice(0, 200)); process.exitCode = 1; }
await mongoose.disconnect();
