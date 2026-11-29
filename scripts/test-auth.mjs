import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, scryptSync, createHash } from 'node:crypto';
import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';

nextEnv.loadEnvConfig(process.cwd());
const sql = neon(process.env.DATABASE_URL);
const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
const tag = randomBytes(10).toString('hex');
const email = `auth-test-${tag}@example.invalid`;
const adminEmail = `admin-test-${tag}@example.invalid`;
const rejectedEmail = `reject-test-${tag}@example.invalid`;
const password = randomBytes(24).toString('base64url');
let manifest;
async function action(name, fields, cookie = '', previous = false) {
  const entry = Object.entries(manifest.node).find(([, value]) => value.exportedName === name);
  assert.ok(entry, `Action ${name} is present`);
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(`_1_${key}`, value);
  body.set('0', JSON.stringify(previous ? [{}, '$K1'] : ['$K1']));
  const response = await fetch(`${origin}/login`, { method: 'POST', headers: { 'Next-Action': entry[0], Origin: origin, Cookie: cookie }, body, redirect: 'manual' });
  const text = await response.text();
  assert.ok(response.status < 500, `${name} response: ${response.status} ${text.slice(0, 120)}`);
  return { response, text, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
async function page(path, cookie = '') {
  const response = await fetch(`${origin}${path}`, { headers: { Cookie: cookie }, redirect: 'manual' });
  const body = await response.text();
  // With a loading boundary Next.js can stream the redirect as a meta tag.
  const location = response.headers.get('location') ?? body.match(/id="__next-page-redirect"[^>]*content="\d+;url=([^" ]+)"/)?.[1] ?? null;
  return { status: response.status, headers: { get: key => key === 'location' ? location : response.headers.get(key) }, text: async () => body };
}
try {
  assert.equal((await page('/login')).status, 200);
  assert.equal((await page('/register')).status, 200);
  // Compile protected routes before reading the development action manifest.
  await page('/admin/users');
  if (process.env.TEST_ACTION_MANIFEST) manifest = JSON.parse(await readFile(process.env.TEST_ACTION_MANIFEST, 'utf8'));
  else {
    try { manifest = JSON.parse(await readFile('.next/dev/server/server-reference-manifest.json', 'utf8')); }
    catch { manifest = JSON.parse(await readFile('.next/server/server-reference-manifest.json', 'utf8')); }
  }
  for (const route of ['/dashboard', '/admin/users', '/pending']) {
    const result = await page(route);
    assert.equal(result.headers.get('location'), '/login', `${route} requires authentication`);
  }
  const registered = await action('register', { name: 'Auth integration test', email, password, confirmPassword: password, role: 'ADMIN', status: 'APPROVED' }, '', true);
  assert.ok(registered.cookie, `Registration sets session cookie: status ${registered.response.status}, response ${registered.text.slice(0, 1000)}`);
  let [user] = await sql`SELECT * FROM accounting_users WHERE email = ${email}`;
  assert.equal(user.role, 'USER');
  assert.equal(user.status, 'PENDING');
  assert.notEqual(user.password_hash, password);
  assert.equal((await page('/dashboard', registered.cookie)).headers.get('location'), '/pending');
  assert.equal((await page('/admin/users', registered.cookie)).headers.get('location'), '/pending');
  const pendingPage = await page('/pending', registered.cookie);
  assert.ok((await pendingPage.text()).includes(email));
  await action('reviewUser', { userId: user.id, decision: 'APPROVED' }, registered.cookie);
  assert.equal((await sql`SELECT status FROM accounting_users WHERE id = ${user.id}`)[0].status, 'PENDING');
  const salt = randomBytes(16).toString('hex');
  const hash = `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
  await sql`INSERT INTO accounting_users (name, email, password_hash, role, status) VALUES ('Temporary test admin', ${adminEmail}, ${hash}, 'ADMIN', 'APPROVED')`;
  const loggedInAdmin = await action('login', { email: adminEmail, password }, '', true);
  assert.ok(loggedInAdmin.cookie);
  assert.equal((await page('/admin/users', loggedInAdmin.cookie)).status, 200);
  await action('reviewUser', { userId: user.id, decision: 'APPROVED' }, loggedInAdmin.cookie);
  assert.equal((await sql`SELECT status FROM accounting_users WHERE id = ${user.id}`)[0].status, 'APPROVED');
  assert.equal((await page('/dashboard', registered.cookie)).status, 200);
  assert.equal((await page('/admin/users', registered.cookie)).headers.get('location'), '/dashboard');
  const wrong = await action('login', { email, password: 'wrong-password-123' }, '', true);
  assert.equal(wrong.cookie, '');
  const good = await action('login', { email, password }, '', true);
  assert.ok(good.cookie);
  const duplicate = await action('register', { name: 'Duplicate', email, password, confirmPassword: password }, '', true);
  assert.equal(duplicate.cookie, '');
  const rejected = await action('register', { name: 'Rejected test', email: rejectedEmail, password, confirmPassword: password }, '', true);
  const [rejectUser] = await sql`SELECT id FROM accounting_users WHERE email = ${rejectedEmail}`;
  // Approved non-admin cannot approve another account.
  await action('reviewUser', { userId: rejectUser.id, decision: 'APPROVED' }, good.cookie);
  assert.equal((await sql`SELECT status FROM accounting_users WHERE id = ${rejectUser.id}`)[0].status, 'PENDING');
  await action('reviewUser', { userId: rejectUser.id, decision: 'REJECTED' }, loggedInAdmin.cookie);
  assert.equal((await sql`SELECT status FROM accounting_users WHERE id = ${rejectUser.id}`)[0].status, 'REJECTED');
  assert.equal((await page('/dashboard', rejected.cookie)).headers.get('location'), '/pending');
  // Expired sessions must fail even if the cookie remains in the client.
  const tokenHash = createHash('sha256').update(good.cookie.split('=')[1]).digest('hex');
  await sql`UPDATE accounting_sessions SET expires_at = now() - interval '1 minute' WHERE token_hash = ${tokenHash}`;
  assert.equal((await page('/dashboard', good.cookie)).headers.get('location'), '/login');
  await action('logout', {}, loggedInAdmin.cookie);
  assert.equal((await page('/admin/users', loggedInAdmin.cookie)).headers.get('location'), '/login');
  console.log('PASS: registration, role tampering, pending access, admin approval/rejection, non-admin protection, duplicate email, password checks, session expiry and logout.');
} finally {
  await sql`DELETE FROM accounting_users WHERE email IN (${email}, ${rejectedEmail})`;
  await sql`DELETE FROM accounting_users WHERE email = ${adminEmail}`;
  const keys = [email, adminEmail, rejectedEmail].flatMap(e => ['login', 'register'].map(a => createHash('sha256').update(`${a}:${e}`).digest('hex')));
  for (const key of keys) await sql`DELETE FROM accounting_rate_limits WHERE key = ${key}`;
  console.log('Temporary test accounts and rate-limit entries removed.');
}
