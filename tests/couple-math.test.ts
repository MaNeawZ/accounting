import assert from "node:assert/strict";
import test from "node:test";
import { cents, money, splitShare, coupleTotals, type EntryKind } from "../src/lib/couple-math";
import { coupleActionSchema } from "../src/lib/couple-schema";

const row = (kind: EntryKind, created_by: string, amount: string, partner_share = "0.00") => ({ kind, created_by, amount, partner_share });
test("A split created by either partner is owed from the other side, and equal splits cancel only the net balance", () => {
  const entries = [row("SPLIT", "b", "100.00", "50.00")];
  assert.equal(coupleTotals(entries, "a").youOwe, "50.00");
  assert.equal(coupleTotals(entries, "b").partnerOwes, "50.00");
  entries.push(row("SPLIT", "a", "100.00", "50.00"));
  const result = coupleTotals(entries, "a");
  assert.equal(result.youOwe, "0.00"); assert.equal(result.partnerOwes, "0.00");
  assert.equal(result.advancedByYou, "50.00"); assert.equal(result.advancedByPartner, "50.00");
});
test("Split expenses net correctly from both partners' perspectives and repayments reduce debt", () => {
  const entries = [row("SPLIT", "a", "1000.00", "500.00"), row("SPLIT", "b", "400.00", "200.00"), row("SETTLEMENT", "b", "100.00")];
  assert.equal(coupleTotals(entries, "a").partnerOwes, "200.00");
  assert.equal(coupleTotals(entries, "a").youOwe, "0.00");
  assert.equal(coupleTotals(entries, "b").youOwe, "200.00");
  entries.push(row("LOAN", "a", "50.25"));
  assert.equal(coupleTotals(entries, "a").partnerOwes, "250.25");
});
test("Savings and investment transfers never double count assets or create personal debts", () => {
  const entries = [row("SAVING_IN", "a", "1000.00"), row("SAVING_IN", "b", "500.00"), row("INVEST", "a", "600.00"), row("RETURN", "b", "100.00"), row("SAVING_OUT", "a", "200.00")];
  const result = coupleTotals(entries, "a");
  assert.equal(result.saving, "800.00"); assert.equal(result.investment, "500.00"); assert.equal(result.assets, "1300.00");
  assert.equal(result.net, "0.00");
});
test("Amounts remain exact at cent precision, including odd cents and fractional percentages", () => {
  assert.equal(cents("0.29"), BigInt(29));
  assert.equal(money(BigInt(-1)), "-0.01");
  assert.equal(splitShare("0.01", 50), "0.01");
  assert.equal(splitShare("1000.00", 33.33), "333.30");
  assert.equal(splitShare("99999999.99", 100), "99999999.99");
  assert.equal(splitShare("10.00", 0), "0.00");
});
test("A fixed share accepts exact baht and satang and cannot be combined with a percentage", () => {
  const data = { action: "split", submissionId: "5b928d38-3b49-470e-9c9f-c430164a1234", expenseId: "5b928d38-3b49-470e-9c9f-c430164a1234" };
  for (const partnerAmount of ["0", "0.01", "125", "333.33", "99999999.99"]) {
    assert.equal(coupleActionSchema.safeParse({ ...data, partnerAmount }).success, true);
  }
  for (const partnerAmount of [undefined, "", "-1", "1.234", "1e3", "100000000"]) {
    assert.equal(coupleActionSchema.safeParse({ ...data, partnerAmount }).success, false);
  }
  assert.equal(coupleActionSchema.safeParse({ ...data, partnerAmount: "20", partnerPercent: 50 }).success, false);
});
test("Split validation rejects invalid percentages but accepts two decimal places", () => {
  const data = { action: "split", submissionId: "5b928d38-3b49-470e-9c9f-c430164a1234", expenseId: "5b928d38-3b49-470e-9c9f-c430164a1234", partnerPercent: 50 };
  for (const partnerPercent of [0, 50, 100, 0.29, 33.33]) assert.equal(coupleActionSchema.safeParse({ ...data, partnerPercent }).success, true);
  for (const partnerPercent of [-1, 101, 50.001, NaN]) assert.equal(coupleActionSchema.safeParse({ ...data, partnerPercent }).success, false);
});
