import Link from "next/link";
import { requireApproved } from "@/lib/auth";
import { WorkspaceShell } from "@/components/workspace-shell";
import { ExpenseForm } from "@/components/expense-form";

export default async function NewExpense() {
  const user = await requireApproved();
  return <WorkspaceShell user={user}><div className="page-heading"><div><span className="eyebrow">NEW EXPENSE</span><h1>บันทึกรายจ่ายจากสลิป</h1><p className="intro">อัปโหลดรูป ให้ระบบช่วยอ่าน แล้วตรวจสอบก่อนบันทึก</p></div><Link href="/expenses" className="button subtle">รายการรายจ่าย</Link></div><ExpenseForm /></WorkspaceShell>;
}
