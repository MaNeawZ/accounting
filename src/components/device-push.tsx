"use client";
import { useEffect, useState } from "react";

async function send(data: Record<string, unknown>) {
  const response = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "เชื่อมต่อการแจ้งเตือนไม่สำเร็จ");
}
const supported = () => window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
async function worker() { await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }); return navigator.serviceWorker.ready; }

export function DevicePushSync() {
  useEffect(() => {
    if (!supported()) return;
    let active = true;
    void worker().then(async registration => {
      if (Notification.permission !== "granted") return;
      const subscription = await registration.pushManager.getSubscription();
      if (active && subscription) await send({ action: "subscribe", subscription: subscription.toJSON() });
    }).catch(() => { /* Keep the inbox usable when browser push is unavailable. */ });
    return () => { active = false; };
  }, []);
  return null;
}
type State = { status: "checking" | "unsupported" | "denied" | "ready" | "enabled"; publicKey?: string; ios?: boolean; installed?: boolean };
export function DevicePushSettings() {
  const [state, setState] = useState<State>({ status: "checking" });
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function inspect(): Promise<State> {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const installed = window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
      if (!supported()) return { status: "unsupported", ios, installed };
      const registration = await worker();
      const response = await fetch("/api/push", { cache: "no-store" });
      if (!response.ok) throw new Error("ตรวจสอบการแจ้งเตือนไม่สำเร็จ");
      const data = await response.json(), subscription = await registration.pushManager.getSubscription();
      if (!data.publicKey) throw new Error("ระบบแจ้งเตือนยังไม่พร้อม");
      if (subscription && Notification.permission === "granted") await send({ action: "subscribe", subscription: subscription.toJSON() });
      return { status: Notification.permission === "denied" ? "denied" : subscription && Notification.permission === "granted" ? "enabled" : "ready", publicKey: data.publicKey, ios, installed };
    }
    void inspect().then(result => { if (active) setState(result); }).catch(cause => { if (active) { setError(cause instanceof Error ? cause.message : "เชื่อมต่อไม่สำเร็จ"); setState({ status: "unsupported" }); } });
    return () => { active = false; };
  }, []);
  async function enable() {
    if (busy || !state.publicKey) return;
    setBusy(true); setError(""); setMessage("");
    try {
      // Ask directly from the tap, before awaiting registration or network requests.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setState(previous => ({ ...previous, status: permission === "denied" ? "denied" : "ready" })); return; }
      const registration = await worker();
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const decoded = atob(state.publicKey.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(state.publicKey.length / 4) * 4, "="));
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(decoded, character => character.charCodeAt(0)) });
      }
      await send({ action: "subscribe", subscription: subscription.toJSON() });
      setState(previous => ({ ...previous, status: "enabled" })); setMessage("เปิดแจ้งเตือนบนเครื่องนี้แล้ว");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "เปิดแจ้งเตือนไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  async function disable() {
    if (busy) return; setBusy(true); setError(""); setMessage("");
    try {
      const registration = await worker(), subscription = await registration.pushManager.getSubscription();
      if (subscription) { await send({ action: "unsubscribe", endpoint: subscription.endpoint }); await subscription.unsubscribe(); }
      navigator.serviceWorker.controller?.postMessage({ type: "clear-notifications" });
      setState(previous => ({ ...previous, status: "ready" })); setMessage("ปิดแจ้งเตือนเฉพาะเครื่องนี้แล้ว");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ปิดแจ้งเตือนไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  async function test() {
    if (busy) return; setBusy(true); setError(""); setMessage("");
    try { await send({ action: "test" }); setMessage("ส่งแจ้งเตือนทดสอบแล้ว ตรวจดูการแจ้งเตือนของเครื่องนี้"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "ส่งทดสอบไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  const iosNeedsInstall = state.ios && !state.installed;
  return <section className="panel device-push-panel"><div><span className="eyebrow">PUSH NOTIFICATIONS</span><h2>แจ้งเตือนบนอุปกรณ์นี้</h2><p>รับแจ้งเตือนรายจ่ายใหม่ของคู่ การคืนเงิน และงบรายเดือน แม้ไม่ได้เปิดหน้าเว็บอยู่ แตะข้อความเพื่อดูรายละเอียด</p><p className="muted">{state.status === "checking" ? "กำลังตรวจสอบอุปกรณ์…" : iosNeedsInstall ? "iPhone / iPad: กดแชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอนแอปเพื่ออนุญาตแจ้งเตือน (iOS 16.4 ขึ้นไป)" : state.status === "unsupported" ? "เบราว์เซอร์นี้ยังใช้ Push ไม่ได้ ลองเปิดด้วย Safari บน iPhone หรือ Chrome / Edge บน Android" : state.status === "denied" ? "เครื่องนี้บล็อกการแจ้งเตือนอยู่ กรุณาอนุญาตในการตั้งค่าเบราว์เซอร์หรือการตั้งค่าการแจ้งเตือนของเครื่อง แล้วเปิดหน้านี้ใหม่" : state.status === "enabled" ? "เปิดใช้งานแล้ว · การแจ้งเตือนจะใช้ประเภทที่คุณเลือกไว้ด้านล่าง" : "ยังไม่ได้เปิดแจ้งเตือนบนเครื่องนี้"}</p></div><div className="device-push-actions">{state.status === "enabled" ? <><button className="button primary" disabled={busy} onClick={() => void test()}>ส่งแจ้งเตือนทดสอบ</button><button className="button subtle" disabled={busy} onClick={() => void disable()}>ปิดแจ้งเตือนเครื่องนี้</button></> : <button className="button primary" disabled={busy || state.status !== "ready" || Boolean(iosNeedsInstall)} onClick={() => void enable()}>{busy ? "กำลังเชื่อมต่อ…" : "เปิดแจ้งเตือนบนเครื่องนี้"}</button>}</div>{message && <p className="notice-success" role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}</section>;
}
