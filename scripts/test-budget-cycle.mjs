import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import nextEnv from '@next/env';
import {neon} from '@neondatabase/serverless';

nextEnv.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL), origin=process.env.TEST_ORIGIN||'http://localhost:3000', actors=[];
async function actor(role='USER') {
  const [u]=await sql`INSERT INTO accounting_users(name,email,password_hash,status,role) VALUES('Budget cycle QA',${`cycle-${randomBytes(10).toString('hex')}@example.invalid`},'unused','APPROVED',${role}) RETURNING id`;
  actors.push(u);
  const token=randomBytes(32).toString('hex');
  await sql`INSERT INTO accounting_sessions(user_id,token_hash,expires_at) VALUES(${u.id},${createHash('sha256').update(token).digest('hex')},now()+interval '1 hour')`;
  return {...u,cookie:`accounting_session=${token}`};
}
async function report(user,date,extra='') {
  const response=await fetch(origin+'/api/finance?date='+date+extra,{headers:{Cookie:user.cookie}});
  assert.equal(response.status,200);return response.json();
}
async function send(user,data) {
  const response=await fetch(origin+'/api/finance',{method:'POST',headers:{Cookie:user.cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal(response.status,200,await response.text());
}
try {
  const a=await actor(), b=await actor(), admin=await actor('ADMIN');
  const [salary]=await sql`INSERT INTO accounting_incomes(user_id,submission_id,description,amount,income_date,budget_month) VALUES(${a.id},gen_random_uuid(),'December salary',30000,'2026-11-29','2026-12-01') RETURNING id`;
  const entries=[['2026-11-28',10],['2026-11-29',20],['2026-11-30',30],['2026-12-01',40],['2026-12-28',50],['2026-12-29',60],['2026-12-31',70],['2027-01-01',80]];
  for(const [date,amount] of entries) await sql`INSERT INTO accounting_expenses(user_id,submission_id,description,amount,expense_date,category,payment_method) VALUES(${a.id},gen_random_uuid(),${'Cycle '+date},${amount},${date},'FOOD','CASH')`;
  await sql`INSERT INTO accounting_expenses(user_id,submission_id,description,amount,expense_date,category,payment_method) VALUES(${b.id},gen_random_uuid(),'Other owner',900,'2026-11-29','FOOD','CASH')`;
  assert.equal((await report(a,'2026-12-01')).expense,'270.00','Before the next payday is recorded, December includes spending through month end');
  const [next]=await sql`INSERT INTO accounting_incomes(user_id,submission_id,description,amount,income_date,budget_month) VALUES(${a.id},gen_random_uuid(),'January salary',30000,'2026-12-29','2027-01-01') RETURNING id`;
  await sql`INSERT INTO accounting_incomes(user_id,submission_id,description,amount,income_date,budget_month) VALUES(${a.id},gen_random_uuid(),'Additional December income',100,'2026-12-10','2026-12-01')`;
  await send(a,{action:'budget',month:'2026-12',amount:'120'});
  const nov=await report(a,'2026-11-01'), dec=await report(a,'2026-12-01'), jan=await report(a,'2027-01-01');
  assert.equal(nov.expense,'10.00');assert.equal(dec.expense,'140.00');assert.equal(jan.expense,'210.00');
  assert.equal(dec.net,'29960.00');assert.equal(dec.categories[0].amount,'140.00');assert.equal(dec.byUser[0].amount,'140.00');assert.equal(dec.byUser[0].count,4);
  assert.equal(dec.monthly.current,'140.00');assert.equal(dec.monthly.previous,'10.00');assert.equal(dec.budgets[0].spent,'140.00');
  assert.equal(dec.budgets[0].period_start,'2026-11-29');assert.equal(dec.budgets[0].period_end,'2026-12-28');
  assert.equal(dec.recent.filter(item=>item.kind==='EXPENSE').length,4);
  assert.ok(dec.recent.some(item=>item.kind==='EXPENSE'&&item.date==='2026-11-29'&&item.budget_month==='2026-12-01'));
  assert.equal((await report(a,'2026-11-01','&incomeBasis=received')).expense,'60.00');
  assert.equal((await report(a,'2026-12-01','&incomeBasis=received')).expense,'220.00');
  assert.equal((await report(a,'2026-11-29','&period=day')).expense,'20.00');
  assert.equal((await report(a,'2026-11-29','&period=custom&start=2026-11-29&end=2026-11-30')).expense,'50.00');
  assert.equal((await report(a,'2026-12-01','&period=year')).expense,'150.00');
  assert.equal((await report(a,'2026-12-01','&period=year&incomeBasis=received')).expense,'280.00');
  assert.equal((await report(b,'2026-11-01','&scope=all&userId='+a.id)).expense,'900.00','Another user uses their own payday only');
  assert.equal((await report(admin,'2026-12-01','&scope=all&userId='+a.id)).expense,'140.00');
  assert.equal((await report(admin,'2026-11-01','&scope=all&userId='+b.id)).expense,'900.00');
  const assignments=await sql`SELECT count(*)::int AS count,sum(amount)::text AS total FROM accounting_budget_expenses WHERE user_id=${a.id}`;
  assert.equal(assignments[0].count,8);assert.equal(assignments[0].total,'360.00','No expense is duplicated');
  await send(a,{action:'editIncome',id:salary.id,description:'December salary',amount:'30000',date:'2026-11-30',budgetMonth:'2026-12'});
  assert.equal((await report(a,'2026-12-01')).expense,'120.00','Editing payday recalculates the start');
  await send(a,{action:'deleteIncome',id:next.id});
  assert.equal((await report(a,'2026-12-01')).expense,'250.00','Removing the next payday restores month end');
  const actual=await sql`SELECT expense_date::text AS date,amount::text FROM accounting_expenses WHERE user_id=${a.id} ORDER BY expense_date`;
  assert.deepEqual(actual.map(item=>item.date),entries.map(([date])=>date));
  await send(a,{action:'budget',month:'2026-12',amount:'1000'});
  const form=new FormData();
  for(const [key,value] of Object.entries({submissionId:crypto.randomUUID(),description:'Early payday budget alert',amount:'700',expenseDate:'2026-11-30',category:'FOOD',paymentMethod:'CASH',notes:'',ocrText:'',reviewed:'on'})) form.set(key,value);
  const saved=await fetch(origin+'/api/expenses',{method:'POST',headers:{Cookie:a.cookie,Origin:origin},body:form});
  assert.equal(saved.status,201,await saved.text());
  const alerts=await sql`SELECT href,message FROM accounting_notifications WHERE user_id=${a.id} AND type='BUDGET_ALERT' AND event_key LIKE 'budget:2026-12-01:1000.00:%'`;
  assert.equal(alerts.length,1);assert.ok(alerts[0].href.includes('2026-12-01'));assert.ok(alerts[0].message.includes('950.00'));
  const page=await fetch(origin+'/dashboard?date=2026-12-01',{headers:{Cookie:a.cookie}});
  assert.equal(page.status,200);assert.ok((await page.text()).includes('Cycle 2026-11-30'));
  console.log('PASS: early payday expense cycles, inclusive start/exclusive next payday, no duplicate spending, monthly/yearly reports, actual-date views, categories, owner/admin scope, budgets, edits/deletes and unchanged payment dates.');
} finally {
  for(const user of actors) await sql`DELETE FROM accounting_users WHERE id=${user.id}`;
  console.log('Budget cycle fixtures removed.');
}
