import { dailyBudget } from "@/lib/dashboard-utils";
import { formatMoney, todayInBangkok } from "@/lib/expense-schema";
export function DailyAllowance({ amount, spent, month }: { amount: string; spent: string; month: string }) {
  const result = dailyBudget(amount, spent, month, todayInBangkok());
  return <div className="daily-allowance"><strong>{result.closed ? "เดือนนี้สิ้นสุดแล้ว" : `ใช้ได้เฉลี่ย ${formatMoney(result.perDay)} / วัน`}</strong><small>{result.closed ? `งบคงเหลือ ณ สิ้นเดือน ${formatMoney(result.remaining)}` : `งบเหลือ ${formatMoney(result.remaining)} ÷ ${result.daysLeft} วัน${month === todayInBangkok().slice(0,7) ? " (รวมวันนี้)" : "ของเดือนที่เลือก"}`}</small><small>หักรายจ่ายที่บันทึกทั้งเดือน รวมรายการลงวันที่ล่วงหน้า ปัดลงเป็นสตางค์เพื่อไม่ให้รวมเกินงบ</small></div>;
}
export function GoalCreateLink() { return <a href="#saving-goal-create" className="button subtle">สร้างเป้าหมายออม</a>; }
