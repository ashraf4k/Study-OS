/* Madar mobile navbar behavior. No page state is owned here: the app remains
 * the source of truth for .on, aria-current, and the open menu state. */
(() => {
  'use strict';

  const MOBILE_QUERY = '(max-width: 860px)';
  const side = () => document.querySelector('.side');
  const marker = () => document.getElementById('navIndicator');
  const more = () => document.getElementById('moreBtn');

  const dotsIcon = () => `<svg class="madar-more-dots" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`;

  function setMoreIcon() {
    const button = more();
    if (!button) return;
    const label = button.querySelector('span');
    if (!label) return;
    const old = button.querySelector('svg');
    if (old && old.classList.contains('madar-more-dots')) return;
    const next = document.createElement('span');
    next.innerHTML = dotsIcon();
    old?.replaceWith(next.firstElementChild);
  }

  function updateIndicator() {
    const nav = side();
    const pin = marker();
    if (!nav || !pin) return;
    if (!window.matchMedia(MOBILE_QUERY).matches || nav.classList.contains('open')) {
      pin.style.opacity = '0';
      return;
    }

    // The app marks parent pages (subject/prep) as their section and marks More
    // for every other page. This deliberately reads those classes instead of
    // maintaining a second page-state model.
    const target = nav.querySelector('#nav button.on.tab') || nav.querySelector('#moreBtn.on');
    if (!target) {
      pin.style.opacity = '0';
      return;
    }
    const icon = target.querySelector('svg') || target;
    const navRect = nav.getBoundingClientRect();
    const iconRect = icon.getBoundingClientRect();
    const x = iconRect.left + iconRect.width / 2 - navRect.left - pin.offsetWidth / 2;
    const y = iconRect.top + iconRect.height / 2 - navRect.top - pin.offsetHeight / 2;
    pin.style.setProperty('--nav-indicator-x', `${Math.round(x)}px`);
    pin.style.setProperty('--nav-indicator-y', `${Math.round(y)}px`);
    pin.style.opacity = '1';
  }

  function schedule() {
    requestAnimationFrame(() => requestAnimationFrame(updateIndicator));
  }

  function init() {
    const nav = side();
    if (!nav) return;
    setMoreIcon();
    schedule();

    new MutationObserver(mutations => {
      if (mutations.some(m => m.type === 'childList' || m.attributeName === 'class')) {
        setMoreIcon();
        schedule();
      }
    }).observe(nav, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });

    const resize = new ResizeObserver(schedule);
    resize.observe(nav);
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule, { passive: true });
    window.matchMedia(MOBILE_QUERY).addEventListener?.('change', schedule);
    document.addEventListener('click', event => {
      if (event.target.closest('.side')) schedule();
    }, { passive: true });

    // studyos-ui.js exposes the final renderer. Wrapping it keeps the existing
    // render flow intact and refreshes the marker after every navigation/state redraw.
    const render = window.render;
    if (typeof render === 'function') {
      window.render = (...args) => {
        const result = render(...args);
        setMoreIcon();
        schedule();
        return result;
      };
    }
  }

  window.madarNav = Object.freeze({ updateIndicator, refresh: schedule });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
