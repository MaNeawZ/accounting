import "server-only";
import { db } from "./db";
import type { User } from "./auth";

export type Expense = {
  id: string; user_id: string; description: string; amount: string; expense_date: string;
  category: string; category_name: string; notes: string; ocr_text: string; owner_name: string; owner_email: string;
  payment_method: "CASH" | "BANK_TRANSFER"; has_slip: boolean;
};

export async function getExpense(user: User, id: string): Promise<Expense | null> {
  const rows = await db()`SELECT e.id, e.user_id, e.description, e.amount::text, e.expense_date::text, e.payment_method, (e.slip_image IS NOT NULL) AS has_slip, e.category, c.name AS category_name, e.notes, e.ocr_text, owner.name AS owner_name, owner.email AS owner_email FROM accounting_expenses e JOIN accounting_expense_categories c ON c.id = e.category JOIN accounting_users owner ON owner.id = e.user_id JOIN accounting_users actor ON actor.id = ${user.id} AND actor.status = 'APPROVED' WHERE e.id = ${id} AND (e.user_id = actor.id OR actor.role = 'ADMIN' OR (owner.status = 'APPROVED' AND EXISTS (SELECT 1 FROM accounting_couple_members mine JOIN accounting_couple_members theirs ON theirs.couple_id = mine.couple_id AND theirs.user_id = e.user_id JOIN accounting_couples p ON p.id = mine.couple_id AND p.status = 'ACTIVE' WHERE mine.user_id = actor.id)))`;
  return (rows[0] as Expense | undefined) ?? null;
}

export async function listExpenses(user: User, category: string, month: string, page: number) {
  const start = month ? `${month}-01` : null;
  const sql = db();
  const [rows, summary] = await Promise.all([
    sql`SELECT e.id, e.user_id, e.description, e.amount::text, e.expense_date::text, e.payment_method, (e.slip_image IS NOT NULL) AS has_slip, e.category, c.name AS category_name, owner.name AS owner_name, owner.email AS owner_email FROM accounting_expenses e JOIN accounting_expense_categories c ON c.id = e.category JOIN accounting_users owner ON owner.id = e.user_id JOIN accounting_users actor ON actor.id = ${user.id} AND actor.status = 'APPROVED' WHERE (e.user_id = actor.id OR actor.role = 'ADMIN') AND (${category} = '' OR e.category = ${category}) AND (${start}::date IS NULL OR (e.expense_date >= ${start}::date AND e.expense_date < ${start}::date + interval '1 month')) ORDER BY e.expense_date DESC, e.created_at DESC, e.id DESC LIMIT 25 OFFSET ${(page - 1) * 25}`,
    sql`SELECT count(*)::int AS count, coalesce(sum(e.amount), 0)::text AS total FROM accounting_expenses e JOIN accounting_users actor ON actor.id = ${user.id} AND actor.status = 'APPROVED' WHERE (e.user_id = actor.id OR actor.role = 'ADMIN') AND (${category} = '' OR e.category = ${category}) AND (${start}::date IS NULL OR (e.expense_date >= ${start}::date AND e.expense_date < ${start}::date + interval '1 month'))`,
  ]);
  return { expenses: rows as Expense[], count: Number(summary[0].count), total: String(summary[0].total) };
}
