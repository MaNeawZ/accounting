import { createHash, ECDH } from "node:crypto";
import { getUser, getSessionHash } from "@/lib/auth";
import { db } from "@/lib/db";
import { pushPublicKey, testDevicePush } from "@/lib/push";
import { pushAction } from "@/lib/push-schema";

export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
export async function GET() {
  const user = await getUser();
  if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  const session = await getSessionHash();
  const rows = await db()`SELECT id FROM accounting_push_subscriptions WHERE user_id=${user.id} AND session_hash=${session}`;
  return Response.json({ publicKey: await pushPublicKey(), enabled: rows.length > 0 }, { headers });
}
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== request.headers.get("host")) return fail("คำขอไม่ถูกต้อง", 403);
    const reader = request.body?.getReader(); if (!reader) return fail("ข้อมูลไม่ถูกต้อง");
    let size = 0; const chunks: Uint8Array[] = [];
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 4096) { await reader.cancel(); return fail("ข้อมูลใหญ่เกินไป", 413); } chunks.push(value); }
    const parsed = pushAction.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (!parsed.success) return fail("ข้อมูลอุปกรณ์ไม่ถูกต้อง");
    const session = await getSessionHash(); if (!session) return fail("กรุณาเข้าสู่ระบบ", 401);
    const data = parsed.data, sql = db();
    if (data.action === "subscribe") {
      if (!await pushPublicKey()) return fail("ระบบแจ้งเตือนยังไม่พร้อม", 503);
      try { ECDH.convertKey(Buffer.from(data.subscription.keys.p256dh, "base64url"), "prime256v1"); } catch { return fail("กุญแจอุปกรณ์ไม่ถูกต้อง"); }
      const { endpoint, keys } = data.subscription;
      const hash = createHash("sha256").update(endpoint).digest("hex");
      const results = await sql.transaction([
        sql`SELECT id FROM accounting_users WHERE id=${user.id} AND status='APPROVED' FOR NO KEY UPDATE`,
        sql`DELETE FROM accounting_push_subscriptions subscription USING accounting_sessions expired WHERE subscription.session_hash=expired.token_hash AND expired.expires_at<=now() AND subscription.user_id=${user.id}`,
        sql`INSERT INTO accounting_push_subscriptions(user_id,session_hash,endpoint_hash,endpoint,p256dh,auth) SELECT actor.id,session.token_hash,${hash},${endpoint},${keys.p256dh},${keys.auth} FROM accounting_users actor JOIN accounting_sessions session ON session.user_id=actor.id AND session.token_hash=${session} AND session.expires_at>now() WHERE actor.id=${user.id} AND actor.status='APPROVED' AND ((SELECT count(*) FROM accounting_push_subscriptions WHERE user_id=actor.id)<10 OR EXISTS(SELECT 1 FROM accounting_push_subscriptions WHERE endpoint_hash=${hash} AND user_id=actor.id)) ON CONFLICT(endpoint_hash) DO UPDATE SET user_id=EXCLUDED.user_id,session_hash=EXCLUDED.session_hash,created_at=CASE WHEN accounting_push_subscriptions.user_id<>EXCLUDED.user_id OR accounting_push_subscriptions.session_hash<>EXCLUDED.session_hash THEN now() ELSE accounting_push_subscriptions.created_at END WHERE accounting_push_subscriptions.auth=EXCLUDED.auth AND accounting_push_subscriptions.p256dh=EXCLUDED.p256dh RETURNING id`,
      ]);
      if (!results[2].length) return fail("ผูกอุปกรณ์ไม่สำเร็จ อาจมีอุปกรณ์ครบ 10 เครื่องแล้ว", 409);
    } else if (data.action === "unsubscribe") {
      await sql`DELETE FROM accounting_push_subscriptions WHERE user_id=${user.id} AND session_hash=${session} AND endpoint=${data.endpoint}`;
    } else {
      const key = createHash("sha256").update("push-test:" + user.id).digest("hex");
      const rate = await sql`INSERT INTO accounting_rate_limits(key,attempts,window_start) VALUES(${key},1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE accounting_rate_limits.attempts+1 END,window_start=CASE WHEN accounting_rate_limits.window_start<now()-interval '15 minutes' THEN now() ELSE accounting_rate_limits.window_start END RETURNING attempts`;
      if (Number(rate[0].attempts) > 5) return fail("ส่งทดสอบได้ 5 ครั้งใน 15 นาที กรุณารอสักครู่", 429);
      if (!await testDevicePush(user.id, session)) return fail("ส่งทดสอบไม่สำเร็จ กรุณาเปิดแจ้งเตือนบนเครื่องนี้ใหม่", 409);
    }
    return Response.json({ ok: true }, { headers });
  } catch { return fail("เชื่อมต่อการแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่", 400); }
}
