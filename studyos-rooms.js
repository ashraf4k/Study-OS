/* StudyOS study rooms: invite code, shared Pomodoro, weekly ranking. */
(() => {
  const CODE = /^[A-Z2-9]{8}$/, ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const CDN = 'https://www.gstatic.com/firebasejs/13.5.0/firebase-';
  let fs, db, me = null, loading, room = null, members = [], subs = [], watching = null, sent = '', timer;

  const link = new URLSearchParams(location.search).get('room');
  if (link && CODE.test(link.toUpperCase())) {
    localStorage.setItem('studyos_invite', link.toUpperCase());
    history.replaceState(null, '', location.pathname);
  }

  const baseClean = window.clean;
  window.clean = o => { const s = baseClean(o); if (CODE.test(o?.room)) s.room = o.room; return s; };

  // The week starts on Saturday (UTC), so every member shares the same reset
  const week = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 1) % 7); return d.toISOString().slice(0, 10); };
  const myMinutes = () => Math.min(6000, Math.round(S.sessions.filter(x => x.d >= week()).reduce((n, x) => n + x.m, 0)));
  const roomRef = c => fs.doc(db, 'rooms', c);
  const memberRef = c => fs.doc(db, 'rooms', c, 'members', me.uid);
  const redraw = () => { if (page === 'rooms') render(); };
  const fail = e => { console.error(e); toast(T('ما تم، تأكد من النت وقواعد Firestore', 'Failed, check connection and Firestore rules')); };

  function load() {
    return loading ||= Promise.all([import(CDN + 'app.js'), import(CDN + 'auth.js'), import(CDN + 'firestore.js')]).then(([a, au, f]) => {
      fs = f; db = f.getFirestore(a.getApp());
      au.onAuthStateChanged(au.getAuth(a.getApp()), u => { me = u; if (!u) stop(); redraw(); });
    }).catch(e => { loading = null; fail(e); });
  }
  function stop() { subs.forEach(f => f()); subs = []; watching = room = null; members = []; sent = ''; }
  function watch() {
    stop(); watching = S.room;
    subs = [
      fs.onSnapshot(roomRef(watching), d => { room = d.data() || null; redraw(); }, fail),
      fs.onSnapshot(fs.collection(db, 'rooms', watching, 'members'), q => { members = q.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); }, fail)
    ];
    publish();
  }
  async function publish(name) {
    if (!me || !S.room) return;
    const nick = name || members.find(m => m.id === me.uid)?.name || localStorage.getItem('studyos_nick');
    const key = [S.room, me.uid, week(), myMinutes(), nick].join();
    if (!nick || key === sent) return;
    await fs.setDoc(memberRef(S.room), { name: nick, week: week(), minutes: myMinutes(), at: fs.serverTimestamp() });
    sent = key;
  }
  async function enter(code, name) {
    localStorage.setItem('studyos_nick', name);
    S.room = code;
    await publish(name);
    localStorage.removeItem('studyos_invite');
    commit();
  }

  V.rooms = () => {
    const head = `<h2>${T('غرف المذاكرة', 'Study rooms')}</h2>`;
    if (!me) return head + empty(T('الغرف محتاجة تسجيل دخول', 'Rooms need an account'), `<p><button class="btn" data-act="login">${T('تسجيل الدخول', 'Sign in')}</button></p>`);
    const invite = localStorage.getItem('studyos_invite') || '';
    if (!S.room) return head + `
      <form class="form" data-form="join"><input class="field wide" name="nick" maxlength="30" required placeholder="${T('اسمك الظاهر للأعضاء', 'Your display name')}">
      <input class="field" name="code" dir="ltr" maxlength="8" value="${esc(invite)}" required placeholder="${T('كود الدعوة', 'Invite code')}"><button class="btn">${T('انضم', 'Join')}</button></form>
      <form class="form" data-form="create"><input class="field wide" name="nick" maxlength="30" required placeholder="${T('اسمك الظاهر للأعضاء', 'Your display name')}">
      <input class="field wide" name="title" maxlength="40" required placeholder="${T('اسم الغرفة الجديدة', 'New room name')}"><button class="btn soft">${T('أنشئ غرفة', 'Create room')}</button></form>`;
    if (!room) return head + empty(T('بنحمّل الغرفة…', 'Loading room…'), `<p><button class="btn soft" data-act="leaveRoom">${T('خروج', 'Leave')}</button></p>`);
    const rank = members.map(m => ({ ...m, min: m.week === week() ? num(m.minutes, 0, 6000, 0) : 0 })).sort((a, b) => b.min - a.min);
    const running = room.endsAt - Date.now() > 60000;
    const options = S.subs.map((d, i) => d.arch ? '' : `<option value="${i}">${NAMES[i]}</option>`).join('');
    return head + `<div class="card stack"><b>${esc(room.name)}</b><small dir="ltr">${S.room}</small>
      <div><button class="btn soft" data-act="copyInvite">${T('انسخ رابط الدعوة', 'Copy invite link')}</button> <button class="btn soft" data-act="leaveRoom">${T('اطلع من الغرفة', 'Leave room')}</button></div></div>
      <h2>Pomodoro</h2><div class="card stack">${options ? `<select class="field" id="roomSubject">${options}</select>` : T('أضف مادة أول', 'Add a subject first')}
      ${running ? `<p>${T('في جلسة شغالة، باقي', 'Session running, minutes left')}: ${Math.ceil((room.endsAt - Date.now()) / 60000)}</p><button class="btn" data-act="joinSession">${T('انضم للجلسة', 'Join session')}</button>`
        : `<div><button class="btn" data-act="newSession" data-n="25">${T('ابدأ 25 دقيقة', 'Start 25 min')}</button> <button class="btn soft" data-act="newSession" data-n="50">${T('ابدأ 50 دقيقة', 'Start 50 min')}</button></div>`}</div>
      <h2>${T('ترتيب الأسبوع', 'This week')}</h2><div class="stack">${rank.map((m, i) => `<div class="item"><span class="ico">${i + 1}</span><div class="grow"><b>${esc(m.name)}${m.id === me.uid ? T(' (أنت)', ' (you)') : ''}</b></div><span class="pill">${m.min} ${T('دقيقة', 'min')}</span></div>`).join('')}</div>`;
  };

  function joinSession() {
    const el = $('#roomSubject'), rem = Math.floor((room.endsAt - Date.now()) / 1000);
    if (!el) return toast(T('أضف مادة أول', 'Add a subject first'));
    if (S.timer) return toast(T('في جلسة شغالة', 'A session is already running'));
    if (rem < 60) return redraw();
    // total = time left, so a late joiner is only credited for what they study
    pick.s = +el.value; S.last = pick.s;
    S.timer = { s: pick.s, total: rem, left: rem, end: room.endsAt };
    save(); go('focus');
  }
  A.joinSession = joinSession;
  A.newSession = async d => {
    if (!$('#roomSubject')) return toast(T('أضف مادة أول', 'Add a subject first'));
    const endsAt = Date.now() + d.n * 60000;
    try { await fs.updateDoc(roomRef(S.room), { endsAt }); room = { ...room, endsAt }; joinSession(); } catch (e) { fail(e); }
  };
  A.copyInvite = () => {
    const url = location.origin + location.pathname + '?room=' + S.room;
    navigator.clipboard.writeText(url).then(() => toast(T('اتنسخ الرابط', 'Link copied')), () => prompt('', url));
  };
  A.leaveRoom = async () => {
    if (!confirm(T('تطلع من الغرفة؟', 'Leave this room?'))) return;
    try { await fs.deleteDoc(memberRef(S.room)); } catch (e) { console.error(e); }
    stop(); delete S.room; commit();
  };
  document.addEventListener('submit', async e => {
    const kind = e.target.dataset.form;
    if (kind !== 'join' && kind !== 'create') return;
    const f = Object.fromEntries(new FormData(e.target)), nick = f.nick.trim();
    if (!nick || !me) return;
    try {
      if (kind === 'join') {
        const code = f.code.trim().toUpperCase();
        if (!CODE.test(code) || !(await fs.getDoc(roomRef(code))).exists()) return toast(T('الكود غلط', 'Wrong code'));
        await enter(code, nick);
      } else if (f.title.trim()) {
        const code = [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % 32]).join('');
        await fs.setDoc(roomRef(code), { name: f.title.trim(), owner: me.uid });
        await enter(code, nick);
      }
    } catch (err) { delete S.room; fail(err); }
  });

  document.querySelector('svg[style]').insertAdjacentHTML('beforeend', '<symbol id="users" viewBox="0 0 24 24"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0114 0M16 4a4 4 0 010 8M22 21a7 7 0 00-5-7"/></symbol>');
  GROUPS[0][1].push(PAGES.push(['rooms', { toString: () => T('غرف المذاكرة', 'Study rooms') }, 'users']) - 1);

  const baseRender = window.render;
  window.render = () => {
    baseRender();
    if (page === 'rooms' || S.room) load();
    if (me && S.room && watching !== S.room) watch();
  };
  const baseSave = window.save;
  window.save = () => { baseSave(); clearTimeout(timer); timer = setTimeout(() => publish().catch(console.error), 2000); };

  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) S = clean(saved); } catch (e) {}
  addEventListener('load', () => { if (link) go('rooms'); else render(); });
})();
