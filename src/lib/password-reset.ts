import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { sendResetOtp } from "./reset-mail";

export const resetEmail = z.string().trim().email("กรุณากรอกอีเมลให้ถูกต้อง").max(254).transform(value=>value.toLowerCase());
export const resetSubmission = z.object({
  challenge: z.string().regex(/^[a-f0-9]{64}$/), otp: z.string().regex(/^\d{6}$/, "กรุณากรอก OTP 6 หลัก"),
  password: z.string().min(10,"รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร").max(128), confirmPassword: z.string(),
}).refine(value=>value.password===value.confirmPassword,{message:"รหัสผ่านทั้งสองช่องไม่ตรงกัน",path:["confirmPassword"]});
export const resetDigest = (value: string) => createHash("sha256").update(value).digest("hex");
export class ResetRateLimit extends Error {}
export async function allowResetVerification(client: string) {
  const rows=await db()`INSERT INTO accounting_rate_limits(key,attempts,window_start) VALUES(${'reset-verify:'+resetDigest(client)},1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE accounting_rate_limits.attempts+1 END,window_start=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN now() ELSE accounting_rate_limits.window_start END RETURNING attempts`;
  if(rows[0].attempts>30)throw new ResetRateLimit();
}
export async function requestPasswordReset(email: string, client: string, send: (email: string, otp: string)=>Promise<void> = sendResetOtp) {
  const sql=db();
  const limits=await sql.transaction([
    sql`INSERT INTO accounting_rate_limits(key,attempts,window_start) VALUES(${'reset-email:'+resetDigest(email)},1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE accounting_rate_limits.attempts+1 END,window_start=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN now() ELSE accounting_rate_limits.window_start END RETURNING attempts`,
    sql`INSERT INTO accounting_rate_limits(key,attempts,window_start) VALUES(${'reset-cooldown:'+resetDigest(email)},1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN accounting_rate_limits.window_start<now()-interval '1 minute' THEN 1 ELSE accounting_rate_limits.attempts+1 END,window_start=CASE WHEN accounting_rate_limits.window_start<now()-interval '1 minute' THEN now() ELSE accounting_rate_limits.window_start END RETURNING attempts`,
    sql`INSERT INTO accounting_rate_limits(key,attempts,window_start) VALUES(${'reset-client:'+resetDigest(client)},1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE accounting_rate_limits.attempts+1 END,window_start=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN now() ELSE accounting_rate_limits.window_start END RETURNING attempts`,
  ]);
  if (limits[0][0].attempts>5 || limits[1][0].attempts>1 || limits[2][0].attempts>20) throw new ResetRateLimit();
  const challenge=randomBytes(32).toString("hex"), tokenHash=resetDigest(challenge);
  const otp=String(randomInt(0,1000000)).padStart(6,"0"), otpHash=await hashPassword(otp);
  const rows=await sql`INSERT INTO accounting_password_resets(user_id,token_hash,otp_hash,expires_at) SELECT id,${tokenHash},${otpHash},now()+interval '5 minutes' FROM accounting_users WHERE email=${email} ON CONFLICT(user_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,otp_hash=EXCLUDED.otp_hash,attempts=0,expires_at=EXCLUDED.expires_at,delivered=false,requested_at=now() RETURNING user_id`;
  const deliver=async()=>{
    if (!rows.length) return;
    try {
      await send(email,otp);
      await sql`UPDATE accounting_password_resets SET delivered=true,expires_at=now()+interval '5 minutes' WHERE token_hash=${tokenHash}`;
    } catch {
      await sql`DELETE FROM accounting_password_resets WHERE token_hash=${tokenHash}`;
      // Do not log the address, OTP, message contents or provider credentials.
      console.error("Password reset email delivery failed");
    }
  };
  return { challenge, deliver };
}
export async function completePasswordReset(input: z.infer<typeof resetSubmission>) {
  const sql=db(),tokenHash=resetDigest(input.challenge);
  const rows=await sql`SELECT r.otp_hash,u.email FROM accounting_password_resets r JOIN accounting_users u ON u.id=r.user_id WHERE r.token_hash=${tokenHash} AND r.delivered AND r.expires_at>now() AND r.attempts<5`;
  const fallback="00000000000000000000000000000000:"+"0".repeat(128);
  const valid=await verifyPassword(input.otp,rows[0]?.otp_hash??fallback);
  if (!valid || !rows.length) {
    await sql`UPDATE accounting_password_resets SET attempts=least(attempts+1,5) WHERE token_hash=${tokenHash}`;
    return false;
  }
  const passwordHash=await hashPassword(input.password);
  const result=await sql`WITH consumed AS (DELETE FROM accounting_password_resets WHERE token_hash=${tokenHash} AND otp_hash=${rows[0].otp_hash} AND delivered AND expires_at>now() AND attempts<5 RETURNING user_id), changed AS (UPDATE accounting_users u SET password_hash=${passwordHash} FROM consumed r WHERE u.id=r.user_id RETURNING u.id), revoked AS (DELETE FROM accounting_sessions s USING changed u WHERE s.user_id=u.id), unlocked AS (DELETE FROM accounting_rate_limits WHERE key=${resetDigest('login:'+String(rows[0].email))} AND EXISTS(SELECT 1 FROM changed)) SELECT id FROM changed`;
  return result.length===1;
}
