import "server-only";
import { db } from "./db";
export type Income = { id: string; description: string; amount: string; date: string };
export async function listIncomes(userId: string, month: string, page: number) {
  const sql = db(), start = month ? month + "-01" : null;
  const [rows, summary] = await sql.transaction([
    sql`SELECT i.id,i.description,i.amount::text,i.income_date::text AS date FROM accounting_incomes i JOIN accounting_users actor ON actor.id=i.user_id AND actor.status='APPROVED' WHERE i.user_id=${userId} AND (${start}::date IS NULL OR (i.income_date>=${start}::date AND i.income_date<${start}::date+interval '1 month')) ORDER BY i.income_date DESC,i.created_at DESC,i.id DESC LIMIT 25 OFFSET ${(page-1)*25}`,
    sql`SELECT count(*)::int AS count,coalesce(sum(i.amount),0)::text AS total FROM accounting_incomes i JOIN accounting_users actor ON actor.id=i.user_id AND actor.status='APPROVED' WHERE i.user_id=${userId} AND (${start}::date IS NULL OR (i.income_date>=${start}::date AND i.income_date<${start}::date+interval '1 month'))`,
  ], { isolationLevel: "RepeatableRead", readOnly: true });
  return { items: rows as Income[], count: Number(summary[0].count), total: String(summary[0].total) };
}
