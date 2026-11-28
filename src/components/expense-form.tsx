"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Worker } from "tesseract.js";
import { MAX_SLIP_BYTES, todayInBangkok } from "@/lib/expense-schema";
import type { ExpenseCategory } from "@/lib/category-schema";
import { CategorySelect } from "./category-select";
import { parseSlip } from "@/lib/slip-parser";

async function prepareImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("รองรับเฉพาะรูป JPG, PNG และ WebP");
  if (file.size > 15 * 1024 * 1024) throw new Error("รูปต้นฉบับต้องไม่เกิน 15 MB");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 25000000) throw new Error("รูปมีความละเอียดสูงเกินไป กรุณาครอบเฉพาะสลิป");
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("เบราว์เซอร์นี้ไม่รองรับการอ่านภาพ");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("เตรียมรูปไม่สำเร็จ")), "image/jpeg", 0.85));
    if (blob.size > MAX_SLIP_BYTES) throw new Error("รูปยังใหญ่เกินไป กรุณาครอบเฉพาะส่วนสลิปแล้วลองใหม่");
    return new File([blob], "slip.jpg", { type: "image/jpeg" });
  } finally { bitmap.close(); }
}

export function ExpenseForm({ categories }: { categories: ExpenseCategory[] }) {
  const router = useRouter();
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "BANK_TRANSFER">("BANK_TRANSFER");
  const [slip, setSlip] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [ocrText, setOcrText] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const worker = useRef<Promise<Worker> | null>(null);
  const active = useRef(true);
  const busy = useRef(false);
  const submitting = useRef(false);
  const submissionId = useRef("");

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      void worker.current?.then(instance => instance.terminate()).catch(() => {});
      worker.current = null;
    };
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function readSlip(file: File) {
    if (busy.current || submitting.current) return;
    busy.current = true;
    setReading(true); setReviewed(false); setError(""); setMessage("กำลังเตรียมรูป…"); setProgress(0);
    setSlip(null); setPreview(""); setOcrText(""); setDescription(""); setAmount(""); setDate("");
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const prepared = await prepareImage(file);
      if (!active.current) return;
      setSlip(prepared); setPreview(URL.createObjectURL(prepared));
      submissionId.current = crypto.randomUUID();
      setMessage("กำลังโหลดตัวอ่านภาษาไทยและอังกฤษ ครั้งแรกอาจใช้เวลาสักครู่…");
      const job = async () => {
        const { createWorker } = await import("tesseract.js");
        if (!active.current) throw new Error("ยกเลิกการอ่าน");
        if (!worker.current) worker.current = createWorker(["tha", "eng"], 1, {
          workerPath: `${location.origin}/ocr/worker.min.js`,
          corePath: `${location.origin}/ocr/core`,
          langPath: `${location.origin}/ocr/lang`,
          workerBlobURL: false,
          errorHandler: () => { /* Recognition failures are handled by the promise and timeout below. */ },
          logger: status => {
            if (active.current && status.status === "recognizing text") {
              setMessage("กำลังอ่านข้อความจากสลิป…"); setProgress(Math.round(status.progress * 100));
            }
          },
        });
        const instance = await worker.current;
        return instance.recognize(prepared);
      };
      const result = await Promise.race([job(), new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error("อ่านสลิปนานเกินไป กรุณาลองใหม่หรือกรอกข้อมูลเอง")), 120000); })]);
      if (!active.current) return;
      const text = result.data.text.slice(0, 20000);
      const suggestion = parseSlip(text);
      setOcrText(text); setDescription(suggestion.description); setAmount(suggestion.amount); setDate(suggestion.expenseDate);
      setProgress(100);
      setMessage(text.trim() ? "อ่านสลิปแล้ว โปรดตรวจยอดเงิน วันที่ และชื่อรายการก่อนบันทึก" : "ไม่พบข้อความในสลิป สามารถกรอกข้อมูลจากรูปเองได้");
    } catch (cause) {
      void worker.current?.then(instance => instance.terminate()).catch(() => {});
      worker.current = null;
      if (active.current) { setError(cause instanceof Error ? cause.message : "อ่านสลิปไม่สำเร็จ สามารถกรอกข้อมูลเองได้"); setMessage("หากมีภาพตัวอย่างแล้ว สามารถกรอกข้อมูลเองและบันทึกได้"); }
    } finally {
      clearTimeout(timeout);
      busy.current = false;
      if (active.current) setReading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((paymentMethod === "BANK_TRANSFER" && !slip) || busy.current || submitting.current) return;
    submitting.current = true; setSaving(true); setError("");
    const data = new FormData(event.currentTarget);
    if (!submissionId.current) submissionId.current = crypto.randomUUID();
    data.set("paymentMethod", paymentMethod);
    if (paymentMethod === "BANK_TRANSFER" && slip) data.set("slip", slip);
    data.set("submissionId", submissionId.current); data.set("ocrText", paymentMethod === "CASH" ? "" : ocrText);
    try {
      const response = await fetch("/api/expenses", { method: "POST", body: data });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "บันทึกไม่สำเร็จ กรุณาลองใหม่");
      window.dispatchEvent(new Event("notifications-changed"));
      router.push(`/expenses/${result.id}?saved=1`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่");
      submitting.current = false; setSaving(false);
    }
  }

  return <form className="expense-entry" onSubmit={submit} onChange={() => { if (reviewed) setReviewed(false); }}>
    <fieldset className="panel payment-methods" disabled={reading || saving}><legend>วิธีชำระเงิน</legend>{([['CASH', 'เงินสด'], ['BANK_TRANSFER', 'โอนเงินจากธนาคาร']] as const).map(([value, label]) => <label key={value} className={paymentMethod === value ? "selected" : ""}><input type="radio" name="paymentMethod" value={value} checked={paymentMethod === value} onChange={() => {
      setPaymentMethod(value); setReviewed(false); setError(""); setMessage(""); setSlip(null); setPreview(""); setOcrText(""); submissionId.current = "";
      if (value === "CASH" && !date) setDate(todayInBangkok());
    }} /><span>{label}</span></label>)}</fieldset>
    {paymentMethod === "BANK_TRANSFER" ?
    <section className="panel slip-upload-panel"><div className="section-heading"><span className="step-label">1</span><div><h2>อัปโหลดสลิป</h2><p>รูปใบเสร็จหรือสลิปโอนเงินของคุณ</p></div></div>
      <label className={`slip-dropzone ${preview ? "has-preview" : ""}`} htmlFor="slip-file">
        {/* eslint-disable-next-line @next/next/no-img-element -- local object URL, never sent to an image optimizer */}
        {preview ? <img src={preview} alt="ตัวอย่างสลิปที่เลือก" /> : <><span className="upload-symbol" aria-hidden="true">＋</span><strong>เลือกรูปสลิป</strong><span>JPG, PNG หรือ WebP ขนาดไม่เกิน 15 MB</span></>}
      </label>
      <input id="slip-file" className="slip-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={reading || saving} onChange={event => { const file = event.target.files?.[0]; if (file) void readSlip(file); event.target.value = ""; }} />
      <p className="field-hint">ระบบจะย่อรูปให้อัตโนมัติและอ่านข้อความภาษาไทย / อังกฤษ รูปจะถูกส่งไปเก็บเมื่อคุณกดบันทึกเท่านั้น</p>
      {reading && <div className="ocr-progress" role="status"><progress max={100} value={progress} /><span>{message} {progress > 0 ? `${progress}%` : ""}</span></div>}
      {!reading && message && <p className="ocr-message" role="status">{message}</p>}
      {ocrText && <details className="ocr-details"><summary>ดูข้อความที่อ่านได้จากสลิป</summary><pre>{ocrText}</pre></details>}
    </section> : <section className="panel cash-entry-note"><span className="status-icon" aria-hidden="true">฿</span><h2>บันทึกเงินสด</h2><p>กรอกชื่อรายการ จำนวนเงิน วันที่ และประเภทค่าใช้จ่ายได้เลย โดยไม่ต้องแนบรูปสลิป</p></section>}
    <section className="panel"><div className="section-heading"><span className="step-label">{paymentMethod === "CASH" ? "1" : "2"}</span><div><h2>ตรวจสอบและบันทึก</h2><p>{paymentMethod === "CASH" ? "กรอกข้อมูลรายจ่ายเงินสดและตรวจสอบก่อนบันทึก" : "ข้อมูลที่อ่านได้อาจคลาดเคลื่อน กรุณาตรวจเทียบกับรูป"}</p></div></div>
      <fieldset className="expense-fields" disabled={reading || saving}>
        <label htmlFor="description">ชื่อรายการ / ร้านค้า / ผู้รับ<input id="description" name="description" value={description} onChange={e => setDescription(e.target.value)} placeholder="เช่น อาหารกลางวัน หรือชื่อผู้รับเงิน" maxLength={160} required /></label>
        <div className="form-row"><label htmlFor="amount">จำนวนเงิน (บาท)<input id="amount" name="amount" value={amount} onChange={e => setAmount(e.target.value)} type="number" inputMode="decimal" min="0.01" max="99999999.99" step="0.01" placeholder="0.00" required /></label><label htmlFor="expenseDate">วันที่จ่ายเงิน<input id="expenseDate" name="expenseDate" type="date" value={date} onChange={e => setDate(e.target.value)} required /></label></div>
        <CategorySelect options={categories} allowCreate required onSelectionChange={() => setReviewed(false)} />
        <label htmlFor="notes">หมายเหตุ <span className="optional">(ถ้ามี)</span><textarea id="notes" name="notes" placeholder="รายละเอียดเพิ่มเติมของรายจ่าย" rows={3} maxLength={1000} /></label>
      </fieldset>
      <label className="review-checkbox"><input name="reviewed" type="checkbox" checked={reviewed} disabled={reading || saving || (paymentMethod === "BANK_TRANSFER" && !slip)} onChange={e => { e.stopPropagation(); setReviewed(e.target.checked); }} required /><span>{paymentMethod === "CASH" ? "ตรวจสอบยอดเงิน วันที่ และข้อมูลรายจ่ายแล้ว" : "ตรวจสอบยอดเงิน วันที่ และข้อมูลกับรูปสลิปแล้ว"}</span></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button primary full save-expense" disabled={(paymentMethod === "BANK_TRANSFER" && !slip) || reading || saving || !reviewed}>{saving ? "กำลังบันทึกรายจ่าย…" : reading ? "กำลังอ่านสลิป…" : "บันทึกรายจ่าย"}</button>
      <p className="privacy-note">ข้อมูลนี้ดูได้เฉพาะคุณ Admin และคู่ที่คุณยอมรับการผูกบัญชี</p>
    </section>
  </form>;
}
