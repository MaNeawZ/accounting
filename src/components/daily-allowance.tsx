import { dailyBudget } from "@/lib/dashboard-utils";
import { formatMoney, todayInBangkok } from "@/lib/expense-schema";
export function DailyAllowance({ amount, spent, month, start, end }: { amount: string; spent: string; month: string; start?: string; end?: string }) {
  const today = todayInBangkok();
  const period = start && end ? { start, end } : undefined;
  const result = dailyBudget(amount, spent, month, today, period);
  return <div className="daily-allowance"><strong>{result.closed ? "รอบงบนี้สิ้นสุดแล้ว" : `ใช้ได้เฉลี่ย ${formatMoney(result.perDay)} / วัน`}</strong><small>{result.closed ? `งบคงเหลือเมื่อสิ้นรอบ ${formatMoney(result.remaining)}` : `งบเหลือ ${formatMoney(result.remaining)} ÷ ${result.daysLeft} วัน${start && start <= today ? " (รวมวันนี้)" : "ของรอบที่เลือก"}`}</small><small>หักรายจ่ายที่บันทึกตามรอบที่แสดง รวมรายการลงวันที่ล่วงหน้า ปัดลงเป็นสตางค์เพื่อไม่ให้รวมเกินงบ</small></div>;
}
export function GoalCreateLink() { return <a href="#saving-goal-create" className="button subtle">สร้างเป้าหมายออม</a>; }
