/* StudyOS UI: skeleton loading, guide, mobile nav, personal settings. */
(() => {
  const DEF = { accent: '#1f6bd6', font: 14, motion: true, sound: true, focus: 25, panel: true, folders: true, notifications: false };
  const prefs = () => ({ ...DEF, ...S.prefs });

  const baseClean = window.clean;
  window.clean = o => {
    const s = baseClean(o), p = o?.prefs;
    if (p) s.prefs = {
      accent: /^#[0-9a-f]{6}$/i.test(p.accent) ? p.accent : DEF.accent,
      font: num(p.font, 13, 18, 14), focus: num(p.focus, 5, 180, 25),
      motion: p.motion !== false, sound: p.sound !== false, panel: p.panel !== false, folders: p.folders !== false, notifications: p.notifications === true
    };
    return s;
  };

  const css = document.createElement('style');
  css.textContent = `
  .card,.item,.form,.stat,.folder,.day,.panel{box-shadow:0 1px 2px rgba(11,45,102,.05),0 8px 24px rgba(11,45,102,.06)}
  .btn,.field,.chips button,.item,.folder{transition:transform .15s,box-shadow .15s,filter .15s}
  .btn{min-height:40px}.btn:hover{filter:brightness(1.08)}.btn:active,.tile:active,.folder:active{transform:scale(.97)}
  .field{min-height:42px}h2{margin-top:28px}
  .no-motion *{transition:none!important;animation:none!important}
  .no-panel .panel{display:none}.no-panel .home{grid-template-columns:1fr}
  .no-folders .folders,.no-folders .folders~h2:has(+.folders){display:none}
  .set{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:44px}.settings-section{border-top:3px solid var(--line)}.settings-section>b{font-size:16px}.settings-help{color:var(--ink2);margin-top:-12px}
  .set input[type=checkbox]{width:22px;height:22px;accent-color:var(--blue)}
  .sk,.layer{position:fixed;inset:0;z-index:60;background:var(--bg);overflow:auto;padding:20px}
  .layer{display:grid;place-items:center;background:color-mix(in srgb,var(--navy) 85%,transparent)}
  .layer>*{width:min(400px,100%);background:var(--card);border-radius:22px;padding:22px;display:flex;flex-direction:column;gap:10px}
  .sk div{max-width:900px;margin:0 auto 14px;display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
  .sk i{height:110px;border-radius:16px;background:linear-gradient(100deg,var(--line) 40%,var(--card) 50%,var(--line) 60%) 0 0/300% 100%;animation:sh 1.2s infinite linear}
  .sk i.w{grid-column:1/-1;height:64px}@keyframes sh{to{background-position:-150% 0}}
  @media(max-width:860px){
    body{padding-bottom:calc(100px + env(safe-area-inset-bottom))}
    .side:not(.open){inset:auto 12px calc(10px + env(safe-area-inset-bottom)) 12px;border-radius:26px!important;overflow:visible;padding:6px;background:var(--card);color:var(--mute);box-shadow:0 10px 32px rgba(6,35,90,.25)}
    .side:not(.open) .nav button.tab,.side:not(.open) .more{align-items:center;background:none;box-shadow:none;color:var(--mute)}
    .side:not(.open) .nav button.on{color:var(--blue);font-weight:700}
    .side:not(.open) [data-p=home]{order:1}.side:not(.open) [data-p=subjects]{order:2}.side:not(.open) [data-p=focus]{order:3}
    .side:not(.open) [data-p=review]{order:4}.side:not(.open) .more{order:5}
    .side:not(.open) [data-p=focus] svg{width:52px;height:52px;padding:13px;margin-top:-30px;border-radius:50%;background:var(--blue);color:#fff;border:4px solid var(--card)}
    .side.open{bottom:0}.side.open .more{align-items:center}
    .toast{bottom:110px}main{padding:12px 14px}.tile{min-height:120px}
  }`;
  document.head.append(css);

  /* skeleton until the account data arrives (4s limit for offline) */
  const sk = document.createElement('div');
  sk.className = 'sk';
  sk.setAttribute('aria-hidden', 'true');
  sk.innerHTML = '<div><i class="w"></i><i></i><i></i><i class="w"></i><i></i><i></i></div>';
  document.body.append(sk);
  window.ready = () => sk.remove();
  setTimeout(window.ready, 4000);

  window.guide = (force) => {
    if (document.querySelector('.layer') || (!force && (S.subs.length || localStorage.getItem('studyos_guide')))) return;
    const steps = [
      ['أهلاً بيك في StudyOS', 'Welcome to StudyOS', 'منظّم دراستك: موادك ومراجعاتك ووقت تركيزك في مكان واحد.', 'Your subjects, reviews and focus time in one place.'],
      ['1. أضف موادك', '1. Add your subjects', 'من «المواد» اكتب اسم المادة وعدد المحاضرات واضغط «أضف مادة».', 'Open Subjects, enter a name and lecture count, then add it.'],
      ['2. سجّل حضورك', '2. Mark attendance', 'افتح المادة وأشّر المحاضرة الحضرتها. بنذكرك تراجعها بعد يوم و3 أيام وأسبوع.', 'Tick attended lectures. Reviews come after 1, 3 and 7 days.'],
      ['3. ركّز وتابع', '3. Focus and track', 'استخدم زر المؤقت للتركيز، وشوف تقدمك في «الأداء».', 'Use the timer, and see your progress in Performance.']];
    let i = 0;
    const box = document.createElement('div');
    box.className = 'layer';
    const close = () => { localStorage.setItem('studyos_guide', '1'); box.remove(); };
    const draw = () => {
      const s = steps[i];
      box.innerHTML = `<div role="dialog" aria-modal="true"><small>${i + 1} / ${steps.length}</small><h2 style="margin:0">${T(s[0], s[1])}</h2><p>${T(s[2], s[3])}</p>
      <button class="btn" data-g="next">${i < 3 ? T('التالي', 'Next') : T('أضف أول مادة', 'Add first subject')}</button><button class="link" data-g="skip">${T('تخطي', 'Skip')}</button></div>`;
    };
    box.onclick = e => {
      const g = e.target.dataset.g;
      if (g === 'skip') close();
      if (g === 'next') { if (i < 3) { i++; draw(); } else { close(); go('subjects'); document.querySelector('[data-form="subject"] [name="name"]')?.focus(); } }
    };
    draw(); document.body.append(box);
  };

  const baseSettings = V.settings;
  V.settings = () => {
    const p = prefs();
    const row = (label, html) => `<label class="set"><span>${label}</span>${html}</label>`;
    const check = k => `<input type="checkbox" data-pref="${k}" ${p[k] ? 'checked' : ''}>`;
    const pick = (k, list) => `<select class="field" data-pref="${k}">${list.map(([v, n]) => `<option value="${v}" ${p[k] == v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    return baseSettings() + `<h2>${T('الإعدادات الشخصية', 'Personal settings')}</h2><p class="settings-help">${T('رتب تجربتك مرة واحدة، وكل الخيارات تحفظ تلقائيًا على جهازك.', 'Set up your experience once; your choices are saved automatically.')}</p><div class="card stack settings-section"><b>${T('المظهر واللغة', 'Appearance and language')}</b>
    ${row(T('لون المنصة', 'Accent color'), `<input type="color" data-pref="accent" value="${p.accent}">`)}
    ${row(T('حجم الخط', 'Text size'), pick('font', [[13, T('صغير', 'Small')], [14, T('عادي', 'Normal')], [16, T('كبير', 'Large')]]))}
    ${row(T('مدة التركيز الافتراضية', 'Default focus length'), pick('focus', [25, 45, 60, 90].map(n => [n, n + T(' دقيقة', ' min')])))}
    ${row(T('صوت انتهاء المؤقت', 'Timer sound'), check('sound'))}
    <div><button class="btn soft" data-act="lang">${T('English', 'العربية')}</button> <button class="btn soft" data-act="theme">${T('تبديل المظهر', 'Toggle theme')}</button></div></div><div class="card stack settings-section"><b>${T('الإشعارات والحركة', 'Notifications and motion')}</b>${row(T('إشعارات المؤقت وغرف الدراسة', 'Timer and study-room notifications'), check('notifications'))}${row(T('الحركة والانتقالات', 'Animations'), check('motion'))}${row(T('اللوحة الجانبية في الرئيسية', 'Home side panel'), check('panel'))}${row(T('الوصول السريع', 'Quick access'), check('folders'))}<button class="btn soft" data-act="replay">${T('شرح الاستخدام', 'Show guide')}</button></div></div>`;
  };
  A.replay = () => window.guide(true);
  const baseBeep = window.beep;
  window.beep = () => { if (prefs().sound) baseBeep(); };

  let applied;
  const baseRender = window.render;
  window.render = () => {
    const p = prefs(), h = document.documentElement;
    if (applied !== p.focus) pick.min = applied = p.focus;
    baseRender();
    h.style.setProperty('--blue', p.accent);
    document.body.style.fontSize = p.font + 'px';
    h.classList.toggle('no-motion', !p.motion);
    h.classList.toggle('no-panel', !p.panel);
    h.classList.toggle('no-folders', !p.folders);
  };
  document.addEventListener('change', async e => {
    const el = e.target, k = el.dataset.pref;
    if (!k) return;
    if (k === 'notifications' && el.checked) {
      const result = await window.studyOSRequestNotifications?.();
      if (result !== 'granted') { el.checked = false; toast(T('اسمح بالإشعارات من إعدادات المتصفح أولاً', 'Allow notifications in browser settings first')); return; }
    }
    S.prefs = { ...prefs(), [k]: el.type === 'checkbox' ? el.checked : k === 'accent' ? el.value : +el.value };
    if (k === 'notifications' && el.checked) window.studyOSEnablePush?.();
    commit();
  });
  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) S = clean(saved); } catch (e) {}
  render();
})();

/* English digits everywhere. Inside Arabic text each number is isolated, so "%", "/" and ":" keep their order. */
(() => {
  const SKIP = 'script,style,textarea,input,[dir=ltr]:not(html),[translate=no]';
  const NUMBER = /\d+(?:[.:]\d+)*(?:\s?\/\s?\d+(?:\.\d+)?)?%?/g;
  const isolate = node => {
    if (S.lang !== 'ar' || !node.parentElement || node.parentElement.closest(SKIP)) return;
    const old = node.nodeValue;
    if (old.includes('\u2066') || old.includes('@')) return;
    const next = old.replace(NUMBER, '\u2066$&\u2069');
    if (next !== old) node.nodeValue = next;
  };
  const walk = root => {
    if (root.nodeType === 3) return isolate(root);
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) isolate(texts.currentNode);
  };
  new MutationObserver(list => list.forEach(m => m.type === 'characterData' ? isolate(m.target) : m.addedNodes.forEach(walk)))
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  walk(document.body);
})();
