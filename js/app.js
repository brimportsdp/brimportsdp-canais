/* app.js — inicialização: tema, fontes autorizadas, busca do menu, roteador, PWA. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});

  let deferredPrompt = null;

  function applyAccent() {
    document.documentElement.dataset.accent = BRI.storage.getSettings().accent;
  }

  global.addEventListener('bri:storage', (e) => {
    if (e.detail && e.detail.what === 'settings') applyAccent();
  });

  global.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    global.dispatchEvent(new Event('bri:installable'));
  });
  global.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    BRI.utils.toast('App instalado!', { type: 'ok' });
  });

  BRI.app = {
    canInstall: () => !!deferredPrompt,
    isStandalone: () => (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) || global.navigator.standalone === true,
    async install() {
      if (!deferredPrompt) return false;
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPrompt = null;
      return choice && choice.outcome === 'accepted';
    }
  };

  function registerServiceWorker() {
    if (!('serviceWorker' in global.navigator)) return;
    const secure = global.location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(global.location.hostname);
    if (!secure) return; // Service Worker só existe em HTTPS (ou localhost)
    const register = () => global.navigator.serviceWorker.register('sw.js').catch((err) => console.warn('[sw]', err));
    // o evento "load" pode já ter acontecido quando chegamos aqui
    if (document.readyState === 'complete') register(); else global.addEventListener('load', register, { once: true });
  }

  async function boot() {
    applyAccent();
    BRI.utils.hydrateIcons(document);
    BRI.search.bindNavbar();
    // não trava a tela caso o servidor demore: segue depois de 2,5 s
    await Promise.race([BRI.sources.load(), BRI.utils.sleep(2500)]);
    BRI.nav.start();
    registerServiceWorker();
  }

  boot();
})(window);
