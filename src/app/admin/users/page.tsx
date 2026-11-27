import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { WorkspaceShell } from "@/components/workspace-shell";
import { ReviewButtons } from "@/components/review-buttons";
import Link from "next/link";
const statusLabels: Record<string, string> = { PENDING: "รออนุมัติ", APPROVED: "อนุมัติแล้ว", REJECTED: "ไม่อนุมัติ" };
export default async function UsersPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const filter = ["PENDING", "APPROVED", "REJECTED"].includes(params.status ?? "") ? params.status! : "ALL";
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1));
  const sql = db();
  const [counts, users] = await Promise.all([sql`SELECT status, count(*)::int AS count FROM accounting_users GROUP BY status`, sql`SELECT id, name, email, role, status, created_at FROM accounting_users WHERE (${filter} = 'ALL' OR status = ${filter}) ORDER BY (status = 'PENDING') DESC, created_at DESC LIMIT 25 OFFSET ${(page - 1) * 25}`]);
  const count = (status: string) => counts.filter(r => status === "ALL" || r.status === status).reduce((sum, r) => sum + r.count, 0);
  return <WorkspaceShell user={admin}><div className="page-heading"><div><span className="eyebrow">TEAM MANAGEMENT</span><h1>จัดการสมาชิก</h1><p className="intro">ตรวจสอบและอนุมัติการเข้าถึงพื้นที่ทำงานของทีม</p></div><span className="admin-label">สิทธิ์ผู้ดูแลระบบ</span></div>
    <div className="stats-grid">{[["ALL", "สมาชิกทั้งหมด"], ["PENDING", "รอการอนุมัติ"], ["APPROVED", "เข้าใช้งานได้"], ["REJECTED", "ไม่อนุมัติ"]].map(([key, label]) => <Link href={`/admin/users?status=${key}`} className={`stat-card ${key === "PENDING" ? "highlight" : ""}`} key={key}><span>{label}</span><strong>{count(key)}<small>คน</small></strong></Link>)}</div>
    <section className="panel member-panel"><div className="table-heading"><h2>สมาชิกในพื้นที่ทำงาน</h2><span>ครั้งละ 25 รายการ</span></div><nav className="filter-tabs">{[["ALL", "ทั้งหมด"], ...Object.entries(statusLabels)].map(([key, label]) => <Link aria-current={filter === key ? "page" : undefined} href={`/admin/users?status=${key}`} key={key}>{label} <span>{count(key)}</span></Link>)}</nav><div className="table-scroll"><table><thead><tr><th>สมาชิก</th><th>สิทธิ์</th><th>วันที่สมัคร</th><th>สถานะ</th><th>การดำเนินการ</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td><div className="member"><span className="avatar">{user.name.slice(0, 1)}</span><div><strong>{user.name}</strong><small>{user.email}</small></div></div></td><td>{user.role === "ADMIN" ? "Admin" : "สมาชิก"}</td><td>{new Date(user.created_at).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" })}</td><td><span className={`badge ${user.status.toLowerCase()}`}>{statusLabels[user.status]}</span></td><td>{user.status === "PENDING" && user.role === "USER" ? <ReviewButtons userId={user.id} /> : <span className="muted">ตรวจสอบแล้ว</span>}</td></tr>)}</tbody></table></div>{!users.length && <div className="empty-state"><span>✓</span><h3>ไม่มีสมาชิกในรายการนี้</h3><p>รายการสมาชิกจะปรากฏที่นี่เมื่อมีผู้สมัครเข้ามา</p></div>}<div className="pagination"><span>หน้า {page}</span>{page > 1 && <Link href={`/admin/users?status=${filter}&page=${page - 1}`}>ก่อนหน้า</Link>}{page * 25 < count(filter) && <Link href={`/admin/users?status=${filter}&page=${page + 1}`}>ถัดไป</Link>}</div></section></WorkspaceShell>;
}
