import "server-only";
import { after } from "next/server";
import * as webpush from "web-push";
import { db } from "./db";
import { validPushEndpoint } from "./push-schema";

type Candidate = { notification_id: string; user_id: string; subscription_id: string; endpoint: string; p256dh: string; auth: string };
export async function pushPublicKey() {
  const rows = await db()`SELECT public_key FROM accounting_push_config WHERE singleton=true`;
  return rows.length ? String(rows[0].public_key) : null;
}
async function signingKeys() {
  const rows = await db()`SELECT public_key,private_key FROM accounting_push_config WHERE singleton=true`;
  if (!rows.length) throw new Error("Web Push is not configured");
  return { publicKey: String(rows[0].public_key), privateKey: String(rows[0].private_key), subject: "https://accounting-two-livid.vercel.app" };
}

export async function deliverPush(ids: string[], transport = webpush.sendNotification) {
  if (!ids.length) return;
  const sql = db();
  const candidates = await sql`SELECT n.id AS notification_id,n.user_id,s.id AS subscription_id,s.endpoint,s.p256dh,s.auth FROM accounting_notifications n JOIN accounting_users u ON u.id=n.user_id AND u.status='APPROVED' JOIN accounting_push_subscriptions s ON s.user_id=n.user_id AND s.created_at<=n.created_at JOIN accounting_sessions session ON session.token_hash=s.session_hash AND session.user_id=u.id AND session.expires_at>now() LEFT JOIN accounting_push_deliveries delivery ON delivery.notification_id=n.id AND delivery.subscription_id=s.id LEFT JOIN accounting_notification_settings prefs ON prefs.user_id=u.id WHERE (delivery.notification_id IS NULL OR (delivery.attempts<3 AND ((delivery.status='failed' AND delivery.last_attempt<now()-interval '30 seconds') OR (delivery.status='sending' AND delivery.last_attempt<now()-interval '2 minutes')))) AND n.id=ANY(${ids}::uuid[]) AND n.read_at IS NULL AND (prefs.push_since IS NULL OR n.created_at>=prefs.push_since) AND n.created_at>now()-interval '1 hour' AND ((n.type='PARTNER_EXPENSE' AND coalesce(prefs.partner_expense,true)) OR (n.type='BUDGET_ALERT' AND coalesce(prefs.budget_alert,true)) OR (n.type IN ('REPAYMENT_REQUEST','REPAYMENT_STATUS') AND coalesce(prefs.repayment_alert,true))) AND (n.couple_id IS NULL OR EXISTS (SELECT 1 FROM accounting_couple_members mine JOIN accounting_couple_members theirs ON theirs.couple_id=mine.couple_id AND theirs.user_id<>mine.user_id JOIN accounting_users partner ON partner.id=theirs.user_id AND partner.status='APPROVED' JOIN accounting_couples p ON p.id=mine.couple_id AND p.status='ACTIVE' WHERE mine.user_id=n.user_id AND p.id=n.couple_id)) ORDER BY n.created_at,s.id LIMIT 100`;
  if (!candidates.length) return;
  const vapidDetails = await signingKeys();
  for (let start = 0; start < candidates.length; start += 5) {
    await Promise.all((candidates.slice(start, start + 5) as Candidate[]).map(async row => {
      if (!validPushEndpoint(row.endpoint)) return;
      const claimed = await sql`INSERT INTO accounting_push_deliveries(notification_id,subscription_id,status) VALUES(${row.notification_id},${row.subscription_id},'sending') ON CONFLICT(notification_id,subscription_id) DO UPDATE SET status='sending',attempts=accounting_push_deliveries.attempts+1,last_attempt=now() WHERE accounting_push_deliveries.attempts<3 AND ((accounting_push_deliveries.status='failed' AND accounting_push_deliveries.last_attempt<now()-interval '30 seconds') OR (accounting_push_deliveries.status='sending' AND accounting_push_deliveries.last_attempt<now()-interval '2 minutes')) RETURNING notification_id`;
      if (!claimed.length) return;
      try {
        // Fetch sensitive content from an authenticated endpoint in the worker, not from a queued payload.
        await transport({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify({ id: row.notification_id, userId: row.user_id }), { vapidDetails, TTL: 3600, timeout: 4000, urgency: "high", topic: row.notification_id.replaceAll("-", "") });
        await sql`UPDATE accounting_push_deliveries SET status='sent' WHERE notification_id=${row.notification_id} AND subscription_id=${row.subscription_id}`;
      } catch (error) {
        const status = typeof error === "object" && error !== null && "statusCode" in error ? error.statusCode : null;
        if (status === 404 || status === 410) await sql`DELETE FROM accounting_push_subscriptions WHERE id=${row.subscription_id}`;
        else await sql`UPDATE accounting_push_deliveries SET status='failed' WHERE notification_id=${row.notification_id} AND subscription_id=${row.subscription_id}`;
      }
    }));
  }
}
export function schedulePush(ids: string[]) {
  if (ids.length) after(async () => { try { await deliverPush(ids); } catch { console.error("Web Push delivery could not complete."); } });
}
export async function recentPushIds(userId: string) {
  const rows = await db()`SELECT n.id FROM accounting_notifications n LEFT JOIN accounting_notification_settings prefs ON prefs.user_id=n.user_id WHERE n.user_id=${userId} AND n.read_at IS NULL AND (prefs.push_since IS NULL OR n.created_at>=prefs.push_since) AND n.created_at>now()-interval '1 hour' AND EXISTS(SELECT 1 FROM accounting_push_subscriptions s WHERE s.user_id=n.user_id) ORDER BY n.created_at DESC LIMIT 5`;
  return rows.map(row => String(row.id));
}
export function retryRecentPush(userId: string) {
  after(async () => {
    try {
      await deliverPush(await recentPushIds(userId));
    } catch { console.error("Web Push retry could not complete."); }
  });
}
export async function testDevicePush(userId: string, sessionHash: string) {
  const sql = db();
  const rows = await sql`SELECT s.id,s.endpoint,s.p256dh,s.auth FROM accounting_push_subscriptions s JOIN accounting_sessions session ON session.token_hash=s.session_hash AND session.expires_at>now() JOIN accounting_users actor ON actor.id=session.user_id AND actor.status='APPROVED' WHERE s.user_id=${userId} AND actor.id=s.user_id AND s.session_hash=${sessionHash} LIMIT 10`;
  if (!rows.length) return false;
  const vapidDetails = await signingKeys();
  let sent = false;
  for (const row of rows) {
    if (!validPushEndpoint(String(row.endpoint))) continue;
    try {
      await webpush.sendNotification({ endpoint: String(row.endpoint), keys: { p256dh: String(row.p256dh), auth: String(row.auth) } }, JSON.stringify({ test: true, userId }), { vapidDetails, TTL: 60, timeout: 4000 });
      sent = true;
    } catch (error) {
      if (typeof error === "object" && error !== null && "statusCode" in error && (error.statusCode === 404 || error.statusCode === 410)) await sql`DELETE FROM accounting_push_subscriptions WHERE id=${row.id}`;
    }
  }
  return sent;
}
