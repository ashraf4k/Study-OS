/* StudyOS PWA: service worker, install prompt, and background notifications. */
// Set this to the Web Push certificate key from Firebase Console to enable FCM.
window.STUDYOS_FCM_VAPID_KEY = window.STUDYOS_FCM_VAPID_KEY || 'BGm2JRPqKiOPHml-_2cshjKITLiIyVszicgk7Pp40kx8aDnlCHeRO1ywjw6Wy1hbW3Ui5vDvPPCJQYD6fJVNvxM';
let studyOSSW = null;
if ('serviceWorker' in navigator) {
  studyOSSW = navigator.serviceWorker.register('sw.js').then(reg => {
    window.studyOSSWRegistration = reg;
    return navigator.serviceWorker.ready;
  }).catch(console.error);
}

window.studyOSNotify = async (title, options = {}) => {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const reg = await (window.studyOSSWRegistration || navigator.serviceWorker.ready);
    await reg.showNotification(title, { icon: 'icon-192.png', badge: 'icon-192.png', dir: document.documentElement.dir || 'rtl', lang: document.documentElement.lang || 'ar', ...options });
    return true;
  } catch (e) {
    try { new Notification(title, options); return true; } catch (_) { return false; }
  }
};
window.studyOSRequestNotifications = async () => {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.requestPermission();
};
window.studyOSScheduleTimerNotification = async (endAt, title, body) => {
  try {
    const reg = await (window.studyOSSWRegistration || navigator.serviceWorker.ready);
    reg.active?.postMessage({ type: 'SCHEDULE_TIMER', endAt, title, body, url: location.href });
  } catch (e) { console.error(e); }
};
window.studyOSCancelTimerNotification = async () => {
  try {
    const reg = await (window.studyOSSWRegistration || navigator.serviceWorker.ready);
    reg.active?.postMessage({ type: 'CANCEL_TIMER' });
  } catch (e) { console.error(e); }
};

addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  document.querySelector('#installBtn')?.remove();
  const b = document.createElement('button');
  b.id = 'installBtn'; b.className = 'lang';
  b.textContent = document.documentElement.lang === 'en' ? 'Install' : 'ثبّت التطبيق';
  b.onclick = async () => { b.remove(); await e.prompt(); };
  document.querySelector('.top')?.append(b);
});
addEventListener('appinstalled', () => document.querySelector('#installBtn')?.remove());
