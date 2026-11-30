import assert from 'node:assert/strict';
import {createECDH,createHash,randomBytes} from 'node:crypto';
import nextEnv from '@next/env';
import {neon} from '@neondatabase/serverless';
import * as webpush from 'web-push';
import {deliverPush,recentPushIds} from '../src/lib/push.ts';
nextEnv.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL),origin=process.env.TEST_ORIGIN||'http://localhost:3000',actors=[];
async function actor(status='APPROVED',role='USER') {
  const [user]=await sql`INSERT INTO accounting_users(name,email,password_hash,status,role) VALUES('Push QA',${`push-${randomBytes(10).toString('hex')}@example.invalid`},'unused',${status},${role}) RETURNING id`;
  actors.push(user);const token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
  await sql`INSERT INTO accounting_sessions(user_id,token_hash,expires_at) VALUES(${user.id},${hash},now()+interval '1 hour')`;
  return {...user,hash,cookie:`accounting_session=${token}`};
}
async function api(user,path='/api/push',body) {return fetch(origin+path,{method:body?'POST':'GET',headers:{Cookie:user?.cookie||'',Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});}
function subscription() {const ec=createECDH('prime256v1');return {endpoint:'https://fcm.googleapis.com/fcm/send/qa-'+randomBytes(16).toString('hex'),keys:{p256dh:ec.generateKeys().toString('base64url'),auth:randomBytes(16).toString('base64url')}};}
async function notice(user,extra={}) {const [n]=await sql`INSERT INTO accounting_notifications(user_id,type,event_key,title,message,href,couple_id) VALUES(${user.id},${extra.type||'BUDGET_ALERT'},${'push-qa-'+randomBytes(10).toString('hex')},'PRIVATE TITLE','PRIVATE AMOUNT 9999','/notifications',${extra.coupleId||null}::uuid) RETURNING id`;return n.id;}
try {
  const a=await actor(),b=await actor(),pending=await actor('PENDING'),admin=await actor('APPROVED','ADMIN');
  assert.equal((await api(null)).status,401);assert.equal((await api(pending)).status,403);
  const config=await(await api(a)).json();assert.deepEqual(Object.keys(config).sort(),['enabled','publicKey']);assert.equal(config.enabled,false);assert.equal(typeof config.publicKey,'string');
  const sub=subscription(),other=subscription();
  assert.equal((await api(a,'/api/push',{action:'subscribe',subscription:{...sub,endpoint:'https://127.0.0.1/'}})).status,400);
  assert.equal((await api(a,'/api/push',{action:'subscribe',subscription:{...sub,keys:{...sub.keys,p256dh:'A'.repeat(87)}}})).status,400);
  assert.equal((await fetch(origin+'/api/push',{method:'POST',headers:{Cookie:a.cookie,Origin:'https://evil.example','Content-Type':'application/json'},body:JSON.stringify({action:'subscribe',subscription:sub})})).status,403);
  assert.equal((await api(a,'/api/push',{action:'subscribe',subscription:sub,userId:b.id})).status,200);
  assert.equal((await api(b,'/api/push',{action:'subscribe',subscription:{...sub,keys:other.keys}})).status,409);
  assert.equal((await api(b,'/api/push',{action:'unsubscribe',endpoint:sub.endpoint})).status,200);
  assert.equal((await(await api(a)).json()).enabled,true);
  const calls=[];
  const transport=async(subscription,payload,options)=>{calls.push({subscription,payload:JSON.parse(payload),options});return {statusCode:201,body:'',headers:{}};};
  const first=await notice(a),foreign=await notice(b);
  await Promise.all([deliverPush([first],transport),deliverPush([first],transport)]);
  assert.equal(calls.length,1);assert.deepEqual(calls[0].payload,{id:first,userId:a.id});assert.equal(calls[0].subscription.endpoint,sub.endpoint);assert.equal(calls[0].options.TTL,3600);
  await deliverPush([first],transport);assert.equal(calls.length,1);
  assert.equal((await api(b,`/api/push/message?id=${first}&userId=${b.id}`)).status,404);
  assert.equal((await api(admin,`/api/push/message?id=${first}&userId=${admin.id}`)).status,404);
  assert.equal((await api(a,`/api/push/message?id=${first}&userId=${a.id}`)).status,200);
  assert.equal((await api(a,`/api/push/message?id=${foreign}&userId=${a.id}`)).status,404);
  const details=webpush.generateRequestDetails(sub,JSON.stringify({id:first,userId:a.id}),calls[0].options);
  assert.equal(details.headers['Content-Encoding'],'aes128gcm');assert.ok(Buffer.isBuffer(details.body));assert.ok(!details.body.toString().includes(first));
  await api(a,'/api/notifications',{action:'settings',partnerExpense:true,budgetAlert:false});
  const muted=await notice(a);await deliverPush([muted],transport);assert.equal(calls.length,1);assert.equal((await api(a,`/api/push/message?id=${muted}&userId=${a.id}`)).status,404);
  await api(a,'/api/notifications',{action:'settings',partnerExpense:true,budgetAlert:true});
  await deliverPush([muted],transport);assert.equal(calls.length,1,'Re-enabling must not push old notifications');
  assert.ok(!(await recentPushIds(a.id)).includes(muted));
  const retry=await notice(a);let failures=0;
  await deliverPush([retry],async()=>{failures++;throw {statusCode:503};});
  await deliverPush([retry],transport);assert.equal(failures,1);assert.equal(calls.length,1);
  await sql`UPDATE accounting_push_deliveries SET last_attempt=now()-interval '31 seconds' WHERE notification_id=${retry}`;
  await deliverPush([retry],transport);assert.equal(calls.length,2);
  const [pair]=await sql`INSERT INTO accounting_couples(requester_id,partner_id,status) VALUES(${a.id},${b.id},'ACTIVE') RETURNING id`;
  await sql`INSERT INTO accounting_couple_members(user_id,couple_id) VALUES(${a.id},${pair.id}),(${b.id},${pair.id})`;
  const linked=await notice(a,{type:'PARTNER_EXPENSE',coupleId:pair.id});
  assert.equal((await api(a,`/api/push/message?id=${linked}&userId=${a.id}`)).status,200);
  await sql`UPDATE accounting_couples SET status='ENDED' WHERE id=${pair.id}`;
  await deliverPush([linked],transport);assert.equal(calls.length,2);assert.equal((await api(a,`/api/push/message?id=${linked}&userId=${a.id}`)).status,404);
  const repaymentCalls=[];
  const repaymentTransport=async(_subscription,payload)=>{repaymentCalls.push(JSON.parse(payload));return {statusCode:201,body:'',headers:{}};};
  const repayment=await notice(a,{type:'REPAYMENT_REQUEST'});await deliverPush([repayment],repaymentTransport);assert.equal(repaymentCalls.length,1);
  assert.equal((await api(a,`/api/push/message?id=${repayment}&userId=${a.id}`)).status,200);
  await api(a,'/api/notifications',{action:'settings',partnerExpense:true,budgetAlert:true,repaymentAlert:false});
  const repaymentMuted=await notice(a,{type:'REPAYMENT_STATUS'});await deliverPush([repaymentMuted],repaymentTransport);assert.equal(repaymentCalls.length,1);
  assert.equal((await api(a,`/api/push/message?id=${repaymentMuted}&userId=${a.id}`)).status,404);
  await api(a,'/api/notifications',{action:'settings',partnerExpense:true,budgetAlert:true,repaymentAlert:true});
  const gone=await notice(a);await deliverPush([gone],async()=>{throw {statusCode:410};});
  assert.equal((await(await api(a)).json()).enabled,false);
  assert.equal((await api(a,'/api/push',{action:'subscribe',subscription:sub})).status,200);
  const signedOut=await notice(a);await sql`DELETE FROM accounting_sessions WHERE token_hash=${a.hash}`;
  await deliverPush([signedOut],transport);assert.equal(calls.length,2);
  assert.equal((await api(a,`/api/push/message?id=${signedOut}&userId=${a.id}`)).status,404);
  assert.equal((await sql`SELECT id FROM accounting_push_subscriptions WHERE user_id=${a.id}`).length,0);
  assert.equal((await api(b,'/api/push',{action:'test'})).status,409);
  console.log('PASS: push auth/CSRF/SSRF, public-key-only config, device ownership, signed encrypted payload, concurrent deduplication, retry, mute/unlink privacy, expired endpoints and session/logout revocation. No real push was sent.');
} finally {
  for(const user of actors){const key=createHash('sha256').update('push-test:'+user.id).digest('hex');await sql`DELETE FROM accounting_rate_limits WHERE key=${key}`;await sql`DELETE FROM accounting_users WHERE id=${user.id}`;}
  console.log('Push fixtures removed.');
}
