import "server-only";
import { z } from "zod";
import { db } from "./db";
import type { User } from "./auth";
import { todayInBangkok } from "./expense-schema";
import { dateRange } from "./dashboard-utils";
import { getFoodBudget } from "./food-budget";

export async function getCalendar(user: User, params: { month?: string; date?: string; scope?: string; page?: string; foodOnly?: string }) {
  const today = todayInBangkok();
  const month = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month! : today.slice(0, 7);
  const date = z.iso.date().safeParse(params.date).success && params.date!.slice(0, 7) === month ? params.date! : today.startsWith(month) ? today : month + "-01";
  const range = dateRange({ period: "month", date: month + "-01" }, today);
  const scope = params.scope === "couple" ? "couple" : user.role === "ADMIN" && params.scope === "all" ? "all" : "mine";
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1));
  const sql = db(); const foodOnly = params.foodOnly === "1";
  const [days, items, count] = await sql.transaction([
    sql`SELECT e.expense_date::text AS date,sum(e.amount)::text AS total,count(*)::int AS count FROM accounting_expenses e JOIN accounting_users actor ON actor.id=${user.id} AND actor.status='APPROVED' WHERE (e.user_id=actor.id OR (actor.role='ADMIN' AND ${scope}='all') OR (${scope}='couple' AND EXISTS (SELECT 1 FROM accounting_couple_members mine JOIN accounting_couple_members theirs ON theirs.couple_id=mine.couple_id AND theirs.user_id=e.user_id JOIN accounting_couples p ON p.id=mine.couple_id AND p.status='ACTIVE' JOIN accounting_users partner ON partner.id=theirs.user_id AND partner.status='APPROVED' WHERE mine.user_id=actor.id))) AND (NOT ${foodOnly} OR e.category='FOOD') AND e.expense_date BETWEEN ${range.start}::date AND ${range.end}::date GROUP BY e.expense_date ORDER BY e.expense_date`,
    sql`SELECT e.id,e.description,e.amount::text,e.payment_method,c.name AS category_name,u.name AS owner_name FROM accounting_expenses e JOIN accounting_expense_categories c ON c.id=e.category JOIN accounting_users u ON u.id=e.user_id JOIN accounting_users actor ON actor.id=${user.id} AND actor.status='APPROVED' WHERE (e.user_id=actor.id OR (actor.role='ADMIN' AND ${scope}='all') OR (${scope}='couple' AND EXISTS (SELECT 1 FROM accounting_couple_members mine JOIN accounting_couple_members theirs ON theirs.couple_id=mine.couple_id AND theirs.user_id=e.user_id JOIN accounting_couples p ON p.id=mine.couple_id AND p.status='ACTIVE' JOIN accounting_users partner ON partner.id=theirs.user_id AND partner.status='APPROVED' WHERE mine.user_id=actor.id))) AND (NOT ${foodOnly} OR e.category='FOOD') AND e.expense_date=${date}::date ORDER BY e.created_at DESC,e.id DESC LIMIT 25 OFFSET ${(page - 1) * 25}`,
    sql`SELECT count(*)::int AS count FROM accounting_expenses e JOIN accounting_users actor ON actor.id=${user.id} AND actor.status='APPROVED' WHERE (e.user_id=actor.id OR (actor.role='ADMIN' AND ${scope}='all') OR (${scope}='couple' AND EXISTS (SELECT 1 FROM accounting_couple_members mine JOIN accounting_couple_members theirs ON theirs.couple_id=mine.couple_id AND theirs.user_id=e.user_id JOIN accounting_couples p ON p.id=mine.couple_id AND p.status='ACTIVE' JOIN accounting_users partner ON partner.id=theirs.user_id AND partner.status='APPROVED' WHERE mine.user_id=actor.id))) AND (NOT ${foodOnly} OR e.category='FOOD') AND e.expense_date=${date}::date`,
  ], { isolationLevel: "RepeatableRead", readOnly: true });
  const foodBudget = await getFoodBudget(user, month);
  return { foodBudget, foodOnly, month, date, scope, page, days: days as { date: string; total: string; count: number }[], items, total: Number(count[0].count) };
}
