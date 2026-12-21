import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import nextEnv from '@next/env';
import {neon} from '@neondatabase/serverless';
import sharp from 'sharp';
nextEnv.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL),origin=process.env.TEST_ORIGIN||'http://localhost:3000',actors=[];
const image=await sharp({create:{width:20,height:30,channels:3,background:'#ffffff'}}).png().toBuffer();
async function actor(role='USER',status='APPROVED') {
 const [row]=await sql`INSERT INTO accounting_users(name,email,password_hash,role,status) VALUES('Repayment QA',${`repay-${randomBytes(10).toString('hex')}@example.invalid`},'unused',${role},${status}) RETURNING id`;
 actors.push(row);const token=randomBytes(32).toString('hex');await sql`INSERT INTO accounting_sessions(user_id,token_hash,expires_at) VALUES(${row.id},${createHash('sha256').update(token).digest('hex')},now()+interval '1 hour')`;return {...row,cookie:`accounting_session=${token}`};
}
async function pair(a,b) {const [p]=await sql`INSERT INTO accounting_couples(requester_id,partner_id,status) VALUES(${a.id},${b.id},'ACTIVE') RETURNING id`;await sql`INSERT INTO accounting_couple_members(user_id,couple_id) VALUES(${a.id},${p.id}),(${b.id},${p.id})`;return p.id;}
async function api(user,path,body,method=body?'POST':'GET',requestOrigin=origin) {
 const form=body instanceof FormData;return fetch(origin+path,{method,headers:{Cookie:user?.cookie||'',Origin:requestOrigin,...(!form?{'Content-Type':'application/json'}:{})},...(body?{body:form?body:JSON.stringify(body)}:{})});
}
async function ok(response) {assert.equal(response.status,200,await response.clone().text());return response.json();}
async function source(owner,amount='100',percent=50) {const [e]=await sql`INSERT INTO accounting_expenses(user_id,submission_id,description,amount,expense_date,category,payment_method) VALUES(${owner.id},gen_random_uuid(),'Shared water',${amount}::numeric,'2026-11-30','FOOD','CASH') RETURNING id`;await ok(await api(owner,'/api/couple',{action:'split',expenseId:e.id,submissionId:crypto.randomUUID(),partnerPercent:percent}));const [s]=await sql`SELECT id FROM accounting_couple_entries WHERE expense_id=${e.id} AND created_by=${owner.id} ORDER BY created_at DESC LIMIT 1`;return {entryId:s.id,expenseId:e.id};}
async function state(user,entryId) {return ok(await api(user,'/api/repayments?entryId='+entryId));}
async function debt(user) {return (await ok(await api(user,'/api/couple'))).totals;}
async function finance(user,query='date=2026-11-30') {return ok(await api(user,'/api/finance?'+query));}
async function submit(user,entryId,amount='20',method='BANK_TRANSFER',extra={}) {
 const data={entryId,submissionId:crypto.randomUUID(),amount,paymentMethod:method,date:'2026-11-30',notes:method==='CASH'?'Cash handed over':'Bank refund',...extra};
 const form=new FormData();for(const [key,value]of Object.entries(data))if(!['noSlip','badImage'].includes(key))form.set(key,value);
 if(method==='BANK_TRANSFER'&&!data.noSlip)form.set('slip',new Blob([data.badImage?Buffer.from('not an image'):image],{type:'image/png'}),'proof.png');
 const response=await api(user,'/api/repayments',form);return {response,data};
}
const review=(user,id,action='approve',extra={})=>api(user,'/api/repayments',{action,id,verified:true,...extra});
try {
 const a=await actor(),b=await actor(),outsider=await actor(),admin=await actor('ADMIN'),pending=await actor('USER','PENDING');
 const pairId=await pair(a,b),s=await source(a);
 assert.equal((await api(null,'/api/repayments?entryId='+s.entryId)).status,401);assert.equal((await api(pending,'/api/repayments?entryId='+s.entryId)).status,403);
 for(const other of [outsider,admin])assert.equal((await api(other,'/api/repayments?entryId='+s.entryId)).status,404);
 assert.equal((await submit(a,s.entryId)).response.status,403);
 assert.equal((await submit(b,s.entryId,'20','BANK_TRANSFER',{noSlip:true})).response.status,400);
 assert.equal((await submit(b,s.entryId,'20','BANK_TRANSFER',{badImage:true})).response.status,400);
 assert.equal((await submit(b,s.entryId,'20','CASH',{notes:''})).response.status,400);
 assert.equal((await submit(b,s.entryId,'51')).response.status,409);
 assert.equal((await api(b,'/api/repayments',{action:'approve',id:s.entryId},'POST','https://evil.example')).status,403);
 const submissionId=crypto.randomUUID(),first=await submit(b,s.entryId,'20','BANK_TRANSFER',{submissionId}),r=await ok(first.response);
 const replay=await submit(b,s.entryId,'20','BANK_TRANSFER',{submissionId});assert.equal((await ok(replay.response)).id,r.id);
 assert.equal((await submit(b,s.entryId,'10','CASH')).response.status,409);
 let data=await state(b,s.entryId);assert.equal(data.pending,'20.00');assert.equal(data.paid,'0.00');assert.equal(data.remaining,'50.00');assert.equal((await debt(b)).youOwe,'50.00');
 assert.equal((await finance(a)).net,'-100.00');assert.equal((await finance(b)).net,'0.00','Unconfirmed proof does not move cash totals');
 for(const member of [a,b]){const proof=await api(member,`/api/repayments/${r.id}/slip`);assert.equal(proof.status,200);assert.match(proof.headers.get('content-type'),/image\/jpeg/);assert.match(proof.headers.get('cache-control'),/no-store/);}
 for(const other of [outsider,admin])assert.equal((await api(other,`/api/repayments/${r.id}/slip`)).status,404);
 assert.equal((await review(b,r.id)).status,403);assert.equal((await review(outsider,r.id)).status,404);assert.equal((await review(admin,r.id)).status,404);
 assert.equal((await review(a,r.id,'approve',{verified:false})).status,400);
 assert.equal((await api(a,'/api/couple',{action:'split',expenseId:s.expenseId,submissionId:crypto.randomUUID(),partnerPercent:100})).status,409);
 assert.equal((await api(a,'/api/couple',{action:'remove',id:s.entryId})).status,409);
 assert.equal((await api(a,'/api/expenses/'+s.expenseId,null,'DELETE')).status,409);
 assert.equal((await review(a,r.id,'reject',{note:''})).status,400);await ok(await review(a,r.id,'reject',{note:'Proof amount is unclear'}));
 assert.equal((await debt(b)).youOwe,'50.00');assert.equal((await state(b,s.entryId)).remaining,'50.00');
 const cancelled=await ok((await submit(b,s.entryId,'20','CASH')).response);await ok(await review(b,cancelled.id,'cancel'));assert.equal((await debt(b)).youOwe,'50.00');
 const concurrent=await Promise.all([submit(b,s.entryId,'20','CASH'),submit(b,s.entryId,'20','CASH')]);assert.deepEqual(concurrent.map(value=>value.response.status).sort(),[200,409]);
 const cash=await concurrent.find(value=>value.response.status===200).response.json();
 assert.equal((await api(a,`/api/repayments/${cash.id}/slip`)).status,404);
 const confirmed=await Promise.all([review(a,cash.id),review(a,cash.id)]);for(const response of confirmed)await ok(response);
 data=await state(b,s.entryId);assert.equal(data.paid,'20.00');assert.equal(data.remaining,'30.00');assert.equal((await debt(b)).youOwe,'30.00');
 const ledger=await sql`SELECT id FROM accounting_couple_entries WHERE repayment_id=${cash.id}`;assert.equal(ledger.length,1);
 let af=await finance(a);const bf=await finance(b);
 assert.equal(af.repayments.received,'20.00');assert.equal(af.repayments.paid,'0');assert.equal(af.net,'-80.00');
 assert.equal(bf.repayments.paid,'20.00');assert.equal(bf.net,'-20.00','Confirmed money leaves the payer');
 assert.equal(af.expense,'100.00');assert.equal(af.income,'0','Repayments do not create duplicate earned income');
 assert.equal(af.recent.filter(item=>item.kind==='REPAYMENT_IN').length,1);assert.equal(bf.recent.filter(item=>item.kind==='REPAYMENT_OUT').length,1);
 assert.ok(af.recent.find(item=>item.kind==='REPAYMENT_IN').href.includes(s.expenseId));
 assert.equal((await api(b,'/api/couple',{action:'remove',id:ledger[0].id})).status,409);assert.equal((await review(b,cash.id,'cancel')).status,409);
 assert.equal((await api(a,'/api/expenses/'+s.expenseId,null,'DELETE')).status,409);
 const final=await ok((await submit(b,s.entryId,'30')).response);await ok(await review(a,final.id));
 assert.equal((await state(b,s.entryId)).remaining,'0.00');assert.equal((await debt(b)).youOwe,'0.00');assert.equal((await submit(b,s.entryId,'1','CASH')).response.status,409);
 assert.equal((await finance(a)).net,'-50.00');assert.equal((await finance(b)).net,'-50.00','Full 50/50 refund leaves each person with a 50 expense');
 assert.equal((await finance(a)).repayments.received,'50.00','Rejected/cancelled and repeated approvals are not counted');
 assert.equal((await api(b,'/api/couple',{action:'entry',kind:'SETTLEMENT',submissionId:crypto.randomUUID(),description:'Bypass',amount:'1',date:'2026-11-30'})).status,400);
 const notices=await sql`SELECT type,count(*)::int AS count FROM accounting_notifications WHERE user_id=${a.id} AND event_key=${'repayment:'+r.id+':PENDING'} GROUP BY type`;assert.equal(notices[0].count,1);assert.equal(notices[0].type,'REPAYMENT_REQUEST');
 await ok(await api(a,'/api/couple',{action:'entry',kind:'LOAN',submissionId:crypto.randomUUID(),description:'Loan to partner',amount:'100',date:'2026-11-30'}));
 const [loan]=await sql`SELECT id FROM accounting_couple_entries WHERE couple_id=${pairId} AND kind='LOAN'`;
 const loanPay=await ok((await submit(b,loan.id,'40','CASH')).response);await ok(await review(a,loanPay.id));assert.equal((await state(b,loan.id)).remaining,'60.00');
 assert.equal((await finance(a)).net,'-10.00');assert.equal((await finance(b)).net,'-90.00');
 assert.ok((await finance(a)).recent.find(item=>item.id===loanPay.id).href.includes(loan.id));
 assert.equal((await finance(outsider,'date=2026-11-30&scope=all&userId='+a.id)).repayments.received,'0','Scope tampering cannot expose partner refunds');
 assert.equal((await finance(admin,'date=2026-11-30&scope=all&userId='+a.id)).repayments.received,'90.00');
 const combined=await finance(admin,'date=2026-11-30&period=day&scope=all');assert.equal(combined.repayments.received,combined.repayments.paid,'Both sides cancel in an all-user actual-date report');
 await sql`INSERT INTO accounting_incomes(user_id,submission_id,description,amount,income_date,budget_month) VALUES(${a.id},gen_random_uuid(),'December salary',30000,'2026-11-29','2026-12-01')`;
 af=await finance(a,'date=2026-12-01');assert.equal(af.repayments.received,'90.00');assert.equal(af.net,'29990.00','Early payday budget includes confirmed receipts from November');
 assert.equal((await finance(a,'date=2026-12-01&incomeBasis=received')).repayments.received,'0');
 assert.equal((await finance(a,'date=2026-11-30&period=day')).repayments.received,'90.00');
 const c=await actor(),d=await actor();await pair(c,d);const cs=await source(c),ds=await source(d);assert.equal((await debt(c)).net,'0.00');
 const cp=await ok((await submit(d,cs.entryId,'50','CASH')).response);assert.equal((await debt(c)).net,'0.00');await ok(await review(c,cp.id));assert.equal((await debt(c)).youOwe,'50.00');
 const dp=await ok((await submit(c,ds.entryId,'50','CASH')).response);await ok(await review(d,dp.id));assert.equal((await debt(c)).net,'0.00');
 const e=await actor(),f=await actor(),legacyPair=await pair(e,f),legacySource=await source(e);
 await sql`INSERT INTO accounting_couple_entries(couple_id,created_by,submission_id,kind,description,amount,entry_date) VALUES(${legacyPair},${f.id},gen_random_uuid(),'SETTLEMENT','Existing refund',50,'2026-11-29')`;
 const legacy=await state(f,legacySource.entryId);assert.equal(legacy.available,'0.00');assert.equal(legacy.legacy,'50.00');assert.equal((await submit(f,legacySource.entryId,'1','CASH')).response.status,409);
 const waiting=await ok((await submit(b,loan.id,'10','CASH')).response);await ok(await api(a,'/api/couple',{action:'end',id:pairId}));
 assert.equal((await sql`SELECT status FROM accounting_couple_repayments WHERE id=${waiting.id}`)[0].status,'CANCELLED');
 for(const member of [a,b]){assert.equal((await api(member,'/api/repayments?entryId='+s.entryId)).status,404);assert.equal((await api(member,`/api/repayments/${r.id}/slip`)).status,404);}
 assert.equal((await review(a,waiting.id)).status,404);
 assert.equal((await finance(a,'date=2026-12-01')).repayments.received,'90.00','Unlink does not erase received cash history');
 const g=await actor(),h=await actor();await pair(g,h);const gs=await source(g);
 const later=await ok((await submit(h,gs.entryId,'50','CASH',{date:'2026-12-01'})).response);
 assert.equal((await finance(g,'date=2026-12-01')).net,'0.00');await ok(await review(g,later.id));
 assert.equal((await finance(g)).net,'-100.00');assert.equal((await finance(g,'date=2026-12-01')).net,'50.00','A later refund belongs to its paid date, not the original expense date');
 assert.equal((await finance(h,'date=2026-12-01')).net,'-50.00');assert.equal((await finance(g,'date=2026-12-01&period=year')).net,'-50.00');
 const html=await(await api(g,'/dashboard?date=2026-12-01')).text();assert.ok(html.includes('รับเงินคืน (ยืนยันแล้ว)'));assert.ok(html.includes('รับเงินคืนจากบัญชีคู่'));
 const payer=await actor(),receiver=await actor();
 const groupId=await pair(payer,receiver);
 const one=await source(receiver,'100.10'),two=await source(receiver,'200'),three=await source(receiver,'60');
 const installment=await ok((await submit(payer,one.entryId,'10','CASH')).response);
 await ok(await review(receiver,installment.id));
 const items=[{entryId:one.entryId,amount:'40.05',remaining:'40.05'},{entryId:two.entryId,amount:'100.00',remaining:'100.00'}];
 const batch=async (method='CASH',extra={})=>(await submit(payer,one.entryId,'140.05',method,{items:JSON.stringify(items),...extra})).response;
 const summary=async user=>ok(await api(user,'/api/couple?page=2&split=shared'));
 assert.equal((await summary(payer)).outstanding.length,3);
 assert.equal((await summary(receiver)).outstanding.length,0);
 assert.equal((await batch('BANK_TRANSFER',{noSlip:true})).status,400);
 assert.equal((await batch('CASH',{notes:''})).status,400);
 for(const override of [{remaining:'50.05'},{entryId:cs.entryId}]) {
   assert.equal((await batch('CASH',{items:JSON.stringify([{...items[0],...override},items[1]])})).status,409);
   assert.equal((await state(payer,two.entryId)).pending,'0.00');
 }
 const pendingGroup=async user=>(await summary(user)).pendingBatches[0];
 for(const action of ['reject','cancel']) {
   const {batchId}=await ok(await batch()), group=await pendingGroup(receiver);
   assert.equal(group.items.length,2);
   await ok(await review(action==='reject'?receiver:payer,group.id,action,{batchId,note:'Retry payment'}));
   assert.equal(await pendingGroup(payer),undefined);
   assert.equal((await debt(payer)).youOwe,'170.05');
 }
 const key=crypto.randomUUID();
 const responses=await Promise.all([batch('BANK_TRANSFER',{submissionId:key}),batch('BANK_TRANSFER',{submissionId:key})]);
 const {batchId}=await ok(responses[0]);
 assert.equal((await ok(responses[1])).batchId,batchId);
 const request=await pendingGroup(receiver);
 assert.equal(request.amount,'140.05');
 assert.equal(request.batch_id,batchId);
 assert.equal((await pendingGroup(payer)).is_payer,true);
 assert.equal((await debt(payer)).youOwe,'170.05');
 assert.equal((await submit(payer,one.entryId,'1','CASH')).response.status,409);
 assert.equal((await batch()).status,409);
 assert.equal((await review(receiver,request.id)).status,409);
 assert.equal((await review(payer,request.id,'approve',{batchId})).status,403);
 for(const item of items) {
   const proof=(await state(receiver,item.entryId)).requests[0];
   assert.equal(proof.batch_id,batchId);
   assert.equal(proof.has_slip,true);
   assert.equal((await api(receiver,`/api/repayments/${proof.id}/slip`)).status,200);
   assert.equal((await api(admin,`/api/repayments/${proof.id}/slip`)).status,404);
 }
 const approvals=await Promise.all([1,2].map(()=>review(receiver,request.id,'approve',{batchId})));
 for(const approval of approvals) await ok(approval);
 assert.equal((await debt(payer)).youOwe,'30.00');
 assert.equal((await summary(payer)).outstanding[0].id,three.entryId);
 assert.equal((await finance(receiver)).repayments.received,'150.05');
 assert.equal((await finance(payer)).repayments.paid,'150.05');
 assert.equal((await sql`SELECT id FROM accounting_notifications WHERE couple_id=${groupId} AND event_key LIKE ${'repayment-batch:'+batchId+':%'}`).length,2);
 console.log('PASS: shared proof, partial balances, payee permissions, atomic rejection, cancellation, retries and settlement.');
 console.log('PASS: repayment proofs and permissions, verified cash-in/cash-out dashboard totals, pending/rejected/cancelled exclusions, partial/concurrent approvals without duplication, owner/admin scope, payday cycles, cross-month cash dates, immutable history and unlink retention.');
} finally {for(const user of actors)await sql`DELETE FROM accounting_users WHERE id=${user.id}`;console.log('Repayment fixtures removed.');}
