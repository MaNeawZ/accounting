import Link from "next/link";
import { requireApproved } from "@/lib/auth";
import { listExpenses } from "@/lib/expenses";
import { paymentMethods, formatMoney, formatExpenseDate } from "@/lib/expense-schema";
import { getCategories } from "@/lib/categories";
import { CategorySelect } from "@/components/category-select";
import { DeleteExpenseButton } from "@/components/delete-expense-button";
import { WorkspaceShell } from "@/components/workspace-shell";

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ category?: string; month?: string; page?: string; deleted?: string }> }) {
  const user = await requireApproved();
  const params = await searchParams;
  const categories = await getCategories(user);
  const category = params.category && categories.some(item => item.id === params.category) ? params.category : "";
  const month = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month! : "";
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1));
  const { expenses, count, total } = await listExpenses(user, category, month, page);
  const pageUrl = (value: number) => `/expenses?${new URLSearchParams({ category, month, page: String(value) })}`;
  return <WorkspaceShell user={user}><div className="page-heading"><div><span className="eyebrow">EXPENSE TRACKER</span><h1>{user.role === "ADMIN" ? "รายจ่ายของสมาชิก" : "รายจ่ายของฉัน"}</h1><p className="intro">{user.role === "ADMIN" ? "คุณมีสิทธิ์ Admin จึงดูรายจ่ายและสลิปของสมาชิกทุกคนได้" : "จัดเก็บรายจ่ายพร้อมสลิปในพื้นที่ส่วนตัวของคุณ"}</p></div><Link href="/expenses/new" className="button primary">＋ บันทึกรายจ่าย</Link></div>
    {params.deleted === "1" && <p className="success-message" role="status">ลบรายจ่ายและรูปสลิปเรียบร้อยแล้ว</p>}
    <div className="expense-overview"><section className="panel expense-total"><span>ยอดรายจ่ายตามตัวกรอง</span><strong>{formatMoney(total)}</strong><small>{count.toLocaleString("th-TH")} รายการ</small></section><form className="panel expense-filters" method="get"><CategorySelect key={category} options={categories} initialValue={category} /><label htmlFor="filter-month">เดือน<input id="filter-month" name="month" type="month" defaultValue={month} /></label><button className="button primary">กรองรายการ</button><Link href="/expenses" className="button subtle">ล้างตัวกรอง</Link></form></div>
    <section className="panel member-panel"><div className="table-heading"><h2>รายการรายจ่าย</h2><span>ครั้งละ 25 รายการ</span></div>{expenses.length ? <div className="table-scroll"><table><thead><tr><th>รายการ</th><th>ประเภท</th><th>วันที่</th>{user.role === "ADMIN" && <th>เจ้าของรายการ</th>}<th className="money-cell">จำนวนเงิน</th><th>สลิป</th><th>การดำเนินการ</th></tr></thead><tbody>{expenses.map(expense => <tr key={expense.id}><td><Link className="expense-title" href={`/expenses/${expense.id}`}>{expense.description}</Link><small className="payment-method-label">{paymentMethods[expense.payment_method as keyof typeof paymentMethods]}</small></td><td><span className={`expense-category category-${expense.category.toLowerCase()}`}>{expense.category_name}</span></td><td>{formatExpenseDate(expense.expense_date)}</td>{user.role === "ADMIN" && <td><div className="member"><div><strong>{expense.owner_name}</strong><small>{expense.owner_email}</small></div></div></td>}<td className="money-cell">{formatMoney(expense.amount)}</td><td><Link className="slip-link" href={`/expenses/${expense.id}`}>ดูรายละเอียด</Link></td><td>{expense.user_id === user.id ? <DeleteExpenseButton id={expense.id} description={expense.description} /> : <span className="muted">เฉพาะเจ้าของรายการ</span>}</td></tr>)}</tbody></table></div> : <div className="empty-state"><span aria-hidden="true">▤</span><h3>ยังไม่มีรายจ่ายในรายการนี้</h3><p>เริ่มด้วยการอัปโหลดสลิป หรือปรับตัวกรองเพื่อดูรายการอื่น</p><Link className="button primary" href="/expenses/new">บันทึกรายจ่ายแรก</Link></div>}<div className="pagination"><span>หน้า {page}</span>{page > 1 && <Link href={pageUrl(page - 1)}>ก่อนหน้า</Link>}{page * 25 < count && <Link href={pageUrl(page + 1)}>ถัดไป</Link>}</div></section>
  </WorkspaceShell>;
}
