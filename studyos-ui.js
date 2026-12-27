/* StudyOS UI: skeleton loading, onboarding, mobile navigation, personal settings. */
(() => {
  const DEF = {
    accent: '#1f6bd6', palette: 'blue', font: 14, motion: true, sound: true, focus: 25, panel: true, folders: true,
    notifications: false, studyReminder: false, reviewReminder: false, motivation: true,
    studyTime: '18:00', reviewTime: '19:00'
  };
  const prefs = () => ({ ...DEF, ...S.prefs });
  const validTime = (value, fallback) => window.StudyOSReminders?.parseTime(value) || fallback;

  const baseClean = window.clean;
  window.clean = o => {
    const s = baseClean(o), p = o?.prefs || {};
    s.prefs = {
      accent: /^#[0-9a-f]{6}$/i.test(p.accent) ? p.accent : DEF.accent,
      palette: ['blue', 'green', 'violet', 'orange', 'neutral', 'custom'].includes(p.palette) ? p.palette : (p.accent && p.accent !== DEF.accent ? 'custom' : 'blue'),
      font: num(p.font, 13, 18, DEF.font), focus: num(p.focus, 5, 180, DEF.focus),
      motion: p.motion !== false, sound: p.sound !== false, panel: p.panel !== false, folders: p.folders !== false,
      notifications: p.notifications === true, studyReminder: p.studyReminder === true, reviewReminder: p.reviewReminder === true,
      motivation: p.motivation !== false, studyTime: validTime(p.studyTime, DEF.studyTime), reviewTime: validTime(p.reviewTime, DEF.reviewTime)
    };
    return s;
  };

  const css = document.createElement('style');
  css.textContent = `
  .card,.item,.form,.stat,.folder,.day,.panel{box-shadow:none;border:1px solid var(--line)}
  @media(prefers-reduced-motion:no-preference){.btn,.field,.chips button,.item,.folder{transition:transform .15s,box-shadow .15s,filter .15s}}
  .btn{min-height:40px}.btn:hover{filter:brightness(1.08)}.btn:active,.tile:active,.folder:active{transform:scale(.97)}
  .field{min-height:42px}h2{margin-top:28px}
  .no-motion *{transition:none!important;animation:none!important;scroll-behavior:auto!important}
  .no-panel .panel{display:none}.no-panel .home{grid-template-columns:1fr}
  .no-folders .folders,.no-folders .folders~h2:has(+.folders){display:none}
  .settings-help{color:var(--ink2);margin:0 0 12px}.settings-layout{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
  .settings-section{border:1px solid var(--line);border-radius:18px;background:var(--card);padding:18px;display:flex;flex-direction:column;gap:10px;min-width:0}
  .settings-section h3{font-size:15px;margin:0}.settings-section>p{font-size:12px;color:var(--ink2)}.settings-section .set{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:46px;border-bottom:1px solid var(--line);padding:5px 0}
  .settings-section .set:last-child{border-bottom:0}.set>span{display:block;min-width:0}.set small{display:block;color:var(--mute);font-size:11px}.set input[type=checkbox]{width:22px;height:22px;accent-color:var(--blue);flex:none}.set input[type=time]{width:142px;max-width:45%;direction:ltr}.set input[type=color]{width:46px;height:34px;border:0;background:none;padding:0}.settings-actions{display:flex;gap:8px;flex-wrap:wrap}.permission-state{border-radius:12px;background:var(--soft);padding:10px 12px;color:var(--ink2);font-size:12px}.permission-state[data-state=granted]{color:var(--ok)}.permission-state[data-state=denied]{color:var(--warn)}
  .reminder-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}.reminder-choice{border:1px solid var(--line);border-radius:12px;padding:12px}.reminder-choice .set{border:0;min-height:36px;padding:0}.reminder-choice input[type=time]{max-width:100%;width:100%;margin-top:8px}
  .view-enter{animation:studyos-page-in .22s ease-out both}@keyframes studyos-page-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
  .sk,.layer{position:fixed;inset:0;z-index:60;background:var(--bg);overflow:auto;padding:20px}
  .layer{display:grid;place-items:center;background:color-mix(in srgb,var(--navy) 85%,transparent)}
  .layer>*{width:min(400px,100%);background:var(--card);border-radius:22px;padding:22px;display:flex;flex-direction:column;gap:10px}
  .sk div{max-width:900px;margin:0 auto 14px;display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
  .sk i{height:110px;border-radius:16px;background:linear-gradient(100deg,var(--line) 40%,var(--card) 50%,var(--line) 60%) 0 0/300% 100%;animation:sh 1.2s infinite linear}
  .sk i.w{grid-column:1/-1;height:64px}@keyframes sh{to{background-position:-150% 0}}
  @media(prefers-reduced-motion:reduce){.view-enter,.sk i{animation:none!important}.btn,.field,.chips button,.item,.folder{transition:none!important}}
  @media(max-width:860px){
    .settings-layout{grid-template-columns:1fr}.reminder-pair{grid-template-columns:1fr 1fr}
    body{padding-bottom:calc(100px + env(safe-area-inset-bottom))}
    .side:not(.open){inset:auto 12px calc(10px + env(safe-area-inset-bottom)) 12px;border-radius:26px!important;overflow:visible;padding:6px;background:var(--card);color:var(--mute);box-shadow:0 10px 32px rgba(6,35,90,.25)}
    .side:not(.open) .nav button.tab,.side:not(.open) .more{align-items:center;background:none;box-shadow:none;color:var(--mute)}
    .side:not(.open) .nav button.on{color:var(--blue);font-weight:700}
    .side:not(.open) [data-p=home]{order:1}.side:not(.open) [data-p=subjects]{order:2}.side:not(.open) [data-p=focus]{order:3}
    .side:not(.open) [data-p=review]{order:4}.side:not(.open) .more{order:5}
    .side:not(.open) [data-p=focus] svg{width:52px;height:52px;padding:13px;margin-top:-30px;border-radius:50%;background:var(--blue);color:#fff;border:4px solid var(--card)}
    .side.open{bottom:0}.side.open .more{align-items:center}
    .toast{bottom:110px}main{padding:12px 14px}.tile{min-height:120px}
  }
  @media(max-width:420px){.reminder-pair{grid-template-columns:1fr}}
  `;
  document.head.append(css);

  const sk = document.createElement('div');
  sk.className = 'sk';
  sk.setAttribute('aria-hidden', 'true');
  sk.innerHTML = '<div><i class="w"></i><i></i><i></i><i class="w"></i><i></i><i></i></div>';
  document.body.append(sk);
  window.ready = () => sk.remove();
  setTimeout(window.ready, 4000);

  const hasUserContent = () => S.tasks.length || S.labs.length || S.exams.length || S.slots.length || S.sessions.length || S.notes.length ||
    S.subs.some(s => s.lecs.some(l => l.att || l.r?.some(Boolean) || l.title || l.link || l.note || l.q));
  window.guide = force => {
    if (document.querySelector('.layer') || (!force && (hasUserContent() || localStorage.getItem('studyos_guide')))) return;
    const steps = [
      ['مرحباً بك في مدار', 'Welcome to Madar', 'منظّم دراستك: موادك ومراجعاتك ووقت تركيزك في مكان واحد.', 'Your study organizer—subjects, reviews and focus time in one place.'],
      ['1. أضف موادك', '1. Add your subjects', 'من «المواد» اكتب اسم المادة وعدد المحاضرات واضغط «أضف مادة».', 'Open Subjects, enter a name and lecture count, then add it.'],
      ['2. سجّل حضورك', '2. Mark attendance', 'افتح المادة وحدّد المحاضرة التي حضرتها. سنذكّرك بمراجعتها بعد يوم وثلاثة أيام وأسبوع.', 'Mark the lectures you attended. We’ll remind you to review them after 1 day, 3 days, and 1 week.'],
      ['3. ركّز وتابع', '3. Focus and track', 'استخدم المؤقت للتركيز، وتابع تقدمك في «الأداء».', 'Use the timer to focus and track your progress in Performance.']
    ];
    let i = 0;
    const origin = document.activeElement;
    const box = document.createElement('div');
    box.className = 'layer';
    const close = () => {
      localStorage.setItem('studyos_guide', '1'); box.remove();
      if (origin?.isConnected) origin.focus();
    };
    const draw = () => {
      const s = steps[i];
      box.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="guideTitle" tabindex="-1"><small>${i + 1} / ${steps.length}</small><h2 id="guideTitle" style="margin:0">${T(s[0], s[1])}</h2><p>${T(s[2], s[3])}</p>
      <button class="btn" data-g="next">${i < 3 ? T('التالي', 'Next') : T('أضف أول مادة', 'Add first subject')}</button><button class="link" data-g="skip">${T('تخطي', 'Skip')}</button></div>`;
      box.querySelector('[data-g=next]').focus();
    };
    box.onclick = e => {
      const g = e.target.dataset.g;
      if (g === 'skip') close();
      if (g === 'next') { if (i < 3) { i++; draw(); } else { close(); go('subjects'); document.querySelector('[data-form="subject"] [name="name"]')?.focus(); } }
    };
    box.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key !== 'Tab') return;
      const controls = [...box.querySelectorAll('button:not([disabled]),a[href],input:not([disabled])')];
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.body.append(box);
    draw();
  };

  const baseSettings = V.settings;
  V.settings = () => {
    const p = prefs();
    const row = (label, html, help = '') => `<label class="set"><span>${label}${help ? `<small>${help}</small>` : ''}</span>${html}</label>`;
    const check = (key, label) => `<input type="checkbox" data-pref="${key}" aria-label="${label}" ${p[key] ? 'checked' : ''}>`;
    const pick = (key, label, options) => `<select class="field" data-pref="${key}" aria-label="${label}">${options.map(([v, n]) => `<option value="${v}" ${p[key] == v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    const reminderChoice = (label, enabledKey, timeKey) => `<div class="reminder-choice"><label class="set"><span>${label}</span>${check(enabledKey, label)}</label><input class="field" type="time" data-pref="${timeKey}" value="${p[timeKey]}" aria-label="${label}"></div>`;
    const palettes = [['blue', T('أزرق هادئ', 'Calm blue')], ['green', T('أخضر دراسي', 'Study green')], ['violet', T('بنفسجي هادئ', 'Soft violet')], ['orange', T('برتقالي دافئ', 'Warm orange')], ['neutral', T('محايد احترافي', 'Professional neutral')], ['custom', T('لون مخصص', 'Custom accent')]];
    const permission = !('Notification' in window) ? ['unsupported', T('هذا المتصفح لا يدعم إشعارات النظام.', 'This browser does not support system notifications.')]
      : Notification.permission === 'granted' ? ['granted', T('إذن الإشعارات مفعّل.', 'Notification permission is enabled.')]
      : Notification.permission === 'denied' ? ['denied', T('الإذن مرفوض من المتصفح؛ غيّره من إعدادات الموقع في المتصفح.', 'Permission is blocked; change it in your browser’s site settings.')]
      : ['default', T('سيطلب المتصفح الإذن عند تفعيل الإشعارات.', 'Your browser will ask when you enable notifications.')];
    return baseSettings() + `<div class="settings-layout">
      <section class="settings-section"><h3>${T('المظهر والتجربة', 'Appearance & experience')}</h3><p>${T('اختصر الخطوات واضبط شكل التطبيق على راحتك.', 'Tune the app’s look and defaults.')}</p>
        ${row(T('لوحة الألوان', 'Color palette'), pick('palette', T('لوحة الألوان', 'Color palette'), palettes), T('تُطبّق على التطبيق في الوضعين الفاتح والمظلم.', 'Applied across light and dark modes.'))}
        ${p.palette === 'custom' ? row(T('اللون الأساسي المخصص', 'Custom accent color'), `<input type="color" data-pref="accent" value="${p.accent}" aria-label="${T('اللون الأساسي المخصص', 'Custom accent color')}">`) : ''}
        ${row(T('حجم الخط', 'Text size'), pick('font', T('حجم الخط', 'Text size'), [[13, T('صغير', 'Small')], [14, T('عادي', 'Default')], [16, T('كبير', 'Large')], [18, T('كبير جداً', 'Extra large')]]))}
        ${row(T('مدة التركيز الافتراضية', 'Default focus length'), pick('focus', T('مدة التركيز الافتراضية', 'Default focus length'), [25, 45, 60, 90].map(n => [n, n + T(' دقيقة', ' min')])), T('يمكنك تعديلها قبل بدء أي جلسة.', 'You can change this before each session.'))}
        ${row(T('صوت نهاية المؤقت', 'Timer completion sound'), check('sound', T('صوت نهاية المؤقت', 'Timer completion sound')))}
        <div class="settings-actions"><button class="btn soft" data-act="testAlarm">${T('جرّب الصوت', 'Preview sound')}</button><button class="btn soft" data-act="lang">${T('English', 'العربية')}</button><button class="btn soft" data-act="theme">${T('تبديل المظهر', 'Toggle theme')}</button></div>
        ${row(T('الحركة والانتقالات', 'Motion & transitions'), check('motion', T('الحركة والانتقالات', 'Motion & transitions')))}
        ${row(T('لوحة الرئيسية الجانبية', 'Home side panel'), check('panel', T('لوحة الرئيسية الجانبية', 'Home side panel')))}
        ${row(T('الوصول السريع في الرئيسية', 'Quick access on Home'), check('folders', T('الوصول السريع في الرئيسية', 'Quick access on Home')))}
      </section>
      <section class="settings-section"><h3>${T('الإشعارات والتذكيرات', 'Notifications & reminders')}</h3>
        ${row(T('إشعارات النظام', 'System notifications'), check('notifications', T('إشعارات النظام', 'System notifications')), T('فعّلها أولاً لتشغيل تنبيهات الدراسة والمراجعة.', 'Enable this first to receive study and review alerts.'))}
        <div class="permission-state" data-state="${permission[0]}" role="status">${permission[1]}</div>
        <div class="reminder-pair">
          ${reminderChoice(T('تذكير المذاكرة', 'Study reminder'), 'studyReminder', 'studyTime')}
          ${reminderChoice(T('تذكير المراجعة', 'Review reminder'), 'reviewReminder', 'reviewTime')}
        </div>
        ${row(T('رسائل تحفيزية هادئة', 'Quiet encouragement'), check('motivation', T('رسائل تحفيزية هادئة', 'Quiet encouragement')), T('تظهر في الرئيسية والغرف وبعد الجلسات وملخص الأداء.', 'Shown on Home, in rooms, after sessions, and in the performance summary.'))}
        <p class="settings-help">${T('ستنبّهك مواعيد الجدول الأسبوعي تلقائياً عند تفعيل إشعارات النظام. تتطلب التذكيرات المحلية بقاء التطبيق أو المتصفح قيد التشغيل، وقد تتأخر أو لا تصل إذا كان التطبيق يعمل في الخلفية.', 'Weekly schedule alerts arrive automatically when system notifications are enabled. Local reminders require the app or browser to stay open and may be delayed or missed while it runs in the background.')}</p>
      </section>
      <section class="settings-section"><h3>${T('البيانات والنسخ الاحتياطي', 'Data & backup')}</h3><p>${T('اختَر مزامنة الحساب أو نزّل نسخة احتياطية تحفظها خارج المتصفح.', 'Use account sync or export a backup outside the browser.')}</p>
        <p class="pill ${S.backup ? 'ok' : 'warn'}" style="align-self:flex-start">${S.backup ? T('آخر نسخة: ', 'Last backup: ') + fmt(S.backup) : T('لم تُنشأ نسخة احتياطية بعد', 'No backup has been created yet')}</p>
        <div class="settings-actions"><button class="btn" data-act="export">${T('تصدير نسخة', 'Export backup')}</button><button class="btn soft" data-act="import">${T('استيراد نسخة', 'Import backup')}</button><button class="btn danger" data-act="reset">${T('مسح كل البيانات', 'Erase all data')}</button></div>
      </section>
      <section class="settings-section"><h3>${T('المساعدة', 'Help')}</h3><p>${T('راجع طريقة إضافة المواد واستخدام المراجعة والمؤقت.', 'Review how to add subjects and use reviews and the focus timer.')}</p><button class="btn soft" data-act="replay">${T('شرح الاستخدام', 'Show guide')}</button></section>
      <section class="settings-section"><h3>${T('حول مدار والخصوصية', 'About Madar & privacy')}</h3><p>${T('معلومات واضحة عن استخدام البيانات وإدارة الحساب.', 'Information about data use and account controls.')}</p><nav class="legal-links" aria-label="${T('الصفحات القانونية', 'Legal pages')}"><a href="privacy.html" target="_blank" rel="noopener">${T('سياسة الخصوصية', 'Privacy policy')}</a><a href="terms.html" target="_blank" rel="noopener">${T('شروط الاستخدام', 'Terms of use')}</a><a href="data-deletion.html" target="_blank" rel="noopener">${T('حذف الحساب والبيانات', 'Delete account and data')}</a></nav></section>
    </div>`;
  };

  const encouragement = {
    ar: ['تقدّمك المنتظم يصنع فرقاً.', 'ركّز على خطوة واحدة في كل مرة.', 'المراجعة القصيرة تثبّت ما تعلمته.', 'كل جلسة مكتملة تضيف إلى إنجازك.', 'ابدأ بما تستطيع، ثم واصل بهدوء.'],
    en: ['Steady progress adds up.', 'Focus on one step at a time.', 'A short review helps what you learned stick.', 'Each completed session moves you forward.', 'Start where you are and continue calmly.']
  };
  const motivationText = context => {
    const day = new Date().toISOString().slice(0, 10);
    const seed = [...String(context) + day].reduce((n, c) => n + c.charCodeAt(0), 0) + (String(context).startsWith('session') ? S.sessions.length * 3 : 0);
    const list = encouragement[S.lang === 'en' ? 'en' : 'ar'];
    return list[seed % list.length];
  };
  window.studyOSMotivationNote = context => prefs().motivation ? `<p class="motivation-note" role="note">${motivationText(context)}</p>` : '';
  window.studyOSMotivationToast = (context, lead = '') => {
    if (!prefs().motivation) { if (lead) toast(lead); return; }
    toast([lead, motivationText(context)].filter(Boolean).join(' · '));
  };
  const homeView = V.home, focusView = V.focus, progressView = V.progress;
  V.home = () => homeView() + window.studyOSMotivationNote('home');
  V.focus = () => focusView() + window.studyOSMotivationNote('timer');
  V.progress = () => progressView() + window.studyOSMotivationNote('summary');

  A.replay = () => window.guide(true);
  A.testAlarm = () => window.studyOSPlayAlarm?.(true);
  let applied;
  const baseRender = window.render;
  window.render = () => {
    const p = prefs(), h = document.documentElement;
    if (applied !== p.focus) pick.min = applied = p.focus;
    baseRender();
    h.dataset.palette = p.palette;
    if (p.palette === 'custom') h.style.setProperty('--blue', p.accent); else h.style.removeProperty('--blue');
    document.body.style.fontSize = p.font + 'px';
    h.classList.toggle('no-motion', !p.motion);
    h.classList.toggle('no-panel', !p.panel);
    h.classList.toggle('no-folders', !p.folders);
    window.studyOSCheckReminders?.();
  };

  document.addEventListener('change', async e => {
    const el = e.target, key = el.dataset.pref;
    if (!key) return;
    if (key === 'notifications' && el.checked) {
      const result = await window.studyOSRequestNotifications?.();
      if (result !== 'granted') {
        el.checked = false;
        const msg = result === 'unsupported' ? T('المتصفح لا يدعم الإشعارات.', 'This browser does not support notifications.')
          : result === 'denied' ? T('الإشعارات مرفوضة؛ فعّلها من إعدادات الموقع في المتصفح.', 'Notifications are blocked; enable them in browser site settings.')
          : T('لم يتم تفعيل الإشعارات.', 'Notifications were not enabled.');
        toast(msg); render(); return;
      }
    }
    const next = el.type === 'checkbox' ? el.checked : ['accent', 'palette'].includes(key) ? el.value : ['studyTime', 'reviewTime'].includes(key) ? validTime(el.value, DEF[key]) : +el.value;
    S.prefs = { ...prefs(), [key]: next };
    if (key === 'notifications') {
      if (next) {
        window.studyOSEnablePush?.();
        if (S.timer?.end) window.studyOSScheduleTimerNotification?.(S.timer.end, T('انتهى وقت المذاكرة', 'Study time is over'), T('عُد إلى مدار لتسجيل الجلسة', 'Return to Madar to log the session'), '#focus');
      }
      else { window.studyOSDisablePush?.(); window.studyOSCancelTimerNotification?.(); }
    }
    commit();
    window.studyOSCheckReminders?.();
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
