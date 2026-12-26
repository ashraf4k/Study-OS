/* StudyOS PWA: service worker, install prompt, local reminders, and timer notices. */
window.STUDYOS_FCM_VAPID_KEY = window.STUDYOS_FCM_VAPID_KEY || '';
let studyOSSW = null;
window.studyOSSWRegistrationPromise = null;
if ('serviceWorker' in navigator) {
  window.studyOSSWRegistrationPromise = navigator.serviceWorker.register('sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(reg => { studyOSSW = reg; window.studyOSSWRegistration = reg; return reg; })
    .catch(error => { console.warn('Service worker registration failed', error); return null; });
}

async function studyOSRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  return window.studyOSSWRegistrationPromise ? await window.studyOSSWRegistrationPromise : null;
}
const studyOSPageUrl = page => {
  const url = new URL(location.href);
  url.hash = page ? page.replace(/^#/, '') : '';
  return url.href;
};

window.studyOSNotify = async (title, options = {}) => {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const normalized = {
    icon: new URL('icon-192.png', location.href).href,
    badge: new URL('icon-192.png', location.href).href,
    dir: document.documentElement.dir || 'rtl', lang: document.documentElement.lang || 'ar',
    ...options
  };
  try {
    const reg = await studyOSRegistration();
    if (reg?.showNotification) { await reg.showNotification(title, normalized); return true; }
  } catch (e) { console.warn('Could not show notification through the service worker', e); }
  if (Notification.permission !== 'granted') return false;
  try { new Notification(title, normalized); return true; } catch (_) { return false; }
};
window.studyOSRequestNotifications = async () => {
  if (!('Notification' in window)) return 'unsupported';
  try { return await Notification.requestPermission(); } catch (_) { return Notification.permission || 'default'; }
};
window.studyOSScheduleTimerNotification = async (endAt, title, body, page = '#focus') => {
  if (!S.prefs?.notifications || !('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const reg = await studyOSRegistration();
    const worker = reg?.active;
    if (!worker) return false;
    worker.postMessage({ type: 'SCHEDULE_TIMER', endAt, title, body, url: studyOSPageUrl(page), dir: document.documentElement.dir || 'rtl', lang: document.documentElement.lang || 'ar' });
    return true;
  } catch (e) { console.warn('Could not schedule timer notification', e); return false; }
};
window.studyOSCancelTimerNotification = async () => {
  try {
    const reg = await studyOSRegistration();
    const worker = reg?.active;
    worker?.postMessage({ type: 'CANCEL_TIMER' });
  } catch (_) {}
};

const REMINDER_STATE = 'studyos_reminders_sent_v1';
let reminderState = {};
try { reminderState = JSON.parse(localStorage.getItem(REMINDER_STATE)) || {}; } catch (_) {}
function rememberReminder(key, day) {
  reminderState[key] = day;
  try { localStorage.setItem(REMINDER_STATE, JSON.stringify(reminderState)); } catch (_) {}
}
async function notifyOnce(key, day, title, body, page, tag) {
  const send = async () => {
    try { reminderState = JSON.parse(localStorage.getItem(REMINDER_STATE)) || {}; } catch (_) {}
    if (reminderState[key] === day) return false;
    rememberReminder(key, day);
    const shown = await window.studyOSNotify(title, { body, tag, renotify: false, data: { url: studyOSPageUrl(page) } });
    if (!shown) { delete reminderState[key]; try { localStorage.setItem(REMINDER_STATE, JSON.stringify(reminderState)); } catch (_) {} }
    return shown;
  };
  return navigator.locks?.request ? navigator.locks.request('studyos-reminder-delivery', send) : send();
}
window.studyOSCheckReminders = async () => {
  const p = S?.prefs;
  if (!p?.notifications || !('Notification' in window) || Notification.permission !== 'granted' || !window.StudyOSReminders) return;
  try { reminderState = JSON.parse(localStorage.getItem(REMINDER_STATE)) || {}; } catch (_) {}
  let account = 'guest';
  try { account = JSON.parse(localStorage.getItem('studyos_sync'))?.uid || 'guest'; } catch (_) {}
  const keyFor = key => account + ':' + key;
  const now = new Date(), lang = S.lang === 'en' ? 'en' : 'ar';
  const slotDue = [];
  if (Array.isArray(S.slots)) for (const slot of S.slots) {
    const key = keyFor('slot:' + slot.id), dueDay = window.StudyOSReminders.dueSlot(now, slot, reminderState[key]);
    if (dueDay) slotDue.push({ key, slot, dueDay });
  }
  for (const item of slotDue) {
    const title = T('حان وقت المذاكرة', 'Study time');
    const body = `${NAMES[item.slot.s]} · ${item.slot.min} ${T('دقيقة', 'min')}`;
    await notifyOnce(item.key, item.dueDay, title, body, '#focus', item.key);
  }
  const todayWeekday = window.StudyOSReminders.localWeekday(now);
  const hasMatchingSlot = (S.slots || []).some(slot => Number(slot.day) === todayWeekday && slot.time === p.studyTime);
  if (p.studyReminder && !hasMatchingSlot) {
    const dueDay = window.StudyOSReminders.dueToday(now, p.studyTime, reminderState[keyFor('study')]);
    if (dueDay) {
      const encouragementDay = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000) % 3 === 0;
      const body = p.motivation && encouragementDay ? window.StudyOSReminders.motivationFor(dueDay, lang)
        : T('ابدأ جلسة قصيرة وركّز على أهم مهمة.', 'Start a short session and focus on one priority.');
      await notifyOnce(keyFor('study'), dueDay, T('حان وقت المذاكرة', 'Study time'), body, '#focus', 'studyos-study-reminder');
    }
  }
  if (p.reviewReminder && dues().length) {
    const dueDay = window.StudyOSReminders.dueToday(now, p.reviewTime, reminderState[keyFor('review')]);
    if (dueDay) await notifyOnce(keyFor('review'), dueDay, T('عندك مراجعات مستحقة', 'Reviews are due'),
      T(`عندك ${dues().length} مراجعة جاهزة. افتح قائمة المراجعة.`, `You have ${dues().length} reviews ready. Open your review list.`), '#review', 'studyos-review-reminder');
  }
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
addEventListener('focus', () => window.studyOSCheckReminders?.());
document.addEventListener('visibilitychange', () => { if (!document.hidden) window.studyOSCheckReminders?.(); });
setInterval(() => window.studyOSCheckReminders?.(), 30_000);
