import { z } from "zod";

export function validPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash && (host === "fcm.googleapis.com" || host.endsWith(".push.services.mozilla.com") || host.endsWith(".push.apple.com") || host.endsWith(".notify.windows.com"));
  } catch { return false; }
}
export const pushEndpoint = z.string().max(2048).refine(validPushEndpoint);
export const pushSubscription = z.object({ endpoint: pushEndpoint, keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }) });
export const pushAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("subscribe"), subscription: pushSubscription }),
  z.object({ action: z.literal("unsubscribe"), endpoint: pushEndpoint }),
  z.object({ action: z.literal("test") }),
]);
