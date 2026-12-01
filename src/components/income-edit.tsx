"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Income } from "@/lib/incomes";
import "./income-edit.css";

export function IncomeEdit({ income }: { income: Income }) {
  const router = useRouter(), dialog = useRef<HTMLDialogElement>(null), button = useRef<HTMLButtonElement>(null), scroll = useRef<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submitting = useRef(false);
  function restoreScroll() { if (scroll.current !== null) { document.body.style.overflow = scroll.current; scroll.current = null; } }
  useEffect(() => () => { if (scroll.current !== null) document.body.style.overflow = scroll.current; }, []);
  function open() {
    if (!dialog.current || dialog.current.open) return;
    setError(""); dialog.current.querySelector("form")?.reset(); scroll.current = document.body.style.overflow;
    dialog.current.showModal(); document.body.style.overflow = "hidden";
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting.current) return;
    submitting.current = true; setBusy(true); setError("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await fetch("/api/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, action: "editIncome", id: income.id }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "แก้ไขรายรับไม่สำเร็จ");
      dialog.current?.close(); restoreScroll();
      router.push(`/incomes?month=${String(fields.budgetMonth)}&saved=1`); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <><button ref={button} type="button" className="button subtle income-edit-button" onClick={open}>แก้ไข</button><dialog ref={dialog} className="income-edit-dialog" aria-label="แก้ไขรายรับ" onCancel={event => { if (submitting.current) event.preventDefault(); }} onClick={event => { if (event.target === dialog.current && !submitting.current) dialog.current.close(); }} onClose={() => { restoreScroll(); button.current?.focus(); }}><div className="income-edit-heading"><h2>แก้ไขรายรับ</h2><button type="button" className="button subtle" disabled={busy} onClick={() => dialog.current?.close()} aria-label="ปิดหน้าต่างแก้ไขรายรับ">ปิด</button></div><p>วันที่รับเงินจริงและเดือนที่นำเงินไปใช้แยกกันได้ เช่น รับ 29 พ.ย. เพื่อนำไปใช้เดือน ธ.ค.</p><form key={`${income.id}:${income.date}:${income.budgetMonth}:${income.amount}:${income.description}`} onSubmit={save}><fieldset disabled={busy}><label>ชื่อรายรับ / แหล่งที่มา<input name="description" defaultValue={income.description} maxLength={160} required autoFocus /></label><label>จำนวนเงิน (บาท)<input name="amount" type="number" min="0.01" max="99999999.99" step="0.01" inputMode="decimal" defaultValue={income.amount} required /></label><label>วันที่รับเงิน<input name="date" type="date" min="1900-01-01" max="2099-12-31" defaultValue={income.date.slice(0,10)} required /></label><label>เดือนที่นำเงินไปใช้<input name="budgetMonth" type="month" min="1900-01" max="2099-12" defaultValue={income.budgetMonth} required /></label><div className="income-edit-actions"><button type="submit" className="button primary">{busy ? "กำลังบันทึก…" : "บันทึกการแก้ไข"}</button><button type="button" className="button subtle" onClick={() => dialog.current?.close()}>ยกเลิก</button></div></fieldset>{error && <p className="form-error" role="alert">{error}</p>}</form></dialog></>;
}
