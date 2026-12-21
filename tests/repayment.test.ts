import test from "node:test";
import assert from "node:assert/strict";
import { repaymentSubmission, repaymentReview, repaymentBatch } from "../src/lib/repayment-schema";
const id = "5b928d38-3b49-470e-9c9f-c430164a1234";
test("Repayment requires positive exact money, a real date, and cash handover details", () => {
  const data = { entryId: id, submissionId: id, amount: "50.25", paymentMethod: "BANK_TRANSFER", date: "2026-11-30", notes: "" };
  assert.equal(repaymentSubmission.safeParse(data).success, true);
  assert.equal(repaymentSubmission.safeParse({ ...data, paymentMethod: "CASH" }).success, false);
  assert.equal(repaymentSubmission.safeParse({ ...data, paymentMethod: "CASH", notes: "Paid cash" }).success, true);
  for (const amount of ["0", "-1", "1e3", "1.001", "100000000"]) assert.equal(repaymentSubmission.safeParse({ ...data, amount }).success, false);
  assert.equal(repaymentSubmission.safeParse({ ...data, date: "2026-02-30" }).success, false);
});
test("Recipient must explicitly verify receipt to approve, and rejection needs a reason", () => {
  assert.equal(repaymentReview.safeParse({ action: "approve", id }).success, false);
  assert.equal(repaymentReview.safeParse({ action: "approve", id, verified: false }).success, false);
  assert.equal(repaymentReview.safeParse({ action: "approve", id, verified: true }).success, true);
  assert.equal(repaymentReview.safeParse({ action: "reject", id, note: " " }).success, false);
  assert.equal(repaymentReview.safeParse({ action: "reject", id, note: "Wrong amount" }).success, true);
  assert.equal(repaymentReview.safeParse({ action: "cancel", id }).success, true);
});
test("Batch totals use exact cents and cover unique entries without overpayment", () => {
  const items = [
    { entryId: id, amount: "0.10", remaining: "0.10" },
    { entryId: "1a4321e7-07f4-447d-a124-101077ffee02", amount: "0.20", remaining: "1.00" },
  ];
  const data = { submissionId: id, paymentMethod: "CASH", notes: "Paid cash", date: "2026-11-30", amount: "0.30", items };
  assert.equal(repaymentBatch.safeParse(data).success, true);
  for (const invalid of [
    { items: [] }, { amount: "0.31" }, { notes: "" }, { items: [items[0], { ...items[1], entryId: id.toUpperCase() }] },
    { items: [items[0], { ...items[1], remaining: "0.19" }] }, { items: [{ ...items[0], amount: "-1" }] },
  ]) assert.equal(repaymentBatch.safeParse({ ...data, ...invalid }).success, false);
});
