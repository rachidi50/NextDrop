/** Creates the first administrator:  ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=… npm run create-admin -w server */
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDb } from '../config/db.js';
import { User } from '../models/index.js';
import { ensurePlatform } from './demo-data.js';

const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (!email || !password || password.length < 12) { console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).'); process.exit(1); }
await connectDb();
await ensurePlatform();
if (await User.exists({ email: email.toLowerCase() })) console.error('An account already uses this email.');
else { await User.create({ email, passwordHash: await bcrypt.hash(password, 12), role: 'admin', name: 'Admin', emailVerifiedAt: new Date() }); console.log('Administrator created.'); }
await mongoose.disconnect();
