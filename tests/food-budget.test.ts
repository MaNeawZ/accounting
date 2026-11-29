import test from "node:test";
import assert from "node:assert/strict";
import { foodDayStatus } from "../src/lib/food-budget-math";
import { financeAction } from "../src/lib/finance-schema";

test("Daily food limits compare exact cents and treat spending exactly the limit as within budget", () => {
  assert.deepEqual(foodDayStatus("200.00", "200"), { over: false, excess: "0.00", remaining: "0.00" });
  assert.deepEqual(foodDayStatus("200.01", "200"), { over: true, excess: "0.01", remaining: "0.00" });
  assert.deepEqual(foodDayStatus("125.50", "200"), { over: false, excess: "0.00", remaining: "74.50" });
  assert.deepEqual(foodDayStatus("0", "200"), { over: false, excess: "0.00", remaining: "200.00" });
});
test("Food budget settings require a valid year/month and positive two-decimal money", () => {
  const data = { action: "foodBudget", month: "2026-11", amount: "200" };
  assert.equal(financeAction.safeParse(data).success, true);
  for (const amount of ["0", "-1", "NaN", "1e3", "0.001", "100000000"]) assert.equal(financeAction.safeParse({ ...data, amount }).success, false);
  for (const month of ["2026-13", "2026-00", "2026-1", "2026-11-01"]) assert.equal(financeAction.safeParse({ ...data, month }).success, false);
});
