"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export function NotificationBell() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); let busy = false;
    async function refresh() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try { const response = await fetch("/api/notifications?summary=1", { cache: "no-store", signal: controller.signal }); if (response.ok) { const data = await response.json(); setUnread(data.unread); } else if (response.status === 401 || response.status === 403) setUnread(0); }
      catch { /* Keep the previous badge during transient connection failures. */ }
      finally { busy = false; }
    }
    void refresh(); const timer = setInterval(() => void refresh(), 30000);
    const update = () => void refresh();
    window.addEventListener("focus", update); window.addEventListener("notifications-changed", update); document.addEventListener("visibilitychange", update);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", update); window.removeEventListener("notifications-changed", update); document.removeEventListener("visibilitychange", update); };
  }, []);
  return <Link className="notification-nav" href="/notifications" aria-label={`การแจ้งเตือน${unread ? ` ยังไม่อ่าน ${unread} รายการ` : ""}`}>แจ้งเตือน{unread > 0 && <span className="notification-badge">{unread > 99 ? "99+" : unread}</span>}</Link>;
}
