// Local setup only: generate a unique password without placing it in terminal history.
import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';
import { randomBytes, scryptSync } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';

nextEnv.loadEnvConfig(process.cwd());
const path = new URL('../.admin-credentials.local.txt', import.meta.url);
const email = 'admin@accounting.local';
const password = randomBytes(24).toString('base64url');
const salt = randomBytes(16).toString('hex');
const hash = `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
// Exclusive creation prevents overwriting credentials from an earlier setup.
await writeFile(path, `Accounting Workspace — local admin\nLogin: http://localhost:3000/login\nEmail: ${email}\nPassword: ${password}\n\nKeep this password privately and remove this file after saving it.\n`, { flag: 'wx', mode: 0o600 });
try {
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`INSERT INTO accounting_users (name, email, password_hash, role, status) VALUES ('ผู้ดูแลระบบ', ${email}, ${hash}, 'ADMIN', 'APPROVED') ON CONFLICT (email) DO NOTHING RETURNING id`;
  if (!rows.length) throw new Error('Bootstrap email already exists. Use admin:create with another email.');
  console.log('Local admin created. Credentials are in .admin-credentials.local.txt (Git-ignored).');
} catch (error) {
  await unlink(path);
  throw error;
}
