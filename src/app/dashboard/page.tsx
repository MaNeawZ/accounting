import { requireApproved } from "@/lib/auth";
import { WorkspaceShell } from "@/components/workspace-shell";
import Link from "next/link";
export default async function Dashboard() {
  const user = await requireApproved();
  return <WorkspaceShell user={user}><span className="eyebrow">WORKSPACE OVERVIEW</span><h1>สวัสดี, {user.name}</h1><p className="intro">บัญชีของคุณพร้อมเข้าใช้งานพื้นที่ทำงานแล้ว</p><div className="dashboard-grid"><section className="panel"><span className="badge approved">อนุมัติแล้ว</span><h2>ข้อมูลบัญชี</h2><dl><dt>ชื่อ–นามสกุล</dt><dd>{user.name}</dd><dt>อีเมล</dt><dd>{user.email}</dd><dt>สิทธิ์การใช้งาน</dt><dd>{user.role === "ADMIN" ? "ผู้ดูแลระบบ (Admin)" : "สมาชิก (User)"}</dd></dl></section><section className="panel welcome-panel"><span className="eyebrow">พร้อมสำหรับก้าวต่อไป</span><h2>พื้นที่ทำงานของทีมคุณ</h2><p>ระบบสมาชิกพร้อมแล้ว สามารถต่อยอดโมดูลบัญชีและส่วนงานอื่น ๆ ได้จากพื้นที่นี้</p>{user.role === "ADMIN" && <Link className="button primary" href="/admin/users">จัดการสมาชิก</Link>}</section></div></WorkspaceShell>;
}
