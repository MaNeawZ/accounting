import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { db } from "./db";
import { repaymentNotification } from "./repayment-notifications";
import type { repaymentBatch, repaymentReview } from "./repayment-schema";

export type OutstandingItem = {
  id: string; description: string; kind: "SPLIT" | "LOAN"; date: string; remaining: string; pending: string;
};
export type PendingBatch = {
  id: string; batch_id: string; is_payer: boolean; amount: string; paid_date: string;
  notes: string; payment_method: "BANK_TRANSFER" | "CASH";
  items: { id: string; description: string; date: string; amount: string }[];
};

export async function submitBatch(userId: string, coupleId: string, data: z.infer<typeof repaymentBatch>, image: Buffer | null) {
  const sql = db(), batchId = randomUUID();
  const wanted = JSON.stringify(data.items.map(item => ({ id: item.entryId, amount: item.amount, remaining: item.remaining })));
  // The lock must precede the balance read in a separate statement, including on retries.
  const [, inserted, alerts] = await sql.transaction([
    sql`SELECT id FROM accounting_couples WHERE id=${coupleId} AND status='ACTIVE' FOR UPDATE`,
    sql`WITH wanted AS (
      SELECT * FROM jsonb_to_recordset(${wanted}::jsonb) AS w(id uuid,amount numeric,remaining numeric)
    ), eligible AS (
      SELECT d.id,d.recipient_id,w.amount FROM wanted w JOIN accounting_repayment_balances d ON d.id=w.id
      WHERE d.couple_id=${coupleId} AND d.payer_id=${userId} AND d.pending=0
        AND d.remaining=w.remaining AND w.amount<=d.remaining AND w.amount>0
    ), batch AS (
      INSERT INTO accounting_repayment_batches(id,couple_id,payer_id,submission_id,item_count,payment_method,slip_image)
      SELECT ${batchId},l.couple_id,l.payer_id,${data.submissionId},${data.items.length},${data.paymentMethod},
        decode(${image?.toString("base64") ?? null},'base64')
      FROM accounting_repayment_limits l WHERE l.couple_id=${coupleId} AND l.payer_id=${userId}
        AND (SELECT count(*) FROM eligible)=${data.items.length}
        AND (NOT l.legacy OR ${data.amount}::numeric<=l.owed-l.pending)
      ON CONFLICT(couple_id,payer_id,submission_id) DO NOTHING RETURNING *
    )
    INSERT INTO accounting_couple_repayments(batch_id,couple_id,source_entry_id,payer_id,recipient_id,submission_id,amount,payment_method,paid_date,notes)
    SELECT b.id,b.couple_id,e.id,b.payer_id,e.recipient_id,gen_random_uuid(),e.amount,b.payment_method,${data.date}::date,${data.notes}
    FROM batch b CROSS JOIN eligible e RETURNING id,batch_id`,
    repaymentNotification(sql, { batchId }, "PENDING"),
  ]);
  if (inserted.length) return { batchId, alerts };
  const [prior] = await sql`SELECT b.id FROM accounting_repayment_batches b
    JOIN accounting_couples p ON p.id=b.couple_id AND p.status='ACTIVE'
    JOIN accounting_couple_repayments r ON r.batch_id=b.id
    JOIN jsonb_to_recordset(${wanted}::jsonb) AS w(id uuid,amount numeric) ON w.id=r.source_entry_id AND w.amount=r.amount
    WHERE b.couple_id=${coupleId} AND b.payer_id=${userId} AND b.submission_id=${data.submissionId}
      AND b.item_count=${data.items.length} AND b.payment_method=${data.paymentMethod}
      AND r.paid_date=${data.date}::date AND r.notes=${data.notes}
    GROUP BY b.id HAVING count(*)=b.item_count`;
  return prior ? { batchId: String(prior.id), alerts: [] } : null;
}

export async function reviewRepayment(userId: string, coupleId: string, data: z.infer<typeof repaymentReview>) {
  const sql = db(), batchId = data.batchId ?? null;
  const status = data.action === "approve" ? "APPROVED" : data.action === "reject" ? "REJECTED" : "CANCELLED";
  // Check the entire set before changing any status or writing settlement entries.
  const [, reviewed, alerts] = await sql.transaction([
    sql`SELECT id FROM accounting_couples WHERE id=${coupleId} AND status='ACTIVE' FOR UPDATE`,
    sql`WITH targets AS (
      SELECT r.id,r.amount,r.status,d.remaining,l.legacy,l.owed,coalesce(b.item_count,1) AS expected
      FROM accounting_couple_repayments r
      JOIN accounting_repayment_balances d ON d.id=r.source_entry_id AND d.couple_id=r.couple_id
        AND d.payer_id=r.payer_id AND d.recipient_id=r.recipient_id
      JOIN accounting_repayment_limits l ON l.couple_id=r.couple_id AND l.payer_id=r.payer_id
      LEFT JOIN accounting_repayment_batches b ON b.id=r.batch_id
      WHERE r.couple_id=${coupleId}
        AND ((r.id=${data.id} AND r.batch_id IS NULL) OR r.batch_id=${batchId}::uuid)
        AND (CASE WHEN ${data.action}='cancel' THEN r.payer_id ELSE r.recipient_id END)=${userId}
    ), valid AS (
      SELECT count(*)=max(expected) AND bool_and(status='PENDING') AND bool_or(id=${data.id})
        AND (${data.action}<>'approve' OR (bool_and(amount<=remaining) AND (NOT bool_or(legacy) OR sum(amount)<=min(owed)))) AS ok
      FROM targets
    ), reviewed AS (
      UPDATE accounting_couple_repayments r SET status=${status},reviewed_at=now(),reviewed_by=${userId},review_note=${data.note}
      FROM targets t,valid v WHERE r.id=t.id AND v.ok AND r.status='PENDING'
      RETURNING r.*
    ), ledger AS (
      INSERT INTO accounting_couple_entries(couple_id,created_by,submission_id,kind,description,amount,entry_date,repayment_id)
      SELECT r.couple_id,r.payer_id,gen_random_uuid(),'SETTLEMENT',left('คืนเงิน: '||e.description,160),r.amount,r.paid_date,r.id
      FROM reviewed r JOIN accounting_couple_entries e ON e.id=r.source_entry_id WHERE r.status='APPROVED'
    ) SELECT id FROM reviewed`,
    repaymentNotification(sql, data, status),
  ]);
  if (!reviewed.length) {
    const prior = await sql`SELECT id FROM accounting_couple_repayments WHERE id=${data.id}
      AND batch_id IS NOT DISTINCT FROM ${batchId}::uuid AND status=${status} AND reviewed_by=${userId}`;
    if (!prior.length) return null;
  }
  return alerts;
}
