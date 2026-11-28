import { z } from "zod";

export type ExpenseCategory = { id: string; name: string };
export const categoryIdSchema = z.string().regex(/^(?:FOOD|DEBT|SUPPLIES|FUEL|CUSTOM_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/, "กรุณาเลือกประเภทรายจ่าย");
export const categoryNameSchema = z.string().transform(value => value.normalize("NFKC").trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1, "กรุณาระบุชื่อประเภท").max(60, "ชื่อประเภทต้องไม่เกิน 60 ตัวอักษร").regex(/^[^\p{Cc}\p{Cf}]+$/u, "ชื่อประเภทมีอักขระที่ไม่รองรับ"));
