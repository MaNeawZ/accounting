import { z } from "zod";

const amount = z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/, "กรุณาระบุจำนวนเงินที่ถูกต้อง ทศนิยมไม่เกิน 2 ตำแหน่ง").refine(v => Number(v) > 0, "จำนวนเงินต้องมากกว่า 0");
const date = z.iso.date().refine(v => v >= "1900-01-01" && v <= "2099-12-31", "วันที่ไม่ถูกต้อง");
const budgetMonth = z.string().regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/, "เดือนที่นำเงินไปใช้ไม่ถูกต้อง").optional();
export const financeAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("income"), submissionId: z.uuid(), description: z.string().trim().min(1).max(160), amount, date, budgetMonth }),
  z.object({ action: z.literal("editIncome"), id: z.uuid(), description: z.string().trim().min(1).max(160), amount, date, budgetMonth }),
  z.object({ action: z.literal("deleteIncome"), id: z.uuid() }),
  z.object({ action: z.literal("budget"), month: z.string().regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/), amount }),
  z.object({ action: z.literal("foodBudget"), month: z.string().regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/), amount }),
  z.object({ action: z.literal("goal"), submissionId: z.uuid(), name: z.string().trim().min(1).max(100), target: amount, dueDate: z.union([date, z.literal("")]) }),
  z.object({ action: z.literal("goalEntry"), submissionId: z.uuid(), goalId: z.uuid(), direction: z.enum(["ADD", "WITHDRAW"]), amount }),
  z.object({ action: z.literal("deleteGoal"), id: z.uuid() }),
]);
