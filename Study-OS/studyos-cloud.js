/* StudyOS: Google sign-in + Firestore sync.
   Plugs into the existing page: uses S, save, render, clean, fresh, V, A from the main script. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
import { getFirestore, doc, onSnapshot, runTransaction, getDocFromServer, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyCTEsmQU7ciyxVhhxkpMl_W9YIvnuUU-qA",
  authDomain: "study-os-8e437.firebaseapp.com",
  projectId: "study-os-8e437",
  storageBucket: "study-os-8e437.firebasestorage.app",
  messagingSenderId: "412786507452",
  appId: "1:412786507452:web:c39b3e8a620dfe84709ab9"
});
const auth = getAuth(app), db = getFirestore(app);

const META = 'studyos_sync';          // {uid, rev, hash} of the last synced copy
let meta = null;
try { meta = JSON.parse(localStorage.getItem(META)); } catch (e) {}
let user = null, ref = null, unsub = null, debounce, chain = Promise.resolve(), busy = false, status = '';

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
  meta.rev = remote.rev; meta.hash = hash(payload(S));
  putLocal(); render(); setStatus('متزامن', 'Synced');
}
function reconcile(remote) {
  if (!remote) { meta.rev = 0; return push(); }
  if (remote.rev === meta.rev) return dirty() ? push() : setStatus('متزامن', 'Synced');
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
  const sent = payload(S), target = ref, base = meta.rev;
  if (new Blob([sent]).size > 1000000) return setStatus('البيانات أكبر من حد المزامنة', 'Data exceeds the sync limit');
  busy = true; setStatus('بيحفظ…', 'Saving…');
  try {
    await runTransaction(db, async tx => {
      const d = await tx.get(target);
      if ((d.exists() ? d.data().rev : 0) !== base) throw new Error('stale');
      tx.set(target, { data: sent, rev: base + 1, updatedAt: serverTimestamp() });
    });
    meta.rev = base + 1; meta.hash = hash(sent); putLocal(); setStatus('متزامن', 'Synced');
    if (dirty()) schedule();
  } catch (e) {
    if (e.message === 'stale') {
      const d = await getDocFromServer(target);
      setTimeout(() => reconcile(d.exists() ? d.data() : null));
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
  if (!u) { status = ''; return render(); }
  // Another account used this browser: never upload their data into this one
  if (meta && meta.uid !== u.uid) {
    if (dirty()) localStorage.setItem('studyos_stash_' + meta.uid, JSON.stringify(S));
    S = blank(); meta = null;
  }
  if (!meta) {
    meta = { uid: u.uid, rev: 0, hash: hash(payload(blank())) };
    const stash = localStorage.getItem('studyos_stash_' + u.uid);
    if (stash) { S = clean(JSON.parse(stash)); localStorage.removeItem('studyos_stash_' + u.uid); }
  }
  ref = doc(db, 'users', u.uid);
  putLocal(); render(); setStatus('بيزامن…', 'Syncing…');
  unsub = onSnapshot(ref, snap => {
    if (busy || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    reconcile(snap.exists() ? snap.data() : null);
  }, e => { console.error(e); setStatus('المزامنة مرفوضة، راجع قواعد Firestore', 'Sync denied, check Firestore rules'); });
});

A.login = async () => {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) {
    console.error(e);
    if (e.code !== 'auth/popup-closed-by-user') toast(T('تعذر تسجيل الدخول: ', 'Sign-in failed: ') + e.code);
  }
};
A.logout = async () => {
  clearTimeout(debounce);
  await push();
  if (dirty()) return toast(T('آخر تعديلاتك لسه ما اترفعت. اتصل بالنت وحاول تاني', 'Changes are not uploaded yet. Connect and try again'));
  unsub?.(); unsub = null;
  await signOut(auth);
  S = blank(); meta = null;
  localStorage.removeItem(META);
  localStorage.setItem(KEY, JSON.stringify(S));
  page = 'home'; render();
};

/* ---------- UI: hook into the existing save() and render() ---------- */
const baseSave = window.save, baseRender = window.render;
window.save = () => { baseSave(); if (user) schedule(); };

const authBtn = document.createElement('button');
authBtn.className = 'lang';
document.querySelector('.top').insertBefore(authBtn, document.querySelector('#langBtn'));

function paint() {
  authBtn.dataset.act = user ? 'logout' : 'login';
  authBtn.textContent = user ? T('خروج', 'Sign out') : T('دخول بـ Google', 'Sign in with Google');
  authBtn.title = status;
  const s = document.querySelector('#syncState');
  if (s) s.textContent = status;
}
window.render = () => {
  baseRender();
  const name = user?.displayName || T('ضيف', 'Guest');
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
    if (user) {
      $('#view .card p').textContent = T('بياناتك محفوظة في حسابك وفي المتصفح ده.', 'Your data is saved to your account and in this browser.');
    }
    $('#view h2').insertAdjacentHTML('afterend', `<div class="card stack" style="margin-bottom:14px">
      <b>${T('الحساب', 'Account')}</b>
      <p>${user ? esc(name) + '<br><small dir="ltr">' + esc(user.email || '') + '</small>' : T('سجّل دخولك عشان تلقى بياناتك في أي جهاز', 'Sign in to access your data on any device')}</p>
      <small id="syncState"></small>
      <div><button class="btn" data-act="${user ? 'logout' : 'login'}">${user ? T('تسجيل الخروج', 'Sign out') : T('دخول بـ Google', 'Sign in with Google')}</button></div></div>`);
  }
  paint();
};
render();
