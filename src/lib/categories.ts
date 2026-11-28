import "server-only";
import { db } from "./db";
import type { User } from "./auth";
import type { ExpenseCategory } from "./category-schema";

export async function getCategories(user: User): Promise<ExpenseCategory[]> {
  const rows = await db()`SELECT c.id, c.name FROM accounting_expense_categories c JOIN accounting_users actor ON actor.id = ${user.id} AND actor.status = 'APPROVED' WHERE c.user_id IS NULL OR c.user_id = actor.id OR actor.role = 'ADMIN' ORDER BY (c.user_id IS NULL) DESC, c.name, c.id`;
  return rows as ExpenseCategory[];
}
