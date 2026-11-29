"use client";
import { useEffect, useState } from "react";

export function useUnreadNotifications() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); let busy = false;
    async function refresh() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try { const response = await fetch("/api/notifications?summary=1", { cache: "no-store", signal: controller.signal }); if (response.ok) { const data = await response.json(); setUnread(data.unread); if ("setAppBadge" in navigator) { try { if (data.unread) await navigator.setAppBadge(data.unread); else await navigator.clearAppBadge(); } catch { /* Badging is optional. */ } } } else if (response.status === 401 || response.status === 403) setUnread(0); }
      catch { /* Keep the previous badge during transient connection failures. */ }
      finally { busy = false; }
    }
    void refresh(); const timer = setInterval(() => void refresh(), 30000);
    const update = () => void refresh();
    window.addEventListener("focus", update); window.addEventListener("notifications-changed", update); document.addEventListener("visibilitychange", update);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", update); window.removeEventListener("notifications-changed", update); document.removeEventListener("visibilitychange", update); };
  }, []);
  return unread;
}
