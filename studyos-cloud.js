/* StudyOS: Google sign-in + Firestore sync.
   Plugs into the existing page: uses S, save, render, clean, fresh, V, A from the main script. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  FacebookAuthProvider, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification }
  from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
import { getFirestore, doc, onSnapshot, runTransaction, getDocFromServer, serverTimestamp, setDoc, deleteDoc }
  from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";
import { getMessaging, getToken, onMessage, isSupported }
  from "https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging.js";

const app = initializeApp({
  apiKey: "AIzaSyCTEsmQU7ciyxVhhxkpMl_W9YIvnuUU-qA",
  authDomain: "study-os-8e437.firebaseapp.com",
  projectId: "study-os-8e437",
  storageBucket: "study-os-8e437.firebasestorage.app",
  messagingSenderId: "412786507452",
  appId: "1:412786507452:web:c39b3e8a620dfe84709ab9"
});
const auth = getAuth(app), db = getFirestore(app);
window.dispatchEvent(new Event('studyos:firebase-ready'));
const VAPID_KEY = window.STUDYOS_FCM_VAPID_KEY || '';
let messaging = null;
try { messaging = getMessaging(app); } catch (e) { console.info('Firebase Messaging is not supported here'); }
let pushToken = '', stopPushMessage = null;

// Bump when the app starts saving new fields, so devices pull the account copy again
const APP_VERSION = 5;
const META = 'studyos_sync';          // {uid, rev, hash} of the last synced copy
let meta = null;
try { meta = JSON.parse(localStorage.getItem(META)); } catch (e) {}
let user = null, ref = null, unsub = null, debounce, chain = Promise.resolve(), busy = false, status = '';

async function enablePush(u) {
  if (!u || !messaging || !S.prefs?.notifications || !VAPID_KEY || !('serviceWorker' in navigator)) return;
  try {
    if (!(await isSupported())) return;
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return;
    const registration = await navigator.serviceWorker.ready;
    const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
    if (!token) return;
    pushToken = token;
    await setDoc(doc(db, 'users', u.uid, 'notificationTokens', encodeURIComponent(token)), { token, updatedAt: serverTimestamp() });
    stopPushMessage?.();
    stopPushMessage = onMessage(messaging, payload => {
      const title = payload.notification?.title || T('تنبيه من StudyOS', 'StudyOS notification');
      const body = payload.notification?.body || '';
      window.studyOSNotify?.(title, { body, tag: payload.data?.roomId ? 'room-' + payload.data.roomId : 'studyos' });
    });
  } catch (e) { console.warn('Push notifications are not configured yet', e); }
}
window.studyOSEnablePush = () => enablePush(user);
async function disablePush() {
  stopPushMessage?.(); stopPushMessage = null;
  if (user && pushToken) {
    try { await deleteDoc(doc(db, 'users', user.uid, 'notificationTokens', encodeURIComponent(pushToken))); } catch (e) { console.warn(e); }
  }
  pushToken = '';
}
window.studyOSDisablePush = disablePush;

/* ---------- data helpers ---------- */
// The running timer and "last opened subject" stay on each device
const payload = s => JSON.stringify({ ...clean(s), timer: null, last: null });
const hash = x => { let h = 5381; for (let i = 0; i < x.length; i++) h = (h * 33 ^ x.charCodeAt(i)) >>> 0; return h + ':' + x.length; };
const dirty = () => hash(payload(S)) !== meta.hash;
const isEmpty = () => payload({ ...S, theme: 'light', lang: 'ar' }) === payload(fresh());
const blank = () => ({ ...fresh(), theme: S.theme, lang: S.lang });
const putLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); localStorage.setItem(META, JSON.stringify(meta)); } catch (e) {} };
function download(json, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name + '-' + today() + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function setStatus(ar, en) { status = T(ar, en); paint(); }

/* ---------- sync ---------- */
function apply(remote) {
  const { timer, last } = S;
  S = clean(JSON.parse(remote.data));
  S.timer = timer; S.last = last;
  meta.rev = remote.rev; meta.hash = hash(payload(S)); meta.v = APP_VERSION;
  putLocal(); render(); setStatus('متزامن', 'Synced');
}
function reconcile(remote) {
  if (!remote) { meta.rev = 0; return push(); }
  if (remote.rev === meta.rev) return dirty() ? push() : meta.v !== APP_VERSION ? apply(remote) : setStatus('متزامن', 'Synced');
  const local = payload(S);
  if (local === remote.data || !dirty() || isEmpty()) return apply(remote);
  // Both sides changed: the user picks, and the other copy is downloaded as a backup
  if (confirm(T('بيانات حسابك مختلفة عن بيانات الجهاز ده.\n\nموافق: استخدم بيانات الحساب\nإلغاء: ارفع بيانات الجهاز ده\n\nالنسخة التانية هتتنزل كملف احتياطي.',
    'Your account data differs from this device.\n\nOK: use account data\nCancel: upload this device’s data\n\nThe other copy will be downloaded as a backup.'))) {
    download(local, 'studyos-device-copy'); apply(remote);
  } else {
    download(remote.data, 'studyos-account-copy'); meta.rev = remote.rev; push();
  }
}
async function doPush() {
  if (!user || !dirty() && meta.rev) return;
  const sent = payload(S), target = ref, base = meta.rev, uid = user.uid, syncMeta = meta;
  if (new Blob([sent]).size > 1000000) return setStatus('البيانات أكبر من حد المزامنة', 'Data exceeds the sync limit');
  busy = true; setStatus('بيحفظ…', 'Saving…');
  try {
    await runTransaction(db, async tx => {
      const d = await tx.get(target);
      if ((d.exists() ? d.data().rev : 0) !== base) throw new Error('stale');
      tx.set(target, { data: sent, rev: base + 1, updatedAt: serverTimestamp() });
    });
    if (user?.uid !== uid || meta !== syncMeta || ref !== target) return;
    meta.rev = base + 1; meta.hash = hash(sent); putLocal(); setStatus('متزامن', 'Synced');
    if (dirty()) schedule();
  } catch (e) {
    if (user?.uid !== uid || meta !== syncMeta || ref !== target) return;
    if (e.message === 'stale') {
      const d = await getDocFromServer(target);
      setTimeout(() => { if (user?.uid === uid && meta === syncMeta && ref === target) reconcile(d.exists() ? d.data() : null); });
      if (!d.exists()) meta.rev = 0;
    } else {
      console.error(e);
      setStatus('ما اتزامنت، محفوظة في الجهاز', 'Not synced, saved on this device');
    }
  } finally { busy = false; }
}
const push = () => chain = chain.then(doPush).catch(console.error);
const schedule = () => { clearTimeout(debounce); debounce = setTimeout(push, 1500); };
addEventListener('online', () => user && schedule());

/* ---------- auth ---------- */
onAuthStateChanged(auth, u => {
  unsub?.(); unsub = null; clearTimeout(debounce);
  user = u;
  if (!u) {
    disablePush();
    status = ''; window.ready(); render();
    return localStorage.getItem('studyos_guest') ? window.guide() : gate();
  }
  document.querySelector('#gate')?.remove();
  // Another account used this browser: never upload their data into this one
  if (meta && meta.uid !== u.uid) {
    if (dirty()) {
      try { localStorage.setItem('studyos_stash_' + meta.uid, JSON.stringify(S)); }
      catch (_) { download(payload(S), 'studyos-account-' + meta.uid + '-device-copy'); }
    }
    S = blank(); meta = null;
  }
  if (!meta) {
    // A guest or first-time device may already contain real work. Use an empty
    // sync baseline, but keep that local state so a new account receives it or
    // an existing account gets the normal explicit conflict choice.
    meta = { uid: u.uid, rev: 0, hash: hash(payload(blank())), v: APP_VERSION };
    const stash = localStorage.getItem('studyos_stash_' + u.uid);
    if (stash) {
      try {
        const saved = clean(JSON.parse(stash));
        if (!isEmpty()) {
          try { localStorage.setItem('studyos_guest_stash_' + Date.now(), JSON.stringify(S)); }
          catch (_) { download(payload(S), 'studyos-guest-device-copy'); }
        }
        S = saved; localStorage.removeItem('studyos_stash_' + u.uid);
      } catch (e) { console.warn('Could not restore the saved device copy', e); }
    }
  }
  ref = doc(db, 'users', u.uid);
  putLocal(); render(); setStatus('بيزامن…', 'Syncing…');
  enablePush(u);
  unsub = onSnapshot(ref, snap => {
    if (!snap.metadata.fromCache) setTimeout(() => { window.ready(); window.guide(); });
    if (busy || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    reconcile(snap.exists() ? snap.data() : null);
  }, e => { console.error(e); setStatus('المزامنة مرفوضة، راجع قواعد Firestore', 'Sync denied, check Firestore rules'); });
});

/* ---------- sign-in screen (passwords go straight to Firebase, never stored here) ---------- */
function gate(mode = 'in') {
  document.querySelector('#gate')?.remove();
  const up = mode === 'up', box = document.createElement('div');
  box.id = 'gate'; box.className = 'layer';
  const field = (n, type, label, auto) => `<input class="field" name="${n}" type="${type}" placeholder="${label}" aria-label="${label}" autocomplete="${auto}" required>`;
  box.innerHTML = `<form novalidate><h2 style="margin:0;justify-content:center">StudyOS</h2>
    <div class="chips" style="justify-content:center"><button type="button" class="${up ? '' : 'on'}" data-m="in">${T('تسجيل الدخول', 'Sign in')}</button><button type="button" class="${up ? 'on' : ''}" data-m="up">${T('مستخدم جديد', 'New account')}</button></div>
    ${field('email', 'email', T('الإيميل', 'Email'), 'email')}
    ${field('pw', 'password', T('كلمة المرور', 'Password'), up ? 'new-password' : 'current-password')}
    ${up ? field('pw2', 'password', T('تأكيد كلمة المرور', 'Confirm password'), 'new-password') : ''}
    <small role="alert" style="color:var(--bad)"></small>
    <button class="btn">${up ? T('إنشاء الحساب', 'Create account') : T('دخول', 'Sign in')}</button>
    ${up ? '' : `<button type="button" class="link" data-m="reset">${T('نسيت كلمة المرور؟', 'Forgot password?')}</button>`}
    <button type="button" class="btn soft" data-m="google">${T('المتابعة بـ Google', 'Continue with Google')}</button>
    <button type="button" class="btn soft" data-m="fb">${T('المتابعة بـ Facebook', 'Continue with Facebook')}</button>
    <button type="button" class="link" data-m="guest">${T('متابعة كضيف', 'Continue as guest')}</button></form>`;
  const form = box.firstElementChild, say = m => form.querySelector('[role=alert]').textContent = m;
  const run = async job => {
    say('');
    try { await job(); }
    catch (e) {
      const c = e.code || '';
      say(c.includes('email-already') || c.includes('invalid-credential') ? T('تأكد من الإيميل وكلمة المرور', 'Check your email and password')
        : c.includes('too-many') ? T('محاولات كتيرة، انتظر شوية', 'Too many attempts, wait a while')
        : c.includes('different-credential') ? T('الإيميل دا مسجل بطريقة دخول تانية', 'This email uses another sign-in method')
        : c.includes('network-request') ? T('الاتصال ضعيف. راجع الإنترنت وحاول تاني.', 'Connection problem. Check your internet and try again.')
        : c.includes('popup-closed') ? T('اتقفل تسجيل الدخول قبل ما يكتمل.', 'The sign-in window closed before it finished.')
        : c.includes('operation-not-allowed') ? T('طريقة الدخول دي غير مفعّلة حالياً.', 'This sign-in method is not enabled right now.')
        : T('ما تم: ', 'Failed: ') + c);
    }
  };
  box.onclick = e => {
    const m = e.target.dataset.m;
    if (m === 'in' || m === 'up') gate(m);
    if (m === 'google') run(() => signInWithPopup(auth, new GoogleAuthProvider()));
    if (m === 'fb') run(() => signInWithPopup(auth, new FacebookAuthProvider()));
    if (m === 'guest') { localStorage.setItem('studyos_guest', '1'); box.remove(); window.guide(); }
    if (m === 'reset') {
      const email = form.elements.email.value.trim();
      if (!email) return say(T('اكتب إيميلك أول', 'Enter your email first'));
      run(async () => { await sendPasswordResetEmail(auth, email); say(T('لو الإيميل مسجل، هيصلك رابط', 'If registered, a link is on its way')); });
    }
  };
  form.onsubmit = e => {
    e.preventDefault(); e.stopPropagation();
    const { email, pw, pw2 } = Object.fromEntries(new FormData(form));
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return say(T('الإيميل غير صحيح', 'Invalid email'));
    if (up && !(pw.length >= 8 && /\d/.test(pw) && /\D/.test(pw))) return say(T('8 خانات على الأقل، فيها حروف وأرقام', 'At least 8 characters with letters and numbers'));
    if (up && pw !== pw2) return say(T('كلمتا المرور ما متطابقتين', 'Passwords do not match'));
    run(async () => {
      if (up) await sendEmailVerification((await createUserWithEmailAndPassword(auth, email.trim(), pw)).user);
      else await signInWithEmailAndPassword(auth, email.trim(), pw);
    });
  };
  document.body.append(box);
}
A.login = () => { localStorage.removeItem('studyos_guest'); gate(); };

A.logout = async () => {
  clearTimeout(debounce);
  await push();
  if (dirty()) return toast(T('آخر تعديلاتك لسه ما اترفعت. اتصل بالنت وحاول تاني', 'Changes are not uploaded yet. Connect and try again'));
  unsub?.(); unsub = null;
  await disablePush();
  await signOut(auth);
  S = blank(); meta = null;
  localStorage.removeItem(META);
  localStorage.setItem(KEY, JSON.stringify(S));
  page = 'home'; render();
};

/* ---------- UI: hook into the existing save() and render() ---------- */
const baseSave = window.save, baseRender = window.render;
window.save = () => { baseSave(); if (user) schedule(); };

function paint() {
  const s = document.querySelector('#syncState');
  if (s) s.textContent = status;
}
window.render = () => {
  baseRender();
  const name = user?.displayName || user?.email?.split('@')[0] || T('ضيف', 'Guest');
  $('#meName').textContent = name;
  $('#meSub').textContent = user?.email || T('بدون تسجيل دخول', 'Not signed in');
  const hello = $('.hello b');
  if (hello) hello.textContent = hello.textContent.replace(/أشرف|Ashraf/, name.split(' ')[0]);
  if (!S.avatar && user?.photoURL) {
    const img = new Image();
    img.referrerPolicy = 'no-referrer'; img.alt = ''; img.src = user.photoURL;
    $('#ava').replaceChildren(img);
  }
  if (page === 'settings') {
    const slot = $('#settings-account');
    if (slot) slot.innerHTML = `<div class="card stack" style="margin-bottom:14px">
      <b>${T('الحساب', 'Account')}</b>
      <p>${user ? esc(name) + '<br><small dir="ltr">' + esc(user.email || '') + '</small>' : T('سجّل دخولك عشان تلقى بياناتك في أي جهاز', 'Sign in to access your data on any device')}</p>
      <small id="syncState"></small>
      <div><button class="btn" data-act="${user ? 'logout' : 'login'}">${user ? T('تسجيل الخروج', 'Sign out') : T('دخول بـ Google', 'Sign in with Google')}</button></div></div>`;
  }
  paint();
};
render();
