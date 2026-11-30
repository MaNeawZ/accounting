import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401, headers });
  if (user.status !== "APPROVED") return Response.json({ error: "บัญชีนี้ยังไม่ได้รับอนุมัติ" }, { status: 403, headers });
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "คำขอไม่ถูกต้อง" }, { status: 403, headers });
  } catch { return Response.json({ error: "คำขอไม่ถูกต้อง" }, { status: 403, headers }); }
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "ไม่พบรายการ" }, { status: 404, headers });
  try {
    // Ownership is mandatory for everyone, including administrators.
    const sql = db();
    const results = await sql.transaction([
      sql`SELECT p.id FROM accounting_couples p JOIN accounting_couple_entries source ON source.couple_id=p.id JOIN accounting_expenses e ON e.id=source.expense_id WHERE e.id=${id} AND e.user_id=${user.id} ORDER BY p.id FOR UPDATE OF p`,
      sql`DELETE FROM accounting_expenses e USING accounting_users actor WHERE e.id = ${id} AND e.user_id = actor.id AND actor.id = ${user.id} AND actor.status = 'APPROVED' AND NOT EXISTS(SELECT 1 FROM accounting_couple_entries source JOIN accounting_couple_repayments r ON r.source_entry_id=source.id WHERE source.expense_id=e.id AND r.status IN ('PENDING','APPROVED')) RETURNING e.id`,
    ]);
    const rows = results[1];
    if (!rows.length && (await db()`SELECT id FROM accounting_expenses WHERE id=${id} AND user_id=${user.id}`).length) return Response.json({ error: "รายการนี้มีการคืนเงินรอตรวจสอบหรือยืนยันแล้ว จึงลบไม่ได้" }, { status: 409, headers });
    if (!rows.length) return Response.json({ error: "ไม่พบรายการ หรือคุณไม่มีสิทธิ์ลบรายการนี้" }, { status: 404, headers });
    revalidatePath("/expenses");
    revalidatePath(`/expenses/${id}`);
    revalidatePath("/dashboard");
    revalidatePath("/calendar");
    revalidatePath("/couple");
    revalidatePath("/notifications");
    return new Response(null, { status: 204, headers });
  } catch { return Response.json({ error: "ลบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" }, { status: 500, headers }); }
}
