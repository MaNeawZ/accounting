import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCouple, getCoupleData, coupleRevision } from "@/lib/couples";
import { coupleActionSchema } from "@/lib/couple-schema";
import { cents, splitShare } from "@/lib/couple-math";
import { coupleExpenseView } from "@/lib/couple-expense-view";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  const query = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(query.get("page") ?? "1", 10) || 1));
  const entryPage = Math.max(1, Math.min(100000, Number.parseInt(query.get("entryPage") ?? "1", 10) || 1));
  const data = await getCoupleData(user.id, page, entryPage, coupleExpenseView({sort:query.get("sort"),direction:query.get("direction"),split:query.get("split")}));
  const revision = coupleRevision(data);
  return Response.json(query.get("revisionOnly") === "1" ? { revision } : { ...data, revision }, { headers });
}

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== request.headers.get("host")) return fail("คำขอไม่ถูกต้อง", 403);
  } catch { return fail("คำขอไม่ถูกต้อง", 403); }
  let body: unknown;
  try {
    if (Number(request.headers.get("content-length")) > 8192 || !request.body) return fail("ข้อมูลไม่ถูกต้อง");
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); return fail("ข้อมูลใหญ่เกินไป", 413); }
      chunks.push(value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch { return fail("รูปแบบข้อมูลไม่ถูกต้อง"); }
  if (body && typeof body === "object" && "kind" in body && body.kind === "SETTLEMENT") return fail("คืนเงินจากรายการแบ่งจ่ายหรือเงินยืม แล้วรอผู้รับยืนยันก่อน");
  const parsed = coupleActionSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const data = parsed.data;
  const sql = db();
  try {
    if (data.action === "invite") {
      const rate = await sql`INSERT INTO accounting_rate_limits (key, attempts, window_start) VALUES (${'couple-invite:' + user.id}, 1, now()) ON CONFLICT (key) DO UPDATE SET attempts = CASE WHEN accounting_rate_limits.window_start < now() - interval '1 hour' THEN 1 ELSE accounting_rate_limits.attempts + 1 END, window_start = CASE WHEN accounting_rate_limits.window_start < now() - interval '1 hour' THEN now() ELSE accounting_rate_limits.window_start END RETURNING attempts`;
      if (rate[0].attempts > 20) return fail("ส่งคำขอบ่อยเกินไป กรุณารอ 1 ชั่วโมง", 429);
      await sql`UPDATE accounting_couples SET status = 'DECLINED' WHERE requester_id = ${user.id} AND status = 'PENDING' AND expires_at <= now()`;
      const rows = await sql`INSERT INTO accounting_couples (requester_id, partner_id) SELECT actor.id, partner.id FROM accounting_users actor JOIN accounting_users partner ON partner.email = ${data.email} AND partner.status = 'APPROVED' AND partner.id <> actor.id WHERE actor.id = ${user.id} AND actor.status = 'APPROVED' AND NOT EXISTS (SELECT 1 FROM accounting_couple_members m WHERE m.user_id IN (actor.id, partner.id)) ON CONFLICT (requester_id, partner_id) WHERE status = 'PENDING' DO UPDATE SET requester_id = EXCLUDED.requester_id RETURNING id`;
      if (!rows.length) return fail("ส่งคำขอไม่ได้ ตรวจสอบอีเมล บัญชีต้องอนุมัติแล้ว และทั้งสองคนต้องยังไม่ได้ผูกบัญชี");
    } else if (data.action === "respond") {
      if (data.accept) {
        // Unique user membership makes acceptance atomic even for simultaneous invitations.
        const rows = await sql`WITH accepted AS (UPDATE accounting_couples p SET status = 'ACTIVE' WHERE p.id = ${data.id} AND p.partner_id = ${user.id} AND p.status = 'PENDING' AND p.expires_at > now() AND EXISTS (SELECT 1 FROM accounting_users a WHERE a.id = p.requester_id AND a.status = 'APPROVED') AND EXISTS (SELECT 1 FROM accounting_users a WHERE a.id = p.partner_id AND a.status = 'APPROVED') RETURNING id, requester_id, partner_id) INSERT INTO accounting_couple_members (user_id, couple_id) SELECT requester_id, id FROM accepted UNION ALL SELECT partner_id, id FROM accepted RETURNING couple_id`;
        if (rows.length !== 2) return fail("คำขอนี้ใช้ไม่ได้หรือหมดอายุแล้ว", 409);
      } else {
        const rows = await sql`UPDATE accounting_couples SET status = 'DECLINED' WHERE id = ${data.id} AND status = 'PENDING' AND (partner_id = ${user.id} OR requester_id = ${user.id}) RETURNING id`;
        if (!rows.length) return fail("ไม่พบคำขอ", 404);
      }
    } else {
      const pair = await getCouple(user.id);
      if (!pair) return fail("กรุณาผูกบัญชีก่อนทำรายการ", 403);
      if (data.action !== "end" && pair.partner_status !== "APPROVED") return fail("บัญชีของอีกฝ่ายยังไม่ได้รับอนุมัติ จึงหยุดแชร์ข้อมูลและทำรายการร่วมชั่วคราว", 403);
      if (data.action === "end") {
        if (data.id !== pair.id) return fail("ไม่พบพื้นที่บัญชีคู่", 404);
        await sql`WITH ended AS (UPDATE accounting_couples p SET status = 'ENDED' WHERE p.id = ${pair.id} AND p.status = 'ACTIVE' AND EXISTS (SELECT 1 FROM accounting_couple_members m WHERE m.couple_id = p.id AND m.user_id = ${user.id}) RETURNING id), cancelled AS (UPDATE accounting_couple_repayments r SET status='CANCELLED',reviewed_at=now(),reviewed_by=${user.id},review_note='ยกเลิกการผูกบัญชี' FROM ended WHERE r.couple_id=ended.id AND r.status='PENDING' RETURNING r.id) DELETE FROM accounting_couple_members WHERE couple_id IN (SELECT id FROM ended)`;
      } else {
        const lock = sql`SELECT p.id FROM accounting_couples p JOIN accounting_couple_members m ON m.couple_id = p.id AND m.user_id = ${user.id} JOIN accounting_users actor ON actor.id = m.user_id AND actor.status = 'APPROVED' WHERE p.id = ${pair.id} AND p.status = 'ACTIVE' FOR UPDATE OF p`;
        if (data.action === "split") {
          const expenses = await sql`SELECT amount::text FROM accounting_expenses WHERE id = ${data.expenseId} AND user_id = ${user.id}`;
          if (!expenses.length) return fail("แบ่งได้เฉพาะรายการรายจ่ายของตัวเอง", 404);
          const total = String(expenses[0].amount);
          const share = data.partnerAmount ?? splitShare(total, data.partnerPercent!);
          if (cents(share) > cents(total)) return fail("ส่วนของแฟนต้องไม่เกินยอดค่าใช้จ่าย");
          const results = await sql.transaction([lock, sql`INSERT INTO accounting_couple_entries (couple_id, created_by, submission_id, kind, description, amount, partner_share, partner_percent, expense_id, entry_date) SELECT p.id, ${user.id}, ${data.submissionId}, 'SPLIT', e.description, e.amount, ${share}::numeric, ${data.partnerPercent ?? null}::numeric, e.id, e.expense_date FROM accounting_couples p JOIN accounting_couple_members m ON m.couple_id = p.id AND m.user_id = ${user.id} JOIN accounting_users actor ON actor.id = m.user_id AND actor.status = 'APPROVED' JOIN accounting_expenses e ON e.id = ${data.expenseId} AND e.user_id = m.user_id AND e.amount = ${total}::numeric WHERE p.id = ${pair.id} AND p.status = 'ACTIVE' ON CONFLICT (couple_id, expense_id) DO UPDATE SET partner_share = EXCLUDED.partner_share, partner_percent = EXCLUDED.partner_percent WHERE NOT EXISTS(SELECT 1 FROM accounting_couple_repayments r WHERE r.source_entry_id=accounting_couple_entries.id AND r.status IN ('PENDING','APPROVED')) RETURNING id`]);
          if (!results[1].length) return fail("แก้ไขส่วนแบ่งไม่ได้ ยอดอาจเปลี่ยนหรือมีการคืนเงินรอตรวจสอบหรือยืนยันแล้ว", 409);
        } else if (data.action === "entry") {
          // Lock then read balances in a new statement/snapshot to serialize withdrawals and repayments.
          const results = await sql.transaction([lock, sql`WITH balances AS (SELECT coalesce(sum(CASE WHEN kind IN ('SAVING_IN','RETURN') THEN amount WHEN kind IN ('SAVING_OUT','INVEST') THEN -amount ELSE 0 END),0) AS saving, coalesce(sum(CASE WHEN kind = 'INVEST' THEN amount WHEN kind = 'RETURN' THEN -amount ELSE 0 END),0) AS investment, coalesce(sum((CASE WHEN kind = 'SPLIT' THEN partner_share WHEN kind IN ('LOAN','SETTLEMENT') THEN amount ELSE 0 END) * (CASE WHEN created_by = ${user.id} THEN 1 ELSE -1 END)),0) AS net FROM accounting_couple_entries WHERE couple_id = ${pair.id}) INSERT INTO accounting_couple_entries (couple_id, created_by, submission_id, kind, description, amount, entry_date) SELECT p.id, ${user.id}, ${data.submissionId}, ${data.kind}, ${data.description}, ${data.amount}::numeric, ${data.date}::date FROM accounting_couples p JOIN accounting_couple_members m ON m.couple_id = p.id AND m.user_id = ${user.id} JOIN accounting_users actor ON actor.id = m.user_id AND actor.status = 'APPROVED' CROSS JOIN balances b WHERE p.id = ${pair.id} AND p.status = 'ACTIVE' AND (${data.kind} NOT IN ('SAVING_OUT','INVEST') OR b.saving >= ${data.amount}::numeric) AND (${data.kind} <> 'RETURN' OR b.investment >= ${data.amount}::numeric) AND (${data.kind} <> 'SETTLEMENT' OR -b.net >= ${data.amount}::numeric) ON CONFLICT (couple_id, submission_id) DO UPDATE SET submission_id = EXCLUDED.submission_id RETURNING id`]);
          if (!results[1].length) {
            const prior = await sql`SELECT id FROM accounting_couple_entries WHERE couple_id = ${pair.id} AND created_by = ${user.id} AND submission_id = ${data.submissionId}`;
            if (!prior.length) return fail("ยอดไม่เพียงพอ หรือยอดคืนมากกว่าหนี้ที่คุณค้าง กรุณารีเฟรชข้อมูล", 409);
          }
        } else if (data.action === "remove") {
          const results = await sql.transaction([lock, sql`WITH remaining AS (SELECT coalesce(sum(CASE WHEN kind IN ('SAVING_IN','RETURN') THEN amount WHEN kind IN ('SAVING_OUT','INVEST') THEN -amount ELSE 0 END),0) AS saving, coalesce(sum(CASE WHEN kind = 'INVEST' THEN amount WHEN kind = 'RETURN' THEN -amount ELSE 0 END),0) AS investment FROM accounting_couple_entries WHERE couple_id = ${pair.id} AND id <> ${data.id}) DELETE FROM accounting_couple_entries e USING accounting_couple_members m, accounting_couples p, accounting_users actor, remaining r WHERE e.id = ${data.id} AND e.created_by = ${user.id} AND e.couple_id = ${pair.id} AND m.user_id = ${user.id} AND m.couple_id = e.couple_id AND actor.id = m.user_id AND actor.status = 'APPROVED' AND p.id = m.couple_id AND p.status = 'ACTIVE' AND r.saving >= 0 AND r.investment >= 0 AND e.repayment_id IS NULL AND NOT EXISTS(SELECT 1 FROM accounting_couple_repayments proof WHERE proof.source_entry_id=e.id AND proof.status IN ('PENDING','APPROVED')) RETURNING e.id`]);
          if (!results[1].length) return fail("ลบได้เฉพาะรายการของคุณ ต้องไม่มีการคืนเงินรอตรวจหรือยืนยันแล้ว และต้องไม่ทำให้ยอดเงินเก็บหรือเงินลงทุนติดลบ", 409);
        }
      }
    }
    revalidatePath("/couple");
    if (data.action === "end" || data.action === "respond") revalidatePath("/notifications");
    if (data.action === "respond" || data.action === "end") revalidatePath("/expenses", "layout");
    return Response.json({ ok: true }, { headers });
  } catch { return fail("ทำรายการไม่สำเร็จ บัญชีอาจผูกกับคนอื่นแล้ว หรือข้อมูลเปลี่ยน กรุณารีเฟรชแล้วลองใหม่", 409); }
}
