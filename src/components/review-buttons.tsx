"use client";
import { useActionState } from "react";
import { reviewUser } from "@/app/actions";
export function ReviewButtons({ userId }: { userId: string }) {
  const [error, action, pending] = useActionState(async (_: string, data: FormData) => {
    try { await reviewUser(data); return ""; } catch { return "ทำรายการไม่สำเร็จ กรุณารีเฟรชแล้วลองใหม่"; }
  }, "");
  return <form action={action}><input type="hidden" name="userId" value={userId} /><div className="review-actions"><button name="decision" value="APPROVED" className="button approve" disabled={pending}>{pending ? "กำลังบันทึก…" : "อนุมัติ"}</button><button name="decision" value="REJECTED" className="button reject" disabled={pending}>ไม่อนุมัติ</button></div>{error && <p role="alert" className="form-error">{error}</p>}</form>;
}
