/* StudyOS: account editing, stay on the same page after refresh, drag schedule items. */
(() => {
  const CDN = 'https://www.gstatic.com/firebasejs/13.5.0/firebase-';
  let au, auth;

  V.settings = (base => () => {
    const u = auth?.currentUser;
    if (!u) return base();
    const input = (name, type, label, extra = '') => `<input class="field" name="${name}" type="${type}" placeholder="${label}" aria-label="${label}" required ${extra}>`;
    const hasPassword = u.providerData.some(p => p.providerId === 'password');
    return base() + `<div class="settings-layout" style="margin-top:14px"><section class="settings-section"><h3>${T('ملفي الشخصي', 'My profile')}</h3><form class="stack" data-form="profile">
      ${input('name', 'text', T('اسم المستخدم', 'User name'), `maxlength="40" value="${esc(u.displayName || '')}"`)}
      <div><button class="btn">${T('احفظ الاسم', 'Save name')}</button> <button type="button" class="btn soft" data-act="avatar">${T('غيّر الصورة', 'Change photo')}</button></div></form></section>
      <section class="settings-section"><h3>${T('كلمة المرور والأمان', 'Password & security')}</h3>` + (hasPassword ? `<form class="stack" data-form="password">
      ${input('old', 'password', T('كلمة المرور الحالية', 'Current password'), 'autocomplete="current-password"')}
      ${input('pw', 'password', T('كلمة المرور الجديدة', 'New password'), 'autocomplete="new-password"')}
      ${input('pw2', 'password', T('تأكيد كلمة المرور', 'Confirm password'), 'autocomplete="new-password"')}
      <div><button class="btn">${T('غيّر كلمة المرور', 'Change password')}</button></div></form>`
      : `<p>${T('داخل بـ Google أو Facebook، فكلمة المرور بتتغير من هناك.', 'You signed in with Google or Facebook, so change the password there.')}</p>`) + `</section></div>`;
  })(V.settings);

  document.addEventListener('submit', async e => {
    const kind = e.target.dataset.form, u = auth?.currentUser;
    if (!u || (kind !== 'profile' && kind !== 'password')) return;
    const f = Object.fromEntries(new FormData(e.target));
    try {
      if (kind === 'profile') {
        if (!f.name.trim()) return;
        await au.updateProfile(u, { displayName: f.name.trim() });
      } else {
        if (!(f.pw.length >= 8 && /\d/.test(f.pw) && /\D/.test(f.pw))) return toast(T('8 خانات على الأقل، فيها حروف وأرقام', 'At least 8 characters with letters and numbers'));
        if (f.pw !== f.pw2) return toast(T('كلمتا المرور ما متطابقتين', 'Passwords do not match'));
        await au.reauthenticateWithCredential(u, au.EmailAuthProvider.credential(u.email, f.old));
        await au.updatePassword(u, f.pw);
      }
      render(); toast(T('اتحفظ', 'Saved'));
    } catch (err) {
      toast(err.code?.includes('credential') || err.code?.includes('wrong-password') ? T('كلمة المرور الحالية غلط', 'Current password is wrong') : T('ما تم: ', 'Failed: ') + err.code);
    }
  });

  /* same page after refresh */
  const VIEW = 'studyos_view';
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(VIEW)); } catch (e) {}
  const linkedPage = decodeURIComponent(location.hash.slice(1));
  if (linkedPage && V[linkedPage]) {
    page = linkedPage;
    const detail = history.state?.studyOSPage === linkedPage ? history.state : saved?.page === linkedPage ? saved : null;
    if (Number.isInteger(detail?.subject) && S.subs[detail.subject]) subject = detail.subject;
    if (detail?.examId != null) examId = detail.examId;
  }
  else if (saved && V[saved.page] && (saved.page !== 'subject' || S.subs[saved.subject])) ({ page, subject, examId } = saved);
  const baseRender = window.render;
  window.render = () => {
    baseRender();
    sessionStorage.setItem(VIEW, JSON.stringify({ page, subject, examId }));
  };

  /* drag a schedule item to another day (mouse and touch) */
  const style = document.createElement('style');
  style.textContent = '.slot{touch-action:none;cursor:grab;user-select:none}.slot.drag{opacity:.4}.ghost-slot{position:fixed;z-index:70;pointer-events:none;width:150px;box-shadow:0 12px 30px rgba(6,35,90,.3)}.day.over{outline:2px dashed var(--blue)}';
  document.head.append(style);
  let drag = null;
  const dayAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('.day');
  const end = () => {
    drag?.ghost?.remove(); drag?.el.classList.remove('drag');
    document.querySelector('.day.over')?.classList.remove('over');
    drag = null;
  };
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('.slot');
    if (el && !e.target.closest('button') && e.button === 0) drag = { el, x: e.clientX, y: e.clientY, id: +el.querySelector('[data-id]').dataset.id };
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      drag.ghost = drag.el.cloneNode(true); drag.ghost.classList.add('ghost-slot');
      document.body.append(drag.ghost); drag.el.classList.add('drag');
    }
    drag.ghost.style.left = e.clientX - 75 + 'px'; drag.ghost.style.top = e.clientY - 30 + 'px';
    document.querySelector('.day.over')?.classList.remove('over');
    dayAt(e)?.classList.add('over');
    // scroll when dragging near the edge (days are stacked on phones)
    if (e.clientY < 80) scrollBy(0, -14); else if (e.clientY > innerHeight - 110) scrollBy(0, 14);
  });
  document.addEventListener('pointerup', e => {
    if (!drag) return;
    const day = drag.ghost && dayAt(e), slot = S.slots.find(x => x.id === drag.id);
    const to = day ? [...day.parentElement.children].indexOf(day) : -1;
    end();
    if (slot && to >= 0 && slot.day !== to) { slot.day = to; commit(T('اتنقلت', 'Moved')); }
  });
  document.addEventListener('pointercancel', end);

  addEventListener('load', async () => {
    render();
    try {
      const [a, m] = await Promise.all([import(CDN + 'app.js'), import(CDN + 'auth.js')]);
      au = m; auth = m.getAuth(a.getApp());
      m.onAuthStateChanged(auth, () => { if (page === 'settings') render(); });
    } catch (e) { console.error(e); }
  });
})();
