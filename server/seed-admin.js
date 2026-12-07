// npm run seed-admin: creates (or replaces) one administrator from ADMIN_EMAIL and
// ADMIN_PASSWORD. This is the only way to get an admin account: the API never makes one.
import mongoose from 'mongoose';
import User from './models/User.js';
import { MONGODB_URI } from './config.js';
import { hashPassword, passwordProblem } from './passwords.js';

const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;

if (!email) {
  console.error('ADMIN_EMAIL is missing: set it in server/.env (see .env.example).');
  process.exit(1);
}
if (!password) {
  console.error('ADMIN_PASSWORD is missing: set it in server/.env (see .env.example).');
  process.exit(1);
}
const problem = passwordProblem(password);
if (problem) {
  console.error(`ADMIN_PASSWORD is not usable: ${problem}.`);
  process.exit(1);
}

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await User.init();

  const passwordHash = await hashPassword(password);
  // Look the account up by its (lower-case) email: replace it if it exists, create it otherwise.
  let admin = await User.findOne({ email: email.trim().toLowerCase() });
  const existed = admin !== null;
  if (!admin) admin = new User({ email });
  admin.set({ passwordHash, role: 'admin' });
  await admin.save(); // runs the schema validation (email format etc.)

  console.log(`${existed ? 'Replaced' : 'Created'} administrator ${admin.email}`);
} catch (err) {
  console.error('Creating the administrator failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
