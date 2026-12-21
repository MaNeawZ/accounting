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
async function actor(role = 'USER', status = 'APPROVED') {
  const email = `couple-test-${tag}-${actors.length}@example.invalid`;
  const [row] = await sql`INSERT INTO accounting_users (name, email, password_hash, role, status) VALUES (${`Pair test ${actors.length}`}, ${email}, 'unused', ${role}, ${status}) RETURNING id`;
  const token = randomBytes(32).toString('hex');
  const user = { id: row.id, email, cookie: `accounting_session=${token}` }; actors.push(user);
  await sql`INSERT INTO accounting_sessions (token_hash, user_id, expires_at) VALUES (${createHash('sha256').update(token).digest('hex')}, ${user.id}, now() + interval '1 hour')`;
  return user;
}
async function send(user, data, requestOrigin = origin) {
  const response = await fetch(origin + '/api/couple', { method: 'POST', headers: { Cookie: user?.cookie || '', Origin: requestOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  return { status: response.status, data: await response.json() };
}
async function get(user, path = '/api/couple') { return fetch(origin + path, { headers: { Cookie: user?.cookie || '' }, redirect: 'manual' }); }
async function state(user) { return (await get(user)).json(); }
async function success(user, data) { const response = await send(user, data); assert.equal(response.status, 200, JSON.stringify(response.data)); return response; }
const image = await sharp({ create: { width: 300, height: 500, channels: 3, background: '#fff' } }).png().toBuffer();
async function expense(user, amount, title, cash = false) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ submissionId: crypto.randomUUID(), description: `${title}-${tag}`, amount, expenseDate: '2026-11-28', category: 'FOOD', notes: 'historical private expense', ocrText: '', reviewed: 'on' })) data.set(key, value);
  if (cash) data.set('paymentMethod', 'CASH');
  else data.set('slip', new Blob([image], { type: 'image/png' }), 'slip.png');
  const response = await fetch(origin + '/api/expenses', { method: 'POST', headers: { Cookie: user.cookie, Origin: origin }, body: data });
  assert.equal(response.status, 201, await response.clone().text()); return (await response.json()).id;
}
async function entry(user, kind, amount, submissionId = crypto.randomUUID()) { return send(user, { action: 'entry', kind, amount, description: `${kind}-${tag}`, date: '2026-11-28', submissionId }); }
try {
  const a = await actor(), b = await actor(), outsider = await actor(), admin = await actor('ADMIN'), pending = await actor('USER', 'PENDING');
  const ea = await expense(a, '1000.00', 'Alice expense'), eb = await expense(b, '400.00', 'Bob expense');
  assert.equal((await get()).status, 401);
  assert.equal((await send(pending, { action: 'invite', email: a.email })).status, 403);
  assert.equal((await send(a, { action: 'invite', email: b.email }, 'https://evil.example')).status, 403);
  assert.equal((await send(a, { action: 'invite', email: a.email })).status, 400);
  assert.equal((await get(b, `/api/expenses/${ea}/slip`)).status, 404);
  await success(a, { action: 'invite', email: b.email });
  let before = await state(b); assert.equal(before.pair, null); assert.ok(!before.expenses);
  const inviteId = before.invitations[0].id;
  assert.equal((await send(a, { action: 'respond', id: inviteId, accept: true })).status, 409);
  assert.equal((await send(outsider, { action: 'respond', id: inviteId, accept: true })).status, 409);
  await success(b, { action: 'respond', id: inviteId, accept: true });
  const pair = (await state(a)).pair; assert.equal(pair.partner_id, b.id);
  assert.equal((await state(b)).pair.partner_id, a.id);
  assert.equal((await state(a)).expenses.length, 2);
  assert.equal((await get(a, '/couple')).status, 200);
  assert.ok((await (await get(a, '/couple')).text()).includes(b.email), 'Couple page renders both members');
  assert.equal((await get(b, `/api/expenses/${ea}/slip`)).status, 200);
  assert.ok((await (await get(b, `/expenses/${ea}`)).text()).includes('historical private expense'));
  assert.ok(!(await (await get(b, '/expenses')).text()).includes(`Alice expense-${tag}`), 'Personal expense list remains personal');
  assert.equal((await state(outsider)).pair, null);
  assert.equal((await state(admin)).pair, null, 'Admin is not a member of private couple ledger');
  assert.equal((await send(outsider, { action: 'end', id: pair.id })).status, 403);
  assert.equal((await send(a, { action: 'invite', email: outsider.email })).status, 400);
  assert.equal((await send(b, { action: 'split', expenseId: ea, submissionId: crypto.randomUUID(), partnerPercent: 50 })).status, 404);
  await success(a, { action: 'split', expenseId: ea, submissionId: crypto.randomUUID(), partnerPercent: 50 });
  const beforePartnerSplit = await state(a);
  assert.equal(beforePartnerSplit.totals.partnerOwes, '500.00');
  assert.match(beforePartnerSplit.revision, /^[a-f0-9]{64}$/);
  await success(b, { action: 'split', expenseId: eb, submissionId: crypto.randomUUID(), partnerPercent: 50 });
  const afterPartnerSplit = await state(a);
  assert.equal(afterPartnerSplit.totals.partnerOwes, '300.00');
  assert.equal(afterPartnerSplit.totals.advancedByPartner, '200.00');
  assert.notEqual(afterPartnerSplit.revision, beforePartnerSplit.revision, 'The other partner split changes the viewer revision');
  assert.equal((await state(a)).revision, afterPartnerSplit.revision, 'Unchanged ledger does not trigger a refresh loop');
  const compactRevision = await (await get(a, '/api/couple?revisionOnly=1')).json();
  assert.deepEqual(compactRevision, { revision: afterPartnerSplit.revision });
  const secondPage = await (await get(a, '/api/couple?page=2&entryPage=2')).json();
  assert.equal(secondPage.expenses.length, 0); assert.equal(secondPage.entries.length, 0);
  assert.equal(secondPage.totals.partnerOwes, '300.00');
  assert.equal((await state(b)).totals.youOwe, '300.00');
  const fixedShare = partnerAmount => ({ action: 'split', expenseId: ea, submissionId: crypto.randomUUID(), partnerAmount });
  assert.equal((await send(b, fixedShare('333.33'))).status, 404);
  assert.equal((await send(a, fixedShare('1000.01'))).status, 400);
  await success(a, fixedShare('333.33'));
  const fixed = await state(b);
  assert.equal(fixed.totals.youOwe, '133.33');
  assert.equal(fixed.expenses.find(item => item.id === ea).partner_percent, null);
  assert.equal(fixed.outstanding.find(item => item.id === fixed.expenses.find(row => row.id === ea).split_id).remaining, '333.33');
  await success(a, { action: 'split', expenseId: ea, submissionId: crypto.randomUUID(), partnerPercent: 60 });
  assert.equal((await state(a)).totals.partnerOwes, '400.00');
  assert.equal((await entry(b, 'SETTLEMENT', '150.00')).status, 400, 'Direct unverified repayment is disabled');
  await sql`INSERT INTO accounting_couple_entries(couple_id,created_by,submission_id,kind,description,amount,entry_date) VALUES(${pair.id},${b.id},gen_random_uuid(),'SETTLEMENT','Legacy confirmed repayment',150,'2026-11-28')`;
  assert.equal((await state(a)).totals.partnerOwes, '250.00');
  assert.equal((await entry(b, 'SETTLEMENT', '251.00')).status, 400);
  assert.equal((await entry(a, 'SETTLEMENT', '1.00')).status, 400);
  assert.equal((await entry(a, 'LOAN', '100.00')).status, 200);
  const depositId = crypto.randomUUID();
  assert.equal((await entry(a, 'SAVING_IN', '1000.00', depositId)).status, 200);
  assert.equal((await entry(a, 'SAVING_IN', '1000.00', depositId)).status, 200);
  assert.equal((await entry(b, 'SAVING_IN', '500.00')).status, 200);
  assert.equal((await entry(a, 'INVEST', '600.00')).status, 200);
  assert.equal((await entry(b, 'RETURN', '100.00')).status, 200);
  assert.equal((await entry(a, 'SAVING_OUT', '200.00')).status, 200);
  let totals = (await state(a)).totals;
  assert.equal(totals.partnerOwes, '350.00'); assert.equal(totals.saving, '800.00'); assert.equal(totals.investment, '500.00'); assert.equal(totals.assets, '1300.00');
  assert.equal((await entry(a, 'INVEST', '801.00')).status, 409);
  assert.equal((await entry(a, 'RETURN', '501.00')).status, 409);
  const withdrawals = await Promise.all([entry(a, 'SAVING_OUT', '600.00'), entry(b, 'SAVING_OUT', '600.00')]);
  assert.deepEqual(withdrawals.map(item => item.status).sort(), [200, 409], 'Concurrent withdrawals cannot overdraw');
  assert.equal((await state(a)).totals.saving, '200.00');
  const ownEntries = (await state(a)).entries;
  const loan = ownEntries.find(item => item.kind === 'LOAN');
  assert.equal((await send(b, { action: 'remove', id: loan.id })).status, 409);
  await success(a, { action: 'remove', id: loan.id });
  assert.equal((await state(a)).totals.partnerOwes, '250.00');
  const penny = await expense(a, '0.01', 'Odd cent cash', true);
  await success(a, { action: 'split', expenseId: penny, submissionId: crypto.randomUUID(), partnerPercent: 50 });
  const pennyView = (await state(a)).expenses.find(item => item.id === penny);
  assert.equal(pennyView.partner_percent, '50.00', 'Original ratio survives cent rounding');
  assert.equal(pennyView.payment_method, 'CASH');
  assert.equal((await get(b, `/api/expenses/${penny}/slip`)).status, 404);
  assert.ok((await (await get(b, `/expenses/${penny}`)).text()).includes('ชำระด้วยเงินสด'));
  assert.equal(pennyView.partner_share, '0.01');
  assert.equal((await state(a)).totals.partnerOwes, '250.01');
  assert.equal((await fetch(origin + `/api/expenses/${penny}`, { method: 'DELETE', headers: { Cookie: a.cookie, Origin: origin } })).status, 204);
  assert.equal((await state(a)).totals.partnerOwes, '250.00', 'Deleting personal expense removes its shared split');
  const deposit = ownEntries.find(item => item.kind === 'SAVING_IN' && item.created_by === a.id);
  assert.equal((await send(a, { action: 'remove', id: deposit.id })).status, 409, 'Cannot delete deposit funding spent money');
  // Personal deletion remains owner-only even after consent to view all expenses.
  const deleteOther = await fetch(origin + `/api/expenses/${ea}`, { method: 'DELETE', headers: { Cookie: b.cookie, Origin: origin } });
  assert.equal(deleteOther.status, 404);
  await success(b, { action: 'end', id: pair.id });
  assert.equal((await state(a)).pair, null);
  assert.equal((await get(b, `/api/expenses/${ea}/slip`)).status, 404, 'Unlink revokes access with the same cookie');
  assert.equal((await entry(a, 'SAVING_IN', '10.00')).status, 403);
  await success(a, { action: 'invite', email: outsider.email });
  const nextInvite = (await state(outsider)).invitations[0].id;
  await success(outsider, { action: 'respond', id: nextInvite, accept: true });
  assert.equal((await state(a)).totals.assets, '0.00', 'New pair never inherits the old ledger');
  assert.equal((await get(outsider, `/api/expenses/${eb}/slip`)).status, 404);
  await success(a, { action: 'end', id: (await state(a)).pair.id });
  await success(b, { action: 'invite', email: outsider.email });
  const expired = (await state(outsider)).invitations[0].id;
  await sql`UPDATE accounting_couples SET expires_at = now() - interval '1 minute' WHERE id = ${expired}`;
  assert.equal((await send(outsider, { action: 'respond', id: expired, accept: true })).status, 409);
  await success(a, { action: 'invite', email: b.email });
  await success(outsider, { action: 'invite', email: b.email });
  const competing = (await state(b)).invitations.filter(item => item.requester_id === a.id || item.requester_id === outsider.id);
  assert.equal(competing.length, 2);
  const accepted = await Promise.all(competing.map(item => send(b, { action: 'respond', id: item.id, accept: true })));
  assert.deepEqual(accepted.map(item => item.status).sort(), [200, 409], 'Only one simultaneous invitation can be accepted');
  const finalPair = (await state(b)).pair;
  assert.equal((await sql`SELECT count(*)::int AS count FROM accounting_couple_members WHERE couple_id = ${finalPair.id}`)[0].count, 2);
  await sql`UPDATE accounting_users SET status = 'PENDING' WHERE id = ${finalPair.partner_id}`;
  assert.ok(!(await state(b)).expenses, 'Unapproved partner stops shared reads');
  assert.equal((await entry(b, 'SAVING_IN', '10.00')).status, 403);
  await success(b, { action: 'end', id: finalPair.id });
  console.log('PASS: mutual consent, historical expense/slip access, owner-only deletion, split/net debt, repayments, exact savings/investment, idempotency, concurrent withdrawals, unlink/relink isolation and expired invitations.');
} finally {
  for (const user of actors) {
    await sql`DELETE FROM accounting_users WHERE id = ${user.id}`;
    await sql`DELETE FROM accounting_rate_limits WHERE key = ${'couple-invite:' + user.id}`;
  }
  console.log('Temporary couple fixtures removed.');
}
