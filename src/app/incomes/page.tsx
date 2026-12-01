import Link from "next/link";
import { requireApproved } from "@/lib/auth";
import { listIncomes } from "@/lib/incomes";
import { formatMoney, formatExpenseDate } from "@/lib/expense-schema";
import { WorkspaceShell } from "@/components/workspace-shell";
import { IncomeEdit } from "@/components/income-edit";
import { FinanceDelete } from "@/components/finance-controls";
import "./incomes.css";
export default async function Incomes({ searchParams }: { searchParams: Promise<{ month?: string; page?: string; saved?: string; basis?: string }> }) {
  const user = await requireApproved(), params = await searchParams;
  const month = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month! : "";
  const page = Math.max(1,Math.min(100000,Number.parseInt(params.page ?? "1",10)||1));
  const basis = params.basis === "received" ? "received" : "budget";
  const data = await listIncomes(user.id,month,page,basis);
  const href = (value: number) => `/incomes?${new URLSearchParams({ month, basis, page:String(value) })}`;
  return <WorkspaceShell user={user}><div className="page-heading"><div><span className="eyebrow">MY INCOME</span><h1>รายรับของฉัน</h1><p className="intro">แยกวันที่รับเงินจริงจากเดือนที่นำเงินไปใช้ เช่น รับ 29 พ.ย. ใช้เป็นงบ ธ.ค.</p></div><Link className="button primary" href="/dashboard#finance-create">บันทึกรายรับใหม่</Link></div>{params.saved === "1" && <p className="income-success" role="status">แก้ไขรายรับเรียบร้อยแล้ว แสดงรายการตามเดือนที่นำเงินไปใช้ โดยคงวันที่รับเงินจริงตามที่บันทึก</p>}<section className="panel income-toolbar"><div><span className="muted">รายรับรวม{month ? "ในเดือนที่เลือก" : "ทุกเดือน"} ({basis === "budget" ? "ตามเดือนงบ" : "ตามวันที่รับจริง"}) · {data.count} รายการ</span><strong>{formatMoney(data.total)}</strong></div><form method="get"><label>แสดงรายรับตาม<select name="basis" defaultValue={basis}><option value="budget">เดือนที่นำเงินไปใช้</option><option value="received">วันที่รับเงินจริง</option></select></label><label>เดือน<input type="month" name="month" defaultValue={month} /></label><button className="button primary">แสดงข้อมูล</button><Link className="button subtle" href="/incomes">ทุกเดือน</Link></form></section><section className="panel member-panel"><div className="table-heading"><h2>รายการรายรับ</h2><span>แก้ไขและลบได้เฉพาะของตัวเอง</span></div><div className="table-scroll"><table><thead><tr><th>ชื่อรายรับ</th><th>วันที่รับเงินจริง</th><th>เดือนที่นำเงินไปใช้</th><th className="money-cell">จำนวนเงิน</th><th>จัดการ</th></tr></thead><tbody>{data.items.map(item => <tr key={item.id}><td className="income-description">{item.description}</td><td>{formatExpenseDate(item.date)}</td><td>{formatExpenseDate(item.budgetMonth+"-01").replace(/^1 /, "")}</td><td className="money-cell">{formatMoney(item.amount)}</td><td><div className="income-row-actions"><IncomeEdit income={item} /><FinanceDelete action="deleteIncome" id={item.id} label={item.description} /></div></td></tr>)}</tbody></table></div>{!data.items.length && <p className="empty-state">ไม่มีรายรับในเดือนที่เลือก ลองเลือกทุกเดือนหรือบันทึกรายรับใหม่</p>}<div className="pagination"><span>หน้า {page} · ครั้งละ 25 รายการ</span>{page>1&&<Link href={href(page-1)}>ก่อนหน้า</Link>}{page*25<data.count&&<Link href={href(page+1)}>ถัดไป</Link>}</div></section></WorkspaceShell>;
}
