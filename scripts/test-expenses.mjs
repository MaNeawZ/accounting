import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';
import sharp from 'sharp';

nextEnv.loadEnvConfig(process.cwd());
const sql = neon(process.env.DATABASE_URL);
const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
const tag = randomBytes(10).toString('hex');
const actors = [];
let expenseId;
const image = await sharp({ create: { width: 400, height: 600, channels: 3, background: '#fff' } }).png().toBuffer();

async function createActor(role, status = 'APPROVED') {
  const email = `expense-test-${tag}-${actors.length}@example.invalid`;
  const [row] = await sql`INSERT INTO accounting_users (name, email, password_hash, role, status) VALUES (${`Expense test ${actors.length}`}, ${email}, 'unused-test-password', ${role}, ${status}) RETURNING id`;
  const token = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');
  const actor = { id: row.id, email, cookie: `accounting_session=${token}` };
  actors.push(actor);
  await sql`INSERT INTO accounting_sessions (token_hash, user_id, expires_at) VALUES (${hash}, ${row.id}, now() + interval '1 hour')`;
  return actor;
}
function form(overrides = {}, blob = new Blob([image], { type: 'image/png' })) {
  const data = new FormData();
  const fields = { submissionId: crypto.randomUUID(), description: `Private slip ${tag}`, amount: '1234.50', expenseDate: '2026-11-28', category: 'FOOD', notes: `Private note ${tag}`, ocrText: `Private OCR ${tag}`, reviewed: 'on', ...overrides };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  if (blob) data.set('slip', blob, 'slip.png');
  return data;
}
async function submit(cookie, data, requestOrigin = origin) {
  return fetch(`${origin}/api/expenses`, { method: 'POST', headers: { Cookie: cookie, Origin: requestOrigin }, body: data, redirect: 'manual' });
}
async function get(path, actor) { return fetch(`${origin}${path}`, { headers: { Cookie: actor?.cookie || '' }, redirect: 'manual' }); }
function assertNotFound(response, body) {
  assert.ok(response.status === 404 || body.includes('NEXT_HTTP_ERROR_FALLBACK;404'), 'Non-owner gets a not-found page');
  assert.ok(!body.includes(`Private note ${tag}`));
  assert.ok(!body.includes(`Private OCR ${tag}`));
}
try {
  const alice = await createActor('USER');
  const bob = await createActor('USER');
  const admin = await createActor('ADMIN');
  const pending = await createActor('USER', 'PENDING');
  assert.equal((await submit('', form())).status, 401);
  assert.equal((await submit(pending.cookie, form())).status, 403);
  assert.equal((await submit(alice.cookie, form(), 'https://evil.example')).status, 403);
  assert.equal((await submit(alice.cookie, form({ amount: '-1' }))).status, 400);
  assert.equal((await submit(alice.cookie, form({ amount: '1.234' }))).status, 400);
  assert.equal((await submit(alice.cookie, form({ expenseDate: '2026-02-31' }))).status, 400);
  assert.equal((await submit(alice.cookie, form({ reviewed: '' }))).status, 400);
  assert.equal((await submit(alice.cookie, form({ category: 'INVALID' }))).status, 400);
  assert.equal((await submit(alice.cookie, form({}, null))).status, 400);
  assert.equal((await submit(alice.cookie, form({}, new Blob(['<svg/>'], { type: 'image/svg+xml' })))).status, 415);
  assert.equal((await submit(alice.cookie, form({}, new Blob(['fake image'], { type: 'image/png' })))).status, 400);
  assert.equal((await submit(alice.cookie, form({}, new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: 'image/png' })))).status, 413);

  const submissionId = crypto.randomUUID();
  const data = form({ submissionId, user_id: bob.id, role: 'ADMIN' });
  const response = await submit(alice.cookie, data);
  assert.equal(response.status, 201, await response.clone().text());
  expenseId = (await response.json()).id;
  const [stored] = await sql`SELECT user_id, amount::text, category, octet_length(slip_image) AS bytes FROM accounting_expenses WHERE id = ${expenseId}`;
  assert.equal(stored.user_id, alice.id, 'Client cannot override ownership');
  assert.equal(stored.amount, '1234.50');
  assert.equal(stored.category, 'FOOD');
  assert.ok(stored.bytes > 0 && stored.bytes <= 1048576);
  const duplicate = await submit(alice.cookie, form({ submissionId }));
  assert.equal(duplicate.status, 201);
  assert.equal((await duplicate.json()).id, expenseId, 'Retries do not create duplicate expenses');
  const bobExpense = await submit(bob.cookie, form({ description: `Bob private ${tag}`, amount: '99.25', category: 'FUEL' }));
  assert.equal(bobExpense.status, 201);
  const aliceList = await (await get('/expenses?category=FOOD&month=2026-11', alice)).text();
  const bobList = await (await get('/expenses?user_id=' + alice.id, bob)).text();
  const adminList = await (await get('/expenses', admin)).text();
  assert.ok(aliceList.includes(`Private slip ${tag}`));
  assert.ok(!aliceList.includes(`Bob private ${tag}`));
  assert.ok(aliceList.includes('1,234.50'), 'Own total is shown');
  assert.ok(!aliceList.includes('1,333.75'), 'Other users do not affect own total');
  assert.ok(!bobList.includes(`Private slip ${tag}`), 'List only returns own expenses, even with a spoofed user_id');
  assert.ok(bobList.includes(`Bob private ${tag}`));
  assert.ok(bobList.includes('99.25'));
  assert.ok(adminList.includes(`Private slip ${tag}`));
  assert.ok(adminList.includes(`Bob private ${tag}`));
  assert.ok(!(await (await get('/expenses?category=FUEL', alice)).text()).includes(`Private slip ${tag}`));
  for (const actor of [alice, admin]) {
    const detail = await get(`/expenses/${expenseId}`, actor);
    assert.ok((await detail.text()).includes(`Private note ${tag}`));
    const slip = await get(`/api/expenses/${expenseId}/slip`, actor);
    assert.equal(slip.status, 200);
    assert.equal(slip.headers.get('content-type'), 'image/jpeg');
    assert.ok(slip.headers.get('cache-control').includes('no-store'));
    assert.equal((await sharp(Buffer.from(await slip.arrayBuffer())).metadata()).format, 'jpeg');
  }
  const otherDetail = await get(`/expenses/${expenseId}`, bob);
  assertNotFound(otherDetail, await otherDetail.text());
  assert.equal((await get(`/api/expenses/${expenseId}/slip`, bob)).status, 404);
  assert.equal((await get(`/api/expenses/${expenseId}/slip`)).status, 401);
  assert.equal((await get(`/api/expenses/${expenseId}/slip`, pending)).status, 403);
  assert.equal((await get('/api/expenses/not-a-uuid/slip', alice)).status, 404);
  // Privilege changes take effect with the same cookie; admin access is not cached.
  await sql`UPDATE accounting_users SET role = 'USER' WHERE id = ${admin.id}`;
  assert.equal((await get(`/api/expenses/${expenseId}/slip`, admin)).status, 404);
  assert.ok(!(await (await get('/expenses', admin)).text()).includes(`Private slip ${tag}`));
  console.log('PASS: expense upload, input validation, idempotency, ownership tampering, private list/detail/image, admin access, revoked privilege, filters, auth and CSRF.');
} finally {
  for (const actor of actors) await sql`DELETE FROM accounting_users WHERE id = ${actor.id}`;
  console.log('Temporary expense fixtures removed.');
}
