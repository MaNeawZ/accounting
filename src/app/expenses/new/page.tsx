import Link from "next/link";
import { requireApproved } from "@/lib/auth";
import { WorkspaceShell } from "@/components/workspace-shell";
import { ExpenseForm } from "@/components/expense-form";
import { getCategories } from "@/lib/categories";

export default async function NewExpense() {
  const user = await requireApproved();
  const categories = await getCategories(user);
  return <WorkspaceShell user={user}><div className="page-heading"><div><span className="eyebrow">NEW EXPENSE</span><h1>บันทึกรายจ่าย</h1><p className="intro">เลือกเงินสดเพื่อกรอกเอง หรือโอนเงินจากธนาคารพร้อมอ่านสลิปอัตโนมัติ</p></div><Link href="/expenses" className="button subtle">รายการรายจ่าย</Link></div><ExpenseForm categories={categories} /></WorkspaceShell>;
}
