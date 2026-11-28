/* eslint-disable @next/next/no-img-element -- session-protected images bypass the public image optimizer */
export function ExpenseSlip({ id, description, hasSlip }: { id: string; description: string; hasSlip: boolean }) {
  if (!hasSlip) return <div className="cash-slip-placeholder"><h3>ชำระด้วยเงินสด</h3><p>รายการนี้บันทึกโดยไม่แนบรูปสลิป</p></div>;
  return <><img src={`/api/expenses/${id}/slip`} alt={`สลิปของรายการ ${description}`} /><a className="button subtle" href={`/api/expenses/${id}/slip`} target="_blank" rel="noopener noreferrer">เปิดรูปขนาดเต็ม</a></>;
}
