"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cents, money } from "@/lib/couple-math";
import { formatExpenseDate, formatMoney, paymentMethods } from "@/lib/expense-schema";
import type { OutstandingItem, PendingBatch } from "@/lib/repayment-batches";
import type { BatchItem } from "@/lib/repayment-schema";
import { Proof, Review, SubmitRepayment } from "./repayment-panel";

type Props = {
  partner: string; owed: string; items: OutstandingItem[]; pending: PendingBatch[]; legacy: boolean;
};

function PendingPayment({ batch, partner, done }: {
  batch: PendingBatch; partner: string; done: (message: string) => void;
}) {
  return <article id={`batch-${batch.batch_id}`} className="repayment-item batch-pending">
    <div className="repayment-heading">
      <div>
        <span className="badge pending">{batch.is_payer ? `รอ ${partner} ตรวจสอบ` : `${partner} ส่งเงินคืนให้คุณตรวจสอบ`}</span>
        <h3>{formatMoney(batch.amount)} · {batch.items.length} รายการ</h3>
        <p>{paymentMethods[batch.payment_method]} · {formatExpenseDate(batch.paid_date)}</p>
      </div>
    </div>
    <div className="batch-list">
      {batch.items.map(row => <div className="batch-row" key={row.id}>
        <span>{row.description}<small>{formatExpenseDate(row.date)}</small></span>
        <strong>{formatMoney(row.amount)}</strong>
      </div>)}
    </div>
    {batch.notes && <p className="repayment-notes">{batch.notes}</p>}
    {batch.payment_method === "BANK_TRANSFER" && <Proof id={batch.id} />}
    <Review item={batch} isPayer={batch.is_payer} done={done} />
  </article>;
}

const zero = BigInt(0);
function selectItems(items: OutstandingItem[], limit?: bigint) {
  const selection = new Map<string, BatchItem>();
  for (const item of items) {
    if (limit !== undefined && limit <= zero) break;
    const due = cents(item.remaining);
    const amount = limit !== undefined && due > limit ? limit : due;
    selection.set(item.id, { entryId: item.id, remaining: item.remaining, amount: money(amount) });
    if (limit !== undefined) limit -= amount;
  }
  return selection;
}

export function BatchRepayments({ partner, owed, items, pending, legacy }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState(new Map<string, BatchItem>());
  const [message, setMessage] = useState("");
  const waiting = items.reduce((sum, item) => sum + cents(item.pending), zero);
  const gross = items.reduce((sum, item) => sum + cents(item.remaining), zero);
  const net = cents(owed) > waiting ? cents(owed) - waiting : zero;
  const available = items.filter(item => cents(item.pending) === zero);
  const selectable = available.reduce((sum, item) => sum + cents(item.remaining), zero);
  const selected = Array.from(selection.values());
  const total = selected.reduce((sum, item) => sum + cents(item.amount), zero);
  const stale = available.filter(item => selection.get(item.id)?.remaining === item.remaining).length !== selected.length;
  const overLimit = legacy && total > net;

  function done(text: string) {
    setMessage(text);
    setOpen(false);
    setSelection(new Map());
    router.refresh();
  }
  function toggle(item: OutstandingItem) {
    const next = new Map(selection);
    if (next.has(item.id)) next.delete(item.id);
    else next.set(item.id, { entryId: item.id, remaining: item.remaining, amount: item.remaining });
    setSelection(next);
  }

  return <section className="panel batch-panel" id="repayments">
    <div className="repayment-heading">
      <div>
        <h2>คืนเงินให้แฟน</h2>
        <p>ยอดค้างตามรายการ · {items.length} รายการ</p>
        <strong className="batch-total">{formatMoney(money(gross))}</strong>
        {waiting > zero && <p>ในยอดนี้รอยืนยันอยู่ {formatMoney(money(waiting))}</p>}
      </div>
      {available.length > 0 && (!legacy || net > zero) && <button type="button" className="button primary"
        aria-expanded={open} onClick={() => { setOpen(!open); setMessage(""); }}>
        {open ? "ปิดรายการ" : "คืนเงินหลายรายการ"}
      </button>}
    </div>
    {gross > zero && <p className="muted">ยอดตามรายการยังไม่หักส่วนที่แฟนต้องคืนคุณ · ยอดสุทธิที่คุณต้องคืน {formatMoney(owed)}</p>}
    {legacy && <p className="couple-notice">มีเงินคืนเดิมที่ไม่ได้ผูกกับรายการ ส่งเพิ่มได้ไม่เกิน {formatMoney(money(net))}</p>}
    {message && <p className="success-message" role="status">{message}</p>}
    {open && <div className="batch-picker">
      <div className="batch-tools">
        <button type="button" className="button subtle" onClick={() => setSelection(selectItems(available))}>เลือกทั้งหมด ({available.length})</button>
        {net > zero && net < selectable && <button type="button" className="button subtle"
          onClick={() => setSelection(selectItems(available, net))}>เลือกตามยอดสุทธิ {formatMoney(money(net))}</button>}
        <button type="button" className="button subtle" disabled={!selected.length} onClick={() => setSelection(new Map())}>ล้างที่เลือก</button>
      </div>
      {net > zero && net < selectable && <p className="muted">เลือกตามยอดสุทธิจะเรียงจากรายการเก่าสุด หักยอดรอยืนยัน และคืนบางส่วนในรายการสุดท้ายได้</p>}
      <div className="batch-list">
        {items.map(item => {
          const chosen = selection.get(item.id);
          const locked = cents(item.pending) > zero;
          const partial = chosen && cents(chosen.amount) < cents(item.remaining);
          return <label className="batch-row" key={item.id}>
            <input type="checkbox" checked={!!chosen} disabled={locked} onChange={() => toggle(item)} />
            <span>{item.description}
              <small>{formatExpenseDate(item.date)} · {item.kind === "LOAN" ? "เงินยืม" : "แบ่งจ่าย"}
                {locked && " · รอยืนยัน"}{partial && ` · คืนบางส่วนจาก ${formatMoney(item.remaining)}`}
              </small>
            </span>
            <strong>{formatMoney(chosen?.amount ?? item.remaining)}</strong>
          </label>;
        })}
      </div>
      <div className="batch-subtotal" aria-live="polite">
        <span>เลือกแล้ว {selected.length} รายการ</span><strong>ยอดคืน {formatMoney(money(total))}</strong>
      </div>
      {stale && <p role="alert" className="form-error">รายการที่เลือกมีการเปลี่ยนแปลง กรุณาล้างที่เลือกและเลือกใหม่</p>}
      {overLimit && <p role="alert" className="form-error">ยอดเกินวงเงินที่ส่งคืนได้ กรุณาเลือกตามยอดสุทธิ</p>}
      {!legacy && total > net && <p className="couple-notice">ยอดที่เลือกสูงกว่ายอดสุทธิที่เหลือ {formatMoney(money(total - net))} เพราะยังไม่ได้หักยอดที่แฟนต้องคืนคุณ กรุณาตรวจยอดก่อนส่ง</p>}
      {selected.length > 0 && !stale && !overLimit && <SubmitRepayment
        data={{ items: selected, available: money(total), recipientName: partner }} done={done} />}
    </div>}
    {pending.map(batch => <PendingPayment key={batch.batch_id} batch={batch} partner={partner} done={done} />)}
  </section>;
}
