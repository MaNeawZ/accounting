import { z } from "zod";
import { categoryIdSchema } from "./category-schema";

export const MAX_SLIP_BYTES = 2 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const paymentMethods = { CASH: "เงินสด", BANK_TRANSFER: "โอนเงินจากธนาคาร" } as const;

export const expenseSchema = z.object({
  submissionId: z.uuid(),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER"], { error: "กรุณาเลือกวิธีชำระเงิน" }).default("BANK_TRANSFER"),
  description: z.string().trim().min(1, "กรุณาระบุชื่อรายการ").max(160, "ชื่อรายการต้องไม่เกิน 160 ตัวอักษร"),
  amount: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/, "กรุณาระบุจำนวนเงินไม่เกิน 99,999,999.99 บาท และทศนิยมไม่เกิน 2 ตำแหน่ง")
    .refine(value => Number(value) > 0, "จำนวนเงินต้องมากกว่า 0"),
  expenseDate: z.iso.date("กรุณาระบุวันที่ให้ถูกต้อง").refine(value => value >= "1900-01-01" && value <= "2099-12-31", "กรุณาระบุวันที่ระหว่างปี 1900–2099"),
  category: categoryIdSchema,
  notes: z.string().trim().max(1000, "หมายเหตุต้องไม่เกิน 1,000 ตัวอักษร"),
  ocrText: z.string().max(20000, "ข้อความจากสลิปยาวเกินไป"),
  reviewed: z.literal("on", { error: "กรุณาตรวจสอบข้อมูลและยืนยันก่อนบันทึก" }),
});

export function todayInBangkok() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function formatMoney(value: string | number) {
  return new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB" }).format(Number(value));
}

export function formatExpenseDate(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
}
