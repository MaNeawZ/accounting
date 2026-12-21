import "server-only";
import { db } from "./db";
import { cents, money } from "./couple-math";
export type Repayment = { batch_id: string | null; id: string; amount: string; payment_method: "CASH" | "BANK_TRANSFER"; has_slip: boolean; paid_date: string; notes: string; status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"; created_at: string; reviewed_at: string | null; review_note: string };
export type RepaymentData = { entryId: string; coupleId: string; expenseId: string | null; description: string; kind: "SPLIT" | "LOAN"; payerId: string; recipientId: string; payerName: string; recipientName: string; isPayer: boolean; share: string; paid: string; pending: string; remaining: string; available: string; legacy: string; requests: Repayment[]; total: number; page: number };
export async function getRepaymentData(userId: string, target: { expenseId?: string; entryId?: string }, page = 1): Promise<RepaymentData | null> {
  const rows = await db()`WITH authorized AS (
    SELECT e.id,e.couple_id,e.expense_id,e.description,e.kind,e.created_by AS recipient_id,recipient.name AS recipient_name,payer.id AS payer_id,payer.name AS payer_name,CASE WHEN e.kind='SPLIT' THEN e.partner_share ELSE e.amount END AS share
    FROM accounting_couple_entries e JOIN accounting_couples p ON p.id=e.couple_id AND p.status='ACTIVE'
    JOIN accounting_couple_members viewer ON viewer.couple_id=p.id AND viewer.user_id=${userId}
    JOIN accounting_users actor ON actor.id=viewer.user_id AND actor.status='APPROVED'
    JOIN accounting_couple_members payer_member ON payer_member.couple_id=p.id AND payer_member.user_id<>e.created_by
    JOIN accounting_users payer ON payer.id=payer_member.user_id AND payer.status='APPROVED'
    JOIN accounting_couple_members recipient_member ON recipient_member.couple_id=p.id AND recipient_member.user_id=e.created_by
    JOIN accounting_users recipient ON recipient.id=e.created_by AND recipient.status='APPROVED'
    WHERE e.kind IN ('SPLIT','LOAN') AND (e.id::text=${target.entryId ?? ""} OR e.expense_id::text=${target.expenseId ?? ""})
  ) SELECT a.*,
    coalesce((SELECT sum(r.amount) FROM accounting_couple_repayments r WHERE r.source_entry_id=a.id AND r.status='APPROVED'),0)::text AS paid,
    coalesce((SELECT sum(r.amount) FROM accounting_couple_repayments r WHERE r.source_entry_id=a.id AND r.status='PENDING'),0)::text AS pending,
    coalesce((SELECT sum(e.amount) FROM accounting_couple_entries e WHERE e.couple_id=a.couple_id AND e.created_by=a.payer_id AND e.kind='SETTLEMENT' AND e.repayment_id IS NULL),0)::text AS legacy,
    greatest(0,-coalesce((SELECT sum((CASE WHEN e.kind='SPLIT' THEN e.partner_share WHEN e.kind IN ('LOAN','SETTLEMENT') THEN e.amount ELSE 0 END)*(CASE WHEN e.created_by=a.payer_id THEN 1 ELSE -1 END)) FROM accounting_couple_entries e WHERE e.couple_id=a.couple_id),0)-coalesce((SELECT sum(r.amount) FROM accounting_couple_repayments r WHERE r.couple_id=a.couple_id AND r.payer_id=a.payer_id AND r.status='PENDING'),0))::text AS legacy_available,
    (SELECT count(*)::int FROM accounting_couple_repayments r WHERE r.source_entry_id=a.id) AS total,
    coalesce((SELECT jsonb_agg(item ORDER BY item.created_at DESC,item.id DESC) FROM (SELECT r.id,r.batch_id,r.amount::text,r.payment_method,(r.slip_image IS NOT NULL OR (r.batch_id IS NOT NULL AND r.payment_method='BANK_TRANSFER')) AS has_slip,r.paid_date::text,r.notes,r.status,r.created_at::text,r.reviewed_at::text,r.review_note FROM accounting_couple_repayments r WHERE r.source_entry_id=a.id ORDER BY r.created_at DESC,r.id DESC LIMIT 25 OFFSET ${(page - 1) * 25}) item),'[]'::jsonb) AS requests FROM authorized a`;
  if (!rows.length) return null;
  const row = rows[0], remaining = cents(String(row.share)) - cents(String(row.paid));
  let available = remaining - cents(String(row.pending));
  if (cents(String(row.legacy)) > BigInt(0) && available > cents(String(row.legacy_available))) available = cents(String(row.legacy_available));
  const requests = (row.requests as Repayment[]).map(item => ({ ...item, created_at: new Date(item.created_at).toISOString(), reviewed_at: item.reviewed_at ? new Date(item.reviewed_at).toISOString() : null }));
  return { entryId: String(row.id), coupleId: String(row.couple_id), expenseId: row.expense_id ? String(row.expense_id) : null, description: String(row.description), kind: row.kind, payerId: String(row.payer_id), recipientId: String(row.recipient_id), payerName: String(row.payer_name), recipientName: String(row.recipient_name), isPayer: userId === row.payer_id, share: money(cents(String(row.share))), paid: money(cents(String(row.paid))), pending: money(cents(String(row.pending))), remaining: money(remaining > BigInt(0) ? remaining : BigInt(0)), available: money(available > BigInt(0) ? available : BigInt(0)), legacy: money(cents(String(row.legacy))), requests, total: Number(row.total), page };
}
