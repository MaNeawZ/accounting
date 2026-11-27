// OCR suggestions only. Users must review all fields before saving.
export type SlipSuggestion = { amount: string; expenseDate: string; description: string };

function dateValue(day: string, month: string | number, year: string) {
  let y = Number(year);
  if (y < 100) y += y >= 40 ? 2500 : 2000;
  if (y > 2400) y -= 543;
  const date = `${y}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

export function parseSlip(text: string): SlipSuggestion {
  const normalized = text.replace(/[๐-๙]/g, digit => String("๐๑๒๓๔๕๖๗๘๙".indexOf(digit)));
  const lines = normalized.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  let expenseDate = "";
  const iso = normalized.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) expenseDate = dateValue(iso[3], iso[2], iso[1]);
  const numeric = normalized.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})\b/);
  if (!expenseDate && numeric) expenseDate = dateValue(numeric[1], numeric[2], numeric[3]);
  const months = ["มกราคม|ม\\.?\\s*ค\\.?", "กุมภาพันธ์|ก\\.?\\s*พ\\.?", "มีนาคม|มี\\.?\\s*ค\\.?", "เมษายน|เม\\.?\\s*ย\\.?", "พฤษภาคม|พ\\.?\\s*ค\\.?", "มิถุนายน|มิ\\.?\\s*ย\\.?", "กรกฎาคม|ก\\.?\\s*ค\\.?", "สิงหาคม|ส\\.?\\s*ค\\.?", "กันยายน|ก\\.?\\s*ย\\.?", "ตุลาคม|ต\\.?\\s*ค\\.?", "พฤศจิกายน|พ\\.?\\s*ย\\.?", "ธันวาคม|ธ\\.?\\s*ค\\.?"];
  if (!expenseDate) for (let index = 0; index < months.length; index++) {
    const found = normalized.match(new RegExp(`(\\d{1,2})\\s*(?:${months[index]})\\s*(\\d{4}|\\d{2})(?!\\d)`));
    if (found) { expenseDate = dateValue(found[1], index + 1, found[2]); break; }
  }

  const totalLabel = /จำนวนเงิน|ยอดชำระ|ยอดรวม|รวมสุทธิ|ยอดโอน|grand\s*total|net\s*total|amount|\btotal\b/i;
  const excluded = /ค่าธรรมเนียม|fee|balance|คงเหลือ|เงินทอน|change|ส่วนลด|discount|subtotal/i;
  const amounts: { value: string; score: number; index: number }[] = [];
  lines.forEach((line, index) => {
    if (excluded.test(line)) return;
    const previous = lines[index - 1] ?? "";
    const label = totalLabel.test(line) || (totalLabel.test(previous) && !excluded.test(previous));
    // Decimal values avoid mistaking transaction IDs, phone numbers and dates for money.
    const matches = [...line.matchAll(/(?:^|[^\d.,])(\d{1,3}(?:,\d{3})+\.\d{2}|\d{1,8}\.\d{2})(?![\d.,])/g)];
    for (const match of matches) {
      const value = match[1].replaceAll(",", "");
      if (Number(value) > 0 && Number(value) <= 99999999.99) amounts.push({ value, score: label ? 10 : /บาท|THB|฿/i.test(line) ? 3 : 1, index });
    }
    if (!matches.length && label) {
      const integer = line.match(/(?:จำนวนเงิน|ยอดชำระ|ยอดรวม|รวมสุทธิ|ยอดโอน|amount|total)\s*[:：]?\s*(\d{1,8})(?:\s*(?:บาท|THB|฿))?\s*$/i);
      if (integer && Number(integer[1]) > 0) amounts.push({ value: `${integer[1]}.00`, score: 10, index });
    }
  });
  amounts.sort((a, b) => b.score - a.score || b.index - a.index);
  const amount = amounts[0] && (amounts[0].score >= 3 || amounts.length === 1) ? amounts[0].value : "";

  let description = "";
  const recipient = /^(?:ผู้รับเงิน|ชื่อผู้รับ|ผู้รับ|โอนไปยัง|ร้านค้า|(?:merchant|recipient|to)\b)\s*[:：]?\s*/i;
  for (let i = 0; i < lines.length; i++) {
    if (!recipient.test(lines[i])) continue;
    const candidate = lines[i].replace(recipient, "") || lines[i + 1] || "";
    if (candidate && !/^[\d\s\-xX*]+$/.test(candidate) && !totalLabel.test(candidate)) { description = candidate.slice(0, 160); break; }
  }
  return { amount, expenseDate, description };
}
