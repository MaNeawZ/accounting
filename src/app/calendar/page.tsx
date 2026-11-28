import Link from "next/link";
import { requireApproved } from "@/lib/auth";
import { getCalendar } from "@/lib/calendar";
import { formatMoney, formatExpenseDate, paymentMethods, todayInBangkok } from "@/lib/expense-schema";
import { WorkspaceShell } from "@/components/workspace-shell";
import "./calendar.css";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string; date?: string; scope?: string; page?: string }> }) {
  const user = await requireApproved(); const data = await getCalendar(user, await searchParams);
  const first = new Date(`${data.month}-01T00:00:00Z`);
  const totalDays = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const offset = (first.getUTCDay()+6)%7;
  const monthAt = (delta: number) => new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+delta,1)).toISOString().slice(0,7);
  const monthName = new Date(`${data.month}-01T00:00:00+07:00`).toLocaleDateString("th-TH",{month:"long",year:"numeric",timeZone:"Asia/Bangkok"});
  const daySummary = data.days.find(day => day.date === data.date);
  const href = (date: string,page=1,month=data.month) => `/calendar?${new URLSearchParams({month,date,scope:data.scope,page:String(page)})}#day-items`;
  return <WorkspaceShell user={user}><span className="eyebrow">DAILY EXPENSE CALENDAR</span><div className="page-heading"><div><h1>ปฏิทินรายจ่าย</h1><p className="intro">กดวันที่เพื่อดูรายจ่ายทั้งหมดของวันนั้น รวมเงินสดและโอนเงิน</p></div><Link href="/expenses/new" className="button primary">บันทึกรายจ่าย</Link></div><form className="panel calendar-filters" method="get"><label>เดือน<input name="month" type="month" defaultValue={data.month} required /></label><label>ข้อมูลที่แสดง<select name="scope" defaultValue={data.scope}><option value="mine">ของฉัน</option><option value="couple">ฉันและคู่ที่ผูกบัญชี</option>{user.role === "ADMIN" && <option value="all">ทุกผู้ใช้งาน</option>}</select></label><button className="button primary">แสดงปฏิทิน</button></form>
    <section className="panel"><div className="calendar-heading"><Link className="button subtle" href={href(monthAt(-1)+"-01",1,monthAt(-1)).replace("#day-items","")}>เดือนก่อน</Link><h2>{monthName}</h2><Link className="button subtle" href={href(monthAt(1)+"-01",1,monthAt(1)).replace("#day-items","")}>เดือนถัดไป</Link></div><div className="calendar-scroll"><div className="calendar-grid">{["จันทร์","อังคาร","พุธ","พฤหัส","ศุกร์","เสาร์","อาทิตย์"].map(day=><div className="calendar-weekday" key={day}>{day}</div>)}{Array.from({length:offset},(_,index)=><div className="calendar-blank" key={`blank-${index}`} />)}{Array.from({length:totalDays},(_,index)=>{
      const date=`${data.month}-${String(index+1).padStart(2,"0")}`;
      const day=data.days.find(item=>item.date===date);
      return <Link key={date} href={href(date)} aria-current={date===data.date?"date":undefined} aria-label={`${formatExpenseDate(date)} ${day?`${day.count} รายการ รวม ${formatMoney(day.total)}`:"ไม่มีรายจ่าย"}`} className={`calendar-day ${date===todayInBangkok()?"today":""}`}><strong>{index+1}</strong>{day?<><span>{formatMoney(day.total)}</span><small>{day.count} รายการ</small></>:<small>ไม่มีรายจ่าย</small>}</Link>;
    })}</div></div><p className="muted">ยอดในแต่ละช่องคือรายจ่ายรวมทั้งวัน เลื่อนปฏิทินแนวนอนได้บนหน้าจอเล็ก</p></section>
    <section className="panel member-panel calendar-day-list" id="day-items"><div className="table-heading"><div><h2>{formatExpenseDate(data.date)}</h2><span>{data.total} รายการ · รวม {formatMoney(daySummary?.total??"0")}</span></div></div><div className="table-scroll"><table><thead><tr><th>รายการ</th><th>ผู้จ่าย</th><th>ประเภท</th><th>ชำระด้วย</th><th>จำนวนเงิน</th></tr></thead><tbody>{data.items.map(item=><tr key={item.id}><td><Link className="calendar-item-link" href={`/expenses/${item.id}`}>{item.description}</Link></td><td>{item.owner_name}</td><td>{item.category_name}</td><td>{paymentMethods[item.payment_method as keyof typeof paymentMethods]}</td><td>{formatMoney(item.amount)}</td></tr>)}</tbody></table></div>{!data.items.length&&<p className="empty-state">ไม่มีรายจ่ายในวันที่เลือก</p>}<div className="pagination"><span>หน้า {data.page} · ครั้งละ 25 รายการ</span>{data.page>1&&<Link href={href(data.date,data.page-1)}>ก่อนหน้า</Link>}{data.page*25<data.total&&<Link href={href(data.date,data.page+1)}>ถัดไป</Link>}</div></section>
  </WorkspaceShell>;
}
