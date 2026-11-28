export const entryLabels = {
  SPLIT: "แบ่งค่าใช้จ่าย", LOAN: "ให้แฟนยืม", SETTLEMENT: "คืนเงินให้แฟน",
  SAVING_IN: "เพิ่มเงินเก็บ", SAVING_OUT: "ถอนเงินเก็บ", INVEST: "นำเงินเก็บไปลงทุน", RETURN: "คืนเงินต้นจากการลงทุน",
} as const;
export type EntryKind = keyof typeof entryLabels;
export function cents(value: string): bigint {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error("Invalid amount");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}
export function money(value: bigint) {
  const sign = value < BigInt(0) ? "-" : "";
  const positive = value < BigInt(0) ? -value : value;
  return `${sign}${positive / BigInt(100)}.${String(positive % BigInt(100)).padStart(2, "0")}`;
}
export function splitShare(amount: string, percentage: number) {
  const basisPoints = Math.round(percentage * 100);
  return money((cents(amount) * BigInt(basisPoints) + BigInt(5000)) / BigInt(10000));
}
export function coupleTotals(rows: { kind: EntryKind; created_by: string; amount: string; partner_share: string }[], userId: string) {
  let net = BigInt(0), saving = BigInt(0), investment = BigInt(0), advancedByYou = BigInt(0), advancedByPartner = BigInt(0);
  for (const row of rows) {
    const value = cents(row.amount);
    const own = row.created_by === userId;
    const direction = own ? BigInt(1) : BigInt(-1);
    if (row.kind === "SPLIT" || row.kind === "LOAN") {
      const owed = row.kind === "SPLIT" ? cents(row.partner_share) : value;
      net += direction * owed;
      if (own) advancedByYou += owed; else advancedByPartner += owed;
    }
    if (row.kind === "SETTLEMENT") net += direction * value;
    if (row.kind === "SAVING_IN") saving += value;
    if (row.kind === "SAVING_OUT") saving -= value;
    if (row.kind === "INVEST") { saving -= value; investment += value; }
    if (row.kind === "RETURN") { investment -= value; saving += value; }
  }
  return { net: money(net), youOwe: money(net < BigInt(0) ? -net : BigInt(0)), partnerOwes: money(net > BigInt(0) ? net : BigInt(0)), saving: money(saving), investment: money(investment), assets: money(saving + investment), advancedByYou: money(advancedByYou), advancedByPartner: money(advancedByPartner) };
}
