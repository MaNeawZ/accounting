"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cents, entryLabels, money, splitShare } from "@/lib/couple-math";
import { formatMoney } from "@/lib/expense-schema";

async function post(data: Record<string, unknown>) {
  const response = await fetch("/api/couple", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "ทำรายการไม่สำเร็จ");
}
export function CoupleAction({ data, children, confirmation, danger = false }: { data: Record<string, unknown>; children: React.ReactNode; confirmation?: string; danger?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  async function act() {
    if (busy || pending || (confirmation && !window.confirm(confirmation))) return;
    setBusy(true); setError("");
    try { await post(data); startTransition(() => router.refresh()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  return <div><button type="button" className={`button ${danger ? "couple-danger" : "primary"}`} disabled={busy || pending} onClick={() => void act()}>{busy || pending ? "กำลังบันทึก…" : children}</button>{error && <p className="form-error" role="alert">{error}</p>}</div>;
}

export function CoupleInviteForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget;
    setBusy(true); setError(""); setSuccess("");
    try { await post({ action: "invite", email: new FormData(form).get("email") }); form.reset(); setSuccess("ส่งคำขอแล้ว ให้อีกฝ่ายเข้ามายอมรับที่เมนูบัญชีคู่"); router.refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="couple-form"><label>อีเมลบัญชีของแฟน<input type="email" name="email" placeholder="partner@example.com" maxLength={254} disabled={busy} required /></label><p className="couple-notice">เมื่อยอมรับ ทั้งสองคนจะเห็นรายจ่ายย้อนหลังและสลิปทั้งหมดของกันและกัน ผูกได้ครั้งละ 1 คน และยกเลิกได้ทุกเมื่อ</p><button className="button primary" disabled={busy}>{busy ? "กำลังส่ง…" : "ส่งคำขอผูกบัญชี"}</button>{error && <p className="form-error" role="alert">{error}</p>}{success && <p className="success-message" role="status">{success}</p>}</form>;
}

export function CoupleEntryForm({ today }: { today: string }) {
  const router = useRouter();
  const [kind, setKind] = useState("SAVING_IN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const submissionId = useRef("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget;
    if (!submissionId.current) submissionId.current = crypto.randomUUID();
    setBusy(true); setError(""); setSuccess("");
    try {
      await post({ ...Object.fromEntries(new FormData(form)), action: "entry", submissionId: submissionId.current });
      submissionId.current = ""; form.reset(); setSuccess("บันทึกแล้ว ยอดรวมของทั้งคู่จะอัปเดตทันที"); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="couple-form"><label>ประเภทรายการ<select name="kind" value={kind} disabled={busy} onChange={event => { setKind(event.target.value); submissionId.current = ""; }}>{Object.entries(entryLabels).filter(([key]) => key !== "SPLIT" && key !== "SETTLEMENT").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <p className="couple-notice">{kind === "INVEST" ? "ย้ายจากเงินเก็บร่วมไปเงินต้นลงทุน โดยไม่นับซ้ำเป็นเงินเก็บ" : kind === "RETURN" ? "ย้ายเงินต้นที่ได้รับคืนกลับเข้าเงินเก็บ ไม่รวมกำไรหรือขาดทุนตลาด" : kind === "SETTLEMENT" ? "บันทึกเงินที่คุณจ่ายคืนให้อีกฝ่าย ยอดต้องไม่เกินหนี้สุทธิที่คุณค้าง" : kind === "LOAN" ? "คุณให้แฟนยืมเงิน ยอดนี้จะรวมในหนี้ที่แฟนต้องคืนคุณ" : "บันทึกเงินที่คุณเพิ่มหรือถอนจากกองเงินเก็บร่วม ยอดนี้มาจากการบันทึก ไม่เชื่อมต่อธนาคาร"}</p>
    <div className="couple-form-row"><label>จำนวนเงิน (บาท)<input name="amount" type="number" inputMode="decimal" min="0.01" max="99999999.99" step="0.01" disabled={busy} required /></label><label>วันที่<input name="date" type="date" defaultValue={today} disabled={busy} required /></label></div><label>รายละเอียด<input name="description" placeholder="เช่น เงินเก็บเดือนนี้ หรือคืนค่าอาหาร" maxLength={160} disabled={busy} required /></label><button className="button primary" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกรายการของฉัน"}</button>{error && <p className="form-error" role="alert">{error}</p>}{success && <p className="success-message" role="status">{success}</p>}</form>;
}

export function SplitExpense({ id, amount, share, sharePercent, locked = false, pendingCount = 0, paidAmount = "0" }: { id: string; amount: string; share: string | null; sharePercent: string | null; locked?: boolean; pendingCount?: number; paidAmount?: string }) {
  const router = useRouter();
  const [byAmount, setByAmount] = useState(share !== null && sharePercent === null);
  const [baht, setBaht] = useState(share ?? "");
  const [percent, setPercent] = useState(sharePercent ?? "50");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = byAmount ? baht : percent;
  const valid = /^\d{1,8}(?:\.\d{1,2})?$/.test(input);
  const tooHigh = valid && (byAmount ? cents(input) > cents(amount) : Number(input) > 100);
  const suggestion = valid && !tooHigh ? (byAmount ? input : splitShare(amount, Number(input))) : null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || suggestion === null) return;
    setBusy(true); setError("");
    try {
      const portion = byAmount ? { partnerAmount: baht } : { partnerPercent: Number(percent) };
      await post({ action: "split", submissionId: crypto.randomUUID(), expenseId: id, ...portion });
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  if (locked) return <div className="couple-split"><strong>ส่วนของแฟน {formatMoney(share ?? "0")}</strong><span>{pendingCount > 0 ? "มีหลักฐานรอให้ตรวจสอบ" : `ยืนยันคืนแล้ว ${formatMoney(paidAmount)}`}</span><Link className="finance-link" href={`/expenses/${id}#repayment`}>{pendingCount > 0 ? "ตรวจสอบการคืนเงิน" : "ดูการคืนเงิน"}</Link></div>;
  return <form className="couple-split" onSubmit={submit}>
    <div className="split-mode" role="group" aria-label="วิธีแบ่งค่าใช้จ่าย">
      <button type="button" aria-pressed={!byAmount} disabled={busy}
        onClick={() => { setByAmount(false); setError(""); }}>เปอร์เซ็นต์</button>
      <button type="button" aria-pressed={byAmount} disabled={busy}
        onClick={() => { setByAmount(true); setError(""); }}>จำนวนเงิน</button>
    </div>
    <label>ส่วนที่แฟนรับผิดชอบ {byAmount ? "(บาท)" : "(%)"}
      <input aria-label={byAmount ? "ส่วนที่แฟนรับผิดชอบเป็นบาท" : "ส่วนที่แฟนรับผิดชอบเป็นเปอร์เซ็นต์"}
        type="number" inputMode="decimal" min="0" max={byAmount ? amount : "100"} step="0.01"
        placeholder={byAmount ? "0.00" : "50"} value={input} required disabled={busy}
        onChange={event => {
          if (byAmount) setBaht(event.target.value);
          else setPercent(event.target.value);
          setError("");
        }} />
    </label>
    <span aria-live="polite">
      {suggestion !== null ? <>แฟน {formatMoney(suggestion)} · ฉัน {formatMoney(money(cents(amount) - cents(suggestion)))}</>
        : tooHigh ? (byAmount ? `ส่วนของแฟนต้องไม่เกิน ${formatMoney(amount)}` : "สัดส่วนต้องไม่เกิน 100%")
        : input ? "กรอกค่าตั้งแต่ 0 ทศนิยมไม่เกิน 2 ตำแหน่ง" : `ยอดรวม ${formatMoney(amount)}`}
    </span>
    <button className="button primary" disabled={busy || suggestion === null}>
      {busy ? "กำลังบันทึก…" : share === null ? "แบ่งค่าใช้จ่าย" : "บันทึกส่วนแบ่ง"}
    </button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>;
}
