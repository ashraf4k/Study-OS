/* Madar page transitions: preserve the app's synchronous render contract.
 * Hash navigation and form handling stay under the app's control.
 */
(() => {
  'use strict';

  const routeKey = () => {
    const hash = location.hash.replace(/^#/, '');
    try { return decodeURIComponent(hash || 'home'); } catch (_) { return hash || 'home'; }
  };
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.classList.contains('no-motion');

  let lastRoute = routeKey();
  let cleanupTimer;
  const originalRender = window.render;
  if (typeof originalRender !== 'function') return;

  window.render = function madarTransitionRender(...args) {
    const currentRoute = routeKey();
    const changed = currentRoute !== lastRoute;
    lastRoute = currentRoute;
    // Render must happen now: app callers can synchronously inspect the new DOM.
    const result = originalRender.apply(this, args);
    if (changed && !reducedMotion()) {
      const view = document.getElementById('view');
      if (view) {
        clearTimeout(cleanupTimer);
        view.classList.remove('madar-stagger');
        void view.offsetWidth;
        view.classList.add('madar-stagger');
        cleanupTimer = setTimeout(() => view.classList.remove('madar-stagger'), 520);
      }
    }
    return result;
  };
})();
