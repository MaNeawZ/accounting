import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';

nextEnv.loadEnvConfig(process.cwd());
const sql = neon(process.env.DATABASE_URL);
const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
const tag = randomBytes(10).toString('hex');
const actors = [];
async function actor(role = 'USER', status = 'APPROVED') {
  const email = `finance-test-${tag}-${actors.length}@example.invalid`;
  const [row] = await sql`INSERT INTO accounting_users (name,email,password_hash,role,status) VALUES (${`Finance ${actors.length}`},${email},'unused',${role},${status}) RETURNING id`;
  const token = randomBytes(32).toString('hex');
  const result = { id: row.id, email, cookie: `accounting_session=${token}` }; actors.push(result);
  await sql`INSERT INTO accounting_sessions (token_hash,user_id,expires_at) VALUES (${createHash('sha256').update(token).digest('hex')},${result.id},now()+interval '1 hour')`;
  return result;
}
async function send(user, data, requestOrigin = origin) {
  const response = await fetch(origin + '/api/finance', { method: 'POST', headers: { Cookie: user?.cookie || '', Origin: requestOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  return { status: response.status, data: await response.json() };
}
async function state(user, query = '') {
  const response = await fetch(origin + '/api/finance?period=month&date=2026-11-28&' + query, { headers: { Cookie: user?.cookie || '' } });
  assert.equal(response.status, 200); return response.json();
}
const income = (user, amount, date, submissionId = crypto.randomUUID()) => send(user, { action: 'income', description: `Salary-${tag}`, amount, date, submissionId });
async function expense(user, amount, date, category = 'FOOD') {
  const form = new FormData();
  for (const [key, value] of Object.entries({ submissionId: crypto.randomUUID(), description: `Expense-${tag}`, amount, expenseDate: date, category, paymentMethod: 'CASH', notes: '', ocrText: '', reviewed: 'on' })) form.set(key, value);
  const response = await fetch(origin + '/api/expenses', { method: 'POST', headers: { Cookie: user.cookie, Origin: origin }, body: form });
  assert.equal(response.status, 201, await response.clone().text());
}
try {
  const a = await actor(), b = await actor(), admin = await actor('ADMIN'), pending = await actor('USER', 'PENDING');
  assert.equal((await fetch(origin + '/api/finance')).status, 401);
  assert.equal((await income(pending, '100', '2026-11-01')).status, 403);
  assert.equal((await send(a, { action: 'budget', month: '2026-11', amount: '100' }, 'https://evil.example')).status, 403);
  const idempotency = crypto.randomUUID();
  assert.equal((await income(a, '1000.00', '2026-11-01', idempotency)).status, 200);
  assert.equal((await income(a, '1000.00', '2026-11-01', idempotency)).status, 200);
  assert.equal((await income(a, '50.00', '2026-11-28')).status, 200);
  assert.equal((await income(a, '500.00', '2026-10-01')).status, 200);
  assert.equal((await income(b, '2000.00', '2026-11-01')).status, 200);
  await expense(a, '100.00', '2026-11-01'); await expense(a, '50.00', '2026-11-28', 'FUEL'); await expense(a, '200.00', '2026-10-01'); await expense(b, '80.00', '2026-11-01');
  let report = await state(a);
  assert.equal(report.income, '1050.00'); assert.equal(report.expense, '150.00'); assert.equal(report.net, '900.00');
  assert.equal(report.monthly.current, '150.00'); assert.equal(report.monthly.previous, '200.00'); assert.equal(report.monthly.percent, -25);
  assert.equal(report.categories.length, 2); assert.equal(report.byUser.length, 1); assert.equal(report.byUser[0].id, a.id);
  assert.ok(report.recent.every(item => item.user_id === a.id)); assert.ok(report.recent[0].date.startsWith('2026-11-28'));
  report = await state(a, 'scope=all&userId=' + b.id); assert.equal(report.income, '1050.00'); assert.equal(report.scope, 'mine'); assert.equal(report.users.length, 0);
  report = await state(admin, 'scope=all&userId=' + a.id); assert.equal(report.income, '1050.00'); assert.equal(report.expense, '150.00');
  const adminAll = await state(admin, 'scope=all'); assert.ok(adminAll.byUser.some(item => item.id === a.id)); assert.ok(adminAll.byUser.some(item => item.id === b.id));
  assert.equal((await state(a, 'period=day')).expense, '50.00');
  assert.equal((await state(a, 'period=week')).expense, '50.00');
  assert.equal((await state(a, 'period=year')).expense, '350.00');
  report = await state(a, 'period=custom&start=2026-11-01&end=2026-11-01'); assert.equal(report.expense, '100.00'); assert.equal(report.income, '1000.00');
  // Use URLSearchParams.set rather than duplicate query parameters for the boundary checks below.
  const exact = await fetch(origin + '/api/finance?period=custom&start=2026-11-01&end=2026-11-28', { headers: { Cookie: a.cookie } }); assert.equal((await exact.json()).expense, '150.00');
  assert.equal((await send(a, { action: 'budget', month: '2026-11', amount: '120' })).status, 200);
  report = await state(a); assert.equal(report.budgets[0].amount, '120.00'); assert.equal(report.budgets[0].spent, '150.00');
  assert.equal((await send(a, { action: 'budget', month: '2026-11', amount: '200' })).status, 200);
  report = await state(a); assert.equal(report.budgets.length, 1); assert.equal(report.budgets[0].amount, '200.00');
  assert.equal((await state(b)).budgets.length, 0);
  assert.equal((await send(a, { action: 'goal', submissionId: crypto.randomUUID(), name: `Goal-${tag}`, target: '1000.00', dueDate: '2026-12-31' })).status, 200);
  const goal = (await state(a)).goals[0];
  const goalEntry = (user, direction, amount, submissionId = crypto.randomUUID()) => send(user, { action: 'goalEntry', goalId: goal.id, direction, amount, submissionId });
  assert.equal((await goalEntry(b, 'ADD', '10')).status, 409);
  assert.equal((await goalEntry(admin, 'ADD', '10')).status, 409);
  const deposit = crypto.randomUUID(); assert.equal((await goalEntry(a, 'ADD', '600', deposit)).status, 200); assert.equal((await goalEntry(a, 'ADD', '600', deposit)).status, 200);
  assert.equal((await state(a)).goals[0].saved, '600.00');
  const withdrawals = await Promise.all([goalEntry(a, 'WITHDRAW', '400'), goalEntry(a, 'WITHDRAW', '400')]); assert.deepEqual(withdrawals.map(row => row.status).sort(), [200,409]);
  assert.equal((await state(a)).goals[0].saved, '200.00');
  assert.equal((await state(b)).goals.length, 0);
  assert.equal((await send(admin, { action: 'deleteGoal', id: goal.id })).status, 404);
  const [incomeRow] = await sql`SELECT id FROM accounting_incomes WHERE user_id=${a.id} AND submission_id=${idempotency}`;
  assert.equal((await send(b, { action: 'deleteIncome', id: incomeRow.id })).status, 404);
  assert.equal((await send(admin, { action: 'deleteIncome', id: incomeRow.id })).status, 404);
  const page = await fetch(origin + '/dashboard?period=month&date=2026-11-28', { headers: { Cookie: a.cookie } });
  const html = await page.text(); assert.ok(html.includes(`Goal-${tag}`)); assert.ok(html.includes('กราฟสัดส่วนรายจ่ายตามหมวดหมู่')); assert.ok(!html.includes(b.email));
  const edit = { action: 'editIncome', id: incomeRow.id, description: `Edited salary-${tag}`, amount: '1200.25', date: '2026-12-01', budgetMonth: '2026-12' };
  assert.equal((await send(b, { ...edit, userId: a.id })).status, 404);
  assert.equal((await send(admin, edit)).status, 404);
  assert.equal((await send(pending, edit)).status, 403);
  assert.equal((await send(a, edit, 'https://evil.example')).status, 403);
  assert.equal((await send(a, { ...edit, date: '2026-11-31' })).status, 400);
  assert.equal((await send(a, { ...edit, amount: '0' })).status, 400);
  assert.equal((await send(a, edit)).status, 200);
  assert.equal((await state(a)).income, '50.00', 'Moved income leaves the old month');
  assert.equal((await state(a)).net, '-100.00');
  const december = await state(a, 'date=2026-12-01'); assert.equal(december.income, '1200.25'); assert.equal(december.net, '1200.25');
  await income(a, '1000.00', '2026-11-01', idempotency);
  const edited = await sql`SELECT id,description,amount::text,income_date::text AS date FROM accounting_incomes WHERE user_id=${a.id} AND submission_id=${idempotency}`;
  assert.equal(edited.length, 1); assert.equal(edited[0].id, incomeRow.id); assert.equal(edited[0].date, '2026-12-01'); assert.equal(edited[0].amount, '1200.25'); assert.equal(edited[0].description, edit.description);
  assert.ok(!(await (await fetch(origin+'/incomes', {headers:{Cookie:b.cookie}})).text()).includes(edit.description));
  await sql`INSERT INTO accounting_incomes(user_id,submission_id,description,amount,income_date) SELECT ${a.id},gen_random_uuid(),'Archived income '||n::text,1,'2028-02-01'::date FROM generate_series(1,26) n`;
  const archived = await (await fetch(origin+'/incomes?month=2028-02&page=2', {headers:{Cookie:a.cookie}})).text();
  assert.equal((archived.match(/<tr>/g) || []).length, 2, 'Older income is reachable on a second list page');
  assert.equal((await send(a, { action: 'deleteIncome', id: incomeRow.id })).status, 200);
  assert.equal((await state(a)).income, '50.00');
  assert.equal((await send(a, { action: 'deleteGoal', id: goal.id })).status, 200); assert.equal((await state(a)).goals.length, 0);
  console.log('PASS: dashboard income/expense/net, periods, category/user reports, latest ordering, month comparison, budgets, private goals, idempotency, concurrent withdrawals, owner-only changes, admin scope and CSRF.');
} finally {
  for (const user of actors) await sql`DELETE FROM accounting_users WHERE id=${user.id}`;
  console.log('Temporary finance fixtures removed.');
}
