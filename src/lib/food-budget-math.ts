import { cents, money } from "./couple-math";

export function foodDayStatus(spent: string, limit: string) {
  const delta = cents(spent) - cents(limit);
  return { over: delta > BigInt(0), excess: money(delta > BigInt(0) ? delta : BigInt(0)), remaining: money(delta < BigInt(0) ? -delta : BigInt(0)) };
}
