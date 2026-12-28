/* Madar interactions — load after the app scripts. No app state is changed here. */
(() => {
  'use strict';

  const root = document.documentElement;
  const prefersReduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const motionAllowed = () => !prefersReduced() && !document.documentElement.classList.contains('no-motion');
  const text = (ar, en) => root.lang === 'en' ? en : ar;
  let messageId = 0;

  const announce = message => {
    let live = document.getElementById('madarInteractionStatus');
    if (!live) {
      live = document.createElement('div');
      live.id = 'madarInteractionStatus';
      live.className = 'madar-visually-hidden';
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('aria-atomic', 'true');
      document.body.append(live);
    }
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = message; });
  };

  const animateTheme = () => {
    if (!motionAllowed()) return;
    root.classList.remove('madar-theme-transition');
    void root.offsetWidth;
    root.classList.add('madar-theme-transition');
    setTimeout(() => root.classList.remove('madar-theme-transition'), 520);
  };

  const animateProgress = container => {
    if (!container) return;
    container.querySelectorAll('.bar > i, .ring').forEach(el => {
      if (el.dataset.madarAnimated === '1') return;
      el.dataset.madarAnimated = '1';
      el.classList.add('madar-progress-enter');
      if (!motionAllowed()) {
        el.classList.add('madar-progress-ready');
        return;
      }
      requestAnimationFrame(() => el.classList.add('madar-progress-ready'));
    });
  };

  const fieldMessage = (field, message, valid) => {
    field.classList.toggle('madar-field-valid', valid === true);
    field.classList.toggle('madar-field-invalid', valid === false);
    field.setAttribute('aria-invalid', valid === false ? 'true' : 'false');
    let hint = field.dataset.madarHintId ? document.getElementById(field.dataset.madarHintId) : null;
    if (!message) {
      if (hint) {
        const describedBy = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)
          .filter(id => id !== hint.id);
        if (describedBy.length) field.setAttribute('aria-describedby', describedBy.join(' '));
        else field.removeAttribute('aria-describedby');
        hint.remove();
        delete field.dataset.madarHintId;
      }
      return;
    }
    if (!hint) {
      hint = document.createElement('small');
      hint.className = 'madar-field-message';
      hint.dataset.madarFor = 'field';
      hint.id = `madar-field-message-${++messageId}`;
      field.dataset.madarHintId = hint.id;
      hint.setAttribute('aria-live', 'polite');
      field.insertAdjacentElement('afterend', hint);
    }
    const describedBy = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (!describedBy.includes(hint.id)) describedBy.push(hint.id);
    field.setAttribute('aria-describedby', describedBy.join(' '));
    hint.textContent = message;
    hint.classList.toggle('is-error', valid === false);
  };

  const relevantField = field => field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement;
  const validateField = field => {
    if (!relevantField(field) || !field.form?.matches('form[data-form]')) return true;
    if (field.disabled || ['hidden', 'file', 'submit', 'button', 'reset', 'color', 'checkbox', 'radio'].includes(field.type)) return true;
    const value = field.value.trim();
    if (field.required && !value) {
      fieldMessage(field, text('هذا الحقل مطلوب.', 'This field is required.'), false);
      return false;
    }
    if (!value && !field.validity.badInput) {
      fieldMessage(field, '', null);
      return true;
    }
    if (!field.checkValidity()) {
      let message = text('أدخل قيمة صحيحة.', 'Enter a valid value.');
      if (field.validity.rangeUnderflow || field.validity.rangeOverflow) message = text('أدخل قيمة ضمن النطاق المسموح.', 'Enter a value within the allowed range.');
      else if (field.validity.typeMismatch && field.type === 'url') message = text('أدخل رابطاً صحيحاً.', 'Enter a valid URL.');
      else if (field.validity.typeMismatch && field.type === 'email') message = text('أدخل بريداً إلكترونياً صحيحاً.', 'Enter a valid email address.');
      else if (field.type === 'date') message = text('اختر تاريخاً صحيحاً.', 'Choose a valid date.');
      fieldMessage(field, message, false);
      return false;
    }
    fieldMessage(field, text('يبدو جيداً.', 'Looks good.'), true);
    return true;
  };

  const announceCompletion = (action, wasOn, actionType) => {
    if (wasOn) return;
    setTimeout(() => {
      if (actionType === 'revAll') {
        if (document.querySelector('[data-act="revAll"]')) return;
      } else {
        const current = document.querySelector(`[data-act="${actionType}"][data-id="${CSS.escape(action.dataset.id || '')}"]`);
        if (!current?.classList.contains('on')) return;
      }
      announce(text('تم تحديث التقدم.', 'Progress updated.'));
    }, 0);
  };

  const observeView = () => {
    const view = document.getElementById('view');
    if (!view) return;
    const observer = new MutationObserver(() => {
      requestAnimationFrame(() => animateProgress(view));
    });
    observer.observe(view, { childList: true, subtree: true });
    animateProgress(view);
  };

  const init = () => {
    if (root.dataset.madarInteractions === 'ready') return;
    root.dataset.madarInteractions = 'ready';
    document.body.classList.add('madar-interactions-ready');
    observeView();

    // Capture runs before the app's delegated theme handler and never changes app state.
    document.addEventListener('click', event => {
      const action = event.target.closest('[data-act]');
      if (!action) return;
      if (action.dataset.act === 'theme') animateTheme();
      if (action.dataset.act === 'taskDone' || action.dataset.act === 'rev') {
        announceCompletion(action, action.classList.contains('on'), action.dataset.act);
      }
      if (action.dataset.act === 'revAll') announceCompletion(action, false, 'revAll');
    }, true);

    document.addEventListener('focusout', event => {
      if (event.target.form?.matches('form[data-form]')) validateField(event.target);
    });
    document.addEventListener('input', event => {
      const field = event.target;
      if (field.form?.matches('form[data-form]') && (field.required || field.type === 'url' || field.type === 'date' || field.type === 'number')) validateField(field);
    });
    document.addEventListener('submit', event => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || !form.matches('form[data-form]')) return;
      const invalid = [...form.elements].filter(relevantField).map(validateField).some(result => result === false);
      if (invalid) {
        event.preventDefault();
        form.querySelector('.madar-field-invalid')?.focus();
        announce(text('راجع الحقول المظللة قبل الإرسال.', 'Review the highlighted fields before submitting.'));
      }
    }, true);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.madarInteractions = { init, announce };
})();
