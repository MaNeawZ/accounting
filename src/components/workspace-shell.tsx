import Link from "next/link";
import { logout } from "@/app/actions";
import type { User } from "@/lib/auth";
import { NotificationBell } from "./notification-bell";
import "./notification-nav.css";
export function WorkspaceShell({ user, children }: { user: User; children: React.ReactNode }) {
  return <div className="workspace"><header className="workspace-header"><Link className="brand dark" href="/"><span className="brand-icon">บ</span> บัญชี</Link><nav><Link href="/dashboard">ภาพรวม</Link><Link href="/calendar">ปฏิทิน</Link><Link href="/expenses">รายจ่าย</Link><Link href="/couple">บัญชีคู่</Link><NotificationBell />{user.role === "ADMIN" && <Link href="/admin/users">จัดการสมาชิก</Link>}</nav><form action={logout}><button className="button subtle">ออกจากระบบ</button></form></header><main className="workspace-main">{children}</main><footer className="workspace-footer">ACCOUNTING WORKSPACE · {user.email}</footer></div>;
}
