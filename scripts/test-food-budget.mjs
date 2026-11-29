import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import nextEnv from '@next/env';
import {neon} from '@neondatabase/serverless';
nextEnv.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL), origin=process.env.TEST_ORIGIN||'http://localhost:3000';
const actors=[];
async function actor(status='APPROVED',role='USER') {
  const [row]=await sql`INSERT INTO accounting_users(name,email,password_hash,status,role) VALUES('Food QA',${`food-${randomBytes(10).toString('hex')}@example.invalid`},'unused',${status},${role}) RETURNING id`;
  const token=randomBytes(32).toString('hex');actors.push(row);
  await sql`INSERT INTO accounting_sessions(token_hash,user_id,expires_at) VALUES(${createHash('sha256').update(token).digest('hex')},${row.id},now()+interval '1 hour')`;
  return {...row,cookie:`accounting_session=${token}`};
}
async function request(actor,path,body,method=body?'POST':'GET',requestOrigin=origin) {
  return fetch(origin+path,{method,headers:{Cookie:actor?.cookie||'',Origin:requestOrigin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
}
const save=(user,amount='200',month='2026-11',extra={})=>request(user,'/api/finance',{action:'foodBudget',month,amount,...extra});
const report=async(user,query='')=>(await(await request(user,'/api/finance?date=2026-11-15'+query)).json()).foodBudget;
async function expense(user,date,amount,category='FOOD') {
  const [row]=await sql`INSERT INTO accounting_expenses(user_id,submission_id,description,amount,expense_date,category,payment_method) VALUES(${user.id},gen_random_uuid(),${`Meal ${amount}`},${amount}::numeric,${date}::date,${category},'CASH') RETURNING id`;return row.id;
}
try {
  const a=await actor(),b=await actor(),pending=await actor('PENDING'),admin=await actor('APPROVED','ADMIN');
  assert.equal((await save(null)).status,401);assert.equal((await save(pending)).status,403);
  assert.equal((await save(a)).status,200);
  assert.equal((await request(a,'/api/finance',{action:'foodBudget',month:'2026-11',amount:'200'},'POST','https://invalid.example')).status,403);
  assert.equal((await save(a,'-1')).status,400);assert.equal((await save(a,'200','2026-13')).status,400);
  await expense(a,'2026-11-01','80');await expense(a,'2026-11-01','120');
  const extra=await expense(a,'2026-11-01','0.01');
  await expense(a,'2026-11-02','250');await expense(a,'2026-11-02','999','FUEL');
  await expense(a,'2026-11-03','50');await expense(a,'2026-10-31','500');await expense(a,'2026-12-01','500');
  await expense(b,'2026-11-01','9999');await save(b,'20');
  let data=await report(a,'&scope=all&userId='+b.id);
  assert.equal(data.amount,'200.00');assert.equal(data.spent,'500.01');assert.equal(data.overDays,2);assert.equal(data.excess,'50.01');
  assert.equal(data.days.find(d=>d.date==='2026-11-01').status.excess,'0.01');
  assert.equal(data.days.find(d=>d.date==='2026-11-03').status.remaining,'150.00');
  assert.equal((await report(admin,'&scope=all')).amount,null);
  await save(b,'30','2026-11',{userId:a.id});assert.equal((await report(a)).amount,'200.00');
  let calendar=await(await request(a,'/api/calendar?month=2026-11&date=2026-11-02&foodOnly=1')).json();
  assert.equal(calendar.total,1);assert.equal(calendar.days.find(d=>d.date==='2026-11-02').total,'250.00');
  assert.equal(calendar.foodBudget.overDays,2);
  assert.equal((await request(b,`/api/expenses/${extra}`,null,'DELETE')).status,404);
  assert.equal((await request(a,`/api/expenses/${extra}`,null,'DELETE')).status,204);
  assert.equal((await report(a)).overDays,1);
  await save(a,'300');data=await report(a);assert.equal(data.overDays,0);assert.equal(data.amount,'300.00');
  const december=await(await request(a,'/api/finance?date=2026-12-15')).json();assert.equal(december.foodBudget.amount,null);
  assert.equal(december.foodBudget.spent,'500.00');
  console.log('PASS: food budget ownership, admin isolation, auth/CSRF, month/category boundaries, exact cents, no rollover, calendar food filter, expense deletion and budget edits.');
} finally { for(const user of actors)await sql`DELETE FROM accounting_users WHERE id=${user.id}`;console.log('Food budget fixtures removed.'); }
