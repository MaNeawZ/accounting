import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {loadEnvConfig} from "@next/env";
import {neon} from "@neondatabase/serverless";
import {requestPasswordReset,completePasswordReset,resetDigest,ResetRateLimit,allowResetVerification,resetSubmission} from "../src/lib/password-reset";
import {hashPassword,verifyPassword} from "../src/lib/password";
loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL!), users: {id:string;email:string}[]=[],emails:string[]=[],client="reset-qa-"+randomBytes(12).toString("hex");
async function actor(status="APPROVED",role="USER") {
  const email=`reset-${randomBytes(12).toString("hex")}@example.invalid`;emails.push(email);
  const [u]=await sql`INSERT INTO accounting_users(name,email,password_hash,status,role) VALUES('Reset QA',${email},${await hashPassword("OldPassword123!")},${status},${role}) RETURNING id,email`;
  users.push(u as typeof users[number]);
  await sql`INSERT INTO accounting_sessions(token_hash,user_id,expires_at) VALUES(${randomBytes(32).toString("hex")},${u.id},now()+interval '1 hour')`;
  return u as typeof users[number];
}
async function issue(user:typeof users[number]) {
  let otp="";
  const result=await requestPasswordReset(user.email,client,async(email,code)=>{assert.equal(email,user.email);otp=code;});
  assert.match(result.challenge,/^[a-f0-9]{64}$/);await result.deliver();assert.match(otp,/^\d{6}$/);
  return {challenge:result.challenge,otp,password:"NewPassword456!",confirmPassword:"NewPassword456!"};
}
async function cooldown(email:string) {await sql`UPDATE accounting_rate_limits SET window_start=now()-interval '61 seconds' WHERE key=${'reset-cooldown:'+resetDigest(email)}`;}
async function main() {try {
  const a=await actor("APPROVED","ADMIN"),b=await actor("PENDING");
  const first=await issue(a);
  const [stored]=await sql`SELECT token_hash,otp_hash,extract(epoch FROM expires_at-now())::float AS ttl FROM accounting_password_resets WHERE user_id=${a.id}`;
  assert.notEqual(stored.token_hash,first.challenge);assert.notEqual(stored.otp_hash,first.otp);assert.ok(stored.ttl>295&&stored.ttl<=300);
  await assert.rejects(requestPasswordReset(a.email,client,async()=>{}),ResetRateLimit);
  await cooldown(a.email);const newer=await issue(a);
  assert.equal(await completePasswordReset(first),false,"Resending invalidates the old challenge/code");
  await sql`INSERT INTO accounting_rate_limits(key,attempts,window_start) VALUES(${resetDigest('login:'+a.email)},10,now())`;
  const concurrent=await Promise.all([completePasswordReset(newer),completePasswordReset(newer)]);
  assert.deepEqual(concurrent.sort(),[false,true],"OTP consumption and password change are atomic");
  assert.equal(await completePasswordReset(newer),false,"The OTP cannot be replayed");
  const [updated]=await sql`SELECT password_hash,status,role FROM accounting_users WHERE id=${a.id}`;
  assert.equal(await verifyPassword("NewPassword456!",String(updated.password_hash)),true);assert.equal(await verifyPassword("OldPassword123!",String(updated.password_hash)),false);
  assert.equal(updated.status,"APPROVED");assert.equal(updated.role,"ADMIN");
  assert.equal((await sql`SELECT token_hash FROM accounting_sessions WHERE user_id=${a.id}`).length,0,"All old sessions are revoked");
  assert.equal((await sql`SELECT token_hash FROM accounting_sessions WHERE user_id=${b.id}`).length,1,"Other users keep their sessions");
  assert.equal((await sql`SELECT key FROM accounting_rate_limits WHERE key=${resetDigest('login:'+a.email)}`).length,0);
  let pending=await issue(b);
  await sql`UPDATE accounting_password_resets SET expires_at=now()-interval '1 second' WHERE user_id=${b.id}`;
  assert.equal(await completePasswordReset(pending),false,"Expired codes cannot change a password");
  await cooldown(b.email);pending=await issue(b);
  const wrong=String((Number(pending.otp)+1)%1000000).padStart(6,"0");
  for(let n=0;n<5;n++)assert.equal(await completePasswordReset({...pending,otp:wrong}),false);
  assert.equal(await completePasswordReset(pending),false,"Five wrong attempts disable even the correct OTP");
  assert.equal((await sql`SELECT status FROM accounting_users WHERE id=${b.id}`)[0].status,"PENDING");
  assert.equal((await sql`SELECT token_hash FROM accounting_sessions WHERE user_id=${b.id}`).length,1,"Invalid/expired OTPs do not revoke sessions");
  const missing=`missing-${randomBytes(12).toString("hex")}@example.invalid`;emails.push(missing);let delivered=false;
  const unknown=await requestPasswordReset(missing,client,async()=>{delivered=true;});await unknown.deliver();
  assert.match(unknown.challenge,/^[a-f0-9]{64}$/);assert.equal(delivered,false);assert.equal((await sql`SELECT user_id FROM accounting_password_resets WHERE token_hash=${resetDigest(unknown.challenge)}`).length,0);
  const c=await actor();let failCode="";
  const failed=await requestPasswordReset(c.email,client,async(_email,otp)=>{failCode=otp;throw new Error("Simulated SMTP failure");});
  await failed.deliver();assert.equal(await completePasswordReset({...newer,challenge:failed.challenge,otp:failCode}),false);
  assert.equal((await sql`SELECT user_id FROM accounting_password_resets WHERE user_id=${c.id}`).length,0,"Mail failures invalidate undelivered OTPs");
  await allowResetVerification(client);
  await sql`UPDATE accounting_rate_limits SET attempts=30 WHERE key=${'reset-verify:'+resetDigest(client)}`;
  await assert.rejects(allowResetVerification(client),ResetRateLimit);
  assert.equal(resetSubmission.safeParse({...newer,password:"short",confirmPassword:"short"}).success,false);
  assert.equal(resetSubmission.safeParse({...newer,confirmPassword:"DifferentPassword"}).success,false);
  console.log("PASS: hashed six-digit OTP, five-minute expiry, resend invalidation/cooldown, five-attempt lock, atomic one-time use, password replacement, session revocation, login unlock, account status/role preservation, unknown accounts, SMTP failure and verification throttling. No real email was sent.");
} finally {
  for(const user of users)await sql`DELETE FROM accounting_users WHERE id=${user.id}`;
  for(const email of emails)await sql`DELETE FROM accounting_rate_limits WHERE key IN (${'reset-email:'+resetDigest(email)},${'reset-cooldown:'+resetDigest(email)},${resetDigest('login:'+email)})`;
  await sql`DELETE FROM accounting_rate_limits WHERE key IN (${'reset-client:'+resetDigest(client)},${'reset-verify:'+resetDigest(client)})`;
  console.log("Password reset fixtures removed.");
}}
void main().catch(error=>{console.error(error);process.exitCode=1;});
