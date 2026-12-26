/* StudyOS offline support, FCM messages, and best-effort background timer notifications. */
const CACHE = 'studyos-v10';
const FILES = ['./', 'index.html', 'studyos-subjects.js', 'studyos-cloud.js', 'pwa.js', 'studyos-ui.js', 'studyos-rooms.js', 'studyos-extra.js', 'manifest.json', 'privacy.html', 'terms.html', 'data-deletion.html', 'icon-192.png', 'icon-512.png'];
const CDN = ['https://www.gstatic.com/firebase/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];
let timerJob = null;

// FCM uses this same worker. It remains inert until the VAPID key is configured in the page.
try {
  importScripts('https://www.gstatic.com/firebasejs/13.5.0/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging-compat.js');
  firebase.initializeApp({ apiKey: 'AIzaSyCTEsmQU7ciyxVhhxkpMl_W9YIvnuUU-qA', authDomain: 'study-os-8e437.firebaseapp.com', projectId: 'study-os-8e437', storageBucket: 'study-os-8e437.firebasestorage.app', messagingSenderId: '412786507452', appId: '1:412786507452:web:c39b3e8a620dfe84709ab9' });
  firebase.messaging().onBackgroundMessage(payload => {
    const n = payload.notification || {};
    self.registration.showNotification(n.title || 'StudyOS', { body: n.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: n.tag || 'studyos', data: { url: payload.fcmOptions?.link || './' } });
  });
} catch (e) { /* FCM is optional until a VAPID key is configured. */ }

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('studyos-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'CANCEL_TIMER') { clearTimeout(timerJob); timerJob = null; return; }
  if (d.type === 'SCHEDULE_TIMER' && Number.isFinite(d.endAt)) {
    clearTimeout(timerJob);
    const wait = Math.max(0, d.endAt - Date.now());
    timerJob = setTimeout(async () => {
      timerJob = null;
      await self.registration.showNotification(d.title || 'StudyOS', {
        body: d.body || 'انتهى وقت المذاكرة', icon: 'icon-192.png', badge: 'icon-192.png', tag: 'studyos-timer', renotify: true,
        data: { url: d.url || './' }, dir: 'rtl', lang: 'ar'
      });
    }, wait);
  }
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || './';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(x => 'focus' in x);
    return c ? c.focus() : clients.openWindow(url);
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
