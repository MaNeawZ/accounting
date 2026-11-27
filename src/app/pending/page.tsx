import { getUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { logout, checkStatus } from "@/app/actions";
export default async function PendingPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.status === "APPROVED") redirect("/");
  const rejected = user.status === "REJECTED";
  return <AuthShell><div className="status-icon">{rejected ? "!" : "◷"}</div><span className="eyebrow">ACCOUNT STATUS</span><h2>{rejected ? "บัญชีไม่ได้รับการอนุมัติ" : "รออีกนิด ใกล้พร้อมแล้ว"}</h2><p className="intro">สวัสดี {user.name}<br />{rejected ? "กรุณาติดต่อ Admin ของทีมเพื่อสอบถามรายละเอียด" : "สมัครสมาชิกเรียบร้อยแล้ว บัญชีของคุณอยู่ระหว่างรอ Admin ตรวจสอบและอนุมัติ"}</p><div className="account-detail"><span>บัญชีของคุณ</span><strong>{user.email}</strong><span className={`badge ${user.status.toLowerCase()}`}>{rejected ? "ไม่อนุมัติ" : "รออนุมัติ"}</span></div><form action={checkStatus}><button className="button primary full">ตรวจสอบสถานะอีกครั้ง</button></form><form action={logout}><button className="button subtle full">ออกจากระบบ</button></form></AuthShell>;
}
