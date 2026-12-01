import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getRepaymentData } from "@/lib/repayments";
import { repaymentSubmission, repaymentReview } from "@/lib/repayment-schema";
import { repaymentForm, repaymentImage, RepaymentUploadError } from "@/lib/repayment-upload";
import { repaymentNotification } from "@/lib/repayment-notifications";
import { schedulePush } from "@/lib/push";
export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
function refresh(entryId: string, expenseId: string | null) {
  revalidatePath("/couple"); revalidatePath("/notifications"); revalidatePath("/dashboard");
  revalidatePath(`/couple/repayments/${entryId}`);
  if (expenseId) revalidatePath(`/expenses/${expenseId}`);
}
export async function GET(request: Request) {
  const user = await getUser(); if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชียังไม่ได้รับอนุมัติ", 403);
  const query = new URL(request.url).searchParams, expenseId = query.get("expenseId"), entryId = query.get("entryId");
  if (!(z.uuid().safeParse(expenseId).success !== z.uuid().safeParse(entryId).success)) return fail("กรุณาระบุรายการเดียว");
  const page = Math.max(1, Math.min(100000, Number.parseInt(query.get("page") ?? "1", 10) || 1));
  const data = await getRepaymentData(user.id, { expenseId: expenseId ?? undefined, entryId: entryId ?? undefined }, page);
  return data ? Response.json(data, { headers }) : fail("ไม่พบรายการแบ่งจ่ายหรือเงินยืมของคุณ", 404);
}
export async function POST(request: Request) {
  const user = await getUser(); if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชียังไม่ได้รับอนุมัติ", 403);
  try { const origin = request.headers.get("origin"); if (!origin || new URL(origin).host !== request.headers.get("host")) return fail("คำขอไม่ถูกต้อง", 403); } catch { return fail("คำขอไม่ถูกต้อง", 403); }
  const sql = db();
  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data;")) {
      const form = await repaymentForm(request), parsed = repaymentSubmission.safeParse(Object.fromEntries(form));
      if (!parsed.success) return fail(parsed.error.issues[0].message);
      const data = parsed.data, source = await getRepaymentData(user.id, { entryId: data.entryId });
      if (!source) return fail("ไม่พบรายการของคุณ", 404);
      if (!source.isPayer) return fail("เฉพาะผู้คืนเงินเท่านั้นที่ส่งหลักฐานได้", 403);
      const image = await repaymentImage(form.get("slip"), data.paymentMethod === "BANK_TRANSFER");
      const results = await sql.transaction([
        sql`SELECT p.id FROM accounting_couples p JOIN accounting_couple_members m ON m.couple_id=p.id AND m.user_id=${user.id} WHERE p.id=${source.coupleId} AND p.status='ACTIVE' FOR UPDATE OF p`,
        sql`WITH source AS (SELECT e.*,CASE WHEN e.kind='SPLIT' THEN e.partner_share ELSE e.amount END AS share FROM accounting_couple_entries e JOIN accounting_couples p ON p.id=e.couple_id AND p.status='ACTIVE' JOIN accounting_couple_members payer ON payer.couple_id=p.id AND payer.user_id=${user.id} JOIN accounting_couple_members recipient ON recipient.couple_id=p.id AND recipient.user_id=e.created_by JOIN accounting_users actor ON actor.id=payer.user_id AND actor.status='APPROVED' JOIN accounting_users other ON other.id=recipient.user_id AND other.status='APPROVED' WHERE e.id=${data.entryId} AND e.couple_id=${source.coupleId} AND e.kind IN ('SPLIT','LOAN') AND e.created_by<>${user.id}) INSERT INTO accounting_couple_repayments(couple_id,source_entry_id,payer_id,recipient_id,submission_id,amount,payment_method,slip_image,paid_date,notes) SELECT e.couple_id,e.id,${user.id},e.created_by,${data.submissionId},${data.amount}::numeric,${data.paymentMethod},decode(${image?.toString("base64") ?? null},'base64'),${data.date}::date,${data.notes} FROM source e WHERE NOT EXISTS(SELECT 1 FROM accounting_couple_repayments r WHERE r.source_entry_id=e.id AND r.status='PENDING') AND ${data.amount}::numeric<=e.share-coalesce((SELECT sum(r.amount) FROM accounting_couple_repayments r WHERE r.source_entry_id=e.id AND r.status IN ('PENDING','APPROVED')),0) AND (NOT EXISTS(SELECT 1 FROM accounting_couple_entries old WHERE old.couple_id=e.couple_id AND old.created_by=${user.id} AND old.kind='SETTLEMENT' AND old.repayment_id IS NULL) OR ${data.amount}::numeric<=-coalesce((SELECT sum((CASE WHEN kind='SPLIT' THEN partner_share WHEN kind IN ('LOAN','SETTLEMENT') THEN amount ELSE 0 END)*(CASE WHEN created_by=${user.id} THEN 1 ELSE -1 END)) FROM accounting_couple_entries WHERE couple_id=e.couple_id),0)-coalesce((SELECT sum(r.amount) FROM accounting_couple_repayments r WHERE r.couple_id=e.couple_id AND r.payer_id=${user.id} AND r.status='PENDING'),0)) ON CONFLICT(couple_id,payer_id,submission_id) DO NOTHING RETURNING id`,
        repaymentNotification(sql, { payerId: user.id, submissionId: data.submissionId }, "PENDING"),
      ]);
      let id = results[1][0]?.id;
      if (!id) {
        const prior = await sql`SELECT id FROM accounting_couple_repayments WHERE couple_id=${source.coupleId} AND payer_id=${user.id} AND submission_id=${data.submissionId} AND source_entry_id=${data.entryId} AND amount=${data.amount}::numeric AND payment_method=${data.paymentMethod} AND paid_date=${data.date}::date AND notes=${data.notes}`;
        id = prior[0]?.id;
      }
      if (!id) return fail("มีรายการรอตรวจสอบอยู่ หรือยอดคืนเกินยอดที่ยังส่งคืนได้ กรุณาตรวจสอบประวัติ", 409);
      schedulePush(results[2].map(row => String(row.id))); refresh(source.entryId, source.expenseId);
      return Response.json({ id }, { headers });
    }
    if (Number(request.headers.get("content-length")) > 2048 || !request.body) return fail("ข้อมูลไม่ถูกต้อง");
    const reader = request.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 2048) { await reader.cancel(); return fail("ข้อมูลใหญ่เกินไป", 413); } chunks.push(value); }
    const parsed = repaymentReview.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const data = parsed.data;
    const rows = await sql`SELECT source_entry_id FROM accounting_couple_repayments WHERE id=${data.id} AND (payer_id=${user.id} OR recipient_id=${user.id})`;
    if (!rows.length) return fail("ไม่พบรายการของคุณ", 404);
    const source = await getRepaymentData(user.id, { entryId: String(rows[0].source_entry_id) });
    if (!source) return fail("ไม่พบพื้นที่บัญชีคู่ที่ใช้งานอยู่", 404);
    if ((data.action === "cancel") !== source.isPayer) return fail("คุณไม่มีสิทธิ์ทำรายการนี้", 403);
    const status = data.action === "approve" ? "APPROVED" : data.action === "reject" ? "REJECTED" : "CANCELLED";
    const results = await sql.transaction([
      sql`SELECT p.id FROM accounting_couples p JOIN accounting_couple_members m ON m.couple_id=p.id AND m.user_id=${user.id} WHERE p.id=${source.coupleId} AND p.status='ACTIVE' FOR UPDATE OF p`,
      sql`WITH reviewed AS (UPDATE accounting_couple_repayments r SET status=${status},reviewed_at=now(),reviewed_by=${user.id},review_note=${data.note} FROM accounting_couple_entries e,accounting_couples p,accounting_couple_members member,accounting_users actor,accounting_users other WHERE r.id=${data.id} AND r.source_entry_id=e.id AND r.couple_id=p.id AND e.couple_id=p.id AND p.status='ACTIVE' AND member.couple_id=p.id AND member.user_id=${user.id} AND actor.id=member.user_id AND actor.status='APPROVED' AND other.id=(CASE WHEN actor.id=r.payer_id THEN r.recipient_id ELSE r.payer_id END) AND other.status='APPROVED' AND EXISTS(SELECT 1 FROM accounting_couple_members partner WHERE partner.user_id=other.id AND partner.couple_id=p.id) AND r.status='PENDING' AND ((${data.action}='cancel' AND r.payer_id=actor.id) OR (${data.action}<>'cancel' AND r.recipient_id=actor.id)) AND (${data.action}<>'approve' OR r.amount<=(CASE WHEN e.kind='SPLIT' THEN e.partner_share ELSE e.amount END)-coalesce((SELECT sum(pr.amount) FROM accounting_couple_repayments pr WHERE pr.source_entry_id=e.id AND pr.status='APPROVED'),0)) AND (${data.action}<>'approve' OR NOT EXISTS(SELECT 1 FROM accounting_couple_entries old WHERE old.couple_id=p.id AND old.created_by=r.payer_id AND old.kind='SETTLEMENT' AND old.repayment_id IS NULL) OR r.amount<=-coalesce((SELECT sum((CASE WHEN kind='SPLIT' THEN partner_share WHEN kind IN ('LOAN','SETTLEMENT') THEN amount ELSE 0 END)*(CASE WHEN created_by=r.payer_id THEN 1 ELSE -1 END)) FROM accounting_couple_entries WHERE couple_id=p.id),0)) RETURNING r.*), ledger AS (INSERT INTO accounting_couple_entries(couple_id,created_by,submission_id,kind,description,amount,entry_date,repayment_id) SELECT r.couple_id,r.payer_id,gen_random_uuid(),'SETTLEMENT',left('คืนเงิน: '||e.description,160),r.amount,r.paid_date,r.id FROM reviewed r JOIN accounting_couple_entries e ON e.id=r.source_entry_id WHERE r.status='APPROVED' ON CONFLICT(repayment_id) DO NOTHING RETURNING id) SELECT id FROM reviewed`,
      repaymentNotification(sql, { id: data.id }, status),
    ]);
    if (!results[1].length) {
      const prior = await sql`SELECT id FROM accounting_couple_repayments WHERE id=${data.id} AND status=${status} AND reviewed_by=${user.id}`;
      if (!prior.length) return fail("สถานะเปลี่ยนแล้ว หรือยอดคงเหลือเปลี่ยน กรุณารีเฟรชและตรวจสอบใหม่", 409);
    }
    schedulePush(results[2].map(row => String(row.id))); refresh(source.entryId, source.expenseId);
    return Response.json({ ok: true }, { headers });
  } catch (error) { if (error instanceof RepaymentUploadError) return fail(error.message, error.status); return fail("บันทึกไม่สำเร็จ กรุณาลองใหม่", 409); }
}
