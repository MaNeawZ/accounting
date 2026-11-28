"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function DeleteExpenseButton({ id, description, detail = false }: { id: string; description: string; detail?: boolean }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function remove() {
    if (deleting || refreshing) return;
    if (!window.confirm(`ลบรายการ “${description}” ใช่หรือไม่? หากมีรูปสลิปจะถูกลบด้วย\nเมื่อลบแล้วจะไม่สามารถกู้คืนได้`)) return;
    setDeleting(true); setError("");
    try {
      const response = await fetch(`/api/expenses/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "ลบไม่สำเร็จ กรุณาลองใหม่");
      }
      startTransition(() => {
        if (detail) router.replace("/expenses?deleted=1");
        router.refresh();
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setDeleting(false); }
  }

  return <div className="delete-expense-control"><button type="button" className="button delete-expense" aria-label={`ลบรายการ ${description}`} disabled={deleting || refreshing} onClick={() => void remove()}>{deleting || refreshing ? "กำลังลบ…" : "ลบรายการ"}</button>{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
