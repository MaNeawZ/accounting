import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getNotifications } from "@/lib/notifications";
import { retryRecentPush } from "@/lib/push";
export const maxDuration = 60;

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const actions = z.discriminatedUnion("action", [z.object({ action: z.literal("settings"), partnerExpense: z.boolean(), budgetAlert: z.boolean(), repaymentAlert: z.boolean().optional() }), z.object({ action: z.literal("read"), id: z.uuid() }), z.object({ action: z.literal("readAll") })]);
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401, headers });
  if (user.status !== "APPROVED") return Response.json({ error: "บัญชีนี้ยังไม่ได้รับอนุมัติ" }, { status: 403, headers });
  const query = new URL(request.url).searchParams;
  retryRecentPush(user.id);
  const page = Math.max(1, Math.min(100000, Number.parseInt(query.get("page") ?? "1", 10) || 1));
  return Response.json(await getNotifications(user.id, page, query.get("filter") === "unread", query.get("summary") === "1"), { headers });
}
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401, headers });
  if (user.status !== "APPROVED") return Response.json({ error: "บัญชีนี้ยังไม่ได้รับอนุมัติ" }, { status: 403, headers });
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "คำขอไม่ถูกต้อง" }, { status: 403, headers });
    const reader = request.body?.getReader(); if (!reader) throw new Error();
    let size = 0; const chunks: Uint8Array[] = [];
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 2048) { await reader.cancel(); return Response.json({ error: "ข้อมูลใหญ่เกินไป" }, { status: 413, headers }); } chunks.push(value); }
    const parsed = actions.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (!parsed.success) return Response.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400, headers });
    const data = parsed.data;
    if (data.action === "settings") {
      await db()`INSERT INTO accounting_notification_settings (user_id,partner_expense,budget_alert,repayment_alert) SELECT id,${data.partnerExpense},${data.budgetAlert},coalesce(${data.repaymentAlert ?? null}::boolean,true) FROM accounting_users WHERE id = ${user.id} AND status = 'APPROVED' ON CONFLICT (user_id) DO UPDATE SET partner_expense=EXCLUDED.partner_expense,budget_alert=EXCLUDED.budget_alert,repayment_alert=coalesce(${data.repaymentAlert ?? null}::boolean,accounting_notification_settings.repayment_alert),push_since=now()`;
    } else if (data.action === "read") {
      const rows = await db()`UPDATE accounting_notifications n SET read_at=coalesce(n.read_at,now()) FROM accounting_users actor WHERE n.id=${data.id} AND n.user_id=actor.id AND actor.id=${user.id} AND actor.status='APPROVED' RETURNING n.id`;
      if (!rows.length) return Response.json({ error: "ไม่พบการแจ้งเตือนของคุณ" }, { status: 404, headers });
    } else await db()`UPDATE accounting_notifications n SET read_at=now() FROM accounting_users actor WHERE n.user_id=actor.id AND actor.id=${user.id} AND actor.status='APPROVED' AND n.read_at IS NULL`;
    revalidatePath("/notifications");
    return Response.json({ ok: true }, { headers });
  } catch { return Response.json({ error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 400, headers }); }
}
