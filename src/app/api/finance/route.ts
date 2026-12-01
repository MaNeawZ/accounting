import { budgetAlert } from "@/lib/notifications";
import { schedulePush } from "@/lib/push";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDashboard } from "@/lib/dashboard";
import { financeAction } from "@/lib/finance-schema";

export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  return Response.json(await getDashboard(user, Object.fromEntries(new URL(request.url).searchParams)), { headers });
}
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return fail("กรุณาเข้าสู่ระบบ", 401);
  if (user.status !== "APPROVED") return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  let body: unknown;
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== request.headers.get("host")) return fail("คำขอไม่ถูกต้อง", 403);
    if (Number(request.headers.get("content-length")) > 8192 || !request.body) return fail("ข้อมูลไม่ถูกต้อง");
    const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 8192) { await reader.cancel(); return fail("ข้อมูลใหญ่เกินไป", 413); } chunks.push(value); }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch { return fail("รูปแบบข้อมูลไม่ถูกต้อง"); }
  const parsed = financeAction.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const data = parsed.data; const sql = db();
  let notificationIds: string[] = [];
  try {
    if (data.action === "income") {
      const rows = await sql`INSERT INTO accounting_incomes (user_id, submission_id, description, amount, income_date, budget_month) SELECT id, ${data.submissionId}, ${data.description}, ${data.amount}::numeric, ${data.date}::date, ${(data.budgetMonth ?? data.date.slice(0,7))+"-01"}::date FROM accounting_users WHERE id = ${user.id} AND status = 'APPROVED' ON CONFLICT (user_id, submission_id) DO UPDATE SET submission_id = EXCLUDED.submission_id RETURNING id`;
      if (!rows.length) return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
    } else if (data.action === "editIncome") {
      const rows = await sql`UPDATE accounting_incomes i SET description=${data.description},amount=${data.amount}::numeric,income_date=${data.date}::date,budget_month=coalesce(${data.budgetMonth ? data.budgetMonth+"-01" : null}::date,i.budget_month,date_trunc('month',${data.date}::date::timestamp)::date) FROM accounting_users actor WHERE i.id=${data.id} AND i.user_id=actor.id AND actor.id=${user.id} AND actor.status='APPROVED' RETURNING i.id`;
      if (!rows.length) return fail("ไม่พบรายรับของคุณ หรือคุณไม่มีสิทธิ์แก้ไขรายการนี้", 404);
    } else if (data.action === "deleteIncome") {
      const rows = await sql`DELETE FROM accounting_incomes i USING accounting_users actor WHERE i.id = ${data.id} AND i.user_id = actor.id AND actor.id = ${user.id} AND actor.status = 'APPROVED' RETURNING i.id`;
      if (!rows.length) return fail("ลบได้เฉพาะรายรับของตัวเอง", 404);
    } else if (data.action === "budget") {
      const notified = await sql.transaction([
        sql`SELECT id FROM accounting_users WHERE id = ${user.id} AND status = 'APPROVED' FOR NO KEY UPDATE`,
        sql`INSERT INTO accounting_monthly_budgets (user_id, month, amount) SELECT id, ${data.month + '-01'}::date, ${data.amount}::numeric FROM accounting_users WHERE id = ${user.id} AND status = 'APPROVED' ON CONFLICT (user_id, month) DO UPDATE SET amount = EXCLUDED.amount`,
        budgetAlert(sql, user.id, data.month + "-01"),
      ]);
      notificationIds = notified[2].map(row => String(row.id));
    } else if (data.action === "foodBudget") {
      const rows = await sql`INSERT INTO accounting_food_budgets (user_id,month,daily_amount) SELECT id,${data.month + '-01'}::date,${data.amount}::numeric FROM accounting_users WHERE id=${user.id} AND status='APPROVED' ON CONFLICT (user_id,month) DO UPDATE SET daily_amount=EXCLUDED.daily_amount RETURNING user_id`;
      if (!rows.length) return fail("บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
    } else if (data.action === "goal") {
      await sql`INSERT INTO accounting_saving_goals (user_id, submission_id, name, target, due_date) SELECT id, ${data.submissionId}, ${data.name}, ${data.target}::numeric, ${data.dueDate || null}::date FROM accounting_users WHERE id = ${user.id} AND status = 'APPROVED' ON CONFLICT (user_id, submission_id) DO NOTHING`;
    } else if (data.action === "deleteGoal") {
      const rows = await sql`DELETE FROM accounting_saving_goals g USING accounting_users actor WHERE g.id = ${data.id} AND g.user_id = actor.id AND actor.id = ${user.id} AND actor.status = 'APPROVED' RETURNING g.id`;
      if (!rows.length) return fail("ลบได้เฉพาะเป้าหมายของตัวเอง", 404);
    } else {
      const results = await sql.transaction([
        sql`SELECT g.id FROM accounting_saving_goals g JOIN accounting_users actor ON actor.id = g.user_id AND actor.status = 'APPROVED' WHERE g.id = ${data.goalId} AND g.user_id = ${user.id} FOR UPDATE OF g`,
        sql`INSERT INTO accounting_goal_entries (goal_id, submission_id, direction, amount) SELECT g.id, ${data.submissionId}, ${data.direction}, ${data.amount}::numeric FROM accounting_saving_goals g JOIN accounting_users actor ON actor.id = g.user_id AND actor.status = 'APPROVED' WHERE g.id = ${data.goalId} AND g.user_id = ${user.id} AND (${data.direction} = 'ADD' OR coalesce((SELECT sum(CASE WHEN direction = 'ADD' THEN amount ELSE -amount END) FROM accounting_goal_entries WHERE goal_id = g.id),0) >= ${data.amount}::numeric) ON CONFLICT (goal_id, submission_id) DO NOTHING RETURNING id`,
      ]);
      if (!results[1].length) {
        const prior = await sql`SELECT e.id FROM accounting_goal_entries e JOIN accounting_saving_goals g ON g.id = e.goal_id WHERE g.user_id = ${user.id} AND g.id = ${data.goalId} AND e.submission_id = ${data.submissionId}`;
        if (!prior.length) return fail("ไม่พบเป้าหมายของคุณ หรือยอดสะสมไม่พอถอน", 409);
      }
    }
    revalidatePath("/dashboard");
    if (["income", "editIncome", "deleteIncome"].includes(data.action)) revalidatePath("/incomes");
    schedulePush(notificationIds);
    if (data.action === "foodBudget") revalidatePath("/calendar");
    if (data.action === "budget") revalidatePath("/notifications");
    return Response.json({ ok: true }, { headers });
  } catch { return fail("บันทึกไม่สำเร็จ กรุณาลองใหม่", 409); }
}
