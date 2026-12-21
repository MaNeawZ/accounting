import { z } from "zod";

const amount = z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/, "จำนวนเงินไม่ถูกต้อง").refine(value => Number(value) > 0, "จำนวนเงินต้องมากกว่า 0");
const date = z.iso.date().refine(value => value >= "1900-01-01" && value <= "2099-12-31", "วันที่ไม่ถูกต้อง");
export const coupleActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("invite"), email: z.email().trim().toLowerCase().max(254) }),
  z.object({ action: z.literal("respond"), id: z.uuid(), accept: z.boolean() }),
  z.object({ action: z.literal("end"), id: z.uuid() }),
  z.object({ action: z.literal("remove"), id: z.uuid() }),
  z.object({ action: z.literal("entry"), submissionId: z.uuid(), kind: z.enum(["LOAN", "SAVING_IN", "SAVING_OUT", "INVEST", "RETURN"]), amount, description: z.string().trim().min(1).max(160), date }),
  z.object({
    action: z.literal("split"), submissionId: z.uuid(), expenseId: z.uuid(),
    partnerPercent: z.number().min(0).max(100).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "สัดส่วนใช้ทศนิยมได้ 2 ตำแหน่ง").optional(),
    partnerAmount: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/, "กรอกจำนวนเงินเป็นบาท ทศนิยมไม่เกิน 2 ตำแหน่ง").optional(),
  }).refine(data => (data.partnerAmount === undefined) !== (data.partnerPercent === undefined),
    "กรุณาระบุส่วนของแฟนเป็นจำนวนเงินหรือเปอร์เซ็นต์อย่างใดอย่างหนึ่ง"),
]);
