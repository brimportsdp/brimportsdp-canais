/* navigation.js — roteador por hash (#/rota) + comportamento do menu.
 * Funciona em hospedagem estática (GitHub Pages) sem configurar servidor. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { $, $$, h, clear, append, parseQuery, buildQuery, isAbort } = BRI.utils;

  const routes = [];
  let ctx = null;
  let idx = 0;           // posição na pilha de navegação interna (para o botão Voltar)
  let lastHash = null;
  let view = null;

  function compile(pattern) {
    const keys = [];
    const src = pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; });
    return { re: new RegExp('^' + src + '/?$'), keys };
  }

  /** route('/filme/:id', {name:'movie', nav:'movies', title:'Filme'}, async (ctx, params, query) => {...}) */
  function route(pattern, meta, handler) {
    routes.push(Object.assign(compile(pattern), { meta, handler }));
  }

  function parseHash() {
    const raw = (global.location.hash || '').replace(/^#/, '') || '/';
    const q = raw.indexOf('?');
    const path = q === -1 ? raw : raw.slice(0, q);
    const query = parseQuery(q === -1 ? '' : raw.slice(q + 1));
    return { path: path.startsWith('/') ? path : '/' + path, query };
  }

  function makeCtx() {
    const ctrl = new AbortController();
    const cleanups = [];
    const c = {
      alive: true,
      signal: ctrl.signal,
      view,
      onCleanup(fn) { cleanups.push(fn); },
      mount(...nodes) { if (c.alive) { clear(view); append(view, nodes); } },
      append(...nodes) { if (c.alive) append(view, nodes); },
      title(t) { if (c.alive) document.title = t ? `${t} · ${BRI.config.APP_NAME}` : BRI.config.APP_NAME; },
      destroy() {
        c.alive = false;
        ctrl.abort();
        cleanups.splice(0).forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
      }
    };
    return c;
  }

  function setActiveNav(key) {
    $$('[data-nav]').forEach((a) => {
      const on = key && a.dataset.nav === key;
      a.classList.toggle('active', !!on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  async function render() {
    const { path, query } = parseHash();
    if (ctx) ctx.destroy();
    ctx = makeCtx();
    const current = ctx;

    let match = null;
    const params = {};
    for (const r of routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      match = r;
      try { r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); } catch (e) { match = null; }
      break;
    }

    document.body.dataset.route = match ? match.meta.name : 'notfound';
    setActiveNav(match ? match.meta.nav : null);
    global.scrollTo(0, 0);
    clear(view);
    view.classList.remove('view-in');
    void view.offsetWidth;
    view.classList.add('view-in');

    if (!match) {
      current.title('Página não encontrada');
      current.mount(BRI.ui.emptyState({
        icon: 'search', title: 'Página não encontrada', text: 'O endereço que você abriu não existe.',
        actions: [h('a', { class: 'btn btn-primary', href: '#/' }, 'Ir para o início')]
      }));
      return;
    }

    current.title(match.meta.title);
    try {
      await match.handler(current, params, query);
    } catch (err) {
      if (!current.alive || isAbort(err)) return;
      console.error(err);
      current.mount(BRI.ui.errorBox(BRI.api.friendly(err), () => render()));
    }
    if (current.alive && match.meta.name !== 'player') view.focus({ preventScroll: true });
  }

  function onLocationChange() {
    const hash = global.location.hash;
    if (hash && !hash.startsWith('#/')) return; // âncoras internas (ex.: pular para o conteúdo)
    if (hash === lastHash) return;
    lastHash = hash;
    idx = (global.history.state && typeof global.history.state.idx === 'number') ? global.history.state.idx : 0;
    render();
  }

  function normalizeHash(hash) {
    hash = String(hash || '#/');
    if (!hash.startsWith('#')) hash = '#' + hash;
    return hash;
  }

  function go(hash) {
    hash = normalizeHash(hash);
    if (hash === global.location.hash) { render(); return; }
    global.history.pushState({ idx: ++idx }, '', hash);
    lastHash = global.location.hash;
    render();
  }

  /** Troca a URL sem recarregar a tela (ex.: lembrar a temporada escolhida). */
  function replace(hash) {
    hash = normalizeHash(hash);
    global.history.replaceState({ idx }, '', hash);
    lastHash = global.location.hash;
  }

  function back(fallback) {
    if (idx > 0) global.history.back();
    else go(fallback || '#/');
  }

  function reload() { render(); }

  function start() {
    view = $('#view');
    BRI.utils.hydrateIcons(document);

    global.addEventListener('popstate', onLocationChange);
    global.addEventListener('hashchange', onLocationChange);

    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      if (a.classList.contains('skip-link')) { e.preventDefault(); view.focus(); return; }
      const href = a.getAttribute('href');
      if (!href || !href.startsWith('#/') || a.target || a.hasAttribute('download')) return;
      e.preventDefault();
      go(href);
    });

    const topbar = $('#topbar');
    const onScroll = BRI.utils.throttle(() => topbar.classList.toggle('scrolled', global.scrollY > 12), 100);
    global.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    lastHash = global.location.hash;
    idx = (global.history.state && typeof global.history.state.idx === 'number') ? global.history.state.idx : 0;
    render();
  }

  BRI.nav = { route, start, go, replace, back, reload, parseHash, buildQuery };
})(window);
