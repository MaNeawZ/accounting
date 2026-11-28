import assert from "node:assert/strict";
import test from "node:test";
import { parseSlip } from "../src/lib/slip-parser";
import { expenseSchema } from "../src/lib/expense-schema";

test("Thai bank slip: amount, Buddhist year and recipient", () => {
  assert.deepEqual(parseSlip("โอนเงินสำเร็จ\n28 พ.ย. 2569 12:30\nผู้รับเงิน: ร้านอาหารสุขใจ\nจำนวนเงิน\n1,250.50 บาท\nค่าธรรมเนียม 0.00 บาท\nยอดคงเหลือ 80,000.00 บาท"), {
    amount: "1250.50", expenseDate: "2026-11-28", description: "ร้านอาหารสุขใจ",
  });
});
test("English receipt: grand total wins over subtotal, fee and change", () => {
  const result = parseSlip("Merchant: Lunch Cafe\n2026-11-28\nSubtotal 200.00\nFee 20.00\nGrand total 220.00 THB\nChange 780.00");
  assert.deepEqual(result, { amount: "220.00", expenseDate: "2026-11-28", description: "Lunch Cafe" });
});
test("Thai digits and short Buddhist year", () => {
  const result = parseSlip("๒๘/๑๑/๖๙\nยอดโอน ๙๙.๐๐ บาท\nผู้รับ\nนายทดสอบ");
  assert.deepEqual(result, { amount: "99.00", expenseDate: "2026-11-28", description: "นายทดสอบ" });
});
test("No suggestion for an ambiguous unlabeled receipt, account number or invalid date", () => {
  assert.equal(parseSlip("รายการ 12.00\nรายการ 15.00\n1234567890\n31/02/2569").amount, "");
  assert.equal(parseSlip("31/02/2569").expenseDate, "");
  assert.deepEqual(parseSlip(""), { amount: "", expenseDate: "", description: "" });
});
test("Whole baht amounts explicitly labeled as total", () => {
  assert.equal(parseSlip("รวมสุทธิ: 350 บาท").amount, "350.00");
  assert.equal(parseSlip("Total 350.00 THB").description, "");
});
test("Expense validation rejects bad money, impossible dates and missing review", () => {
  const valid = { submissionId: "5b928d38-3b49-470e-9c9f-c430164a1234", description: "ค่าอาหาร", amount: "120.50", expenseDate: "2026-11-28", category: "FOOD", notes: "", ocrText: "", reviewed: "on" };
  assert.equal(expenseSchema.safeParse(valid).success, true);
  assert.equal(expenseSchema.parse(valid).paymentMethod, "BANK_TRANSFER");
  assert.equal(expenseSchema.safeParse({ ...valid, paymentMethod: "CASH" }).success, true);
  assert.equal(expenseSchema.safeParse({ ...valid, paymentMethod: "INVALID" }).success, false);
  for (const amount of ["0", "-1", "1.234", "1e3", "100000000", "NaN", "Infinity"]) assert.equal(expenseSchema.safeParse({ ...valid, amount }).success, false, amount);
  assert.equal(expenseSchema.safeParse({ ...valid, expenseDate: "2026-02-31" }).success, false);
  assert.equal(expenseSchema.safeParse({ ...valid, category: "OTHER" }).success, false);
  assert.equal(expenseSchema.safeParse({ ...valid, reviewed: undefined }).success, false);
});
