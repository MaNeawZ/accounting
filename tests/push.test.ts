import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { validPushEndpoint, pushAction } from "../src/lib/push-schema";

test("Push endpoints allow browser providers and reject internal URLs, redirects and lookalike domains", () => {
  for (const url of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/test", "https://web.push.apple.com/test", "https://wns2-test.notify.windows.com/w/?token=test"]) assert.equal(validPushEndpoint(url), true);
  for (const url of ["http://fcm.googleapis.com/test", "https://localhost/", "https://127.0.0.1/", "https://fcm.googleapis.com.evil.example/a", "https://fcm.googleapis.com:444/a", "https://x@fcm.googleapis.com/a", "https://fcm.googleapis.com/a#secret", "https://example.com/a", "not a url"]) assert.equal(validPushEndpoint(url), false);
  assert.equal(pushAction.safeParse({ action: "subscribe", subscription: { endpoint: "https://fcm.googleapis.com/test", keys: { p256dh: "bad", auth: "bad" } } }).success, false);
});
function worker(content: object | null) {
  const listeners = new Map<string, (event: Record<string, unknown>) => void>();
  const shown: { title: string; options: { body: string; data: { url: string } } }[] = [], opened: string[] = [], badges: number[] = [];
  let closed = 0;
  const scope = { location: { origin: "https://accounting.example" }, addEventListener: (type: string, callback: (event: Record<string, unknown>) => void) => listeners.set(type, callback), registration: { showNotification: async (title: string, options: typeof shown[number]["options"]) => { shown.push({ title, options }); }, getNotifications: async () => [{ close() { closed++; } }] }, navigator: { setAppBadge: async (value: number) => { badges.push(value); }, clearAppBadge: async () => { badges.push(0); } }, clients: { matchAll: async () => [], openWindow: async (url: string) => { opened.push(url); } } };
  runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self: scope, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, fetch: async () => ({ ok: content !== null, json: async () => content }) });
  async function fire(type: string, event: object) { let completion: Promise<unknown> | undefined; listeners.get(type)!({ ...event, waitUntil: (promise: Promise<unknown>) => { completion = promise; } }); await completion; }
  return { fire, shown, opened, badges, listeners, closed: () => closed };
}
test("Worker fetches current authorized contents, badges the app and never caches financial pages", async () => {
  const w = worker({ title: "New expense", body: "Authorized message", url: "/expenses/123", unread: 3 });
  await w.fire("push", { data: { json: () => ({ id: "one", userId: "user" }) } });
  assert.equal(w.shown[0].options.body, "Authorized message"); assert.deepEqual(w.badges, [3]); assert.equal(w.listeners.has("fetch"), false);
  await w.fire("notificationclick", { notification: { close() {}, data: { url: "/expenses/123" } } });
  assert.equal(w.opened[0], "https://accounting.example/expenses/123");
  await w.fire("notificationclick", { notification: { close() {}, data: { url: "https://evil.example" } } });
  assert.equal(w.opened[1], "https://accounting.example/notifications");
  await w.fire("message", { data: { type: "clear-notifications" } }); assert.equal(w.closed(), 1); assert.equal(w.badges.at(-1), 0);
});
test("Queued push messages reveal no expense content after logout, account switch or revoked access", async () => {
  const w = worker(null);
  await w.fire("push", { data: { json: () => ({ id: "old", userId: "previous-user", title: "Private meal", body: "SECRET 9000" }) } });
  assert.equal(w.shown.length, 1); assert.ok(!JSON.stringify(w.shown).includes("SECRET")); assert.ok(!JSON.stringify(w.shown).includes("Private meal"));
  assert.equal(w.shown[0].options.data.url, "/notifications");
});
