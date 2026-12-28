/* StudyOS offline support, FCM messages, and best-effort background timer notifications. */
const CACHE = 'studyos-v15';
const FILES = ['./', 'index.html', 'lib/studyos-reminders.js', 'studyos-subjects.js', 'studyos-cloud.js', 'pwa.js', 'studyos-ui.js', 'studyos-rooms.js', 'studyos-extra.js', 'studyos-theme.css', 'madar-nav.css', 'madar-nav.js', 'madar-interactions.css', 'madar-interactions.js', 'madar-transitions.css', 'madar-transitions.js', 'manifest.json', 'privacy.html', 'terms.html', 'data-deletion.html', 'icon-192.png', 'icon-512.png'];
const CDN = ['https://www.gstatic.com/firebasejs/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];
const timerJobs = new Map();
const appBase = new URL(self.registration.scope);
const appIcon = new URL('icon-192.png', appBase).href;
const appUrl = value => {
  const url = new URL(value || './', appBase);
  if (url.origin === appBase.origin && appBase.pathname !== '/' && (url.pathname === '/' || url.pathname === '/index.html')) {
    url.pathname = appBase.pathname + url.pathname.replace(/^\//, '');
  }
  return url.href;
};

// FCM uses this same worker. It remains inert until the VAPID key is configured in the page.
try {
  importScripts('https://www.gstatic.com/firebasejs/13.5.0/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging-compat.js');
  firebase.initializeApp({ apiKey: 'AIzaSyCTEsmQU7ciyxVhhxkpMl_W9YIvnuUU-qA', authDomain: 'study-os-8e437.firebaseapp.com', projectId: 'study-os-8e437', storageBucket: 'study-os-8e437.firebasestorage.app', messagingSenderId: '412786507452', appId: '1:412786507452:web:c39b3e8a620dfe84709ab9' });
  firebase.messaging().onBackgroundMessage(payload => {
    const n = payload.notification || {};
    self.registration.showNotification(n.title || 'StudyOS', { body: n.body || '', icon: appIcon, badge: appIcon, tag: n.tag || 'studyos', data: { url: appUrl(payload.fcmOptions?.link || './') } });
  });
} catch (e) { /* FCM is optional until a VAPID key is configured. */ }

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('studyos-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  const d = e.data || {}, clientKey = e.source?.id || d.clientId || 'default';
  if (d.type === 'CANCEL_TIMER') {
    clearTimeout(timerJobs.get(clientKey)); timerJobs.delete(clientKey); return;
  }
  if (d.type === 'SCHEDULE_TIMER' && Number.isFinite(d.endAt)) {
    clearTimeout(timerJobs.get(clientKey));
    const wait = Math.max(0, d.endAt - Date.now());
    const job = setTimeout(async () => {
      timerJobs.delete(clientKey);
      try {
        await self.registration.showNotification(d.title || 'StudyOS', {
          body: d.body || 'انتهى وقت المذاكرة', icon: appIcon, badge: appIcon, tag: 'studyos-timer-' + clientKey, renotify: true,
          data: { url: appUrl(d.url || './') }, dir: d.dir === 'ltr' ? 'ltr' : 'rtl', lang: d.lang === 'en' ? 'en' : 'ar'
        });
      } catch (_) {}
    }, wait);
    timerJobs.set(clientKey, job);
  }
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = appUrl(e.notification.data?.url || './');
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    const existing = list.find(c => c.url === target) || list.find(c => {
      const url = new URL(c.url);
      return url.origin === appBase.origin && url.pathname.startsWith(appBase.pathname);
    });
    if (!existing) return clients.openWindow(target);
    try {
      const navigated = existing.url === target || !existing.navigate ? existing : await existing.navigate(target);
      return navigated?.focus?.() || clients.openWindow(target);
    } catch (_) { return clients.openWindow(target); }
  }));
});
self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || (url.origin !== location.origin && !CDN.some(p => request.url.startsWith(p)))) return;
  e.respondWith(fetch(request, url.origin === location.origin ? { cache: 'no-cache' } : undefined).then(res => {
    if (res.ok || res.type === 'opaque') e.waitUntil(caches.open(CACHE).then(c => c.put(request, res.clone())));
    return res;
  }).catch(async () => (await caches.match(request)) || Response.error()));
});
