import assert from 'node:assert/strict';
import { randomBytes,createHash } from 'node:crypto';
import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';
nextEnv.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL), origin=process.env.TEST_ORIGIN||'http://localhost:3000', tag=randomBytes(8).toString('hex'), actors=[];
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const month=today.slice(0,7), day=month+'-01', day2=month+'-02';
async function actor(role='USER',status='APPROVED') {
  const email=`notice-${tag}-${actors.length}@example.invalid`;
  const [row]=await sql`INSERT INTO accounting_users(name,email,password_hash,role,status) VALUES(${'Notice '+actors.length},${email},'unused',${role},${status}) RETURNING id`;
  const token=randomBytes(32).toString('hex'), result={id:row.id,email,cookie:`accounting_session=${token}`}; actors.push(result);
  await sql`INSERT INTO accounting_sessions(token_hash,user_id,expires_at) VALUES(${createHash('sha256').update(token).digest('hex')},${result.id},now()+interval '1 hour')`; return result;
}
async function post(user,path,data,requestOrigin=origin) { const response=await fetch(origin+path,{method:'POST',headers:{Cookie:user?.cookie||'',Origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify(data)}); return {status:response.status,data:await response.json()}; }
async function get(user,path) { const response=await fetch(origin+path,{headers:{Cookie:user?.cookie||''}}); return {status:response.status,data:await response.json()}; }
async function notices(user,query='') { const r=await get(user,'/api/notifications?'+query); assert.equal(r.status,200); return r.data; }
const settings=(user,partnerExpense,budgetAlert)=>post(user,'/api/notifications',{action:'settings',partnerExpense,budgetAlert});
async function expense(user,amount,date=day,id=crypto.randomUUID()) {
  const body=new FormData(); for(const[k,v]of Object.entries({submissionId:id,paymentMethod:'CASH',description:`Notice expense ${tag}`,amount,expenseDate:date,category:'FOOD',notes:'',ocrText:'',reviewed:'on'}))body.set(k,v);
  const r=await fetch(origin+'/api/expenses',{method:'POST',headers:{Cookie:user.cookie,Origin:origin},body}); assert.equal(r.status,201,await r.clone().text()); return {id:(await r.json()).id,submissionId:id};
}
const budget=(user,amount)=>post(user,'/api/finance',{action:'budget',month,amount});
async function calendar(user,query='') { const r=await get(user,`/api/calendar?month=${month}&date=${day2}&${query}`); assert.equal(r.status,200); return r.data; }
try {
  const a=await actor(),b=await actor(),outsider=await actor(),admin=await actor('ADMIN'),pending=await actor('USER','PENDING');
  assert.equal((await get(null,'/api/notifications')).status,401); assert.equal((await get(pending,'/api/notifications')).status,403);
  assert.equal((await post(a,'/api/notifications',{action:'readAll'},'https://evil.example')).status,403);
  assert.equal((await settings(a,true,'false')).status,400);
  assert.equal((await notices(b)).settings.partner_expense,true);
  const historical=await expense(a,'10.00');
  assert.equal((await post(a,'/api/couple',{action:'invite',email:b.email})).status,200);
  const invitation=(await get(b,'/api/couple')).data.invitations[0].id;
  assert.equal((await post(b,'/api/couple',{action:'respond',id:invitation,accept:true})).status,200);
  await expense(a,'10.00',day,historical.submissionId);
  assert.equal((await notices(b)).total,0,'Retry of an expense from before linking never sends a new partner alert');
  assert.equal((await settings(b,false,true)).status,200);
  await expense(a,'1.00'); assert.equal((await notices(b)).total,0);
  assert.equal((await settings(b,true,false)).status,200);
  assert.equal((await budget(a,'100.00')).status,200);
  const crossing=await expense(a,'69.00');
  assert.equal((await notices(a)).total,1); assert.equal((await notices(b)).total,1);
  await expense(a,'69.00',day,crossing.submissionId);
  assert.equal((await notices(a)).total,1); assert.equal((await notices(b)).total,1,'Retries do not duplicate alerts');
  await expense(a,'20.00'); await expense(a,'1.00');
  assert.equal((await notices(a)).total,2,'Near and full threshold each notify once');
  await settings(a,true,false); await expense(a,'10.00'); assert.equal((await notices(a)).total,2);
  await settings(a,true,true); assert.equal((await notices(a)).total,2,'Enabling does not replay history');
  await settings(b,false,false); await expense(a,'1.00'); assert.equal((await notices(b)).total,4);
  await budget(a,'1000.00'); await expense(a,'700.00'); assert.equal((await notices(a)).total,3);
  await budget(a,'800.00'); assert.equal((await notices(a)).total,4,'Setting a budget below spending triggers warning');
  const firstB=(await notices(b)).items[0];
  assert.equal((await post(a,'/api/notifications',{action:'read',id:firstB.id})).status,404);
  assert.equal((await post(admin,'/api/notifications',{action:'read',id:firstB.id})).status,404);
  await post(b,'/api/notifications',{action:'read',id:firstB.id}); assert.equal((await notices(b)).unread,3);
  assert.equal((await notices(outsider,'userId='+b.id)).total,0); assert.equal((await notices(admin,'userId='+b.id)).total,0);
  await settings(b,true,false);
  for(let i=0;i<26;i++)await expense(a,'0.01',day2);
  assert.equal((await notices(b)).items.length,25); assert.equal((await notices(b,'page=2')).items.length,5);
  const firstPage=await calendar(a),secondPage=await calendar(a,'page=2');
  assert.equal(firstPage.total,26); assert.equal(firstPage.items.length,25); assert.equal(secondPage.items.length,1); assert.equal(firstPage.days.find(d=>d.date===day2).total,'0.26');
  assert.equal((await calendar(outsider,'scope=all')).scope,'mine'); assert.equal((await calendar(outsider,'scope=all')).total,0);
  assert.equal((await calendar(b)).total,0); assert.equal((await calendar(b,'scope=couple')).total,26);
  assert.ok((await calendar(admin,'scope=all')).total>=26);
  await post(b,'/api/notifications',{action:'readAll'}); assert.equal((await notices(b,'filter=unread')).total,0); assert.equal((await notices(b,'summary=1')).unread,0);
  const summary=await notices(b,'summary=1'); assert.deepEqual(summary.items,[]);
  const page=await fetch(origin+'/notifications',{headers:{Cookie:b.cookie}}); assert.ok((await page.text()).includes('ศูนย์แจ้งเตือน'));
  const calendarPage=await fetch(origin+`/calendar?month=${month}&date=${day2}`,{headers:{Cookie:a.cookie}}); assert.ok((await calendarPage.text()).includes('ปฏิทินรายจ่าย'));
  const removedId=firstPage.items[0].id;
  assert.equal((await fetch(origin+`/api/expenses/${removedId}`,{method:'DELETE',headers:{Cookie:a.cookie,Origin:origin}})).status,204);
  assert.equal((await notices(b)).total,29,'Deleting an expense removes its partner notification');
  assert.equal((await calendar(a)).total,25);
  const c=await actor(),d=await actor();
  await post(c,'/api/couple',{action:'invite',email:d.email});
  const concurrentInvite=(await get(d,'/api/couple')).data.invitations[0].id;
  await post(d,'/api/couple',{action:'respond',id:concurrentInvite,accept:true});
  await Promise.all([expense(c,'2.00'),expense(d,'3.00')]);
  assert.equal((await notices(c)).total,1); assert.equal((await notices(d)).total,1,'Both partners can save concurrently without losing events');
  const linked=(await get(b,'/api/couple')).data.pair;
  await post(b,'/api/couple',{action:'end',id:linked.id});
  assert.equal((await notices(b)).total,0,'Unlink hides former partner notification contents');
  assert.equal((await calendar(b,'scope=couple')).total,0,'Unlink revokes calendar sharing');
  assert.equal((await notices(a)).total,4,'Own budget alerts remain visible');
  console.log('PASS: notification settings, atomic expense alerts, no duplicate/replayed events, 80/100 budget thresholds, private inbox, reads/pagination, calendar totals/all-day pagination, couple sharing and unlink revocation.');
} finally {
  for(const user of actors){await sql`DELETE FROM accounting_users WHERE id=${user.id}`;await sql`DELETE FROM accounting_rate_limits WHERE key=${'couple-invite:'+user.id}`;}
  console.log('Temporary notification/calendar fixtures removed.');
}
