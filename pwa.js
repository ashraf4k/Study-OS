/* Registers the service worker and shows an install button when the browser allows it. */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);

addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  document.querySelector('#installBtn')?.remove();
  const b = document.createElement('button');
  b.id = 'installBtn';
  b.className = 'lang';
  b.textContent = document.documentElement.lang === 'en' ? 'Install' : 'ثبّت التطبيق';
  b.onclick = async () => { b.remove(); await e.prompt(); };
  document.querySelector('.top').append(b);
});
addEventListener('appinstalled', () => document.querySelector('#installBtn')?.remove());
