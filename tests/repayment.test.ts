import test from "node:test";
import assert from "node:assert/strict";
import { repaymentSubmission, repaymentReview } from "../src/lib/repayment-schema";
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
