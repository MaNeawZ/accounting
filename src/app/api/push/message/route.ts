import { z } from "zod";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getNotifications } from "@/lib/notifications";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  const user = await getUser(), query = new URL(request.url).searchParams;
  if (!user || user.status !== "APPROVED" || user.id !== query.get("userId")) return Response.json({}, { status: 404, headers });
  if (query.get("test") === "1") return Response.json({ title: "เปิดการแจ้งเตือนสำเร็จแล้ว", body: "เครื่องนี้รับแจ้งเตือนจากบัญชีได้แล้ว", url: "/notifications" }, { headers });
  const id = query.get("id"); if (!z.uuid().safeParse(id).success) return Response.json({}, { status: 404, headers });
  const rows = await db()`SELECT n.id,n.title,n.message,n.href FROM accounting_notifications n LEFT JOIN accounting_notification_settings s ON s.user_id=n.user_id WHERE n.id=${id} AND n.user_id=${user.id} AND n.read_at IS NULL AND (s.push_since IS NULL OR n.created_at>=s.push_since) AND ((n.type='PARTNER_EXPENSE' AND coalesce(s.partner_expense,true)) OR (n.type='BUDGET_ALERT' AND coalesce(s.budget_alert,true)) OR (n.type IN ('REPAYMENT_REQUEST','REPAYMENT_STATUS') AND coalesce(s.repayment_alert,true))) AND (n.couple_id IS NULL OR EXISTS(SELECT 1 FROM accounting_couple_members mine JOIN accounting_couple_members theirs ON theirs.couple_id=mine.couple_id AND theirs.user_id<>mine.user_id JOIN accounting_users partner ON partner.id=theirs.user_id AND partner.status='APPROVED' JOIN accounting_couples p ON p.id=mine.couple_id AND p.status='ACTIVE' WHERE mine.user_id=${user.id} AND p.id=n.couple_id))`;
  if (!rows.length) return Response.json({}, { status: 404, headers });
  const summary = await getNotifications(user.id, 1, false, true);
  return Response.json({ title: rows[0].title, body: rows[0].message, url: rows[0].href, unread: summary.unread }, { headers });
}
