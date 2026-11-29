import sharp from "sharp";
import { budgetAlert, partnerExpenseAlert } from "@/lib/notifications";
import { schedulePush } from "@/lib/push";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { expenseSchema, MAX_SLIP_BYTES, MAX_UPLOAD_BYTES } from "@/lib/expense-schema";

export const runtime = "nodejs";
export const maxDuration = 60;
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  const origin = request.headers.get("origin");
  try {
    if (!origin || new URL(origin).host !== request.headers.get("host")) return fail("ไม่อนุญาตให้ส่งข้อมูลจากเว็บไซต์อื่น", 403);
  } catch { return fail("คำขอไม่ถูกต้อง", 403); }
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) return fail("รูปแบบข้อมูลไม่ถูกต้อง", 415);
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES) return fail("ไฟล์อัปโหลดมีขนาดใหญ่เกินไป", 413);
  let form: FormData;
  try {
    if (!request.body) return fail("ไม่พบข้อมูล", 400);
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_UPLOAD_BYTES) { await reader.cancel(); return fail("ไฟล์อัปโหลดมีขนาดใหญ่เกินไป", 413); }
      chunks.push(value);
    }
    form = await new Response(Buffer.concat(chunks), { headers: { "Content-Type": request.headers.get("content-type")! } }).formData();
  } catch { return fail("อ่านไฟล์อัปโหลดไม่สำเร็จ", 400); }
  const parsed = expenseSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(parsed.error.issues[0].message, 400);
  const categoryRows = await db()`SELECT c.id FROM accounting_expense_categories c JOIN accounting_users actor ON actor.id = ${user.id} AND actor.status = 'APPROVED' WHERE c.id = ${parsed.data.category} AND (c.user_id IS NULL OR c.user_id = actor.id OR actor.role = 'ADMIN')`;
  if (!categoryRows.length) return fail("ไม่พบประเภทที่เลือก กรุณาเลือกประเภทของคุณ", 400);
  const slip = form.get("slip");
  const hasSlip = slip instanceof File && slip.size > 0;
  if (!hasSlip && parsed.data.paymentMethod === "BANK_TRANSFER") return fail("กรุณาแนบรูปสลิปสำหรับการโอนเงิน", 400);
  let image: Buffer | null = null;
  if (hasSlip) {
    if (slip.size > MAX_SLIP_BYTES) return fail("รูปสลิปต้องไม่เกิน 2 MB หลังย่อภาพ", 413);
    if (!["image/jpeg", "image/png", "image/webp"].includes(slip.type)) return fail("รองรับเฉพาะ JPG, PNG และ WebP", 415);
    try {
      const input = Buffer.from(await slip.arrayBuffer());
      const metadata = await sharp(input, { limitInputPixels: 25000000 }).metadata();
      if (!["jpeg", "png", "webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1) return fail("กรุณาใช้รูป JPG, PNG หรือ WebP แบบภาพนิ่ง", 415);
      image = await sharp(input, { limitInputPixels: 25000000 }).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).flatten({ background: "white" }).jpeg({ quality: 85 }).toBuffer();
      if (image.length > 1048576) return fail("รูปมีรายละเอียดมากเกินไป กรุณาครอบเฉพาะสลิปแล้วลองใหม่", 413);
    } catch { return fail("ไฟล์นี้ไม่ใช่รูปภาพที่อ่านได้ กรุณาเลือกรูปใหม่", 400); }
  }
  const data = parsed.data;
  try {
    // The owner comes only from the session. A repeated submission returns its original ID.
    const sql = db();
    const results = await sql.transaction([
      sql`SELECT id FROM accounting_users WHERE id = ${user.id} AND status = 'APPROVED' FOR NO KEY UPDATE`,
      sql`INSERT INTO accounting_expenses (user_id, submission_id, description, amount, expense_date, category, notes, ocr_text, slip_image, payment_method) SELECT actor.id, ${data.submissionId}, ${data.description}, ${data.amount}::numeric, ${data.expenseDate}::date, ${data.category}, ${data.notes}, ${data.ocrText}, decode(${image?.toString("base64") ?? null}, 'base64'), ${data.paymentMethod} FROM accounting_users actor JOIN accounting_expense_categories c ON c.id = ${data.category} AND (c.user_id IS NULL OR c.user_id = actor.id OR actor.role = 'ADMIN') WHERE actor.id = ${user.id} AND actor.status = 'APPROVED' ON CONFLICT (user_id, submission_id) DO UPDATE SET submission_id = EXCLUDED.submission_id RETURNING id`,
      partnerExpenseAlert(sql, user.id, data.submissionId),
      budgetAlert(sql, user.id, data.expenseDate.slice(0, 7) + "-01", data.submissionId),
    ]);
    const rows = results[1];
    if (!rows.length) return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
    schedulePush(results.slice(2).flatMap(rows => rows.map(row => String(row.id))));
    revalidatePath("/expenses");
    revalidatePath("/dashboard");
    revalidatePath("/calendar");
    revalidatePath("/couple");
    revalidatePath("/notifications");
    return Response.json({ id: rows[0].id }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch { return fail("บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง", 500); }
}
