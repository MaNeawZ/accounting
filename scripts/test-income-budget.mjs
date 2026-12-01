import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import nextEnv from '@next/env';
import {neon} from '@neondatabase/serverless';
nextEnv.loadEnvConfig(process.cwd());const sql=neon(process.env.DATABASE_URL),origin=process.env.TEST_ORIGIN||'http://localhost:3000',users=[];
async function actor(){const [u]=await sql`INSERT INTO accounting_users(name,email,password_hash,status,role) VALUES('Salary QA',${`salary-${randomBytes(10).toString('hex')}@example.invalid`},'unused','APPROVED','USER') RETURNING id`;users.push(u);const token=randomBytes(32).toString('hex');await sql`INSERT INTO accounting_sessions(user_id,token_hash,expires_at) VALUES(${u.id},${createHash('sha256').update(token).digest('hex')},now()+interval '1 hour')`;return {...u,cookie:`accounting_session=${token}`};}
async function get(user,path){const r=await fetch(origin+path,{headers:{Cookie:user.cookie}});assert.equal(r.status,200);return r.json();}
async function send(user,data){return fetch(origin+'/api/finance',{method:'POST',headers:{Cookie:user.cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});}
const report=(user,date,extra='')=>get(user,'/api/finance?date='+date+extra);
try {
 const a=await actor(),b=await actor(),uid=crypto.randomUUID();
 const salary={action:'income',submissionId:uid,description:'Salary for December',amount:'30000',date:'2026-11-29',budgetMonth:'2026-12'};
 assert.equal((await send(a,salary)).status,200);assert.equal((await send(a,salary)).status,200);
 await sql`INSERT INTO accounting_expenses(user_id,submission_id,description,amount,expense_date,category,payment_method) VALUES(${a.id},gen_random_uuid(),'December food',200,'2026-12-01','FOOD','CASH')`;
 const nov=await report(a,'2026-11-15'),dec=await report(a,'2026-12-01');assert.equal(nov.income,'0');assert.equal(dec.income,'30000.00');assert.equal(dec.net,'29800.00');assert.equal(dec.incomeBasis,'budget');
 const recent=dec.recent.find(item=>item.kind==='INCOME');assert.equal(recent.date,'2026-11-29');assert.equal(recent.budget_month,'2026-12-01');
 assert.equal((await report(a,'2026-11-15','&incomeBasis=received')).income,'30000.00');assert.equal((await report(a,'2026-12-01','&incomeBasis=received')).income,'0');
 assert.equal((await report(a,'2026-11-29','&period=day&incomeBasis=budget')).income,'30000.00');assert.equal((await report(a,'2026-12-01','&period=day')).income,'0');
 const [row]=await sql`SELECT id FROM accounting_incomes WHERE user_id=${a.id} AND submission_id=${uid}`;
 const edit={action:'editIncome',id:row.id,description:salary.description,amount:salary.amount,date:salary.date,budgetMonth:'2027-01'};
 assert.equal((await send(b,edit)).status,404);assert.equal((await send(a,{...edit,budgetMonth:'2026-13'})).status,400);assert.equal((await send(a,edit)).status,200);
 assert.equal((await report(a,'2026-12-01')).income,'0');assert.equal((await report(a,'2027-01-01')).income,'30000.00');
 let record=(await sql`SELECT income_date::text AS date,budget_month::text AS budget FROM accounting_incomes WHERE id=${row.id}`)[0];assert.equal(record.date,'2026-11-29');assert.equal(record.budget,'2027-01-01');
 assert.equal((await send(a,{action:'income',submissionId:crypto.randomUUID(),description:'Year end salary',amount:'40000',date:'2026-12-29',budgetMonth:'2027-01'})).status,200);
 assert.equal((await report(a,'2027-01-01','&period=year')).income,'70000.00');assert.equal((await report(a,'2026-12-01','&period=year')).income,'0');assert.equal((await report(a,'2026-12-01','&period=year&incomeBasis=received')).income,'70000.00');
 await send(a,{...edit,budgetMonth:'2026-12'});
 const list=await(await fetch(origin+'/incomes?month=2026-12',{headers:{Cookie:a.cookie}})).text();assert.ok(list.includes(salary.description));
 const received=await(await fetch(origin+'/incomes?month=2026-11&basis=received',{headers:{Cookie:a.cookie}})).text();assert.ok(received.includes(salary.description));
 const [legacy]=await sql`INSERT INTO accounting_incomes(user_id,submission_id,description,amount,income_date) VALUES(${a.id},gen_random_uuid(),'Legacy income',1000,'2026-11-01') RETURNING id`;
 assert.equal((await report(a,'2026-11-15')).income,'1000.00');await send(a,{action:'editIncome',id:legacy.id,description:'Legacy corrected',amount:'1000',date:'2026-12-01'});
 assert.equal((await report(a,'2026-11-15')).income,'0');
 assert.equal((await report(b,'2026-12-01','&scope=all&userId='+a.id)).income,'0');
 assert.equal((await sql`SELECT id FROM accounting_incomes WHERE user_id=${a.id} AND submission_id=${uid}`).length,1);
  await send(a,{action:'income',submissionId:crypto.randomUUID(),description:'Late December allocation',amount:'10',date:'2027-01-05',budgetMonth:'2026-12'});
  assert.equal((await report(a,'2026-12-01')).recent[0].date,'2027-01-05','Recent items keep their actual receipt chronology');
 console.log('PASS: actual receipt vs budget month, no duplicate salary, monthly/yearly boundary allocation, daily actual receipts, editable budget month without changing receipt date, legacy fallback and owner-only access.');
} finally {for(const user of users)await sql`DELETE FROM accounting_users WHERE id=${user.id}`;console.log('Salary budget fixtures removed.');}
