import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';
import { randomBytes, scryptSync } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

nextEnv.loadEnvConfig(process.cwd());
const rl = createInterface({ input: stdin, output: stdout });
try {
  const name = (await rl.question('Admin name: ')).trim();
  const email = (await rl.question('Admin email: ')).trim().toLowerCase();
  // Hide password input on interactive terminals.
  const originalWrite = rl._writeToOutput;
  stdout.write('Admin password (10-128 characters, hidden): ');
  rl._writeToOutput = function () {};
  const password = await rl.question('');
  rl._writeToOutput = originalWrite;
  stdout.write('\n');
  if (name.length < 2 || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || password.length > 128) throw new Error('Invalid name, email, or password length.');
  const salt = randomBytes(16).toString('hex');
  const hash = `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`INSERT INTO accounting_users (name, email, password_hash, role, status) VALUES (${name}, ${email}, ${hash}, 'ADMIN', 'APPROVED') ON CONFLICT (email) DO NOTHING RETURNING id`;
  if (!rows.length) throw new Error('Email already exists. No existing account was modified.');
  console.log('Admin created successfully.');
} finally {
  rl.close();
}
