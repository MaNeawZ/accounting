import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCategories } from "@/lib/categories";
import { categoryNameSchema } from "@/lib/category-schema";
import { revalidatePath } from "next/cache";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401, headers });
  if (user.status !== "APPROVED") return Response.json({ error: "บัญชีนี้ยังไม่ได้รับอนุมัติ" }, { status: 403, headers });
  return Response.json({ categories: await getCategories(user) }, { headers });
}

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401, headers });
  if (user.status !== "APPROVED") return Response.json({ error: "บัญชีนี้ยังไม่ได้รับอนุมัติ" }, { status: 403, headers });
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "คำขอไม่ถูกต้อง" }, { status: 403, headers });
  } catch { return Response.json({ error: "คำขอไม่ถูกต้อง" }, { status: 403, headers }); }
  try {
    // A category needs only a small name, never an unbounded JSON body.
    if (Number(request.headers.get("content-length")) > 2048) return Response.json({ error: "ข้อมูลใหญ่เกินไป" }, { status: 413, headers });
    const reader = request.body?.getReader();
    if (!reader) return Response.json({ error: "ไม่พบข้อมูล" }, { status: 400, headers });
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return Response.json({ error: "ข้อมูลใหญ่เกินไป" }, { status: 413, headers }); }
      chunks.push(value);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const parsed = categoryNameSchema.safeParse(body?.name);
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400, headers });
    const name = parsed.data;
    const existing = await db()`SELECT c.id, c.name FROM accounting_expense_categories c JOIN accounting_users actor ON actor.id = ${user.id} AND actor.status = 'APPROVED' WHERE lower(c.name) = lower(${name}) AND (c.user_id IS NULL OR c.user_id = actor.id) LIMIT 1`;
    if (existing.length) return Response.json({ category: existing[0] }, { headers });
    const rows = await db()`INSERT INTO accounting_expense_categories (user_id, name) SELECT id, ${name} FROM accounting_users WHERE id = ${user.id} AND status = 'APPROVED' ON CONFLICT (user_id, lower(name)) DO UPDATE SET name = accounting_expense_categories.name RETURNING id, name`;
    if (!rows.length) return Response.json({ error: "บัญชีนี้ยังไม่ได้รับอนุมัติ" }, { status: 403, headers });
    revalidatePath("/expenses");
    revalidatePath("/expenses/new");
    return Response.json({ category: rows[0] }, { status: 201, headers });
  } catch { return Response.json({ error: "เพิ่มประเภทไม่สำเร็จ กรุณาลองใหม่" }, { status: 400, headers }); }
}
