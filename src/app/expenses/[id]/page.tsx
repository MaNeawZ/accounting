import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireApproved } from "@/lib/auth";
import { getExpense } from "@/lib/expenses";
import { paymentMethods, formatMoney, formatExpenseDate } from "@/lib/expense-schema";
import { DeleteExpenseButton } from "@/components/delete-expense-button";
import { ExpenseSlip } from "@/components/expense-slip";
import { WorkspaceShell } from "@/components/workspace-shell";
import { RepaymentPanel } from "@/components/repayment-panel";
import { getRepaymentData } from "@/lib/repayments";

export default async function ExpenseDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const user = await requireApproved();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const expense = await getExpense(user, id);
  if (!expense) notFound();
  const query = await searchParams;
  const repayment = await getRepaymentData(user.id, { expenseId: id });
  return <WorkspaceShell user={user}><div className="page-heading"><div><span className="eyebrow">EXPENSE DETAILS</span><h1>รายละเอียดรายจ่าย</h1><p className="intro">ข้อมูลรายจ่ายที่ยืนยันแล้ว</p></div><Link className="button subtle" href="/expenses">กลับไปรายการรายจ่าย</Link></div>{query.saved === "1" && <p className="success-message" role="status">บันทึกรายจ่ายเรียบร้อยแล้ว</p>}
    <div className="expense-detail-grid"><section className="panel slip-view"><h2>{expense.has_slip ? "สลิปประกอบรายจ่าย" : "วิธีชำระเงิน"}</h2><ExpenseSlip id={expense.id} description={expense.description} hasSlip={expense.has_slip} /></section><section className="panel expense-info"><span className={`expense-category category-${expense.category.toLowerCase()}`}>{expense.category_name}</span><h2>{expense.description}</h2><p className="expense-amount">{formatMoney(expense.amount)}</p><p className="badge approved">{paymentMethods[expense.payment_method]}</p><dl><dt>วันที่จ่ายเงิน</dt><dd>{formatExpenseDate(expense.expense_date)}</dd>{user.role === "ADMIN" && <><dt>เจ้าของรายการ</dt><dd>{expense.owner_name}<br /><span className="muted">{expense.owner_email}</span></dd></>}<dt>หมายเหตุ</dt><dd className="expense-notes">{expense.notes || "ไม่มีหมายเหตุ"}</dd></dl><p className="privacy-note">ข้อมูลนี้ดูได้เฉพาะเจ้าของรายการ Admin และคู่ที่ยอมรับการผูกบัญชี</p>{expense.ocr_text && <details className="ocr-details"><summary>ข้อความต้นฉบับที่ OCR อ่านได้</summary><pre>{expense.ocr_text}</pre></details>}<Link className="button primary" href="/expenses/new">บันทึกรายจ่ายเพิ่ม</Link>{expense.user_id === user.id && <DeleteExpenseButton id={expense.id} description={expense.description} detail />}</section></div>
    <RepaymentPanel key={`${user.id}:${id}`} initialData={repayment} expenseId={id} />
  </WorkspaceShell>;
}
