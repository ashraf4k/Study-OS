/* StudyOS study rooms: invite code, shared Pomodoro, weekly ranking. */
(() => {
  const CODE = /^[A-Z2-9]{8}$/, ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const CDN = 'https://www.gstatic.com/firebasejs/13.5.0/firebase-';
  let fs, db, me = null, loading, room = null, members = [], subs = [], watching = null, sent = {}, timer, adding = false, known = false, roomReady = false;
  const MAX_ROOMS = 2, names = JSON.parse(localStorage.getItem('studyos_room_names') || '{}');

  const link = new URLSearchParams(location.search).get('room');
  if (link && CODE.test(link.toUpperCase())) {
    localStorage.setItem('studyos_invite', link.toUpperCase());
    history.replaceState(null, '', location.pathname);
  }

  const baseClean = window.clean;
  window.clean = o => {
    const s = baseClean(o), list = Array.isArray(o?.rooms) ? o.rooms : [o?.room];
    const rooms = [...new Set(list.filter(c => CODE.test(c)))].slice(0, MAX_ROOMS);
    if (rooms.length) { s.rooms = rooms; s.room = rooms.includes(o.room) ? o.room : rooms[0]; }
    return s;
  };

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
      au.onAuthStateChanged(au.getAuth(a.getApp()), u => { me = u; known = true; if (!u) stop(); redraw(); });
    }).catch(e => { loading = null; fail(e); });
  }
  function stop() { subs.forEach(f => f()); subs = []; watching = room = null; members = []; sent = {}; roomReady = false; }
  function watch() {
    stop(); watching = S.room;
    subs = [
      fs.onSnapshot(roomRef(watching), d => {
        const next = d.data() || null;
        const started = roomReady && next?.endsAt > Date.now() && (!room?.endsAt || next.endsAt > room.endsAt);
        room = next;
        if (started && S.prefs?.notifications) window.studyOSNotify?.(T('بدأت جلسة مذاكرة جماعية', 'A group study session started'), { body: (room.name || T('غرفة مذاكرة', 'Study room')) + ' · ' + left(), tag: 'studyos-room-' + watching, data: { url: location.href } });
        roomReady = true;
        if (room) { names[d.id] = room.name; localStorage.setItem('studyos_room_names', JSON.stringify(names)); }
        redraw();
      }, fail),
      fs.onSnapshot(fs.collection(db, 'rooms', watching, 'members'), q => { members = q.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); }, fail)
    ];
    publish();
  }
  async function publish(name) {
    if (!me) return;
    for (const code of S.rooms || []) {
      const nick = name || (code === watching && members.find(m => m.id === me.uid)?.name) || localStorage.getItem('studyos_nick');
      const key = [me.uid, week(), myMinutes(), nick, me.photoURL || ''].join();
      if (!nick || key === sent[code]) continue;
      await fs.setDoc(memberRef(code), { name: nick, photo: me.photoURL || '', week: week(), minutes: myMinutes(), at: fs.serverTimestamp() }, { merge: true });
      sent[code] = key;
    }
  }
  async function enter(code, name) {
    const before = { room: S.room, rooms: S.rooms || [] };
    localStorage.setItem('studyos_nick', name);
    S.rooms = [...new Set([...before.rooms, code])]; S.room = code;
    try { await publish(name); } catch (e) { Object.assign(S, before); throw e; }
    localStorage.removeItem('studyos_invite');
    adding = false; commit();
  }
  const left = () => { const s = Math.max(0, Math.ceil((room.endsAt - Date.now()) / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  setInterval(() => {
    const el = document.querySelector('[data-room-left]');
    if (!el || !room) return;
    if (room.endsAt - Date.now() > 0) el.textContent = left(); else redraw();
  }, 1000);

  V.rooms = () => {
    const head = `<h2>${T('غرف المذاكرة', 'Study rooms')}</h2>`;
    if (!known) return head + empty(T('بنحمّل…', 'Loading…'), '');
    if (!me) return head + empty(T('الغرف محتاجة تسجيل دخول', 'Rooms need an account'), `<p><button class="btn" data-act="login">${T('تسجيل الدخول', 'Sign in')}</button></p>`);
    const mine = S.rooms || [], invite = localStorage.getItem('studyos_invite') || '';
    const tabs = mine.length ? `<div class="chips">${mine.map((c, i) => `<button class="${!adding && c === S.room ? 'on' : ''}" data-act="pickRoom" data-c="${c}">${esc(names[c] || T('غرفة ', 'Room ') + (i + 1))}</button>`).join('')}
      ${mine.length < MAX_ROOMS ? `<button class="${adding ? 'on' : ''}" data-act="addRoom">+ ${T('غرفة تانية', 'Second room')}</button>` : ''}</div>` : '';
    const nick = esc(localStorage.getItem('studyos_nick') || '');
    const nickInput = `<input class="field wide" name="nick" maxlength="30" value="${nick}" required placeholder="${T('اسمك الظاهر للأعضاء', 'Your display name')}">`;
    if (!mine.length || adding || (invite && !mine.includes(invite) && mine.length < MAX_ROOMS)) return head + tabs + `
      <div class="cols"><form class="card stack" data-form="join"><b>🔑 ${T('ادخل بكود', 'Join with a code')}</b>${nickInput}
      <input class="field" name="code" dir="ltr" maxlength="8" value="${esc(invite)}" required placeholder="ABCD2345"><button class="btn">${T('انضم', 'Join')}</button></form>
      <form class="card stack" data-form="create"><b>✨ ${T('أنشئ غرفة', 'Create a room')}</b>${nickInput}
      <input class="field" name="title" maxlength="40" required placeholder="${T('اسم الغرفة', 'Room name')}"><button class="btn soft">${T('إنشاء', 'Create')}</button></form></div>`;
    if (!room) return head + tabs + empty(T('بنحمّل الغرفة…', 'Loading room…'), `<p><button class="btn soft" data-act="leaveRoom">${T('اطلع من الغرفة', 'Leave room')}</button></p>`);
    const rank = members.map(m => ({ ...m, min: m.week === week() ? num(m.minutes, 0, 6000, 0) : 0 })).sort((a, b) => b.min - a.min);
    const top = Math.max(1, rank[0]?.min || 0), running = room.endsAt - Date.now() > 0, owner = room.owner === me.uid;
    const options = S.subs.map((d, i) => d.arch ? '' : `<option value="${i}">${NAMES[i]}</option>`).join('');
    const pickSubject = options ? `<select class="field" id="roomSubject">${options}</select>` : `<button class="btn soft" data-act="go" data-p="subjects">${T('أضف مادة أول', 'Add a subject first')}</button>`;
    const avatar = m => m.photo ? `<img class="member-ava" src="${esc(m.photo)}" alt="" loading="lazy">` : `<span class="member-ava fallback">${esc((m.name || '?').trim().charAt(0))}</span>`;
    const admin = owner ? `<div class="card stack room-admin"><b>${T('إدارة الغرفة', 'Room management')}</b><form data-form="roomRename" class="inline-form"><input class="field" name="name" maxlength="40" value="${esc(room.name || '')}" required><button class="btn soft">${T('تغيير الاسم', 'Rename')}</button></form><button class="btn soft" data-act="rotateRoom">${T('تغيير كود الغرفة', 'Regenerate room code')}</button></div>` : '';
    return head + tabs + `
      <div class="hello"><div><b>${esc(room.name)}</b><small>${members.length} ${T('أعضاء', 'members')} · <span dir="ltr">${S.room}</span></small></div>
        <button class="btn" data-act="copyInvite">${T('انسخ رابط الدعوة', 'Copy invite link')}</button></div>
      <form data-form="roomNick" class="inline-form card"><input class="field" name="name" maxlength="30" value="${esc(members.find(m => m.id === me.uid)?.name || localStorage.getItem('studyos_nick') || '')}" required><button class="btn soft">${T('غيّر اسمي في الغرفة', 'Change my room name')}</button></form>
      <div class="card stack" style="text-align:center">
        ${running ? `<small>${T('جلسة شغالة', 'Session running')}</small><div class="timer" data-room-left>${left()}</div>${pickSubject}
          ${options ? `<button class="btn" data-act="joinSession">${T('انضم للجلسة', 'Join session')}</button>` : ''}`
        : `<b>${T('ابدأوا جلسة سوا', 'Start a session together')}</b>${pickSubject}
          ${options ? `<div class="timer-custom"><input class="field" id="roomMinutes" type="number" min="1" max="720" value="25" aria-label="${T('مدة الجلسة بالدقائق', 'Session minutes')}"><button class="btn" data-act="newSession" data-custom="1">${T('ابدأ الجلسة', 'Start session')}</button></div><small>${T('أدخل أي مدة من دقيقة إلى 12 ساعة', 'Choose any duration from 1 minute to 12 hours')}</small>` : ''}`}</div>${admin}
      <h2>🏆 ${T('ترتيب الأسبوع', 'This week')}</h2><div class="stack">${rank.map((m, i) => `<div class="item" ${m.id === me.uid ? 'style="outline:2px solid var(--blue)"' : ''}>
        <span class="ico">${['🥇', '🥈', '🥉'][i] || i + 1}</span>${avatar(m)}<div class="grow"><b>${esc(m.name)}${m.id === me.uid ? T(' (أنت)', ' (you)') : ''}</b>${bar(pct(m.min, top))}</div>
        <span class="pill">${studyTime(m.min)}</span>${owner && m.id !== me.uid ? `<button class="icbtn" data-act="removeMember" data-id="${esc(m.id)}" aria-label="${T('إزالة العضو', 'Remove member')}">×</button>` : ''}</div>`).join('')}</div>
      <p style="text-align:center;margin-top:16px"><button class="link" data-act="leaveRoom">${T('اطلع من الغرفة', 'Leave room')}</button></p>`;
  };

  A.addRoom = () => { adding = true; render(); };
  A.pickRoom = d => { adding = false; localStorage.removeItem('studyos_invite'); S.room = d.c; commit(); };
  function joinSession() {
    const el = $('#roomSubject'), rem = Math.floor((room.endsAt - Date.now()) / 1000);
    if (!el) return toast(T('أضف مادة أول', 'Add a subject first'));
    if (S.timer) return toast(T('في جلسة شغالة', 'A session is already running'));
    if (rem < 60) return redraw();
    // total = time left, so a late joiner is only credited for what they study
    pick.s = +el.value; S.last = pick.s;
    S.timer = { s: pick.s, total: rem, left: rem, end: room.endsAt };
    window.studyOSPrimeAudio?.();
    window.studyOSScheduleTimerNotification?.(S.timer.end, T('انتهت جلسة الغرفة', 'Study room session ended'), T('ارجع إلى StudyOS لتسجيل وقت التركيز', 'Return to StudyOS to log your focus time'), '#focus');
    markRoomSessionActive(S.timer);
    save(); go('focus');
  }
  async function markRoomSessionActive(t) {
    if (!me || !S.room) return;
    try { await fs.updateDoc(memberRef(S.room), { activeStart: fs.serverTimestamp(), activeEnd: t.end, activeSubject: t.s }); }
    catch (e) { console.warn('Could not persist active room session', e); }
  }
  window.studyOSRoomSessionFinished = async (t, minutes) => {
    if (!me || !S.room) return;
    try { await fs.updateDoc(memberRef(S.room), { activeStart: null, activeEnd: null, activeSubject: null, lastSessionMinutes: Math.max(0, Math.round(minutes)), minutes: myMinutes(), at: fs.serverTimestamp() }); }
    catch (e) { console.warn('Could not persist finished room session', e); }
  };
  A.joinSession = joinSession;
  A.newSession = async d => {
    if (!$('#roomSubject')) return toast(T('أضف مادة أول', 'Add a subject first'));
    const minutes = Math.floor(num(d.custom ? $('#roomMinutes')?.value : d.n, 1, 720, 25));
    const endsAt = Date.now() + minutes * 60000;
    const sessionId = `${Date.now()}-${me?.uid || 'guest'}`;
    try {
      await fs.updateDoc(roomRef(S.room), { endsAt, startedAt: fs.serverTimestamp(), startedBy: me.uid, sessionId, subject: +$('#roomSubject').value });
      room = { ...room, endsAt, sessionId, subject: +$('#roomSubject').value };
      joinSession();
    } catch (e) { fail(e); }
  };
  A.removeMember = async d => {
    if (!room || room.owner !== me?.uid || d.id === me.uid) return;
    const member = members.find(m => m.id === d.id);
    if (!confirm(T('إزالة ' + (member?.name || 'العضو') + ' من الغرفة؟', 'Remove this member from the room?'))) return;
    try { await fs.deleteDoc(fs.doc(db, 'rooms', S.room, 'members', d.id)); toast(T('تمت إزالة العضو', 'Member removed')); } catch (e) { fail(e); }
  };
  A.rotateRoom = async () => {
    if (!room || room.owner !== me?.uid) return;
    if (!confirm(T('سيتم إنشاء كود جديد، وسيحتاج الأعضاء للانضمام بالكود الجديد. متأكد؟', 'A new code will be created and members must rejoin. Continue?'))) return;
    if (members.length + 3 > 500) return toast(T('الغرفة كبيرة جداً لتغيير الكود بأمان. أزل بعض الأعضاء أولاً.', 'This room is too large to rotate safely. Remove some members first.'));
    const old = S.room, code = [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % 32]).join('');
    try {
      const batch = fs.writeBatch(db), nick = localStorage.getItem('studyos_nick') || me.displayName || 'Admin';
      batch.set(roomRef(code), { name: room.name, owner: me.uid });
      batch.set(fs.doc(db, 'rooms', code, 'members', me.uid), { name: nick, photo: me.photoURL || '', week: week(), minutes: myMinutes(), at: fs.serverTimestamp() });
      members.forEach(m => batch.delete(fs.doc(db, 'rooms', old, 'members', m.id)));
      batch.delete(roomRef(old));
      await batch.commit();
      S.rooms = (S.rooms || []).map(x => x === old ? code : x); S.room = code; names[code] = room.name; stop(); commit(T('تم تغيير كود الغرفة', 'Room code regenerated'));
    } catch (e) { fail(e); }
  };
  A.copyInvite = () => {
    const url = location.origin + location.pathname + '?room=' + S.room;
    navigator.clipboard.writeText(url).then(() => toast(T('اتنسخ الرابط', 'Link copied')), () => prompt('', url));
  };
  A.leaveRoom = async () => {
    if (!confirm(T('تطلع من الغرفة؟', 'Leave this room?'))) return;
    try { await fs.deleteDoc(memberRef(S.room)); } catch (e) { console.error(e); }
    S.rooms = (S.rooms || []).filter(c => c !== S.room);
    stop();
    if (S.rooms.length) S.room = S.rooms[0]; else { delete S.room; delete S.rooms; }
    commit();
  };
  document.addEventListener('submit', async e => {
    const kind = e.target.dataset.form;
    if (kind !== 'join' && kind !== 'create' && kind !== 'roomRename' && kind !== 'roomNick') return;
    const f = Object.fromEntries(new FormData(e.target));
    if (kind === 'roomNick') {
      if (!me || !room || !f.name?.trim()) return;
      try { localStorage.setItem('studyos_nick', f.name.trim()); await fs.updateDoc(memberRef(S.room), { name: f.name.trim(), photo: me.photoURL || '', at: fs.serverTimestamp() }); toast(T('اتغير اسمك في الغرفة', 'Room name updated')); } catch (e) { fail(e); }
      return;
    }
    if (kind === 'roomRename') {
      if (!me || !room || room.owner !== me.uid || !f.name?.trim()) return;
      try { await fs.updateDoc(roomRef(S.room), { name: f.name.trim() }); room = { ...room, name: f.name.trim() }; names[S.room] = room.name; localStorage.setItem('studyos_room_names', JSON.stringify(names)); redraw(); toast(T('اتغير اسم الغرفة', 'Room renamed')); } catch (e) { fail(e); }
      return;
    }
    const nick = (f.nick || '').trim();
    if (!nick || !me) return;
    const code0 = (f.code || '').trim().toUpperCase();
    if (S.rooms?.length >= MAX_ROOMS && !S.rooms.includes(code0)) return toast(T('الحد الأقصى غرفتين', 'Two rooms at most'));
    try {
      if (kind === 'join') {
        const code = f.code.trim().toUpperCase();
        if (!CODE.test(code) || !(await fs.getDoc(roomRef(code))).exists()) return toast(T('الكود غلط', 'Wrong code'));
        await enter(code, nick);
      } else if (f.title.trim()) {
        const code = [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % 32]).join('');
        await fs.setDoc(roomRef(code), { name: f.title.trim(), owner: me.uid });
        try { await enter(code, nick); }
        catch (err) {
          try { const created = await fs.getDoc(roomRef(code)); if (created.exists() && created.data().owner === me.uid) await fs.deleteDoc(roomRef(code)); } catch (cleanupError) { console.warn('Could not clean up an incomplete room', cleanupError); }
          throw err;
        }
      }
    } catch (err) { fail(err); }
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
