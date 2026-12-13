/* StudyOS: editable subjects (add, rename, recolor, archive).
   A subject's position is its permanent id, so nothing is ever removed or reordered. */
(() => {
  // Without the one-line sid change, data of new subjects would move to subject 7
  if (sid(7) !== 7) return toast('عدّل سطر sid أول عشان المواد القابلة للتعديل تشتغل');

  const BASE = 0, MAX = 40;
  const names = [...NAMES], colors = [...COLORS], tags = [...TAGS];
  const cleanName = x => str(x, 60).replace(/[<>&"]/g, '').replace(/'/g, '’').trim();
  const isColor = x => /^#[0-9a-f]{6}$/i.test(x);
  // Extra slots always have a name; nameless ones are leftovers from an empty state
  const trim = subs => { while (subs.length > BASE && !subs[subs.length - 1].name) subs.pop(); };

  function syncNames(subs) {
    trim(subs);
    NAMES.length = COLORS.length = TAGS.length = subs.length;
    subs.forEach((d, i) => {
      NAMES[i] = d.name || names[i];
      COLORS[i] = d.color || colors[i % colors.length];
      TAGS[i] = d.name ? d.name.slice(0, 2) : tags[i];
    });
  }

  /* keep the new fields through load, import and sync */
  const baseClean = window.clean;
  window.clean = o => {
    const raw = Array.isArray(o?.subs) ? o.subs.slice(0, MAX) : [];
    const before = [...NAMES];
    NAMES.length = Math.max(BASE, raw.length);
    for (let i = 0; i < NAMES.length; i++) NAMES[i] ??= names[i] || '';
    const s = baseClean(o);
    raw.forEach((x, i) => {
      const n = cleanName(x?.name);
      if (n) s.subs[i].name = n;
      if (isColor(x?.color)) s.subs[i].color = x.color;
      if (x?.arch) s.subs[i].arch = true;
    });
    // Old preset subjects: keep the ones that hold data, hide the empty ones
    s.subs.forEach((d, i) => {
      if (d.name) return;
      const used = d.star || d.lecs.some(l => l.att || l.title || l.und || l.note || l.q || l.link || l.st !== 'new')
        || [s.tasks, s.labs, s.exams, s.slots, s.sessions, s.notes].some(a => a.some(x => x.s === i));
      if (used) d.name = String(names[i] || 'مادة'); else d.arch = true;
    });
    trim(s.subs);
    NAMES.splice(0, NAMES.length, ...before);
    return s;
  };

  /* archived subjects leave reviews and semester progress */
  const baseDues = window.dues;
  window.dues = () => baseDues().filter(x => !S.subs[x.si].arch);
  window.totals = () => S.subs.map((d, i) => d.arch ? null : stats(i)).filter(Boolean)
    .reduce((t, x) => ({ total: t.total + x.total, a: t.a + x.a, done: t.done + x.done, revs: t.revs + x.revs }),
      { total: 0, a: 0, done: 0, revs: 0 });

  const baseSubjects = V.subjects;
  V.subjects = () => baseSubjects() + `
    <h2>${T('إدارة المواد', 'Manage subjects')}</h2>
    <form class="form" data-form="subject">
      <input class="field wide" name="name" maxlength="60" required placeholder="${T('اسم المادة الجديدة', 'New subject name')}">
      <input class="field" type="number" name="count" min="1" max="40" value="10" aria-label="${T('عدد المحاضرات', 'Number of lectures')}">
      <input type="color" name="color" value="#1f6bd6" aria-label="${T('اللون', 'Color')}">
      <button class="btn">${T('أضف مادة', 'Add subject')}</button>
    </form>
    <div class="stack">${S.subs.map((d, i) => !d.name ? '' : `<div class="item">
      <input type="color" value="${COLORS[i]}" data-sub="color" data-i="${i}" aria-label="${T('لون المادة', 'Subject color')}">
      <input class="field grow" value="${NAMES[i]}" maxlength="60" data-sub="name" data-i="${i}" aria-label="${T('اسم المادة', 'Subject name')}">
      <button class="btn soft" data-act="archive" data-i="${i}">${d.arch ? T('رجّعها', 'Restore') : T('أرشفة', 'Archive')}</button>
    </div>`).join('')}</div>`;

  const has = () => S.subs.some(d => !d.arch);
  ['labs', 'schedule', 'focus', 'exams', 'notes'].forEach(p => {
    const view = V[p];
    V[p] = () => has() ? view() : empty(T('أضف مادة أول', 'Add a subject first'),
      `<p><button class="btn" data-act="go" data-p="subjects">${T('إضافة مادة', 'Add subject')}</button></p>`);
  });

  const baseRender = window.render;
  window.render = () => {
    syncNames(S.subs);
    if (S.subs[pick.s]?.arch !== false && S.subs[pick.s]?.arch !== undefined || !S.subs[pick.s]) pick.s = Math.max(0, S.subs.findIndex(d => !d.arch));
    baseRender();
    S.subs.forEach((d, i) => {
      if (!d.arch) return;
      document.querySelectorAll(`.tile[data-s="${i}"], #view select[name="s"] option[value="${i}"], [data-change="pickS"] option[value="${i}"]`)
        .forEach(e => e.remove());
    });
  };

  A.archive = d => { const s = S.subs[+d.i]; s.arch = !s.arch; commit(); };

  document.addEventListener('change', e => {
    const { sub, i } = e.target.dataset;
    if (!sub) return;
    const v = sub === 'name' ? cleanName(e.target.value) : e.target.value;
    if (v) S.subs[+i][sub] = v;
    commit(T('اتعدلت', 'Updated'));
  });
  document.addEventListener('submit', e => {
    if (e.target.dataset.form !== 'subject') return;
    const f = Object.fromEntries(new FormData(e.target)), name = cleanName(f.name);
    if (!name || S.subs.length >= MAX) return;
    S.subs.push({ w: 3, star: false, note: '', name, color: f.color,
      lecs: Array.from({ length: num(f.count, 1, 40, 10) }, lec) });
    commit(T('اتضافت المادة', 'Subject added'));
  });

  // The page loaded before this file, so read the saved data again with all subjects
  try { const saved = JSON.parse(localStorage.getItem(KEY)); S = clean(saved || fresh()); } catch (e) {}
  render();
})();
