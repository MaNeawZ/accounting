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
    const rows = await db()`DELETE FROM accounting_expenses e USING accounting_users actor WHERE e.id = ${id} AND e.user_id = actor.id AND actor.id = ${user.id} AND actor.status = 'APPROVED' RETURNING e.id`;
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
