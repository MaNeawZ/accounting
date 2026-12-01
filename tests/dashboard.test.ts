import assert from "node:assert/strict";
import test from "node:test";
import { dateRange, comparison, progress, incomeReportBasis } from "../src/lib/dashboard-utils";
import { financeAction } from "../src/lib/finance-schema";
test("Monthly/yearly reports distinguish planned income from actual daily cash receipts", () => {
  assert.equal(incomeReportBasis("month"), "budget"); assert.equal(incomeReportBasis("year"), "budget");
  assert.equal(incomeReportBasis("month", "received"), "received");
  for (const period of ["day", "week", "custom"]) assert.equal(incomeReportBasis(period, "budget"), "received");
  const income = { action: "income", submissionId: "5b928d38-3b49-470e-9c9f-c430164a1234", description: "Salary", amount: "30000", date: "2026-11-29", budgetMonth: "2026-12" };
  assert.equal(financeAction.safeParse(income).success, true);
  assert.equal(financeAction.safeParse({ ...income, budgetMonth: "2026-13" }).success, false);
});

test("Daily, Monday-based weekly, monthly and yearly ranges use calendar dates", () => {
  const today = "2026-11-28";
  for (const [period, start, end] of [["day", today, today], ["week", "2026-11-23", "2026-11-29"], ["month", "2026-11-01", "2026-11-30"], ["year", "2026-01-01", "2026-12-31"]]) {
    const range = dateRange({ period }, today); assert.equal(range.start, start); assert.equal(range.end, end);
  }
  const leap = dateRange({ period: "month", date: "2024-02-29" }, today);
  assert.equal(leap.end, "2024-02-29"); assert.equal(leap.previousStart, "2024-01-01");
  assert.equal(dateRange({ period: "month", date: "2026-01-15" }, today).previousStart, "2025-12-01");
});
test("Custom ranges validate dates, include both endpoints and anchor budget/comparison to the ending month", () => {
  const range = dateRange({ period: "custom", start: "2026-10-10", end: "2026-11-02" }, "2026-11-28");
  assert.equal(range.start, "2026-10-10"); assert.equal(range.end, "2026-11-02"); assert.equal(range.month, "2026-11");
  assert.ok(dateRange({ period: "custom", start: "2026-12-01", end: "2026-11-01" }, "2026-11-28").error);
  assert.ok(dateRange({ period: "custom", start: "2026-02-31", end: "2026-03-01" }, "2026-11-28").error);
});
test("Comparisons handle zero bases and progress caps at 100 without losing the actual target state", () => {
  assert.deepEqual(comparison("150.00", "200.00"), { change: "-50.00", percent: -25 });
  assert.equal(comparison("100.00", "0.00").percent, null);
  assert.deepEqual(progress("120.00", "100.00"), { percent: 100, remaining: "0.00", achieved: true });
  assert.deepEqual(progress("40.00", "100.00"), { percent: 40, remaining: "60.00", achieved: false });
});
test("Income, budgets and goals reject invalid amounts and dates", () => {
  const income = { action: "income", submissionId: "5b928d38-3b49-470e-9c9f-c430164a1234", description: "Salary", amount: "100.00", date: "2026-11-28" };
  assert.equal(financeAction.safeParse(income).success, true);
  for (const amount of ["-1", "0", "1e3", "1.234", "100000000"]) assert.equal(financeAction.safeParse({ ...income, amount }).success, false);
  assert.equal(financeAction.safeParse({ ...income, date: "2026-02-31" }).success, false);
  assert.equal(financeAction.safeParse({ action: "budget", month: "2026-13", amount: "100" }).success, false);
  const edit = { action: "editIncome", id: income.submissionId, description: "Correct salary", amount: "1200.25", date: "2026-12-01" };
  assert.equal(financeAction.safeParse(edit).success, true);
  assert.equal(financeAction.safeParse({ ...edit, date: "2026-11-31" }).success, false);
  assert.equal(financeAction.safeParse({ ...edit, amount: "1.001" }).success, false);
  assert.equal(financeAction.safeParse({ ...edit, id: "other" }).success, false);
});
