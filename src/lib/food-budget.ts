import "server-only";
import { db } from "./db";
import type { User } from "./auth";
import { foodDayStatus } from "./food-budget-math";
import { cents, money } from "./couple-math";

type Day = { date: string; spent: string; count: number; items: { id: string; description: string; amount: string }[] };
export async function getFoodBudget(user: User, month: string) {
  const sql = db();
  const start = month + "-01";
  const [budgets, rows] = await sql.transaction([
    sql`SELECT b.daily_amount::text FROM accounting_food_budgets b JOIN accounting_users actor ON actor.id=b.user_id AND actor.status='APPROVED' WHERE b.user_id=${user.id} AND b.month=${start}::date`,
    sql`SELECT e.expense_date::text AS date, sum(e.amount)::text AS spent, count(*)::int AS count, (array_agg(jsonb_build_object('id',e.id,'description',e.description,'amount',e.amount::text) ORDER BY e.created_at,e.id))[1:3] AS items FROM accounting_expenses e JOIN accounting_users actor ON actor.id=e.user_id AND actor.status='APPROVED' WHERE e.user_id=${user.id} AND e.category='FOOD' AND e.expense_date>=${start}::date AND e.expense_date<${start}::date+interval '1 month' GROUP BY e.expense_date ORDER BY e.expense_date DESC`,
  ], { isolationLevel: "RepeatableRead", readOnly: true });
  const amount = budgets.length ? String(budgets[0].daily_amount) : null;
  const days = (rows as Day[]).map(day => ({ ...day, status: amount === null ? null : foodDayStatus(day.spent, amount) }));
  return { month, amount, days, spent: money(days.reduce((sum, day) => sum + cents(day.spent), BigInt(0))), overDays: days.filter(day => day.status?.over).length, excess: money(days.reduce((sum, day) => sum + cents(day.status?.excess ?? "0"), BigInt(0))) };
}
