import "server-only";
import { createHash } from "node:crypto";
import type { OutstandingItem, PendingBatch } from "./repayment-batches";
import { db } from "./db";
import { coupleTotals, type EntryKind } from "./couple-math";
import { coupleExpenseView, type CoupleExpenseView } from "./couple-expense-view";

export type Couple = { id: string; partner_id: string; partner_name: string; partner_email: string; partner_status: string };
export async function getCouple(userId: string): Promise<Couple | null> {
  const rows = await db()`SELECT p.id, other.id AS partner_id, other.name AS partner_name, other.email AS partner_email, other.status AS partner_status FROM accounting_couple_members mine JOIN accounting_couples p ON p.id = mine.couple_id AND p.status = 'ACTIVE' JOIN accounting_couple_members theirs ON theirs.couple_id = p.id AND theirs.user_id <> mine.user_id JOIN accounting_users other ON other.id = theirs.user_id JOIN accounting_users actor ON actor.id = mine.user_id AND actor.status = 'APPROVED' WHERE mine.user_id = ${userId}`;
  return (rows[0] as Couple | undefined) ?? null;
}
export async function getCoupleData(userId: string, page = 1, entryPage = 1, options: Partial<CoupleExpenseView> = {}) {
  const view = coupleExpenseView(options);
  const pair = await getCouple(userId);
  const invitations = await db()`SELECT p.id, p.requester_id, a.name AS requester_name, a.email AS requester_email, b.name AS partner_name, b.email AS partner_email, p.expires_at FROM accounting_couples p JOIN accounting_users a ON a.id = p.requester_id JOIN accounting_users b ON b.id = p.partner_id WHERE p.status = 'PENDING' AND p.expires_at > now() AND (p.requester_id = ${userId} OR p.partner_id = ${userId}) ORDER BY p.created_at DESC LIMIT 25`;
  if (!pair || pair.partner_status !== "APPROVED") return { pair, invitations };
  const sql = db();
  // Every read checks current membership; role ADMIN never substitutes for membership.
  const [expenses, entries, totals, counts, outstanding, pendingBatches, limits] = await sql.transaction([
    sql`SELECT e.id, e.user_id, e.description, e.amount::text, e.expense_date::text, e.payment_method, c.name AS category_name, owner.name AS owner_name, share.id AS split_id, share.partner_share::text, share.partner_percent::text,EXISTS(SELECT 1 FROM accounting_couple_repayments r WHERE r.source_entry_id=share.id AND r.status IN ('PENDING','APPROVED')) AS repayment_locked,(SELECT count(*)::int FROM accounting_couple_repayments r WHERE r.source_entry_id=share.id AND r.status='PENDING') AS repayment_pending,coalesce((SELECT sum(r.amount) FROM accounting_couple_repayments r WHERE r.source_entry_id=share.id AND r.status='APPROVED'),0)::text AS repaid_amount FROM accounting_expenses e JOIN accounting_users owner ON owner.id = e.user_id JOIN accounting_expense_categories c ON c.id = e.category JOIN accounting_couple_members owner_member ON owner_member.user_id = e.user_id JOIN accounting_couple_members viewer ON viewer.couple_id = owner_member.couple_id AND viewer.user_id = ${userId} JOIN accounting_couples p ON p.id = viewer.couple_id AND p.status = 'ACTIVE' LEFT JOIN accounting_couple_entries share ON share.expense_id = e.id AND share.couple_id = p.id WHERE p.id = ${pair.id} AND (${view.split}='all' OR (${view.split}='shared')=(share.id IS NOT NULL)) ORDER BY
      CASE WHEN ${view.direction}='asc' THEN CASE ${view.sort} WHEN 'amount' THEN e.amount WHEN 'split' THEN (share.id IS NOT NULL)::int END END ASC,
      CASE WHEN ${view.direction}='desc' THEN CASE ${view.sort} WHEN 'amount' THEN e.amount WHEN 'split' THEN (share.id IS NOT NULL)::int END END DESC,
      CASE WHEN ${view.direction}='asc' AND ${view.sort}='date' THEN e.expense_date END ASC,
      CASE WHEN ${view.direction}='desc' AND ${view.sort}='date' THEN e.expense_date END DESC,
      CASE WHEN ${view.direction}='asc' THEN CASE ${view.sort} WHEN 'description' THEN e.description WHEN 'owner' THEN owner.name WHEN 'category' THEN c.name END END ASC,
      CASE WHEN ${view.direction}='desc' THEN CASE ${view.sort} WHEN 'description' THEN e.description WHEN 'owner' THEN owner.name WHEN 'category' THEN c.name END END DESC,
      e.expense_date DESC, e.created_at DESC, e.id DESC LIMIT 25 OFFSET ${(page - 1) * 25}`,
    sql`SELECT e.id, e.kind, e.description, e.amount::text, e.partner_share::text, e.created_by,e.expense_id,e.repayment_id,(SELECT r.source_entry_id FROM accounting_couple_repayments r WHERE r.id=e.repayment_id) AS repayment_source_id,EXISTS(SELECT 1 FROM accounting_couple_repayments r WHERE r.source_entry_id=e.id AND r.status IN ('PENDING','APPROVED')) AS repayment_locked,(SELECT count(*)::int FROM accounting_couple_repayments r WHERE r.source_entry_id=e.id AND r.status='PENDING') AS repayment_pending, e.entry_date::text, u.name AS creator_name FROM accounting_couple_entries e JOIN accounting_users u ON u.id = e.created_by JOIN accounting_couple_members m ON m.couple_id = e.couple_id AND m.user_id = ${userId} JOIN accounting_couples p ON p.id = m.couple_id AND p.status = 'ACTIVE' WHERE p.id = ${pair.id} ORDER BY e.entry_date DESC, e.created_at DESC, e.id DESC LIMIT 25 OFFSET ${(entryPage - 1) * 25}`,
    sql`SELECT e.kind, e.created_by, sum(e.amount)::text AS amount, sum(e.partner_share)::text AS partner_share FROM accounting_couple_entries e JOIN accounting_couple_members m ON m.couple_id = e.couple_id AND m.user_id = ${userId} JOIN accounting_couples p ON p.id = m.couple_id AND p.status = 'ACTIVE' WHERE p.id = ${pair.id} GROUP BY e.kind, e.created_by`,
    sql`SELECT (SELECT count(*)::int FROM accounting_expenses e JOIN accounting_couple_members o ON o.user_id = e.user_id LEFT JOIN accounting_couple_entries share ON share.expense_id=e.id AND share.couple_id=p.id WHERE o.couple_id = p.id AND (${view.split}='all' OR (${view.split}='shared')=(share.id IS NOT NULL))) AS expense_count, (SELECT count(*)::int FROM accounting_couple_entries e WHERE e.couple_id = p.id) AS entry_count FROM accounting_couples p JOIN accounting_couple_members viewer ON viewer.couple_id = p.id AND viewer.user_id = ${userId} WHERE p.id = ${pair.id} AND p.status = 'ACTIVE'`,
    sql`SELECT id,description,kind,entry_date::text AS date,remaining::text,pending::text
      FROM accounting_repayment_balances WHERE couple_id=${pair.id} AND payer_id=${userId} AND remaining>0
      ORDER BY entry_date,id`,
    sql`SELECT min(r.id::text) AS id,r.batch_id,r.payer_id=${userId} AS is_payer,sum(r.amount)::text AS amount,
        r.paid_date::text,r.notes,r.payment_method,
        jsonb_agg(jsonb_build_object('id',d.id,'description',d.description,'date',d.entry_date,'amount',r.amount::text)
          ORDER BY d.entry_date,d.id) AS items
      FROM accounting_couple_repayments r JOIN accounting_repayment_balances d ON d.id=r.source_entry_id AND d.couple_id=r.couple_id
      WHERE r.couple_id=${pair.id} AND r.status='PENDING' AND r.batch_id IS NOT NULL AND ${userId} IN (d.payer_id,d.recipient_id)
      GROUP BY r.batch_id,r.payer_id,r.paid_date,r.notes,r.payment_method ORDER BY min(r.created_at),r.batch_id`,
    sql`SELECT legacy FROM accounting_repayment_limits WHERE couple_id=${pair.id} AND payer_id=${userId}`,
  ], { isolationLevel: "RepeatableRead", readOnly: true });
  return { pair, invitations, expenses, entries,
    outstanding: outstanding as OutstandingItem[], pendingBatches: pendingBatches as PendingBatch[], legacy: Boolean(limits[0]?.legacy),
    totals: coupleTotals(totals as { kind: EntryKind; created_by: string; amount: string; partner_share: string }[], userId), counts: counts[0] ?? { expense_count: 0, entry_count: 0 } };
}
export function coupleRevision(data: Awaited<ReturnType<typeof getCoupleData>>) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}
