"use client";

import { startTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { CoupleExpenseView } from "@/lib/couple-expense-view";

export function CoupleSync({ revision, page, entryPage, sort, direction, split }: { revision: string; page: number; entryPage: number } & CoupleExpenseView) {
  const router = useRouter();
  const current = useRef(revision);
  useEffect(() => { current.current = revision; }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function check() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      const startedWith = current.current;
      try {
        const query = new URLSearchParams({ page: String(page), entryPage: String(entryPage), revisionOnly: "1", sort, direction, split });
        const response = await fetch(`/api/couple?${query}`, { cache: "no-store", signal: controller.signal });
        if (response.status === 401 || response.status === 403) { startTransition(() => router.refresh()); return; }
        if (!response.ok) return;
        const data = await response.json();
        if (controller.signal.aborted || startedWith !== current.current) return;
        if (typeof data.revision === "string" && data.revision !== current.current) {
          current.current = data.revision;
          startTransition(() => router.refresh());
        }
      } catch { /* Retry after a connection interruption without discarding the current view. */ }
      finally { busy = false; }
    }
    void check();
    const timer = window.setInterval(() => void check(), 10000);
    const update = () => void check();
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort(); window.clearInterval(timer);
      window.removeEventListener("focus", update); window.removeEventListener("online", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [router, page, entryPage, sort, direction, split]);
  return null;
}
