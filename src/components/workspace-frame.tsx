"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { WorkspaceIcon, type WorkspaceIconName } from "./workspace-icon";
import { useUnreadNotifications } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";
import { DevicePushSync } from "./device-push";

type Props = { user: { name: string; email: string; role: "ADMIN" | "USER" }; children: React.ReactNode; logoutControl: React.ReactNode; dateLabel: string };
const links: { href: string; label: string; icon: WorkspaceIconName }[] = [
  { href: "/dashboard", label: "ภาพรวมการเงิน", icon: "overview" },
  { href: "/incomes", label: "รายรับ", icon: "wallet" },
  { href: "/calendar", label: "ปฏิทินรายจ่าย", icon: "calendar" },
  { href: "/expenses", label: "รายการรายจ่าย", icon: "expenses" },
  { href: "/couple", label: "บัญชีคู่", icon: "couple" },
  { href: "/notifications", label: "ศูนย์แจ้งเตือน", icon: "notifications" },
];

export function WorkspaceFrame({ user, children, logoutControl, dateLabel }: Props) {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const scrollRestore = useRef<string | null>(null);
  const unread = useUnreadNotifications();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const current = pathname === "/expenses/new" ? "บันทึกรายจ่าย" : pathname.startsWith("/expenses/") ? "รายละเอียดรายจ่าย" : pathname.startsWith("/admin/") ? "จัดการสมาชิก" : links.find(link => active(link.href))?.label ?? "พื้นที่ทำงาน";

  function restoreScroll() { if (scrollRestore.current !== null) { document.body.style.overflow = scrollRestore.current; scrollRestore.current = null; } }
  function closeDrawer() { drawer.current?.close(); }
  function openDrawer() {
    if (!drawer.current || drawer.current.open) return;
    scrollRestore.current = document.body.style.overflow;
    drawer.current.showModal(); document.body.style.overflow = "hidden";
    setDrawerOpen(true);
  }
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const onResize = () => { if (query.matches) drawer.current?.close(); };
    query.addEventListener("change", onResize);
    return () => { query.removeEventListener("change", onResize); if (scrollRestore.current !== null) document.body.style.overflow = scrollRestore.current; };
  }, []);

  function badge() { return unread > 0 ? <span className="app-notification-badge">{unread > 99 ? "99+" : unread}</span> : null; }
  function navLink(href: string, label: string, icon: WorkspaceIconName) {
    return <Link key={href} href={href} className="app-nav-link" aria-current={active(href) ? "page" : undefined} onClick={closeDrawer}><WorkspaceIcon name={icon} /><span>{label}</span>{href === "/notifications" && badge()}</Link>;
  }
  function sidebar(mobile = false) {
    return <><div className="app-sidebar-brand"><Link href="/dashboard" onClick={closeDrawer} className="app-logo"><span className="app-logo-symbol"><WorkspaceIcon name="wallet" size={24} /></span><span><strong>บัญชี</strong><small>ACCOUNTING WORKSPACE</small></span></Link>{mobile && <button className="app-drawer-close" type="button" onClick={closeDrawer} aria-label="ปิดเมนู" autoFocus><WorkspaceIcon name="close" /></button>}</div><div className="app-sidebar-scroll"><p className="app-nav-caption">การเงินของคุณ</p><nav aria-label="เมนูหลัก" className="app-sidebar-nav">{links.map(link => navLink(link.href, link.label, link.icon))}</nav>{user.role === "ADMIN" && <><p className="app-nav-caption app-admin-caption">ผู้ดูแลระบบ</p><nav aria-label="เมนูผู้ดูแลระบบ" className="app-sidebar-nav">{navLink("/admin/users", "จัดการสมาชิก", "users")}</nav></>}<div className="app-sidebar-note"><span className="app-note-icon"><WorkspaceIcon name="couple" /></span><strong>วางแผนเงินไปด้วยกัน</strong><p>เห็นภาพรวม แบ่งค่าใช้จ่าย<br />และเก็บเงินเพื่อเป้าหมายของทั้งคู่</p><Link href="/couple" onClick={closeDrawer}>เปิดบัญชีคู่</Link></div></div><div className="app-sidebar-account"><div className="app-account-row"><span className="app-avatar">{Array.from(user.name)[0]}</span><div><strong title={user.name}>{user.name}</strong><small title={user.email}>{user.email}</small></div><span className="app-role">{user.role === "ADMIN" ? "Admin" : "สมาชิก"}</span></div><div onSubmitCapture={() => { closeDrawer(); navigator.serviceWorker?.controller?.postMessage({ type: "clear-notifications" }); }}>{logoutControl}</div></div></>;
  }
  return <div className="workspace app-workspace"><DevicePushSync /><a className="app-skip-link" href="#workspace-main">ข้ามไปเนื้อหา</a><aside className="app-sidebar app-desktop-sidebar" aria-label="แถบเมนูด้านข้าง">{sidebar()}</aside>
    <dialog ref={drawer} id="workspace-mobile-sidebar" className="app-sidebar-dialog" aria-label="เมนูนำทาง" onClick={event => { if (event.target === drawer.current) closeDrawer(); }} onClose={() => { restoreScroll(); setDrawerOpen(false); menuButton.current?.focus(); }}><div className="app-sidebar app-mobile-sidebar">{sidebar(true)}</div></dialog>
    <div className="app-content"><header className="app-topbar"><div className="app-topbar-context"><button ref={menuButton} type="button" className="app-icon-button app-menu-button" aria-label="เปิดเมนู" aria-controls="workspace-mobile-sidebar" aria-expanded={drawerOpen} onClick={openDrawer}><WorkspaceIcon name="menu" /></button><div><div className="app-breadcrumb"><span>พื้นที่ทำงาน</span><span aria-hidden="true">/</span><strong>{current}</strong></div><p>{dateLabel}</p></div></div><div className="app-topbar-actions"><ThemeToggle /><Link href="/expenses/new" className="app-quick-add"><WorkspaceIcon name="plus" size={18} /><span>บันทึกรายจ่าย</span></Link><Link href="/notifications" className="app-icon-button app-topbar-bell" aria-label={`การแจ้งเตือน${unread ? ` ยังไม่อ่าน ${unread} รายการ` : ""}`}><WorkspaceIcon name="notifications" />{badge()}</Link><div className="app-topbar-profile"><span className="app-avatar">{Array.from(user.name)[0]}</span><div><strong>{user.name}</strong><small>{user.role === "ADMIN" ? "ผู้ดูแลระบบ" : "บัญชีส่วนตัว"}</small></div></div></div></header><main id="workspace-main" tabIndex={-1} className="workspace-main">{children}</main><footer className="app-footer"><span>บัญชี · พื้นที่จัดการเงินของคุณ</span><span>ACCOUNTING WORKSPACE</span></footer></div>
  </div>;
}
