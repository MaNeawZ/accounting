"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

async function send(data: Record<string, unknown>) {
  const response = await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error || "ทำรายการไม่สำเร็จ");
  window.dispatchEvent(new Event("notifications-changed"));
}
export function NotificationRead({ id }: { id?: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [pending, startTransition] = useTransition(); const [error, setError] = useState("");
  async function read() { if (busy || pending) return; setBusy(true); setError(""); try { await send(id ? { action: "read", id } : { action: "readAll" }); startTransition(() => router.refresh()); } catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); } finally { setBusy(false); } }
  return <div><button type="button" className="button subtle" disabled={busy || pending} onClick={() => void read()}>{busy || pending ? "กำลังบันทึก…" : id ? "อ่านแล้ว" : "อ่านทั้งหมด"}</button>{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
export function NotificationSettings({ partnerExpense, budgetAlert, repaymentAlert }: { partnerExpense: boolean; budgetAlert: boolean; repaymentAlert: boolean }) {
  const router = useRouter(); const [partner, setPartner] = useState(partnerExpense); const [budget, setBudget] = useState(budgetAlert); const [repayment, setRepayment] = useState(repaymentAlert); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  async function save(event: FormEvent) { event.preventDefault(); if (busy) return; setBusy(true); setError(""); setMessage(""); try { await send({ action: "settings", partnerExpense: partner, budgetAlert: budget, repaymentAlert: repayment }); setMessage("บันทึกการตั้งค่าแล้ว"); router.refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); } finally { setBusy(false); } }
  return <form className="notification-settings" onSubmit={save}><label><input type="checkbox" checked={partner} disabled={busy} onChange={event => setPartner(event.target.checked)} /><span><strong>รายจ่ายใหม่ของคู่</strong><small>แจ้งเมื่อคนที่ผูกบัญชีกันบันทึกรายจ่าย ทั้งเงินสดและโอนเงิน</small></span></label><label><input type="checkbox" checked={budget} disabled={busy} onChange={event => setBudget(event.target.checked)} /><span><strong>ใกล้เต็ม / เกินงบรายเดือน</strong><small>แจ้งเมื่อใช้ถึง 80% และเมื่อใช้ถึงหรือเกิน 100% ไม่ส่งซ้ำระดับเดิมในงบเดียวกัน</small></span></label><label><input type="checkbox" checked={repayment} disabled={busy} onChange={event => setRepayment(event.target.checked)} /><span><strong>การคืนเงินและผลตรวจสอบ</strong><small>แจ้งเมื่อมีหลักฐานรอตรวจสอบ ผู้รับยืนยัน ไม่ยืนยัน หรือผู้ส่งยกเลิก</small></span></label><p className="muted">การปิดมีผลต่อการแจ้งเตือนใหม่ ประวัติเดิมยังอยู่ และไม่ส่งย้อนหลังเมื่อเปิดใหม่</p><button className="button primary" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกการตั้งค่า"}</button>{message && <p role="status" className="notice-success">{message}</p>}{error && <p role="alert" className="form-error">{error}</p>}</form>;
}
