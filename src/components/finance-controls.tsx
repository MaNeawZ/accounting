"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { periods } from "@/lib/dashboard-utils";

async function send(data: Record<string, unknown>) {
  const response = await fetch("/api/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "ทำรายการไม่สำเร็จ");
  window.dispatchEvent(new Event("notifications-changed"));
}
export function DashboardFilters({ range, admin, scope, selected, users, incomeBasis }: { range: { period: string; date: string; start: string; end: string }; admin: boolean; scope: string; selected: string; users: { id: string; name: string }[]; incomeBasis: string }) {
  const [period, setPeriod] = useState(range.period);
  const [view, setView] = useState(scope);
  return <form className="panel dashboard-filters" method="get"><label>ช่วงข้อมูล<select name="period" value={period} onChange={e => setPeriod(e.target.value)}>{Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>{period === "custom" ? <><label>วันที่เริ่มต้น<input type="date" name="start" defaultValue={range.start} required /></label><label>วันที่สิ้นสุด<input type="date" name="end" defaultValue={range.end} required /></label></> : <label>วันที่อ้างอิง<input name="date" type="date" defaultValue={range.date} required /></label>}{admin && <><label>ข้อมูลที่แสดง<select name="scope" value={view} onChange={e => setView(e.target.value)}><option value="mine">ของฉัน</option><option value="all">ทุกผู้ใช้งาน</option></select></label>{view === "all" && <label>ผู้ใช้งาน<select name="userId" defaultValue={selected}><option value="">ทุกคน</option>{users.map(user => <option value={user.id} key={user.id}>{user.name}</option>)}</select></label>}</>}{(period === "month" || period === "year") && <label>จัดรายรับ–รายจ่ายตาม<select name="incomeBasis" defaultValue={incomeBasis}><option value="budget">รอบงบเดือนที่นำเงินไปใช้</option><option value="received">วันที่รับ / จ่ายจริง</option></select></label>}<button className="button primary">แสดงข้อมูล</button></form>;
}

type FormKind = "income" | "foodBudget" | "budget" | "goal" | "goalEntry";
export function FinanceForm({ kind, today, month, goalId, budgetAmount }: { kind: FormKind; today?: string; month?: string; goalId?: string; budgetAmount?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const submissionId = useRef("");
  const incomeMonth = useRef<HTMLInputElement>(null), monthChanged = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget;
    if (!submissionId.current) submissionId.current = crypto.randomUUID();
    const fields = Object.fromEntries(new FormData(form));
    setBusy(true); setError(""); setSuccess("");
    try {
      await send({ ...fields, action: kind, submissionId: submissionId.current, ...(goalId ? { goalId } : {}) });
      submissionId.current = ""; if (kind !== "budget" && kind !== "foodBudget") form.reset(); monthChanged.current = false; setSuccess("บันทึกเรียบร้อยแล้ว");
      if (kind === "foodBudget" && fields.month !== month) router.push(`/dashboard?period=month&date=${fields.month}-01#food-budget`);
      else router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="finance-form"><fieldset disabled={busy}>
    {kind === "income" && <><label>ชื่อรายรับ / แหล่งที่มา<input name="description" maxLength={160} placeholder="เช่น เงินเดือน หรือรายได้เสริม" required /></label><div className="finance-form-row"><label>จำนวนเงิน (บาท)<input name="amount" type="number" min="0.01" max="99999999.99" step="0.01" inputMode="decimal" required /></label><label>วันที่รับเงิน<input name="date" type="date" defaultValue={today} onChange={event => { if (!monthChanged.current && incomeMonth.current) incomeMonth.current.value=event.target.value.slice(0,7); }} required /></label></div><label>เดือนที่นำเงินไปใช้<input ref={incomeMonth} name="budgetMonth" type="month" min="1900-01" max="2099-12" defaultValue={today?.slice(0,7)} onChange={() => { monthChanged.current=true; }} required /></label><p className="muted">เช่น รับเงินจริง 29 พฤศจิกายน แต่เลือกงบใช้เดือนธันวาคมได้</p></>}
    {kind === "budget" && <><label>เดือนที่ตั้งงบ<input name="month" type="month" defaultValue={month} required /></label><label>งบรายจ่ายทั้งเดือน (บาท)<input name="amount" type="number" min="0.01" max="99999999.99" step="0.01" defaultValue={budgetAmount} required /></label></>}
    {kind === "foodBudget" && <><label>เดือนที่ตั้งงบของกิน<input name="month" type="month" defaultValue={month} required /></label><label>งบของกินต่อวัน (บาท)<input name="amount" type="number" min="0.01" max="99999999.99" step="0.01" defaultValue={budgetAmount} placeholder="เช่น 200" required /></label></>}{kind === "goal" && <><label>ชื่อเป้าหมาย<input name="name" placeholder="เช่น เงินสำรองฉุกเฉิน หรือท่องเที่ยว" maxLength={100} required /></label><label>ยอดเป้าหมาย (บาท)<input name="target" type="number" min="0.01" max="99999999.99" step="0.01" required /></label><label>วันที่ตั้งใจทำให้สำเร็จ (ถ้ามี)<input name="dueDate" type="date" /></label></>}
    {kind === "goalEntry" && <><label>รายการเงินออม<select name="direction"><option value="ADD">เพิ่มยอดสะสม</option><option value="WITHDRAW">ถอน / ลดยอดสะสม</option></select></label><label>จำนวนเงิน (บาท)<input name="amount" type="number" min="0.01" max="99999999.99" step="0.01" required /></label></>}
    <button className="button primary">{busy ? "กำลังบันทึก…" : kind === "income" ? "บันทึกรายรับ" : (kind === "budget" || kind === "foodBudget") ? "บันทึกงบของฉัน" : kind === "goal" ? "สร้างเป้าหมายของฉัน" : "บันทึกยอดสะสม"}</button>
  </fieldset>{error && <p className="form-error" role="alert">{error}</p>}{success && <p className="finance-success" role="status">{success}</p>}</form>;
}
export function FinanceDelete({ action, id, label }: { action: "deleteIncome" | "deleteGoal"; id: string; label: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [pending, startTransition] = useTransition(); const [error, setError] = useState("");
  async function remove() {
    if (busy || pending || !window.confirm(`ลบ “${label}” ใช่หรือไม่? ข้อมูลที่เกี่ยวข้องจะถูกลบและคำนวณยอดใหม่`)) return;
    setBusy(true); setError("");
    try { await send({ action, id }); startTransition(() => router.refresh()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  return <div><button className="button finance-delete" type="button" disabled={busy || pending} onClick={() => void remove()}>{busy || pending ? "กำลังลบ…" : "ลบ"}</button>{error && <p role="alert" className="form-error">{error}</p>}</div>;
}
