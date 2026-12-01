import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import nextEnv from '@next/env';
import {neon} from '@neondatabase/serverless';
nextEnv.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL), origin=process.env.TEST_ORIGIN||'http://localhost:3000', users=[];
async function actor(name,role='USER') {
  const [u]=await sql`INSERT INTO accounting_users(name,email,password_hash,status,role) VALUES(${name},${`sort-${randomBytes(10).toString('hex')}@example.invalid`},'unused','APPROVED',${role}) RETURNING id`;
  users.push(u);
  const token=randomBytes(32).toString('hex');
  await sql`INSERT INTO accounting_sessions(user_id,token_hash,expires_at) VALUES(${u.id},${createHash('sha256').update(token).digest('hex')},now()+interval '1 hour')`;
  return {...u,cookie:`accounting_session=${token}`};
}
async function state(user,query='') {
  const r=await fetch(origin+'/api/couple?'+query,{headers:{Cookie:user.cookie}});
  assert.equal(r.status,200);return r.json();
}
try {
  const a=await actor('A payer'),b=await actor('B payer'),outsider=await actor('Outsider','ADMIN');
  const [pair]=await sql`INSERT INTO accounting_couples(requester_id,partner_id,status) VALUES(${a.id},${b.id},'ACTIVE') RETURNING id`;
  await sql`INSERT INTO accounting_couple_members(user_id,couple_id) VALUES(${a.id},${pair.id}),(${b.id},${pair.id})`;
  await sql`INSERT INTO accounting_expenses(user_id,submission_id,description,amount,expense_date,category,payment_method) SELECT CASE WHEN n%2=0 THEN ${a.id}::uuid ELSE ${b.id}::uuid END,gen_random_uuid(),'Sort item '||lpad(n::text,2,'0'),n,DATE '2026-11-01'+(n%28),CASE WHEN n%2=0 THEN 'FOOD' ELSE 'FUEL' END,'CASH' FROM generate_series(1,60) n`;
  await sql`INSERT INTO accounting_couple_entries(couple_id,created_by,submission_id,kind,description,amount,partner_share,partner_percent,expense_id,entry_date) SELECT ${pair.id},user_id,gen_random_uuid(),'SPLIT',description,amount,amount/2,50,id,expense_date FROM accounting_expenses WHERE user_id IN (${a.id},${b.id}) AND amount::int%2=0`;
  const baseline=await state(a);
  assert.equal(baseline.counts.expense_count,60);
  const shared=await state(a,'split=shared&sort=amount&direction=asc');
  const second=await state(a,'split=shared&sort=amount&direction=asc&page=2');
  assert.equal(shared.counts.expense_count,30);assert.equal(shared.expenses.length,25);assert.equal(second.expenses.length,5);
  const all=[...shared.expenses,...second.expenses];
  assert.deepEqual(all.map(e=>Number(e.amount)),Array.from({length:30},(_,i)=>(i+1)*2));
  assert.ok(all.every(e=>e.split_id));assert.equal(new Set(all.map(e=>e.id)).size,30);
  const high=await state(b,'split=shared&sort=amount&direction=desc');assert.equal(high.expenses[0].amount,'60.00');assert.deepEqual(high.totals,(await state(b)).totals,'Filters never change the total debt');
  const personal=await state(a,'split=personal&sort=amount&direction=asc');assert.equal(personal.counts.expense_count,30);assert.ok(personal.expenses.every(e=>!e.split_id));
  assert.equal((await state(a,'sort=split&direction=desc')).expenses.filter(e=>e.split_id).length,25);
  assert.equal((await state(a,'sort=split&direction=asc')).expenses.filter(e=>!e.split_id).length,25);
  for(const field of ['date','description','owner','category']) {
    const low=await state(a,`sort=${field}&direction=asc`),high=await state(a,`sort=${field}&direction=desc`);
    const key={date:'expense_date',description:'description',owner:'owner_name',category:'category_name'}[field];
    const rows=await sql`SELECT e.expense_date::text AS expense_date,e.description,u.name AS owner_name,c.name AS category_name FROM accounting_expenses e JOIN accounting_users u ON u.id=e.user_id JOIN accounting_expense_categories c ON c.id=e.category WHERE e.user_id IN (${a.id},${b.id})`;
    const values=rows.map(e=>e[key]).sort();assert.equal(low.expenses[0][key],values[0]);assert.equal(high.expenses[0][key],values.at(-1));
  }
  assert.equal((await state(a,'sort=amount%3BDROP%20TABLE&split=bad&direction=bad')).revision,baseline.revision,'Invalid options safely use defaults');
  const revision=await state(a,'split=shared&sort=amount&direction=asc&revisionOnly=1');assert.equal(revision.revision,shared.revision);
  assert.ok(!(await state(outsider,'split=shared&sort=amount&direction=asc')).expenses,'Admin outsider cannot see the couple');
  const html=await(await fetch(origin+'/couple?split=shared&sort=amount&direction=asc&entryPage=2',{headers:{Cookie:a.cookie}})).text();
  assert.ok(html.includes('aria-sort="ascending"'));assert.ok(html.includes('split=shared'));assert.ok(html.includes('page=2'));assert.ok(html.includes('รายการแบ่งจ่าย'));
  await sql`UPDATE accounting_couples SET status='ENDED' WHERE id=${pair.id}`;
  assert.ok(!(await state(a,'split=shared')).expenses,'Unlink revokes sorted/filtered access');
  console.log('PASS: all-column sorting, global split filters before pagination, counts, stable ties, unchanged debt, matching live revisions, safe defaults and member-only access.');
} finally {
  for(const user of users) await sql`DELETE FROM accounting_users WHERE id=${user.id}`;
  console.log('Couple sorting fixtures removed.');
}
