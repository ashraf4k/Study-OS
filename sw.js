/* StudyOS offline support: network first, so updates show up; cache when offline. */
const CACHE = 'studyos-v8';
const FILES = ['./', 'index.html', 'studyos-subjects.js', 'studyos-cloud.js', 'pwa.js', 'studyos-ui.js', 'studyos-rooms.js', 'studyos-extra.js', 'manifest.json', 'studyos-theme.css', 'icon-192.png', 'icon-512.png'];
const CDN = ['https://www.gstatic.com/firebasejs/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('studyos-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url);
  // Sign-in and Firestore requests are never cached
  if (request.method !== 'GET' || (url.origin !== location.origin && !CDN.some(p => request.url.startsWith(p)))) return;
  // Revalidate our own files so a new version is not hidden by the browser's HTTP cache
  e.respondWith(fetch(request, url.origin === location.origin ? { cache: 'no-cache' } : undefined).then(res => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(request)) || Response.error()));
});
