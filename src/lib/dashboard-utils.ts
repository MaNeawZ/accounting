import { z } from "zod";
import { cents, money } from "./couple-math";

export const periods = { day: "รายวัน", week: "รายสัปดาห์", month: "รายเดือน", year: "รายปี", custom: "ช่วงวันที่" } as const;
export function incomeReportBasis(period: string, requested?: string) {
  return (period === "month" || period === "year") && requested !== "received" ? "budget" : "received";
}
type Params = { period?: string; date?: string; start?: string; end?: string; scope?: string; userId?: string };
const validDate = (value?: string) => z.iso.date().safeParse(value).success && value! >= "1900-01-01" && value! <= "2099-12-31";
const iso = (date: Date) => date.toISOString().slice(0, 10);
export function dateRange(params: Params, today: string) {
  const period = params.period && Object.hasOwn(periods, params.period) ? params.period as keyof typeof periods : "month";
  const date = validDate(params.date) ? params.date! : today;
  const anchor = new Date(`${date}T00:00:00Z`);
  let start = date, end = date, error = "";
  if (period === "week") {
    const monday = new Date(anchor); monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const sunday = new Date(monday); sunday.setUTCDate(sunday.getUTCDate() + 6);
    start = iso(monday); end = iso(sunday);
  }
  if (period === "month") { start = date.slice(0, 7) + "-01"; end = iso(new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0))); }
  if (period === "year") { start = date.slice(0, 4) + "-01-01"; end = date.slice(0, 4) + "-12-31"; }
  if (period === "custom") {
    if (validDate(params.start) && validDate(params.end) && params.start! <= params.end!) { start = params.start!; end = params.end!; }
    else error = "กรุณาเลือกช่วงวันที่ให้ถูกต้อง โดยวันเริ่มต้นต้องไม่เกินวันสิ้นสุด";
  }
  const month = (period === "custom" ? end : date).slice(0, 7);
  const monthStart = month + "-01";
  const reference = new Date(`${monthStart}T00:00:00Z`);
  const monthEnd = iso(new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth() + 1, 0)));
  const previousStart = iso(new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth() - 1, 1)));
  return { period, date, start, end, month, monthStart, monthEnd, previousStart, error };
}
export function comparison(current: string, previous: string) {
  const change = cents(current) - cents(previous);
  return { change: money(change), percent: cents(previous) === BigInt(0) ? null : Number(change) / Number(cents(previous)) * 100 };
}
export function progress(saved: string, target: string) {
  const remaining = cents(target) - cents(saved);
  return { percent: Math.min(100, Math.max(0, Number(cents(saved)) / Number(cents(target)) * 100)), remaining: money(remaining > BigInt(0) ? remaining : BigInt(0)), achieved: remaining <= BigInt(0) };
}
export function dailyBudget(budget: string, spent: string, month: string, today: string, period?: { start: string; end: string }) {
  const reference = new Date(`${month}-01T00:00:00Z`);
  const lastDay = new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth() + 1, 0)).getUTCDate();
  const start = period?.start ?? `${month}-01`;
  const end = period?.end ?? `${month}-${String(lastDay).padStart(2,"0")}`;
  const remainingStart = today > start ? today : start;
  const daysLeft = remainingStart > end ? 0 : Math.round((Date.parse(end+"T00:00:00Z")-Date.parse(remainingStart+"T00:00:00Z"))/86400000)+1;
  const delta = cents(budget) - cents(spent);
  const remaining = delta > BigInt(0) ? delta : BigInt(0);
  return { daysLeft, remaining: money(remaining), perDay: money(daysLeft > 0 ? remaining / BigInt(daysLeft) : BigInt(0)), closed: daysLeft === 0 };
}
