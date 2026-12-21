import { z } from "zod";
import { cents, money } from "./couple-math";

const decimal = /^\d{1,8}(?:\.\d{1,2})?$/;
const amount = z.string().regex(decimal, "จำนวนเงินไม่ถูกต้อง").refine(value => Number(value) > 0, "จำนวนเงินต้องมากกว่า 0");
const proof = z.object({
  submissionId: z.uuid(),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER"]),
  date: z.iso.date().refine(value => value >= "1900-01-01" && value <= "2099-12-31", "วันที่ไม่ถูกต้อง"),
  notes: z.string().trim().max(500),
});
const cashNotes = (value: z.infer<typeof proof>) => value.paymentMethod !== "CASH" || value.notes.length > 0;
const cashError = { message: "กรุณาระบุรายละเอียดการคืนเงินสด", path: ["notes"] };
export const repaymentSubmission = proof.extend({ entryId: z.uuid(), amount }).refine(cashNotes, cashError);

export const repaymentBatch = proof.extend({
  items: z.array(z.object({ entryId: z.uuid().toLowerCase(), amount, remaining: amount })).min(1),
  amount: z.string().regex(/^\d+\.\d{2}$/),
}).refine(cashNotes, cashError)
  .refine(({ items }) => new Set(items.map(item => item.entryId)).size === items.length, "มีรายการซ้ำ")
  .refine(({ items, amount }) => items.every(item => decimal.test(item.amount) && decimal.test(item.remaining) && cents(item.amount) <= cents(item.remaining))
    && money(items.reduce((sum, item) => sum + cents(item.amount), BigInt(0))) === amount, "ยอดรวมไม่ตรงกับรายการที่เลือก");
export type BatchItem = z.infer<typeof repaymentBatch>["items"][number];

export const repaymentReview = z.object({ action: z.enum(["approve", "reject", "cancel"]), id: z.uuid(), batchId: z.uuid().optional(), verified: z.boolean().optional(), note: z.string().trim().max(300).default("") }).refine(value => value.action !== "reject" || value.note.length > 0, { message: "กรุณาระบุเหตุผลที่ไม่ยืนยัน", path: ["note"] }).refine(value => value.action !== "approve" || value.verified === true, { message: "กรุณายืนยันว่าได้ตรวจสอบและรับเงินแล้ว", path: ["verified"] });
export const repaymentStatuses = { PENDING: "รอตรวจสอบ", APPROVED: "ยืนยันแล้ว", REJECTED: "ไม่ยืนยัน", CANCELLED: "ยกเลิกแล้ว" } as const;
