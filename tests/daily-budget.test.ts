import assert from "node:assert/strict";
import test from "node:test";
import { dailyBudget } from "../src/lib/dashboard-utils";

test("Daily budget includes today and rounds down to cents", () => {
  assert.deepEqual(dailyBudget("1000.00", "200.00", "2026-11", "2026-11-29"), { daysLeft: 2, remaining: "800.00", perDay: "400.00", closed: false });
  assert.equal(dailyBudget("100.00", "0.00", "2026-11", "2026-11-28").perDay, "33.33");
  assert.equal(dailyBudget("100.00", "110.00", "2026-11", "2026-11-30").perDay, "0.00");
});
test("Past months close, future months divide by every day, and leap years are correct", () => {
  assert.equal(dailyBudget("100.00", "0.00", "2026-10", "2026-11-29").closed, true);
  assert.equal(dailyBudget("3100.00", "0.00", "2026-12", "2026-11-29").perDay, "100.00");
  assert.equal(dailyBudget("100.00", "0.00", "2024-02", "2024-02-29").daysLeft, 1);
});

test("An early payday budget counts days across month boundaries until the next cycle", () => {
  const period = { start: "2026-11-29", end: "2026-12-28" };
  assert.equal(dailyBudget("3000", "0", "2026-12", "2026-11-28", period).daysLeft, 30);
  assert.equal(dailyBudget("3000", "100", "2026-12", "2026-11-30", period).perDay, "100.00");
  assert.equal(dailyBudget("3000", "100", "2026-12", "2026-12-28", period).daysLeft, 1);
  assert.equal(dailyBudget("3000", "100", "2026-12", "2026-12-29", period).closed, true);
});
