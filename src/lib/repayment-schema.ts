import { z } from "zod";
export const repaymentSubmission = z.object({
  entryId: z.uuid(), submissionId: z.uuid(),
  amount: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/, "จำนวนเงินไม่ถูกต้อง").refine(value => Number(value) > 0, "จำนวนเงินต้องมากกว่า 0"),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER"]),
  date: z.iso.date().refine(value => value >= "1900-01-01" && value <= "2099-12-31", "วันที่ไม่ถูกต้อง"),
  notes: z.string().trim().max(500),
}).refine(value => value.paymentMethod !== "CASH" || value.notes.length > 0, { message: "กรุณาระบุรายละเอียดการคืนเงินสด", path: ["notes"] });
export const repaymentReview = z.object({ action: z.enum(["approve", "reject", "cancel"]), id: z.uuid(), verified: z.boolean().optional(), note: z.string().trim().max(300).default("") }).refine(value => value.action !== "reject" || value.note.length > 0, { message: "กรุณาระบุเหตุผลที่ไม่ยืนยัน", path: ["note"] }).refine(value => value.action !== "approve" || value.verified === true, { message: "กรุณายืนยันว่าได้ตรวจสอบและรับเงินแล้ว", path: ["verified"] });
export const repaymentStatuses = { PENDING: "รอตรวจสอบ", APPROVED: "ยืนยันแล้ว", REJECTED: "ไม่ยืนยัน", CANCELLED: "ยกเลิกแล้ว" } as const;
