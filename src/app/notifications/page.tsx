import Link from "next/link";
import { requireApproved } from "@/lib/auth";
import { getNotifications } from "@/lib/notifications";
import { WorkspaceShell } from "@/components/workspace-shell";
import { NotificationRead, NotificationSettings } from "@/components/notification-controls";
import { DevicePushSettings } from "@/components/device-push";
import "./notifications.css";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string; filter?: string }> }) {
  const user = await requireApproved(); const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1));
  const unreadOnly = params.filter === "unread";
  const data = await getNotifications(user.id, page, unreadOnly);
  const url = (value: number) => `/notifications?page=${value}&filter=${unreadOnly ? "unread" : "all"}`;
  return <WorkspaceShell user={user}><span className="eyebrow">NOTIFICATION CENTER</span><div className="page-heading"><div><h1>ศูนย์แจ้งเตือน</h1><p className="intro">ยังไม่อ่าน {data.unread} รายการ · ปุ่มแจ้งเตือนอัปเดตอัตโนมัติทุก 30 วินาทีเมื่อเปิดหน้าต่าง</p></div><NotificationRead /></div><DevicePushSettings /><div className="notification-layout"><section className="panel"><nav className="notice-tabs"><Link href="/notifications" aria-current={!unreadOnly ? "page" : undefined}>ทั้งหมด</Link><Link href="/notifications?filter=unread" aria-current={unreadOnly ? "page" : undefined}>ยังไม่อ่าน</Link></nav>{data.items.map(item => <article className={`notice-item ${item.read_at ? "" : "unread"}`} key={item.id}><div className="notice-icon" aria-hidden="true">{item.type === "PARTNER_EXPENSE" ? "♡" : "฿"}</div><div className="notice-content"><h2>{item.title}</h2><p>{item.message}</p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })}</time><div className="notice-actions"><Link href={item.href} className="button subtle">ดูรายละเอียด</Link>{!item.read_at && <NotificationRead id={item.id} />}</div></div></article>)}{!data.items.length && <p className="empty-state">{unreadOnly ? "อ่านการแจ้งเตือนครบแล้ว" : "ยังไม่มีการแจ้งเตือน"}</p>}<div className="pagination"><span>หน้า {page}</span>{page > 1 && <Link href={url(page - 1)}>ก่อนหน้า</Link>}{page * 25 < data.total && <Link href={url(page + 1)}>ถัดไป</Link>}</div></section><section className="panel"><h2>ตั้งค่าการแจ้งเตือน</h2><NotificationSettings partnerExpense={Boolean(data.settings.partner_expense)} budgetAlert={Boolean(data.settings.budget_alert)} repaymentAlert={Boolean(data.settings.repayment_alert)} /><p className="muted notice-privacy">แจ้งเตือนส่วนตัวของคุณเท่านั้น เมื่อยกเลิกการผูกบัญชีหรืออีกฝ่ายลบรายจ่าย แจ้งเตือนรายจ่ายของคู่นั้นจะไม่แสดงอีก</p></section></div></WorkspaceShell>;
}
