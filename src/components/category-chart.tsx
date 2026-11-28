import { formatMoney } from "@/lib/expense-schema";
import { cents, money } from "@/lib/couple-math";

const colors = ["#176b54", "#779b48", "#e0a448", "#688fb5", "#9774b5", "#ce7862", "#479e9f", "#b49662", "#73817a"];
export function CategoryChart({ categories, total }: { categories: { id: string; name: string; amount: string }[]; total: string }) {
  if (!categories.length) return <div className="dashboard-empty">ยังไม่มีรายจ่ายในช่วงนี้ กราฟจะแสดงเมื่อมีข้อมูล</div>;
  const rows = categories.slice(0, 8);
  if (categories.length > 8) rows.push({ id: "other", name: "ประเภทอื่น ๆ", amount: money(categories.slice(8).reduce((sum, row) => sum + cents(row.amount), BigInt(0))) });
  const circumference = 2 * Math.PI * 70;
  const segments = rows.map((row, index) => ({ ...row, color: colors[index], fraction: Number(row.amount) / Number(total) }));
  return <div className="category-chart"><svg viewBox="0 0 200 200" role="img" aria-label="กราฟสัดส่วนรายจ่ายตามหมวดหมู่"><circle cx="100" cy="100" r="70" fill="none" stroke="#ecf1eb" strokeWidth="25" />{segments.map((row, index) => <circle key={row.id} cx="100" cy="100" r="70" fill="none" stroke={row.color} strokeWidth="25" strokeDasharray={`${row.fraction * circumference} ${circumference}`} strokeDashoffset={-segments.slice(0, index).reduce((sum, part) => sum + part.fraction * circumference, 0)} transform="rotate(-90 100 100)"><title>{`${row.name}: ${formatMoney(row.amount)} (${(row.fraction * 100).toFixed(1)}%)`}</title></circle>)}<text x="100" y="94" textAnchor="middle" className="chart-caption">รายจ่ายรวม</text><text x="100" y="118" textAnchor="middle" className="chart-amount">{formatMoney(total)}</text></svg><ul>{segments.map(row => <li key={row.id}><span className="chart-swatch" style={{ background: row.color }} /><span>{row.name}<small>{(row.fraction * 100).toFixed(1)}%</small></span><strong>{formatMoney(row.amount)}</strong></li>)}</ul></div>;
}
