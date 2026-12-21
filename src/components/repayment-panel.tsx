"use client";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { RepaymentData, Repayment } from "@/lib/repayments";
import { repaymentStatuses, type BatchItem } from "@/lib/repayment-schema";
import { formatMoney, formatExpenseDate, todayInBangkok, paymentMethods } from "@/lib/expense-schema";
import { prepareImage } from "@/lib/client-slip";
import "./repayment.css";

async function send(body: FormData | Record<string, unknown>) {
  const form = body instanceof FormData;
  const response = await fetch("/api/repayments", { method: "POST", ...(form ? { body } : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || "ทำรายการไม่สำเร็จ");
  window.dispatchEvent(new Event("notifications-changed"));
}
type Payment = Pick<RepaymentData, "recipientName" | "available"> & ({ entryId: string } | { items: BatchItem[] });
export function SubmitRepayment({ data, done }: { data: Payment; done: (message: string, firstPage?: boolean) => void }) {
  const [method, setMethod] = useState<"BANK_TRANSFER" | "CASH">("BANK_TRANSFER");
  const [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false), [preparing, setPreparing] = useState(false), [error, setError] = useState("");
  const submissionId = useRef("");
  const previousSelection = useRef("");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  async function choose(input: File | undefined) {
    setFile(null); setPreview(""); setError(""); submissionId.current = ""; if (!input) return;
    setPreparing(true);
    try { const prepared = await prepareImage(input); if (mounted.current) { setFile(prepared); setPreview(URL.createObjectURL(prepared)); } }
    catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "เตรียมรูปไม่สำเร็จ"); }
    finally { if (mounted.current) setPreparing(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || preparing) return;
    if (method === "BANK_TRANSFER" && !file) { setError("กรุณาแนบสลิปโอนเงิน"); return; }
    setBusy(true); setError("");
    const items = "items" in data ? JSON.stringify(data.items) : "";
    if (!submissionId.current || previousSelection.current !== items) submissionId.current = crypto.randomUUID();
    previousSelection.current = items;
    const form = new FormData(event.currentTarget);
    if (items) form.set("items", items);
    else if ("entryId" in data) form.set("entryId", data.entryId);
    form.set("submissionId", submissionId.current); form.set("paymentMethod", method);
    if (file && method === "BANK_TRANSFER") form.set("slip", file);
    try { await send(form); done(`ส่งให้ ${data.recipientName} ตรวจสอบแล้ว ยอดค้างจะลดเมื่อผู้รับกดยืนยัน`, true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "ส่งไม่สำเร็จ"); setBusy(false); }
  }
  return <form className="repayment-form" onSubmit={submit} onChange={() => { submissionId.current = ""; }}><h3>ส่งการคืนเงินให้ {data.recipientName} ตรวจสอบ</h3><fieldset disabled={busy || preparing}><legend>คืนเงินด้วย</legend><div className="repayment-methods"><label><input type="radio" name="repaymentMethod" checked={method === "BANK_TRANSFER"} onChange={() => { setMethod("BANK_TRANSFER"); setError(""); }} />โอนเงินจากธนาคาร</label><label><input type="radio" name="repaymentMethod" checked={method === "CASH"} onChange={() => { setMethod("CASH"); setFile(null); setPreview(""); setError(""); }} />เงินสด</label></div><div className="repayment-fields"><label>จำนวนเงินที่คืน (บาท)<input name="amount" type="number" min="0.01" max={data.available} step="0.01" {...("items" in data ? { readOnly: true, value: data.available } : { defaultValue: data.available })} required /></label><label>วันที่คืนเงิน<input name="date" type="date" defaultValue={todayInBangkok()} required /></label><label className="repayment-wide">รายละเอียดการคืนเงิน{method === "CASH" ? "สด" : " (ถ้ามี)"}<textarea name="notes" maxLength={500} rows={2} required={method === "CASH"} placeholder={method === "CASH" ? "เช่น คืนเงินสดค่าน้ำให้แล้ว" : "หมายเหตุประกอบสลิป"} /></label>{method === "BANK_TRANSFER" && <div className="repayment-wide"><label>สลิปโอนเงิน<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => void choose(event.target.files?.[0])} required={!file} /></label>{preparing && <p role="status">กำลังเตรียมรูป…</p>}{preview && <Image className="repayment-proof" src={preview} width={640} height={900} unoptimized alt="สลิปที่จะส่งให้ผู้รับตรวจสอบ" />}</div>}</div><p className="muted">บันทึกครั้งนี้เป็นการส่งตรวจสอบ ยังไม่ถือว่าคืนสำเร็จจนกว่าผู้รับยืนยัน</p><button className="button primary" disabled={busy || preparing}>{busy ? "กำลังบันทึก…" : "บันทึกและส่งให้ตรวจสอบ"}</button></fieldset>{error && <p className="form-error" role="alert">{error}</p>}</form>;
}
export function Proof({ id }: { id: string }) {
  const [visible, setVisible] = useState(false);
  return <div><button type="button" className="button subtle" onClick={() => setVisible(value => !value)}>{visible ? "ซ่อนสลิป" : "ดูสลิปโอนเงิน"}</button>{visible && <div><Image className="repayment-proof" src={`/api/repayments/${id}/slip`} width={640} height={900} unoptimized alt="สลิปคืนเงินสำหรับตรวจสอบ" /><a className="finance-link" href={`/api/repayments/${id}/slip`} target="_blank" rel="noreferrer">เปิดสลิปขนาดเต็ม</a></div>}</div>;
}
export function Review({ item, isPayer, done }: { item: Pick<Repayment, "id" | "payment_method" | "batch_id">; isPayer: boolean; done: (message: string) => void }) {
  const [verified, setVerified] = useState(false), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function act(action: "approve" | "reject" | "cancel") {
    if (busy) return; setBusy(true); setError("");
    try { await send({ action, id: item.id, batchId: item.batch_id ?? undefined, verified, note }); done(action === "approve" ? "ยืนยันรับเงินแล้ว ยอดค้างและภาพรวมการเงินอัปเดตเรียบร้อย" : action === "reject" ? "บันทึกไม่ยืนยันแล้ว ผู้ส่งสามารถส่งหลักฐานใหม่ได้" : "ยกเลิกการส่งตรวจสอบแล้ว"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "ทำรายการไม่สำเร็จ"); setBusy(false); }
  }
  return <div className="repayment-review">{isPayer ? <button type="button" className="button subtle" disabled={busy} onClick={() => void act("cancel")}>ยกเลิกคำขอของฉัน</button> : <><label className="repayment-confirm"><input type="checkbox" checked={verified} onChange={event => setVerified(event.target.checked)} disabled={busy} />{item.payment_method === "CASH" ? "ฉันได้รับเงินสดจำนวนนี้แล้ว" : "ฉันตรวจสอบสลิปและได้รับเงินโอนจำนวนนี้แล้ว"}</label><label>เหตุผลกรณีไม่ยืนยัน<textarea maxLength={300} value={note} onChange={event => setNote(event.target.value)} disabled={busy} rows={2} /></label><div className="repayment-actions"><button type="button" className="button primary" disabled={busy || !verified} onClick={() => void act("approve")}>{item.batch_id ? "ยืนยันรับเงินทั้งชุด" : "ยืนยันว่าได้รับเงินแล้ว"}</button><button type="button" className="button reject" disabled={busy || !note.trim()} onClick={() => void act("reject")}>ไม่ยืนยัน</button></div></>}{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
export function RepaymentPanel({ initialData, expenseId, entryId }: { initialData: RepaymentData | null; expenseId?: string; entryId?: string }) {
  const [data, setData] = useState(initialData), [page, setPage] = useState(1), [message, setMessage] = useState(""), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const query = new URLSearchParams({ ...(expenseId ? { expenseId } : { entryId: entryId! }), page: String(page) }).toString();
  const refresh = useCallback(async () => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    try { const response = await fetch(`/api/repayments?${query}`, { cache: "no-store", signal: controller.signal }); if (response.status === 404 || response.status === 401 || response.status === 403) { setData(null); return; } if (!response.ok) throw new Error("ดึงข้อมูลการคืนเงินไม่สำเร็จ"); const updated = await response.json(); if (!controller.signal.aborted) { setData(updated); setMessage(""); setError(""); } }
    catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); }
  }, [query]);
  useEffect(() => {
    const check = () => { if (document.visibilityState === "visible") void refresh(); };
    check(); const timer = window.setInterval(check, 10000); window.addEventListener("focus", check); document.addEventListener("visibilitychange", check);
    return () => { active.current?.abort(); window.clearInterval(timer); window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, [refresh]);
  function done(text: string, firstPage = false) { if (firstPage && page !== 1) { setMessage(text); setPage(1); } else void refresh().then(() => setMessage(text)); }
  if (!data) return null;
  return <section id="repayment" className="panel repayment-panel"><div className="repayment-heading"><div><span className="eyebrow">REPAYMENT VERIFICATION</span><h2>{data.kind === "SPLIT" ? "คืนเงินส่วนแบ่งรายการนี้" : "คืนเงินยืมรายการนี้"}</h2><p>{data.payerName} คืนให้ {data.recipientName} · {data.description}</p></div>{data.remaining === "0.00" && <span className="badge approved">{data.share === "0.00" ? "ไม่มีส่วนที่ต้องคืน" : "ยืนยันคืนครบแล้ว"}</span>}</div><div className="repayment-summary"><div><span>ส่วนที่ต้องคืน</span><strong>{formatMoney(data.share)}</strong></div><div><span>ผู้รับยืนยันแล้ว</span><strong>{formatMoney(data.paid)}</strong></div><div><span>รอตรวจสอบ</span><strong>{formatMoney(data.pending)}</strong></div><div><span>คงเหลือตามรายการ</span><strong>{formatMoney(data.remaining)}</strong></div></div>{data.legacy !== "0.00" && <p className="couple-notice">มีเงินคืนเดิมแบบยอดรวม {formatMoney(data.legacy)} ซึ่งยังไม่ผูกกับรายการ ยอดคงเหลือข้างต้นนับเฉพาะเงินคืนที่ผูกกับรายการนี้ ระบบจำกัดการส่งคืนใหม่ตามหนี้สุทธิเพื่อป้องกันคืนซ้ำ กรุณาตรวจประวัติเดิมด้วย</p>}{message && <p className="success-message" role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}{data.isPayer && data.available !== "0.00" && data.pending === "0.00" && <SubmitRepayment key={`${data.entryId}:${data.remaining}:${data.available}`} data={data} done={done} />}{data.pending !== "0.00" && <p className="repayment-pending-note">{data.isPayer ? `ส่งให้ ${data.recipientName} ตรวจสอบแล้ว` : "มีหลักฐานคืนเงินรอให้คุณตรวจสอบด้านล่าง"} · ยอดค้างจะลดหลังผู้รับยืนยันเท่านั้น</p>}{data.isPayer && data.available === "0.00" && data.remaining !== "0.00" && data.pending === "0.00" && <p className="muted">ไม่มีหนี้สุทธิที่ส่งคืนเพิ่มได้ กรุณาตรวจสอบเงินคืนเดิมในสมุดร่วม</p>}<h3>ประวัติการส่งคืนเงิน</h3><div className="repayment-history">{data.requests.map(item => <article className="repayment-item" key={item.id}><div className="repayment-heading"><strong>{formatMoney(item.amount)} · {paymentMethods[item.payment_method]}</strong><span className={`badge ${item.status === "APPROVED" ? "approved" : item.status === "PENDING" ? "pending" : "rejected"}`}>{repaymentStatuses[item.status]}</span></div><p>วันที่คืนเงิน {formatExpenseDate(item.paid_date)}</p>{item.notes && <p className="repayment-notes">{item.notes}</p>}{item.has_slip && <Proof id={item.id} />}{item.reviewed_at && <p className="muted">{item.status === "CANCELLED" ? "ยกเลิก" : "ตรวจสอบ"}เมื่อ {new Date(item.reviewed_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}</p>}{item.review_note && <p className="repayment-notes">หมายเหตุ: {item.review_note}</p>}{item.batch_id && <p className="muted">คืนเงินแบบรวมรายการ</p>}{item.status === "PENDING" && (item.batch_id ? <a className="button subtle" href={`/couple#batch-${item.batch_id}`}>ตรวจสอบการคืนเงินทั้งชุด</a> : <Review item={item} isPayer={data.isPayer} done={done} />)}</article>)}</div>{!data.requests.length && <p className="muted">ยังไม่มีการส่งคืนเงินสำหรับรายการนี้</p>}<div className="pagination"><span>หน้า {page} · {data.total} รายการ</span>{page > 1 && <button className="button subtle" type="button" onClick={() => setPage(value => value - 1)}>ก่อนหน้า</button>}{page * 25 < data.total && <button className="button subtle" type="button" onClick={() => setPage(value => value + 1)}>ถัดไป</button>}</div></section>;
}
