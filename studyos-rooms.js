/* StudyOS study rooms: invite code, shared Pomodoro, weekly ranking. */
(() => {
  const CODE = /^[A-Z2-9]{8}$/, ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const CDN = 'https://www.gstatic.com/firebasejs/13.5.0/firebase-';
  let fs, db, me = null, loading, room = null, members = [], subs = [], watching = null, sent = {}, timer, adding = false, known = false, roomReady = false;
  let loadError = false;
  let settingsLayer = null, settingsOpener = null;
  let publicRooms = [], directoryBusy = false, directoryFetchedAt = 0, directoryError = '';
  const MAX_ROOMS = 2, names = JSON.parse(localStorage.getItem('studyos_room_names') || '{}');

  const link = new URLSearchParams(location.search).get('room');
  if (link && CODE.test(link.toUpperCase())) {
    localStorage.setItem('studyos_invite', link.toUpperCase());
    history.replaceState(null, '', location.pathname);
  }

  const baseClean = window.clean;
  window.clean = o => {
    const s = baseClean(o), list = Array.isArray(o?.rooms) ? o.rooms : [o?.room];
    const normalize = c => typeof c === 'string' ? c.trim().toUpperCase() : '';
    const rooms = [...new Set(list.map(normalize).filter(c => CODE.test(c)))].slice(0, MAX_ROOMS);
    const selected = normalize(o?.room);
    if (rooms.length) { s.rooms = rooms; s.room = rooms.includes(selected) ? selected : rooms[0]; }
    return s;
  };

  const week = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 1) % 7); return d.toISOString().slice(0, 10); };
  const myMinutes = () => Math.min(6000, Math.round(S.sessions.filter(x => x.d >= week()).reduce((n, x) => n + x.m, 0)));
  const roomRef = c => fs.doc(db, 'rooms', c);
  const memberRef = c => fs.doc(db, 'rooms', c, 'members', me.uid);
  const redraw = () => { if (page === 'rooms') render(); if (settingsLayer) refreshSettingsDialog(); };
  const fail = e => { console.error(e); toast(T('تعذر إكمال العملية. تحقق من الاتصال وقواعد Firestore.', 'Failed, check connection and Firestore rules')); };

  function waitForApp(a) {
    if (a.getApps().length) return Promise.resolve(a.getApp());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { removeEventListener('studyos:firebase-ready', ready); reject(new Error('Firebase initialization timed out')); }, 15000);
      function ready() { clearTimeout(timer); removeEventListener('studyos:firebase-ready', ready); try { resolve(a.getApp()); } catch (e) { reject(e); } }
      addEventListener('studyos:firebase-ready', ready);
      if (a.getApps().length) ready();
    });
  }
  function load() {
    return loading ||= Promise.all([import(CDN + 'app.js'), import(CDN + 'auth.js'), import(CDN + 'firestore.js')]).then(async ([a, au, f]) => {
      const app = await waitForApp(a);
      fs = f; db = f.getFirestore(app);
      au.onAuthStateChanged(au.getAuth(app), u => { me = u; known = true; if (!u) stop(); redraw(); });
    }).catch(e => { loading = null; loadError = true; console.error('Could not load study rooms', e); redraw(); });
  }
  async function loadPublicRooms(force = false) {
    if (!me || !fs || directoryBusy || (!force && Date.now() - directoryFetchedAt < 60000)) return;
    directoryBusy = true; directoryError = '';
    try {
      const q = await fs.getDocs(fs.query(fs.collection(db, 'rooms'), fs.where('visibility', '==', 'public')));
      publicRooms = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.visibility === 'public')
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      directoryFetchedAt = Date.now();
    } catch (e) {
      directoryError = T('تعذر تحميل الغرف العامة. تحقق من اتصالك وقواعد Firestore.', 'Could not load public rooms. Check the connection and Firestore rules.');
      directoryFetchedAt = Date.now(); console.warn('Public room directory could not be loaded', e);
    } finally { directoryBusy = false; redraw(); }
  }
  function stop() { subs.forEach(f => f()); subs = []; watching = room = null; members = []; sent = {}; roomReady = false; }
  function removeStaleRoom(code) {
    if (!me || (!S.rooms?.includes(code) && S.room !== code)) return;
    const wasCurrent = S.room === code;
    S.rooms = (S.rooms || []).filter(c => c !== code);
    delete sent[code];
    if (wasCurrent) {
      closeRoomSettings();
      stop();
      if (S.rooms.length) S.room = S.rooms[0];
      else { delete S.room; delete S.rooms; }
    }
    save();
    render();
    if (wasCurrent) toast(T('تمت إزالتك من الغرفة، ولن تنضم مجدداً إلا باختيارك.', 'You were removed from this room. You can only rejoin by choosing to join again.'));
  }
  function watch() {
    stop(); watching = S.room;
    const code = watching;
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
      fs.onSnapshot(fs.collection(db, 'rooms', watching, 'members'), q => { members = q.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); }, e => { if (e?.code === 'permission-denied') removeStaleRoom(code); else fail(e); }),
      fs.onSnapshot(memberRef(watching), d => { if (!d.exists()) removeStaleRoom(code); }, e => { if (e?.code === 'permission-denied') removeStaleRoom(code); else fail(e); })
    ];
    publish().catch(fail);
  }
  async function publish(name, onlyCode) {
    if (!me) return;
    for (const code of onlyCode ? [onlyCode] : S.rooms || []) {
      const ref = memberRef(code), current = await fs.getDoc(ref);
      if (!current.exists()) { removeStaleRoom(code); continue; }
      const nick = name || (code === watching && members.find(m => m.id === me.uid)?.name) || localStorage.getItem('studyos_nick');
      const key = [me.uid, week(), myMinutes(), nick, me.photoURL || ''].join();
      if (!nick || key === sent[code]) continue;
      await fs.updateDoc(ref, { name: nick, photo: me.photoURL || '', week: week(), minutes: myMinutes(), at: fs.serverTimestamp(), roomCode: code });
      sent[code] = key;
    }
  }
  async function enter(code, name) {
    const before = { room: S.room, rooms: S.rooms || [] };
    localStorage.setItem('studyos_nick', name);
    S.rooms = [...new Set([...before.rooms, code])]; S.room = code;
    delete sent[code];
    try {
      await fs.setDoc(memberRef(code), { name, photo: me.photoURL || '', week: week(), minutes: myMinutes(), at: fs.serverTimestamp(), roomCode: code }, { merge: true });
      sent[code] = [me.uid, week(), myMinutes(), name, me.photoURL || ''].join();
    } catch (e) { Object.assign(S, before); throw e; }
    localStorage.removeItem('studyos_invite');
    adding = false; commit();
  }
  const left = () => { const s = Math.max(0, Math.ceil((room.endsAt - Date.now()) / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const toMillis = value => typeof value === 'number' ? value : value?.toMillis?.() || (Number.isFinite(value?.seconds) ? value.seconds * 1000 : 0);
  const sessionProgress = () => {
    const total = Math.max(60000, (room?.endsAt || 0) - (toMillis(room?.startedAt) || ((room?.endsAt || 0) - 25 * 60000)));
    return Math.max(0, Math.min(100, ((room?.endsAt || 0) - Date.now()) / total * 100));
  };
  setInterval(() => {
    const el = document.querySelector('[data-room-left]');
    if (!el || !room) return;
    if (room.endsAt - Date.now() > 0) {
      el.textContent = left();
      const bar = document.querySelector('[data-room-bar]');
      if (bar) bar.style.width = sessionProgress() + '%';
      const ring = document.querySelector('[data-room-ring]');
      if (ring) { ring.style.setProperty('--room-progress', sessionProgress()); ring.querySelector('span').textContent = Math.round(sessionProgress()) + '%'; }
    } else redraw();
  }, 1000);

  function roomCss() {
    if (document.getElementById('studyos-room-css')) return;
    const style = document.createElement('style');
    style.id = 'studyos-room-css';
    style.textContent = `
      .rooms-page{max-width:1160px;margin-inline:auto}.rm-intro{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;margin:0 0 20px}.rm-intro h2{margin:0;font-size:clamp(23px,3vw,30px);letter-spacing:-.035em}.rm-intro p{margin-top:4px;color:var(--ink2);font-size:13px}.rm-kicker{display:inline-flex;align-items:center;gap:7px;color:var(--teal);font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px}.rm-kicker:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 0 4px color-mix(in srgb,var(--teal) 15%,transparent)}
      .rm-tabs{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 14px}.rm-tabs button{min-height:40px;display:inline-flex;align-items:center;gap:9px;padding:7px 13px;border:1px solid var(--line);border-radius:13px;background:var(--card);color:var(--ink2);font-size:12px;box-shadow:none}.rm-tabs button.on{background:var(--navy);border-color:var(--navy);color:#fff}.rm-tab-dot{display:none}.rm-tabs button.on .rm-tab-dot{background:#91f1cf}.rm-add-tab{border-style:dashed!important;background:transparent!important;color:var(--blue)!important;box-shadow:none!important}
      .rm-hero{position:relative;overflow:hidden;background:var(--navy);color:#fff;border-radius:var(--r-hero,20px);padding:clamp(20px,3vw,30px);border:1px solid color-mix(in srgb,var(--blue) 30%,transparent);box-shadow:none;margin-bottom:16px}.rm-hero:after{display:none}.rm-hero-top{position:relative;z-index:1;display:flex;justify-content:space-between;align-items:flex-start;gap:18px}.rm-hero h2{font-size:clamp(22px,3vw,29px);line-height:1.25;margin:2px 0 8px;letter-spacing:-.025em}.rm-hero .rm-kicker{color:#a9f4db}.rm-room-meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;color:rgba(255,255,255,.78);font-size:12px}.rm-room-meta .rm-code{font-family:ui-monospace,SFMono-Regular,monospace;color:#fff;background:rgba(255,255,255,.13);border:1px solid rgba(255,255,255,.2);padding:3px 8px;border-radius:8px;direction:ltr}.rm-hero-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}.rm-hero .btn{min-height:42px;border-radius:12px}.rm-hero .btn.rm-invite{background:#fff;color:#083f78;box-shadow:0 5px 12px rgba(0,0,0,.1)}.rm-hero .btn.rm-settings{background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.28)}.rm-stats{position:relative;z-index:1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:24px}.rm-stat{display:flex;align-items:center;gap:11px;padding:12px 14px;border:1px solid rgba(255,255,255,.16);border-radius:15px;background:rgba(255,255,255,.1);backdrop-filter:none}.rm-stat-mark{display:grid;place-items:center;width:35px;height:35px;border-radius:11px;background:rgba(255,255,255,.16);font-size:16px;flex:none}.rm-stat strong{display:block;font-size:16px;line-height:1.25}.rm-stat small{display:block;color:rgba(255,255,255,.73);font-size:10px}
      .rm-layout{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(280px,.8fr);gap:16px;align-items:start}.rm-column{display:grid;gap:16px;min-width:0}.rm-panel{background:var(--card);border:1px solid var(--line);border-radius:19px;padding:18px;box-shadow:none;min-width:0}.rm-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}.rm-panel-head h3{font-size:15px;margin:0}.rm-panel-head p{font-size:11px;color:var(--mute);margin-top:3px}.rm-session{position:relative;overflow:hidden;background:var(--soft);border-color:var(--line);display:flex;flex-direction:column}.rm-session>.rm-panel-head{order:1}.rm-session>.rm-start-fields{order:2}.rm-session>.rm-join-subject{order:2}.rm-session>.rm-session-action{order:3;margin-bottom:12px}.rm-session>.rm-start-foot{order:3}.rm-session>.rm-clock-wrap{order:4}.rm-session>.rm-presets{order:4}.rm-session>.rm-progress{order:5}.rm-session>.rm-subject-pill{order:6;align-self:flex-start}.rm-join-subject{display:grid;gap:6px;max-width:420px;margin-bottom:3px}.rm-join-subject .rm-field-label{margin:0}.rm-join-subject .field{width:100%}.rm-session-status{display:inline-flex;align-items:center;gap:7px;border-radius:99px;padding:5px 10px;background:color-mix(in srgb,var(--ok) 11%,var(--card));color:var(--ok);font-size:11px;font-weight:600}.rm-session-status:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 0 4px color-mix(in srgb,var(--ok) 12%,transparent)}.rm-session-status.waiting{background:var(--soft);color:var(--ink2)}.rm-session-status.waiting:before{background:var(--mute);box-shadow:none}.rm-clock-wrap{display:grid;grid-template-columns:minmax(0,1fr) 88px;align-items:center;gap:16px;margin:14px 0 13px}.rm-timer{font-size:clamp(52px,7vw,76px);line-height:1;font-weight:700;letter-spacing:-.055em;font-variant-numeric:tabular-nums;direction:ltr;text-align:start;color:var(--navy);font-family:ui-monospace,SFMono-Regular,monospace}.dark .rm-timer{color:var(--ink)}.rm-clock-caption{color:var(--ink2);font-size:12px;margin-top:7px}.rm-clock-ring{width:84px;height:84px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--teal) calc(var(--room-progress,0)*1%),var(--line) 0);position:relative}.rm-clock-ring:after{content:'';position:absolute;inset:7px;border-radius:50%;background:var(--card)}.rm-clock-ring span{position:relative;z-index:1;font-size:11px;color:var(--ink2);font-weight:600}.rm-progress{height:6px;border-radius:10px;background:var(--line);overflow:hidden;margin:12px 0 14px}.rm-progress i{height:100%;display:block;border-radius:inherit;background:var(--blue);transition:width .8s linear}.rm-subject-pill{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--card);border-radius:10px;padding:6px 10px;font-size:11px;color:var(--ink2);margin-bottom:10px}.rm-subject-pill:before{content:'';width:7px;height:7px;border-radius:50%;background:var(--teal)}.rm-session-action{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.rm-session-action .btn{min-width:170px}.rm-session-note{color:var(--mute);font-size:11px}
      .rm-start-copy{color:var(--ink2);font-size:12px;margin:-5px 0 14px}.rm-start-fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(120px,.55fr);gap:10px;align-items:end}.rm-field-label{display:block;color:var(--ink2);font-size:11px;font-weight:600;margin-bottom:6px}.rm-start-fields .field{width:100%;min-width:0}.rm-presets{display:flex;gap:7px;flex-wrap:wrap;margin:12px 0 14px}.rm-presets button{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:6px 11px;color:var(--ink2);font-size:11px}.rm-presets button:hover,.rm-presets button.active{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 9%,var(--card));color:var(--blue)}.rm-start-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.rm-start-foot small{color:var(--mute);font-size:10px}
      .rm-member-list,.rm-ranking{display:grid;gap:7px}.rm-member-row,.rm-rank-row{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:13px;border:1px solid transparent;background:var(--soft);min-width:0}.rm-member-row.is-active{background:color-mix(in srgb,var(--ok) 7%,var(--soft));border-color:color-mix(in srgb,var(--ok) 20%,var(--line))}.rm-member-row .member-ava,.rm-rank-row .member-ava{width:38px;height:38px;margin:0}.rm-member-info{flex:1;min-width:0}.rm-member-info b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.rm-member-info small{display:block;color:var(--mute);font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rm-presence{display:inline-flex;align-items:center;gap:5px;color:var(--mute);font-size:10px;white-space:nowrap}.rm-presence:before{content:'';width:7px;height:7px;border-radius:50%;background:#a7b3c5}.rm-presence.on{color:var(--ok)}.rm-presence.on:before{background:var(--ok);box-shadow:0 0 0 3px color-mix(in srgb,var(--ok) 14%,transparent)}.rm-you{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding-top:13px;margin-top:13px;border-top:1px solid var(--line)}.rm-you-label{font-size:10px;color:var(--mute)}.rm-you .inline-form{min-width:0}.rm-you .field{max-width:190px;min-width:100px;min-height:38px;padding:6px 10px;font-size:12px}.rm-you .btn{min-height:38px;padding:6px 11px;font-size:11px}.rm-rank-row{background:transparent;border-color:var(--line);padding:9px 10px}.rm-rank-row.self{border-color:color-mix(in srgb,var(--blue) 38%,var(--line));background:color-mix(in srgb,var(--blue) 5%,var(--card))}.rm-rank-place{width:25px;height:25px;border-radius:8px;display:grid;place-items:center;background:var(--card);color:var(--ink2);font-size:11px;font-weight:700;flex:none}.rm-rank-row:first-child .rm-rank-place{background:#fff2cf;color:#a36900}.rm-rank-row .grow{min-width:0}.rm-rank-row .grow b{font-size:12px}.rm-rank-row .bar{margin-top:5px}.rm-rank-row .pill{font-size:10px}.rm-empty-list{padding:14px;border-radius:10px;background:var(--soft);font-size:11px;color:var(--ink2);text-align:center}.rm-public-directory{grid-column:1/-1;display:grid;gap:10px;padding:18px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-card,14px)}.rm-public-list{display:grid;gap:8px}.rm-public-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:var(--soft)}.rm-public-row b,.rm-public-row small{display:block}.rm-public-row small{color:var(--ink2);font-size:11px}.rm-public-nick{display:grid;gap:6px;max-width:420px;color:var(--ink2);font-size:11px;font-weight:600}.rm-public-nick .field{width:100%}.rm-leave{margin-top:2px;text-align:center}.rm-leave .link{font-size:11px;color:var(--mute)}
      .rm-entry{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}.rm-entry-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-hero,20px);padding:22px;box-shadow:none;min-width:0}.rm-entry-icon{width:42px;height:42px;border-radius:10px;display:grid;place-items:center;background:var(--soft);color:var(--blue);margin-bottom:14px}.rm-entry-icon svg,.rm-stat-mark svg,.rm-hero-actions svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.rm-entry-card h3{font-size:16px;margin-bottom:4px}.rm-entry-card p{font-size:11px;color:var(--ink2);margin-bottom:14px}.rm-entry-card form{display:grid;gap:9px}.rm-entry-card .field{width:100%}.rm-entry-card .btn{width:100%;min-height:43px}.rm-entry-kicker{font-size:10px;color:var(--teal);font-weight:700;letter-spacing:.05em;margin-bottom:5px}.rm-add-note{font-size:11px;color:var(--mute);margin-top:13px}
      .room-layer{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:18px;background:rgba(4,18,43,.62);backdrop-filter:blur(5px);animation:rmFade .16s ease-out}.room-dialog{width:min(620px,100%);max-height:min(88vh,760px);overflow:auto;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:22px;box-shadow:0 24px 70px rgba(0,0,0,.3);padding:0;animation:rmRise .2s ease-out}.rm-dialog-head{position:sticky;top:0;z-index:2;display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:19px 21px;background:color-mix(in srgb,var(--card) 94%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}.rm-dialog-head h2{font-size:18px;margin:0}.rm-dialog-head p{font-size:11px;color:var(--mute);margin-top:3px}.rm-dialog-body{display:grid;gap:14px;padding:17px 21px 22px}.rm-setting-block{padding:14px;border:1px solid var(--line);border-radius:15px;background:var(--soft)}.rm-setting-block h3{font-size:12px;margin-bottom:9px}.rm-setting-block p{font-size:10px;color:var(--mute);margin-top:6px}.rm-code-line{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.rm-code-line code{font:600 14px ui-monospace,SFMono-Regular,monospace;direction:ltr;letter-spacing:.08em;padding:7px 10px;border-radius:9px;background:var(--card);border:1px solid var(--line)}.rm-danger-note{color:var(--bad)!important}.rm-settings-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:11px}.rm-settings-actions .btn{min-height:38px;font-size:11px;padding:6px 11px}.rm-settings-members{display:grid;gap:6px}.rm-settings-member{display:flex;align-items:center;gap:9px;padding:7px 8px;border-radius:11px;background:var(--card);border:1px solid var(--line)}.rm-settings-member .member-ava{width:32px;height:32px;margin:0}.rm-settings-member b{font-size:11px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rm-settings-member .icbtn{font-size:18px;color:var(--bad)}.rm-dialog-actions{position:sticky;bottom:0;background:var(--card);display:flex;justify-content:flex-end;padding-top:4px}.room-layer :focus-visible{outline:3px solid var(--blue);outline-offset:3px}
      @keyframes rmFade{from{opacity:0}to{opacity:1}}@keyframes rmRise{from{opacity:0;transform:translateY(8px) scale(.99)}to{opacity:1;transform:translateY(0) scale(1)}}
      @media(max-width:820px){.rm-layout{grid-template-columns:1fr}.rm-column-side{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}.rm-hero-top{align-items:flex-start}}
      @media(max-width:600px){.rm-intro{display:block;margin-bottom:14px}.rm-intro p{display:none}.rm-hero .rm-stats{display:none}.rm-session .rm-panel-head p,.rm-session .rm-session-note{display:none}.rm-hero{border-radius:19px;padding:15px}.rm-hero-top{display:grid;grid-template-columns:1fr;gap:14px}.rm-hero-actions{justify-content:flex-start}.rm-hero-actions .btn{flex:1}.rm-stats{gap:7px;margin-top:12px}.rm-stat{display:grid;justify-items:start;gap:7px;padding:8px;border-radius:12px}.rm-stat-mark{width:26px;height:26px}.rm-stat strong{font-size:13px}.rm-stat small{font-size:9px}.rm-panel{padding:15px;border-radius:16px}.rm-column-side{grid-template-columns:1fr}.rm-start-fields{grid-template-columns:1fr}.rm-clock-wrap{grid-template-columns:minmax(0,1fr) 70px;gap:9px}.rm-timer{font-size:clamp(48px,15vw,66px)}.rm-clock-ring{width:68px;height:68px}.rm-session-action .btn{width:100%}.rm-entry{grid-template-columns:1fr}.rm-entry-card{padding:18px}.rm-tabs button{min-height:42px}.rm-you{grid-template-columns:1fr}.rm-you .inline-form{width:100%}.rm-you .field{max-width:none;flex:1}.room-layer{padding:10px;align-items:end}.room-dialog{max-height:92vh;border-radius:20px 20px 12px 12px}.rm-dialog-head,.rm-dialog-body{padding-inline:16px}.rm-dialog-head{padding-top:17px}.rm-settings-actions>*{flex:1}}
      @media(prefers-reduced-motion:reduce){.room-layer,.room-dialog,.rm-progress i{animation:none!important;transition:none!important}}
    `;
    document.head.append(style);
  }

  const avatar = m => m.photo ? `<img class="member-ava" src="${esc(m.photo)}" alt="" loading="lazy">` : `<span class="member-ava fallback">${esc((m.name || '?').trim().charAt(0))}</span>`;
  const roomIntro = () => `<div class="rm-intro"><div><span class="rm-kicker">${T('مذاكرة جماعية، بتركيز أهدى', 'A calmer way to focus together')}</span><h2>${T('غرف المذاكرة', 'Study rooms')}</h2><p>${T('مكان واحد للجلسات المشتركة، متابعة الأعضاء، وترتيب إنجاز الأسبوع.', 'One place for shared focus sessions, your room members, and weekly progress.')}</p></div></div>`;
  function roomTabs(mine, invite) {
    if (!mine.length) return '';
    return `<div class="rm-tabs" role="group" aria-label="${T('غرفك', 'Your rooms')}">${mine.map((c, i) => `<button aria-pressed="${!adding && c === S.room}" class="${!adding && c === S.room ? 'on' : ''}" data-act="pickRoom" data-c="${c}"><span class="rm-tab-dot"></span><span>${esc(names[c] || T('غرفة ', 'Room ') + (i + 1))}</span></button>`).join('')}${mine.length < MAX_ROOMS ? `<button aria-pressed="${adding}" class="rm-add-tab ${adding ? 'on' : ''}" data-act="addRoom">＋ ${T('أضف غرفة', 'Add a room')}</button>` : ''}</div>`;
  }
  function publicDirectory() {
    const nick = esc(localStorage.getItem('studyos_nick') || me?.displayName || '');
    const rows = publicRooms.map(r => `<article class="rm-public-row"><div><b>${esc(r.name || T('غرفة مذاكرة', 'Study room'))}</b><small>${T('متاحة لمستخدمي مدار حول العالم', 'Available to Madar users worldwide')}</small></div>${(S.rooms || []).includes(r.id) ? `<span class="pill">${T('منضم إليها', 'Joined')}</span>` : `<button class="btn" data-act="joinPublic" data-c="${esc(r.id)}">${T('انضم بلا دعوة', 'Join without an invite')}</button>`}</article>`).join('');
    return `<section class="rm-public-directory" aria-labelledby="publicRoomsTitle"><div class="rm-panel-head"><div><h3 id="publicRoomsTitle">${T('الغرف العامة المتاحة', 'Available public rooms')}</h3><p>${T('تظهر هنا الغرف العامة المنشأة على مدار، ويمكن الانضمام إليها دون رمز.', 'Public rooms created on Madar appear here and can be joined without a code.')}</p></div><button class="btn soft" data-act="refreshPublic">${T('تحديث', 'Refresh')}</button></div>${directoryError ? `<p class="rm-empty-list" role="status">${directoryError}</p>` : directoryBusy ? `<p class="rm-empty-list" role="status">${T('جارٍ تحميل الغرف العامة…', 'Loading public rooms…')}</p>` : ''}<label class="rm-public-nick">${T('اسمك الظاهر في الغرفة', 'Your display name')}<input class="field" id="publicNick" maxlength="30" value="${nick}" aria-label="${T('اسمك الظاهر في الغرفة', 'Your display name')}"></label><div class="rm-public-list">${rows || (!directoryBusy && !directoryError ? `<p class="rm-empty-list">${T('لا توجد غرف عامة متاحة حالياً.', 'No public rooms are available yet.')}</p>` : '')}</div></section>`;
  }
  function entryView(mine, invite) {
    const nick = esc(localStorage.getItem('studyos_nick') || me?.displayName || '');
    const showJoin = !mine.length || adding || (invite && !mine.includes(invite) && mine.length < MAX_ROOMS);
    const showCreate = !mine.length || adding;
    const nickInput = `<input class="field" name="nick" maxlength="30" value="${nick}" required placeholder="${T('اسمك الظاهر للأعضاء', 'Your display name')}" aria-label="${T('اسمك الظاهر للأعضاء', 'Your display name')}">`;
    return `${roomIntro()}${roomTabs(mine, invite)}<div class="rm-entry">${showJoin ? `<section class="rm-entry-card"><div class="rm-entry-icon" aria-hidden="true">${ic('key')}</div><span class="rm-entry-kicker">${T('عندك دعوة؟', 'HAVE AN INVITE?')}</span><h3>${T('انضم إلى غرفة مجموعتك', 'Join your study group')}</h3><p>${T('أدخل اسمك ورمز الدعوة لمتابعة الجلسات والإنجاز في مكان واحد.', 'Use your name and room code to see the group session and weekly progress.')}</p><form data-form="join">${nickInput}<input class="field" name="code" dir="ltr" maxlength="8" value="${esc(invite)}" required placeholder="ABCD2345" aria-label="${T('كود الغرفة', 'Room code')}"><button class="btn" type="submit">${T('انضم للغرفة', 'Join room')}</button></form><div class="rm-add-note">${T('لا تملك رمزاً؟ اطلب رابط دعوة من مالك الغرفة.', 'No code? Ask the room owner to share an invite link.')}</div></section>` : ''}${showCreate ? `<section class="rm-entry-card"><div class="rm-entry-icon" aria-hidden="true">${ic('users')}</div><span class="rm-entry-kicker">${T('ابدؤوا معاً', 'START TOGETHER')}</span><h3>${T('أنشئ مساحة مذاكرة', 'Create a study space')}</h3><p>${T('سمِّ الغرفة وشارك رابطها لبدء جلسة مشتركة في الوقت المناسب.', 'Name the room, invite your group, and start a shared session whenever you like.')}</p><form data-form="create">${nickInput}<input class="field" name="title" maxlength="40" required placeholder="${T('مثال: مراجعة البرمجة', 'Example: Programming review')}" aria-label="${T('اسم الغرفة', 'Room name')}"><label class="rm-field-label">${T('خصوصية الغرفة', 'Room privacy')}<select class="field" name="visibility"><option value="private">${T('خاصة — تتطلب رمز دعوة', 'Private — invite code required')}</option><option value="public">${T('عامة — متاحة بلا دعوة', 'Public — open to join')}</option></select></label><button class="btn soft" type="submit">${T('أنشئ الغرفة', 'Create room')}</button></form></section>` : ''}</div>${publicDirectory()}`;
  }
  function buildSettingsDialog() {
    if (!room || !me) return '';
    const owner = room.owner === me.uid;
    const memberRows = members.map(m => `<div class="rm-settings-member">${avatar(m)}<b>${esc(m.name || T('عضو', 'Member'))}${m.id === me.uid ? T(' · أنت', ' · you') : ''}</b>${m.id !== me.uid ? `<button class="icbtn" data-act="removeMember" data-id="${esc(m.id)}" aria-label="${T('إزالة العضو', 'Remove member')} ${esc(m.name || T('العضو', 'member'))}" title="${T('إزالة من الغرفة', 'Remove from room')}">×</button>` : ''}</div>`).join('');
    return `<div class="room-layer" data-room-layer><section class="room-dialog" role="dialog" aria-modal="true" aria-labelledby="roomSettingsTitle" tabindex="-1"><header class="rm-dialog-head"><div><h2 id="roomSettingsTitle">${T('إعدادات الغرفة', 'Room settings')}</h2><p>${T('التعديلات والإدارة في مكان واحد، بعيد من مساحة المذاكرة.', 'Room management in one place, away from the study view.')}</p></div><button class="icbtn" type="button" data-act="closeRoomSettings" aria-label="${T('إغلاق', 'Close')}" style="font-size:22px">×</button></header><div class="rm-dialog-body">${owner ? `<section class="rm-setting-block"><h3>${T('اسم الغرفة', 'Room name')}</h3><form data-form="roomRename" class="inline-form"><input class="field" name="name" maxlength="40" value="${esc(room.name || '')}" required aria-label="${T('اسم الغرفة', 'Room name')}"><button class="btn" type="submit" data-focus-key="save-room-name">${T('احفظ الاسم', 'Save name')}</button></form><p>${T('الاسم الظاهر للأعضاء وعلى تبويب الغرفة.', 'Shown to members and on the room tab.')}</p></section>` : ''}${owner ? `<section class="rm-setting-block"><h3>${T('خصوصية الغرفة', 'Room privacy')}</h3><form data-form="roomVisibility" class="inline-form"><select class="field" name="visibility" aria-label="${T('خصوصية الغرفة', 'Room privacy')}"><option value="private" ${room.visibility === 'public' ? '' : 'selected'}>${T('خاصة — تتطلب رمز دعوة', 'Private — invite code required')}</option><option value="public" ${room.visibility === 'public' ? 'selected' : ''}>${T('عامة — متاحة بلا دعوة', 'Public — open to join')}</option></select><button class="btn" type="submit">${T('حفظ الخصوصية', 'Save privacy')}</button></form><p>${T('الغرف القديمة التي لا تملك إعداد خصوصية تظل خاصة.', 'Rooms without a saved privacy setting remain private.')}</p></section>` : ''}<section class="rm-setting-block"><h3>${T('رابط وكود الدعوة', 'Invite link and code')}</h3><div class="rm-code-line"><code>${esc(S.room)}</code><span class="pill">${T('شارك مع مجموعتك', 'Share with your group')}</span></div><div class="rm-settings-actions"><button class="btn soft" data-act="copyInvite">${T('انسخ رابط الدعوة', 'Copy invite link')}</button>${owner ? `<button class="btn soft" data-act="rotateRoom">${T('تجديد كود الغرفة', 'Regenerate room code')}</button>` : ''}</div>${owner ? `<p class="rm-danger-note">${T('تجديد الكود يعني إن الأعضاء الحاليين حيحتاجوا الرابط الجديد.', 'Regenerating the code means current members will need the new link.')}</p>` : ''}</section>${owner ? `<section class="rm-setting-block"><h3>${T('إدارة الأعضاء', 'Manage members')} · ${members.length}</h3><div class="rm-settings-members">${memberRows || `<div class="rm-empty-list">${T('لا يوجد أعضاء حالياً.', 'No members yet.')}</div>`}</div><p>${T('يمكنك إزالة عضو من هنا دون التأثير في الغرفة.', 'Remove a member here without affecting the room itself.')}</p></section>` : ''}<div class="rm-dialog-actions"><button class="btn soft" data-act="closeRoomSettings">${T('إغلاق', 'Close')}</button></div></div></section></div>`;
  }
  function refreshSettingsDialog() {
    if (!settingsLayer?.isConnected) { settingsLayer = null; return; }
    const active = document.activeElement;
    const focusId = active?.dataset?.id, focusKey = active?.dataset?.focusKey, focusName = active?.name, focusAction = active?.dataset?.act;
    settingsLayer.outerHTML = buildSettingsDialog();
    settingsLayer = document.querySelector('[data-room-layer]');
    const target = focusId ? settingsLayer?.querySelector(`[data-id="${CSS.escape(focusId)}"]`)
      : focusKey ? settingsLayer?.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)
      : focusName ? settingsLayer?.querySelector(`[name="${CSS.escape(focusName)}"]`)
      : focusAction ? settingsLayer?.querySelector(`[data-act="${CSS.escape(focusAction)}"]`)
      : null;
    (target || settingsLayer?.querySelector('[data-act="closeRoomSettings"]'))?.focus();
  }
  function openRoomSettings() {
    if (!room || room.owner !== me?.uid) return;
    settingsOpener = document.activeElement;
    const temp = document.createElement('div');
    temp.innerHTML = buildSettingsDialog();
    settingsLayer = temp.firstElementChild;
    document.body.append(settingsLayer);
    settingsLayer.querySelector('[data-act="closeRoomSettings"]')?.focus();
  }
  function closeRoomSettings() {
    if (!settingsLayer) return;
    settingsLayer.remove(); settingsLayer = null;
    if (settingsOpener?.isConnected) settingsOpener.focus();
    else document.querySelector('[data-act="roomSettings"]')?.focus();
    settingsOpener = null;
  }

  V.rooms = () => {
    roomCss();
    if (loadError) return `<div class="rooms-page">${roomIntro()}${empty(T('تعذّر تحميل الغرف. تحقّق من اتصال الإنترنت ثم حاول مجدداً.', 'Could not load rooms. Check your internet connection and try again.'), `<p><button class="btn" data-act="retryRooms">${T('إعادة المحاولة', 'Try again')}</button></p>`)}</div>`;
    if (!known) return `<div class="rooms-page">${roomIntro()}${empty(T('جارٍ التحميل…', 'Loading…'), '')}</div>`;
    if (!me) return `<div class="rooms-page">${roomIntro()}${empty(T('يلزم تسجيل الدخول لاستخدام الغرف.', 'Study rooms need an account'), `<p><button class="btn" data-act="login">${T('تسجيل الدخول', 'Sign in')}</button></p>`)}</div>`;
    const mine = S.rooms || [], invite = localStorage.getItem('studyos_invite') || '';
    if (!mine.length || adding || (invite && !mine.includes(invite) && mine.length < MAX_ROOMS)) return `<div class="rooms-page">${entryView(mine, invite)}</div>`;
    if (!room) return `<div class="rooms-page">${roomIntro()}${roomTabs(mine, invite)}${empty(T('جارٍ تحميل الغرفة…', 'Loading room…'), `<p><button class="btn soft" data-act="leaveRoom">${T('غادر الغرفة', 'Leave room')}</button></p>`)}</div>`;

    const rank = members.map(m => ({ ...m, min: m.week === week() ? num(m.minutes, 0, 6000, 0) : 0 })).sort((a, b) => b.min - a.min);
    const running = room.endsAt - Date.now() > 0, owner = room.owner === me.uid;
    const active = members.filter(m => Number(m.activeEnd) > Date.now());
    const options = S.subs.map((d, i) => d.arch ? '' : `<option value="${i}">${NAMES[i]}</option>`).join('');
    const pickSubject = options ? `<select class="field" id="roomSubject" aria-label="${T('المادة', 'Subject')}">${options}</select>` : `<button class="btn soft" data-act="go" data-p="subjects">${T('أضف مادة أولاً', 'Add a subject first')}</button>`;
    const roomName = esc(room.name || names[S.room] || T('غرفة مذاكرة', 'Study room'));
    const subjectName = Number.isInteger(+room.subject) && S.subs[+room.subject] ? NAMES[+room.subject] : T('جلسة تركيز مشتركة', 'Shared focus session');
    const currentMember = members.find(m => m.id === me.uid);
    const youName = esc(currentMember?.name || localStorage.getItem('studyos_nick') || me.displayName || '');
    const sessionPanel = running ? `<section class="rm-panel rm-session"><div class="rm-panel-head"><div><span class="rm-session-status">${T('جلسة جارية', 'Live focus session')}</span><h3 style="margin-top:11px">${T('حافظوا على تركيزكم في المهمة.', 'Stay with your focus')}</h3><p>${T('الجلسة مستمرة لكل أعضاء الغرفة.', 'This session is shared with everyone in the room.')}</p></div></div>${S.timer ? '' : `<div class="rm-join-subject"><span class="rm-field-label">${T('اختر المادة التي ستُسجَّل ضمنها جلسة التركيز', 'Log your focus under')}</span>${options ? pickSubject : `<button class="btn soft" data-act="go" data-p="subjects">${T('أضف مادة أولاً', 'Add a subject first')}</button>`}</div>`}<div class="rm-clock-wrap"><div><div class="rm-timer" data-room-left role="timer" aria-label="${T('الوقت المتبقي في الجلسة', 'Time remaining in session')}" aria-live="off">${left()}</div><div class="rm-clock-caption">${T('الوقت المتبقي', 'time remaining')}</div></div><div class="rm-clock-ring" data-room-ring style="--room-progress:${sessionProgress()}"><span>${Math.round(sessionProgress())}%</span></div></div><div class="rm-progress" aria-hidden="true"><i data-room-bar style="width:${sessionProgress()}%"></i></div><div class="rm-subject-pill">${esc(String(subjectName))}</div><div class="rm-session-action">${S.timer ? `<button class="btn" data-act="go" data-p="focus">${T('افتح مؤقتك', 'Open your timer')}</button><span class="rm-session-note">${T('عندك مؤقت شخصي شغال حالياً.', 'Your personal timer is already running.')}</span>` : options ? `<button class="btn" data-act="joinSession">${T('انضم للجلسة', 'Join session')}</button><span class="rm-session-note">${T('يُسجَّل الوقت المتبقي عند الانضمام فقط.', 'Joining credits only the remaining time.')}</span>` : `<button class="btn soft" data-act="go" data-p="subjects">${T('أضف مادة للانضمام', 'Add a subject to join')}</button>`}</div></section>`
      : `<section class="rm-panel rm-session"><div class="rm-panel-head"><div><span class="rm-session-status waiting">${T('الغرفة جاهزة', 'Room is ready')}</span><h3 style="margin-top:11px">${T('ابدؤوا جلسة تركيز', 'Start a focus session')}</h3><p>${T('اختاروا المادة والمدة، ويمكن لبقية الأعضاء الانضمام في أي وقت.', 'Choose a subject and duration; others can join whenever they are ready.')}</p></div></div><div class="rm-start-fields"><label><span class="rm-field-label">${T('ما المادة التي ستذاكرها؟', 'What are you studying?')}</span>${pickSubject}</label><label><span class="rm-field-label">${T('مدة الجلسة بالدقائق', 'Session length in minutes')}</span><input class="field" id="roomMinutes" type="number" min="1" max="720" value="25" inputmode="numeric" aria-label="${T('مدة الجلسة بالدقائق', 'Session length in minutes')}"></label></div>${options ? `<div class="rm-presets" aria-label="${T('مدد جاهزة', 'Duration presets')}">${[[25,T('٢٥ دقيقة','25 min')],[50,T('٥٠ دقيقة','50 min')],[90,T('٩٠ دقيقة','90 min')]].map(([n,label],i)=>`<button class="${i===0?'active':''}" type="button" data-act="roomDuration" data-n="${n}">${label}</button>`).join('')}</div><div class="rm-start-foot"><small>${T('أي مدة من دقيقة إلى 12 ساعة.', 'Set any length from 1 minute to 12 hours.')}</small><button class="btn" data-act="newSession" data-custom="1">${T('ابدأ الجلسة', 'Start session')}</button></div>` : ''}</section>`;
    const memberRows = rank.length ? rank.map((m, i) => {
      const activeNow = Number(m.activeEnd) > Date.now();
      const activeSubject = Number.isInteger(+m.activeSubject) && S.subs[+m.activeSubject] ? ` · ${NAMES[+m.activeSubject]}` : '';
      const label = activeNow ? T('يدرس الآن', 'Focusing now') + activeSubject : T('متصل بالغرفة', 'In the room');
      return `<div class="rm-member-row ${activeNow?'is-active':''}">${avatar(m)}<div class="rm-member-info"><b>${esc(m.name || T('عضو', 'Member'))}${m.id === me.uid ? T(' · أنت', ' · you') : ''}</b><small>${esc(label)}</small></div><span class="rm-presence ${activeNow?'on':''}">${activeNow?T('مركز','Focusing'):T('عضو','Member')}</span></div>`;
    }).join('') : `<div class="rm-empty-list">${T('لا يظهر أي أعضاء حتى الآن.', 'No members to show yet.')}</div>`;
    const rankRows = rank.length ? rank.map((m, i) => `<div class="rm-rank-row ${m.id === me.uid ? 'self' : ''}"><span class="rm-rank-place">${i + 1}</span>${avatar(m)}<div class="grow"><b>${esc(m.name || T('عضو', 'Member'))}${m.id === me.uid ? T(' (أنت)', ' (you)') : ''}</b>${bar(pct(m.min, Math.max(1, rank[0]?.min || 0)))}</div><span class="pill">${studyTime(m.min)}</span></div>`).join('') : `<div class="rm-empty-list">${T('سيظهر ترتيب الأسبوع بعد تسجيل أول جلسة.', 'Your first session will start the weekly ranking.')}</div>`;
    return `<div class="rooms-page">${roomIntro()}${roomTabs(mine, invite)}<section class="rm-hero"><div class="rm-hero-top"><div><span class="rm-kicker">${T('مساحة المذاكرة', 'YOUR FOCUS ROOM')}</span><h2>${roomName}</h2><div class="rm-room-meta"><span>${members.length} ${T('أعضاء', 'members')}</span><span aria-hidden="true">·</span><span>${T('كود الغرفة', 'Room code')}</span><code class="rm-code">${esc(S.room)}</code></div></div><div class="rm-hero-actions"><button class="btn rm-invite" data-act="copyInvite">${ic('share')}${T('ادعُ مجموعتك', 'Invite your group')}</button>${owner ? `<button class="btn rm-settings" data-act="roomSettings" aria-haspopup="dialog">${ic('gear')}${T('إعدادات الغرفة', 'Room settings')}</button>` : ''}</div></div><div class="rm-stats"><div class="rm-stat"><span class="rm-stat-mark" aria-hidden="true">${ic('users')}</span><div><strong>${members.length}</strong><small>${T('عضو في الغرفة', 'Room members')}</small></div></div><div class="rm-stat"><span class="rm-stat-mark" aria-hidden="true">${ic('clock')}</span><div><strong>${active.length}</strong><small>${T('في جلسة الآن', 'Focusing now')}</small></div></div><div class="rm-stat"><span class="rm-stat-mark" aria-hidden="true">${ic('chart')}</span><div><strong>${studyTime(myMinutes())}</strong><small>${T('إنجازك هذا الأسبوع', 'Your time this week')}</small></div></div></div></section><div class="rm-layout"><div class="rm-column">${sessionPanel}<section class="rm-panel"><div class="rm-panel-head"><div><h3>${T('أعضاء الغرفة', 'Room members')}</h3><p>${T('تابع حضور الأعضاء وبداية جلسات التركيز.', 'See who is here and who has started focusing.')}</p></div><span class="pill ${active.length?'ok':''}">${active.length} ${T('في جلسة الآن', 'focusing')}</span></div><div class="rm-member-list">${memberRows}</div><div class="rm-you"><div><div class="rm-you-label">${T('اسمك الظاهر في الغرفة', 'Your name in this room')}</div><small style="font-size:10px;color:var(--mute)">${youName}</small></div><form data-form="roomNick" class="inline-form"><input class="field" name="name" maxlength="30" value="${youName}" required aria-label="${T('اسمك في الغرفة', 'Your room name')}"><button class="btn soft" type="submit">${T('حدّث اسمي', 'Update name')}</button></form></div></section></div><div class="rm-column rm-column-side"><section class="rm-panel"><div class="rm-panel-head"><div><h3>${T('ترتيب الأسبوع', 'Weekly ranking')}</h3><p>${T('مجموع دقائق التركيز من يوم السبت.', 'Focus time counted from Saturday.')}</p></div><span class="pill">${T('هذا الأسبوع', 'This week')}</span></div><div class="rm-ranking">${rankRows}</div></section><section class="rm-panel"><div class="rm-panel-head"><div><h3>${T('اختصار الغرفة', 'Room shortcuts')}</h3><p>${T('الأشياء الأساسية في متناول يدك.', 'Your room essentials, close at hand.')}</p></div></div><div class="rm-column" style="gap:8px"><button class="btn soft" data-act="copyInvite">${T('انسخ رابط دعوة', 'Copy invite link')}</button>${mine.length < MAX_ROOMS ? `<button class="btn soft" data-act="addRoom">＋ ${T('انضم لغرفة ثانية', 'Add a second room')}</button>` : ''}<button class="link rm-leave" data-act="leaveRoom">${T('غادر الغرفة', 'Leave this room')}</button></div></section></div></div></div>`;
  };

  A.retryRooms = () => location.reload();
  A.addRoom = () => { adding = true; render(); };
  A.refreshPublic = () => { directoryFetchedAt = 0; loadPublicRooms(true); };
  A.joinPublic = async d => {
    if (!me) return toast(T('يلزم تسجيل الدخول للانضمام إلى الغرف.', 'Sign in to join rooms.'));
    if ((S.rooms || []).length >= MAX_ROOMS && !(S.rooms || []).includes(d.c)) return toast(T('يمكنك الانضمام إلى غرفتين كحد أقصى.', 'You can join up to two rooms.'));
    const nick = ($('#publicNick')?.value || localStorage.getItem('studyos_nick') || me.displayName || '').trim();
    if (!nick) return toast(T('أدخل اسماً ظاهراً قبل الانضمام.', 'Enter a display name before joining.'));
    try {
      const snap = await fs.getDoc(roomRef(d.c));
      if (!snap.exists() || snap.data().visibility !== 'public') { directoryFetchedAt = 0; await loadPublicRooms(true); return toast(T('لم تعد هذه الغرفة عامة. حدّث القائمة.', 'This room is no longer public. Refresh the list.')); }
      await enter(d.c, nick);
    } catch (e) { fail(e); }
  };
  A.pickRoom = d => { adding = false; localStorage.removeItem('studyos_invite'); S.room = d.c; commit(); };
  A.roomSettings = openRoomSettings;
  A.closeRoomSettings = closeRoomSettings;
  A.roomDuration = d => {
    const input = $('#roomMinutes');
    if (!input) return;
    input.value = Math.floor(num(d.n, 1, 720, 25));
    document.querySelectorAll('.rm-presets [data-act="roomDuration"]').forEach(b => b.classList.toggle('active', b === document.activeElement || +b.dataset.n === +d.n));
  };
  function joinSession() {
    const el = $('#roomSubject'), rem = Math.floor((room.endsAt - Date.now()) / 1000);
    if (!el) return toast(T('أضف مادة أولاً', 'Add a subject first'));
    if (S.timer) return toast(T('في جلسة جارية', 'A session is already running'));
    if (rem < 60) return redraw();
    pick.s = +el.value; S.last = pick.s;
    S.timer = { s: pick.s, total: rem, left: rem, end: room.endsAt };
    window.studyOSPrimeAudio?.();
    window.studyOSScheduleTimerNotification?.(S.timer.end, T('انتهت جلسة الغرفة', 'Study room session ended'), T('عُد إلى مدار لتسجيل وقت التركيز', 'Return to Madar to log your focus time'), '#focus');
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
    if (!$('#roomSubject')) return toast(T('أضف مادة أولاً', 'Add a subject first'));
    const minutes = Math.floor(num(d.custom ? $('#roomMinutes')?.value : d.n, 1, 720, 25));
    const endsAt = Date.now() + minutes * 60000;
    const sessionId = `${Date.now()}-${me?.uid || 'guest'}`;
    try {
      await fs.updateDoc(roomRef(S.room), { endsAt, startedAt: fs.serverTimestamp(), startedBy: me.uid, sessionId, subject: +$('#roomSubject').value });
      room = { ...room, endsAt, startedAt: Date.now(), sessionId, subject: +$('#roomSubject').value };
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
    if (!confirm(T('سيُنشأ رمز جديد، وسيحتاج الأعضاء إلى استخدامه للانضمام مجدداً. هل أنت متأكد؟', 'A new invite code will be created, and members will need it to rejoin. Continue?'))) return;
    if (members.length + 3 > 500) return toast(T('الغرفة كبيرة جداً لتغيير الكود بأمان. أزل بعض الأعضاء أولاً.', 'This room is too large to rotate safely. Remove some members first.'));
    const old = S.room, code = [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % 32]).join('');
    const previousRoom = { name: room.name, visibility: room.visibility === 'public' ? 'public' : 'private' };
    let staged = false;
    try {
      const batch = fs.writeBatch(db), nick = localStorage.getItem('studyos_nick') || me.displayName || 'Admin';
      await fs.runTransaction(db, async tx => {
        if ((await tx.get(roomRef(code))).exists()) throw new Error('Generated room code is already in use');
        tx.set(roomRef(code), { name: previousRoom.name, owner: me.uid, visibility: 'private' });
      });
      staged = true;
      batch.set(fs.doc(db, 'rooms', code, 'members', me.uid), { name: nick, photo: me.photoURL || '', week: week(), minutes: myMinutes(), at: fs.serverTimestamp(), roomCode: code });
      if (previousRoom.visibility === 'public') batch.update(roomRef(code), { visibility: 'public' });
      members.forEach(m => batch.delete(fs.doc(db, 'rooms', old, 'members', m.id)));
      batch.delete(roomRef(old));
      await batch.commit();
      staged = false;
      closeRoomSettings();
      S.rooms = (S.rooms || []).map(x => x === old ? code : x); S.room = code; names[code] = previousRoom.name; stop(); commit(T('تم تغيير كود الغرفة', 'Room code regenerated'));
    } catch (e) {
      if (staged) { try { await fs.deleteDoc(roomRef(code)); } catch (cleanupError) { console.error('Could not remove incomplete room', cleanupError); } }
      fail(e);
    }
  };
  A.copyInvite = () => {
    const url = location.origin + location.pathname + '?room=' + S.room;
    navigator.clipboard.writeText(url).then(() => toast(T('تم نسخ الرابط', 'Link copied')), () => prompt('', url));
  };
  A.leaveRoom = async () => {
    if (!confirm(T('هل تريد مغادرة الغرفة؟', 'Leave this room?'))) return;
    try { await fs.deleteDoc(memberRef(S.room)); } catch (e) { console.error(e); }
    closeRoomSettings();
    S.rooms = (S.rooms || []).filter(c => c !== S.room);
    stop();
    if (S.rooms.length) S.room = S.rooms[0]; else { delete S.room; delete S.rooms; }
    commit();
  };
  document.addEventListener('submit', async e => {
    const kind = e.target.dataset.form;
    if (kind !== 'join' && kind !== 'create' && kind !== 'roomRename' && kind !== 'roomNick' && kind !== 'roomVisibility') return;
    const f = Object.fromEntries(new FormData(e.target));
    if (kind === 'roomVisibility') {
      if (!me || !room || room.owner !== me.uid) return;
      const visibility = f.visibility === 'public' ? 'public' : 'private';
      try { await fs.updateDoc(roomRef(S.room), { visibility }); room = { ...room, visibility }; directoryFetchedAt = 0; redraw(); if (visibility === 'public') loadPublicRooms(true); toast(T('تم تحديث خصوصية الغرفة.', 'Room privacy updated.')); } catch (e) { fail(e); }
      return;
    }
    if (kind === 'roomNick') {
      if (!me || !room || !f.name?.trim()) return;
      try { localStorage.setItem('studyos_nick', f.name.trim()); await fs.updateDoc(memberRef(S.room), { name: f.name.trim(), photo: me.photoURL || '', at: fs.serverTimestamp() }); toast(T('تم تحديث اسمك في الغرفة', 'Your display name was updated')); } catch (e) { fail(e); }
      return;
    }
    if (kind === 'roomRename') {
      if (!me || !room || room.owner !== me.uid || !f.name?.trim()) return;
      try { await fs.updateDoc(roomRef(S.room), { name: f.name.trim() }); room = { ...room, name: f.name.trim() }; names[S.room] = room.name; localStorage.setItem('studyos_room_names', JSON.stringify(names)); redraw(); toast(T('تم تحديث اسم الغرفة', 'Room renamed')); } catch (e) { fail(e); }
      return;
    }
    const nick = (f.nick || '').trim();
    if (!nick || !me) return;
    const code0 = (f.code || '').trim().toUpperCase();
    if (S.rooms?.length >= MAX_ROOMS && !S.rooms.includes(code0)) return toast(T('الحد الأقصى غرفتين', 'Two rooms at most'));
    try {
      if (kind === 'join') {
        const code = f.code.trim().toUpperCase();
        if (!CODE.test(code) || !(await fs.getDoc(roomRef(code))).exists()) return toast(T('رمز الغرفة غير صحيح.', 'Room code is invalid.'));
        await enter(code, nick);
      } else if (f.title.trim()) {
        const code = [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % 32]).join('');
        await fs.setDoc(roomRef(code), { name: f.title.trim(), owner: me.uid, visibility: f.visibility === 'public' ? 'public' : 'private' });
        try { await enter(code, nick); }
        catch (err) {
          try { const created = await fs.getDoc(roomRef(code)); if (created.exists() && created.data().owner === me.uid) await fs.deleteDoc(roomRef(code)); } catch (cleanupError) { console.warn('Could not clean up an incomplete room', cleanupError); }
          throw err;
        }
      }
    } catch (err) { fail(err); }
  });
  document.addEventListener('keydown', e => {
    if (!settingsLayer) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeRoomSettings(); return; }
    if (e.key !== 'Tab') return;
    const items = [...settingsLayer.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),[href]')];
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  }, true);
  document.addEventListener('click', e => {
    if (settingsLayer && e.target === settingsLayer) closeRoomSettings();
  });

  document.querySelector('svg[style]').insertAdjacentHTML('beforeend', '<symbol id="users" viewBox="0 0 24 24"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0114 0M16 4a4 4 0 010 8M22 21a7 7 0 00-5-7"/></symbol><symbol id="key" viewBox="0 0 24 24"><circle cx="8" cy="15" r="5"/><path d="m11.5 11.5 9-9M17 6l2 2M14 9l2 2"/></symbol><symbol id="share" viewBox="0 0 24 24"><path d="M12 16V3m0 0L7 8m5-5 5 5M5 13v7h14v-7"/></symbol>');
  GROUPS[0][1].push(PAGES.push(['rooms', { toString: () => T('غرف المذاكرة', 'Study rooms') }, 'users']) - 1);

  const baseRender = window.render;
  window.render = () => {
    baseRender();
    if (!loadError && (page === 'rooms' || S.room)) load();
    if (me && S.room && watching !== S.room) watch();
    if (me && page === 'rooms') loadPublicRooms();
    if (page === 'rooms' && window.studyOSMotivationNote) { const root = document.querySelector('#view .rooms-page'); if (root) root.insertAdjacentHTML('beforeend', window.studyOSMotivationNote('rooms')); }
  };
  const baseSave = window.save;
  window.save = () => { baseSave(); clearTimeout(timer); timer = setTimeout(() => publish().catch(console.error), 2000); };

  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) S = clean(saved); } catch (e) {}
  addEventListener('load', () => { if (link) go('rooms'); else render(); });
})();
