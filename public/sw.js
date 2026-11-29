/* global self */
// Push only: financial pages, API responses and receipt images are never cached here.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload = {};
    try { payload = event.data?.json() || {}; } catch { /* A malformed push still gets a safe visible notification. */ }
    let content = { title: 'บัญชี', body: 'มีการอัปเดตใหม่ เปิดแอปเพื่อตรวจสอบ', url: '/notifications' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const query = new URLSearchParams({ userId: String(payload.userId || ''), ...(payload.test ? { test: '1' } : { id: String(payload.id || '') }) });
      const response = await fetch('/api/push/message?' + query, { credentials: 'include', cache: 'no-store', signal: controller.signal });
      if (response.ok) content = await response.json();
    } catch { /* Offline, signed-out and switched accounts receive no financial details. */ }
    finally { clearTimeout(timer); }
    await self.registration.showNotification(content.title, { body: content.body, icon: '/icons/wallet-192.png', badge: '/icons/notification-badge.png', tag: payload.test ? 'accounting-push-test' : 'accounting-' + String(payload.id || 'update'), data: { url: content.url }, renotify: false });
    if (typeof content.unread === 'number' && self.navigator.setAppBadge) {
      try { if (content.unread) await self.navigator.setAppBadge(content.unread); else await self.navigator.clearAppBadge(); } catch { /* Badging support depends on the device. */ }
    }
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const raw = event.notification.data?.url;
    const url = typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? new URL(raw, self.location.origin) : new URL('/notifications', self.location.origin);
    if (url.origin !== self.location.origin) return;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === url.origin && 'navigate' in client) { await client.navigate(url.href); await client.focus(); return; }
    }
    await self.clients.openWindow(url.href);
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'clear-notifications') return;
  event.waitUntil((async () => {
    const notifications = await self.registration.getNotifications();
    notifications.forEach(notification => notification.close());
    if (self.navigator.clearAppBadge) try { await self.navigator.clearAppBadge(); } catch { /* Optional platform support. */ }
  })());
});
