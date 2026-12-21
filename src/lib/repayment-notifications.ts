import "server-only";
import type { NeonQueryFunction } from "@neondatabase/serverless";
export function repaymentNotification(sql: NeonQueryFunction<false, false>, key: { batchId?: string; id?: string; payerId?: string; submissionId?: string }, status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED") {
  const target = status === "PENDING" || status === "CANCELLED" ? "recipient" : "payer";
  const title = status === "PENDING" ? "มีหลักฐานคืนเงินรอให้คุณตรวจสอบ" : status === "APPROVED" ? "อีกฝ่ายยืนยันรับเงินคืนแล้ว" : status === "REJECTED" ? "อีกฝ่ายไม่ยืนยันการคืนเงิน" : "ผู้ส่งยกเลิกคำขอคืนเงิน";
  if (key.batchId) {
    return sql`INSERT INTO accounting_notifications(user_id,type,event_key,title,message,href,couple_id)
      SELECT recipient.id,${status === "PENDING" ? "REPAYMENT_REQUEST" : "REPAYMENT_STATUS"},
        'repayment-batch:'||r.batch_id::text||':'||r.status,${title},
        count(*)::text||' รายการ · '||sum(r.amount)::text||' บาท',
        CASE WHEN r.status='PENDING' THEN '/couple#batch-'||r.batch_id::text ELSE '/couple#repayments' END,r.couple_id
      FROM accounting_couple_repayments r
      JOIN accounting_users recipient ON recipient.id=(CASE WHEN ${target}='recipient' THEN r.recipient_id ELSE r.payer_id END)
        AND recipient.status='APPROVED'
      LEFT JOIN accounting_notification_settings prefs ON prefs.user_id=recipient.id
      WHERE r.batch_id=${key.batchId} AND r.status=${status} AND coalesce(prefs.repayment_alert,true)
        AND (CASE WHEN r.status='PENDING' THEN r.created_at ELSE r.reviewed_at END)=now()
      GROUP BY recipient.id,r.batch_id,r.status,r.couple_id
      ON CONFLICT(user_id,event_key) DO NOTHING RETURNING id`;
  }
  return sql`INSERT INTO accounting_notifications(user_id,type,event_key,title,message,href,couple_id,expense_id) SELECT CASE WHEN ${target}='recipient' THEN r.recipient_id ELSE r.payer_id END,${status === "PENDING" ? "REPAYMENT_REQUEST" : "REPAYMENT_STATUS"},'repayment:'||r.id::text||':'||r.status,${title},e.description||' · '||r.amount::text||' บาท',CASE WHEN e.expense_id IS NOT NULL THEN '/expenses/'||e.expense_id::text||'#repayment' ELSE '/couple/repayments/'||e.id::text END,r.couple_id,e.expense_id FROM accounting_couple_repayments r JOIN accounting_couple_entries e ON e.id=r.source_entry_id JOIN accounting_couples p ON p.id=r.couple_id AND p.status='ACTIVE' JOIN accounting_users recipient ON recipient.id=(CASE WHEN ${target}='recipient' THEN r.recipient_id ELSE r.payer_id END) AND recipient.status='APPROVED' LEFT JOIN accounting_notification_settings prefs ON prefs.user_id=recipient.id WHERE (r.id::text=${key.id ?? ""} OR (r.payer_id::text=${key.payerId ?? ""} AND r.submission_id::text=${key.submissionId ?? ""})) AND r.status=${status} AND (${status}='PENDING' AND r.created_at=now() OR ${status}<>'PENDING' AND r.reviewed_at=now()) AND coalesce(prefs.repayment_alert,true) ON CONFLICT(user_id,event_key) DO NOTHING RETURNING id`;
}
