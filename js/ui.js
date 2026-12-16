/* ui.js — componentes de interface reutilizáveis: cards, carrosséis, hero, grades, estados vazios/erro. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, throttle } = BRI.utils;
  const reducedMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- helpers ---------- */
  const typeLabel = (t) => (t === 'movie' ? 'Filme' : t === 'tv' ? 'Série' : t === 'channel' ? 'Canal' : '');
  const detailHref = (item) => (item.type === 'movie' ? `#/filme/${item.id}` : `#/serie/${item.id}`);
  const favItem = (item) => ({ type: item.type, id: item.id, title: item.title, poster: item.poster || '', year: item.year || '' });

  function spinner(label) {
    return h('div', { class: 'spinner-wrap' }, h('div', { class: 'spinner', role: 'progressbar', 'aria-label': label || 'Carregando' }));
  }

  function errorBox(message, onRetry, extra) {
    return h('div', { class: 'state state-error', role: 'alert' },
      h('div', { class: 'state-icon' }, icon('info')),
      h('p', { class: 'state-text' }, message),
      extra || null,
      onRetry ? h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onClick: onRetry }, 'Tentar novamente') : null
    );
  }

  function emptyState(o) {
    return h('div', { class: 'state' },
      h('div', { class: 'state-icon' }, icon(o.icon || 'info')),
      o.title ? h('h3', { class: 'state-title' }, o.title) : null,
      o.text ? h('p', { class: 'state-text' }, o.text) : null,
      o.actions && o.actions.length ? h('div', { class: 'state-actions' }, o.actions) : null
    );
  }

  /* ---------- imagens ---------- */
  function posterImage(path, title, opts) {
    opts = opts || {};
    const fallback = () => h('div', { class: 'poster-fallback', role: 'img', 'aria-label': title }, h('span', null, title));
    const src = BRI.api.img(path, 'w342');
    if (!src) return fallback();
    const im = h('img', {
      class: 'poster-img', alt: opts.decorative ? '' : title, loading: 'lazy', decoding: 'async',
      width: 342, height: 513,
      sizes: '(max-width: 720px) 34vw, (max-width: 1100px) 20vw, 190px',
      srcset: BRI.api.imgSet(path, [185, 342, 500])
    });
    im.addEventListener('load', () => im.classList.add('loaded'));
    im.addEventListener('error', () => im.replaceWith(fallback()));
    im.src = src;
    if (im.complete && im.naturalWidth) im.classList.add('loaded');
    return im;
  }

  /* ---------- favoritos (botão) ---------- */
  function favButton(item, opts) {
    opts = opts || {};
    const key = `${item.type}:${item.id}`;
    const btn = h('button', { class: 'fav-btn' + (opts.label ? ' btn btn-ghost' : ' fav-compact'), type: 'button', dataset: { favKey: key } });
    function paint() {
      const on = BRI.storage.isFavorite(item.type, item.id);
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? `Remover ${item.title} da Minha Lista` : `Adicionar ${item.title} à Minha Lista`);
      btn.title = on ? 'Remover da Minha Lista' : 'Adicionar à Minha Lista';
      while (btn.firstChild) btn.removeChild(btn.firstChild);
      btn.appendChild(icon(on ? 'check' : 'plus'));
      if (opts.label) btn.appendChild(h('span', null, on ? 'Na Minha Lista' : 'Minha Lista'));
    }
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const on = BRI.storage.toggleFavorite(item);
      BRI.utils.toast(on ? `“${item.title}” foi para a Minha Lista` : `“${item.title}” saiu da Minha Lista`);
    });
    btn._paint = paint;
    paint();
    return btn;
  }
  // mantém todos os botões da tela em sincronia quando a lista muda
  global.addEventListener('bri:storage', (e) => {
    if (e.detail && e.detail.what === 'favorites') BRI.utils.$$('.fav-btn').forEach((b) => b._paint && b._paint());
  });

  /* ---------- cards ---------- */
  function card(item) {
    const href = detailHref(item);
    const label = `${item.title}${item.year ? ` (${item.year})` : ''}, ${typeLabel(item.type)}. Ver detalhes`;
    return h('article', { class: 'card', role: 'listitem' },
      h('div', { class: 'card-poster' },
        h('a', { class: 'card-link', href, 'aria-label': label }, posterImage(item.poster, item.title, { decorative: true })),
        item.rating ? h('span', { class: 'badge-rating', title: 'Nota média no TMDB' }, icon('star', { fill: true }), item.rating.toFixed(1)) : null,
        favButton(favItem(item)),
        h('div', { class: 'card-hover' }, h('a', { class: 'btn btn-sm btn-light', href, tabindex: '-1', 'aria-hidden': 'true' }, 'Detalhes'))
      ),
      h('div', { class: 'card-meta' },
        h('a', { class: 'card-title', href, tabindex: '-1', 'aria-hidden': 'true' }, item.title),
        h('span', { class: 'card-sub' }, [item.year, typeLabel(item.type)].filter(Boolean).join(' · '))
      )
    );
  }

  function personCard(p) {
    const src = BRI.api.img(p.photo, 'w185');
    const photo = src
      ? h('img', { class: 'person-img', src, alt: '', loading: 'lazy', decoding: 'async', onError: (e) => e.target.replaceWith(h('div', { class: 'person-fallback' }, icon('user'))) })
      : h('div', { class: 'person-fallback' }, icon('user'));
    return h('a', { class: 'person-card', href: `#/pessoa/${p.id}`, role: 'listitem' },
      h('div', { class: 'person-photo' }, photo),
      h('span', { class: 'person-name' }, p.name),
      p.character ? h('span', { class: 'person-role' }, p.character) : (p.dept ? h('span', { class: 'person-role' }, p.dept) : null)
    );
  }

  function skeletonCards(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push(h('div', { class: 'card card-skeleton', 'aria-hidden': 'true' },
        h('div', { class: 'card-poster skeleton' }), h('div', { class: 'skeleton skeleton-line' })));
    }
    return out;
  }

  /* ---------- carrossel ---------- */
  function rowShell(title, seeAll, className) {
    const track = h('div', { class: 'track', role: 'list', tabindex: '0', 'aria-label': title });
    const prev = h('button', { class: 'arrow arrow-prev', type: 'button', 'aria-label': 'Anterior', tabindex: '-1' }, icon('chevron-left'));
    const next = h('button', { class: 'arrow arrow-next', type: 'button', 'aria-label': 'Próximo', tabindex: '-1' }, icon('chevron-right'));
    const head = h('div', { class: 'row-head' },
      h('h2', { class: 'row-title' }, title),
      seeAll ? h('a', { class: 'row-all', href: seeAll }, 'Ver tudo', icon('chevron-right')) : null
    );
    const el = h('section', { class: 'row' + (className ? ' ' + className : ''), 'aria-label': title },
      head, h('div', { class: 'row-body' }, prev, track, next));

    const page = (dir) => track.scrollBy({ left: dir * Math.max(200, track.clientWidth * 0.85), behavior: reducedMotion ? 'auto' : 'smooth' });
    prev.addEventListener('click', () => page(-1));
    next.addEventListener('click', () => page(1));
    function refresh() {
      const max = track.scrollWidth - track.clientWidth - 2;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= max;
      el.classList.toggle('no-scroll', max <= 0);
    }
    track.addEventListener('scroll', throttle(refresh, 90), { passive: true });
    track.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { page(1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { page(-1); e.preventDefault(); }
    });
    if (global.ResizeObserver) new ResizeObserver(refresh).observe(track);
    return { el, track, refresh };
  }

  function fill(track, nodes, refresh) {
    while (track.firstChild) track.removeChild(track.firstChild);
    nodes.forEach((n) => track.appendChild(n));
    track.scrollLeft = 0;
    requestAnimationFrame(refresh);
  }

  /** Carrossel com itens já prontos (nós DOM ou itens normalizados). */
  function carousel(o) {
    const shell = rowShell(o.title, o.seeAll, o.className);
    const nodes = (o.nodes || (o.items || []).map(card));
    fill(shell.track, nodes, shell.refresh);
    return shell.el;
  }

  /** Carrossel que só busca os dados quando chega perto da tela (carregamento progressivo). */
  function lazyRow(o, ctx) {
    const shell = rowShell(o.title, o.seeAll, o.className);
    let started = false;
    fill(shell.track, skeletonCards(8), shell.refresh);

    async function run() {
      fill(shell.track, skeletonCards(8), shell.refresh);
      try {
        const res = await o.load(ctx.signal);
        if (!ctx.alive) return;
        const items = res.items || [];
        if (!items.length) {
          if (o.hideIfEmpty !== false) shell.el.remove();
          else fill(shell.track, [h('p', { class: 'row-empty' }, o.emptyText || 'Nada por aqui ainda.')], shell.refresh);
          return;
        }
        fill(shell.track, o.render ? o.render(items) : items.map(card), shell.refresh);
      } catch (err) {
        if (!ctx.alive || BRI.utils.isAbort(err)) return;
        const code = err && err.code;
        // sem chave: a própria página já mostra o aviso de configuração
        const box = errorBox(BRI.api.friendly(err), code === 'NO_KEY' || code === 'AUTH' ? null : () => { started = true; run(); });
        fill(shell.track, [box], shell.refresh);
      }
    }
    function start() { if (started) return; started = true; run(); }

    if ('IntersectionObserver' in global) {
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { io.disconnect(); start(); }
      }, { rootMargin: '700px 0px' });
      io.observe(shell.el);
      ctx.onCleanup(() => io.disconnect());
    } else start();
    return shell.el;
  }

  /* ---------- grade com paginação ---------- */
  function pagedGrid(o) {
    const grid = h('div', { class: 'grid' + (o.className ? ' ' + o.className : ''), role: 'list' });
    const foot = h('div', { class: 'grid-foot' });
    const wrap = h('div', { class: 'grid-wrap' }, grid, foot);
    const seen = new Set();
    let page = 0, totalPages = 1, loading = false;

    function setFoot(node) { while (foot.firstChild) foot.removeChild(foot.firstChild); if (node) foot.appendChild(node); }

    async function loadNext() {
      if (loading || page >= totalPages) return;
      loading = true;
      const first = page === 0;
      if (first) skeletonCards(12).forEach((s) => grid.appendChild(s));
      else setFoot(spinner());
      try {
        const res = await o.fetchPage(page + 1, o.ctx.signal);
        if (!o.ctx.alive) return;
        if (first) while (grid.firstChild) grid.removeChild(grid.firstChild);
        page = res.page || page + 1;
        totalPages = res.totalPages || 1;
        let added = 0;
        for (const it of res.items) {
          const k = `${it.type}:${it.id}`;
          if (seen.has(k)) continue;
          seen.add(k); added++;
          grid.appendChild(o.cardFn ? o.cardFn(it) : card(it));
        }
        if (first && !added) { setFoot(emptyState({ icon: 'search', title: o.emptyTitle || 'Nada encontrado', text: o.emptyText || '' })); return; }
        if (o.onLoaded) o.onLoaded(res, seen.size);
        setFoot(page < totalPages ? h('button', { class: 'btn btn-ghost', type: 'button', onClick: loadNext }, 'Carregar mais') : null);
      } catch (err) {
        if (!o.ctx.alive || BRI.utils.isAbort(err)) return;
        if (first) while (grid.firstChild) grid.removeChild(grid.firstChild);
        setFoot(errorBox(BRI.api.friendly(err), () => { setFoot(null); loadNext(); }));
      } finally { loading = false; }
    }
    wrap.reset = () => { while (grid.firstChild) grid.removeChild(grid.firstChild); setFoot(null); seen.clear(); page = 0; totalPages = 1; loading = false; };
    wrap.loadNext = loadNext;
    return wrap;
  }

  /* ---------- chips ---------- */
  function chips(options, value, onChange, label) {
    const root = h('div', { class: 'chips', role: 'group', 'aria-label': label || 'Filtro' });
    function paint(v) {
      Array.from(root.children).forEach((b) => {
        const on = b.dataset.value === v;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    options.forEach((o) => {
      root.appendChild(h('button', {
        class: 'chip', type: 'button', dataset: { value: o.value },
        onClick: () => { paint(o.value); onChange(o.value); }
      }, o.label));
    });
    paint(value);
    root.paint = paint;
    return root;
  }

  function pageHead(title, sub, right) {
    return h('div', { class: 'page-head' },
      h('div', null, h('h1', { class: 'page-title' }, title), sub ? h('p', { class: 'page-sub' }, sub) : null),
      right || null);
  }

  /* ---------- hero ---------- */
  function hero(items, ctx) {
    const slides = items.filter((i) => i.backdrop).slice(0, 6);
    if (!slides.length) return null;
    let idx = 0, timer = null;

    const els = slides.map((it, i) => {
      const bg = h('img', {
        class: 'hero-bg', alt: '', decoding: 'async',
        srcset: BRI.api.imgSet(it.backdrop, [780, 1280]), sizes: '100vw',
        fetchpriority: i === 0 ? 'high' : 'low', loading: i === 0 ? 'eager' : 'lazy'
      });
      bg.src = BRI.api.img(it.backdrop, 'w1280');
      bg.addEventListener('load', () => bg.classList.add('loaded'));
      bg.addEventListener('error', () => bg.remove());
      const meta = [it.year, typeLabel(it.type)].filter(Boolean);
      return h('div', { class: 'hero-slide' + (i === 0 ? ' active' : ''), 'aria-hidden': i === 0 ? 'false' : 'true' },
        bg, h('div', { class: 'hero-shade' }),
        h('div', { class: 'hero-content' },
          h('span', { class: 'hero-kicker' }, 'Em destaque'),
          h('h2', { class: 'hero-title' }, it.title),
          h('div', { class: 'hero-meta' },
            it.rating ? h('span', { class: 'hero-rating' }, icon('star', { fill: true }), it.rating.toFixed(1)) : null,
            meta.join(' · ')),
          it.overview ? h('p', { class: 'hero-overview' }, it.overview) : null,
          h('div', { class: 'hero-actions' },
            h('a', { class: 'btn btn-primary', href: detailHref(it), tabindex: i === 0 ? null : '-1' }, icon('info'), 'Ver detalhes'),
            favButton(favItem(it), { label: true }))
        ));
    });

    const dots = slides.map((it, i) => h('button', {
      class: 'hero-dot' + (i === 0 ? ' active' : ''), type: 'button', 'aria-label': `Destaque ${i + 1}: ${it.title}`,
      onClick: () => { show(i); start(); }
    }));

    const root = h('section', { class: 'hero', 'aria-roledescription': 'carrossel', 'aria-label': 'Destaques' },
      h('div', { class: 'hero-stage' }, els),
      slides.length > 1 ? h('div', { class: 'hero-dots' }, dots) : null);

    function show(i) {
      idx = (i + slides.length) % slides.length;
      els.forEach((el, n) => {
        const on = n === idx;
        el.classList.toggle('active', on);
        el.setAttribute('aria-hidden', on ? 'false' : 'true');
        BRI.utils.$$('a,button', el).forEach((x) => { if (on) x.removeAttribute('tabindex'); else x.setAttribute('tabindex', '-1'); });
      });
      dots.forEach((d, n) => d.classList.toggle('active', n === idx));
    }
    function stop() { clearInterval(timer); timer = null; }
    function start() {
      stop();
      if (slides.length > 1 && !reducedMotion) timer = setInterval(() => show(idx + 1), BRI.config.HERO_ROTATE_MS);
    }
    const onVis = () => (document.hidden ? stop() : start());
    root.addEventListener('mouseenter', stop);
    root.addEventListener('mouseleave', start);
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', start);
    let x0 = null;
    root.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) { show(idx + (dx < 0 ? 1 : -1)); start(); }
    }, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    ctx.onCleanup(() => { stop(); document.removeEventListener('visibilitychange', onVis); });
    show(0);
    start();
    return root;
  }

  /* ---------- aviso de configuração da chave TMDB ---------- */
  function setupCard() {
    const input = h('input', {
      type: 'text', class: 'input', id: 'setup-key', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: 'Cole a chave (v3) ou o token de leitura (v4)', 'aria-label': 'Chave da API do TMDB'
    });
    const msg = h('p', { class: 'form-msg', role: 'status' });
    const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvar e começar');
    const form = h('form', { class: 'setup-form', onSubmit: async (e) => {
      e.preventDefault();
      const key = input.value.trim();
      if (!key) { msg.textContent = 'Cole a chave para continuar.'; msg.className = 'form-msg err'; return; }
      btn.disabled = true; msg.className = 'form-msg'; msg.textContent = 'Testando a chave…';
      const previous = BRI.storage.getSettings().apiKey;
      BRI.storage.saveSettings({ apiKey: key });
      BRI.api.clearCache();
      try {
        await BRI.api.testKey();
        BRI.utils.toast('Chave aceita. Bom proveito!', { type: 'ok' });
        BRI.nav.reload();
      } catch (err) {
        BRI.storage.saveSettings({ apiKey: previous });
        msg.className = 'form-msg err';
        msg.textContent = BRI.api.friendly(err);
        btn.disabled = false;
      }
    } }, input, btn);

    return h('section', { class: 'setup' },
      h('div', { class: 'setup-card' },
        h('div', { class: 'state-icon' }, icon('film')),
        h('h2', { class: 'setup-title' }, 'Falta só a chave do TMDB'),
        h('p', { class: 'setup-text' }, 'O catálogo (capas, sinopses, elenco) vem da API gratuita do TMDB. Leva 2 minutos:'),
        h('ol', { class: 'setup-steps' },
          h('li', null, 'Crie uma conta grátis em ', h('a', { href: 'https://www.themoviedb.org/signup', target: '_blank', rel: 'noopener noreferrer' }, 'themoviedb.org'), '.'),
          h('li', null, 'Abra ', h('a', { href: 'https://www.themoviedb.org/settings/api', target: '_blank', rel: 'noopener noreferrer' }, 'Configurações > API'), ' e peça uma chave (uso pessoal).'),
          h('li', null, 'Copie a “Chave da API” (ou o “Token de acesso de leitura”) e cole abaixo.')
        ),
        form, msg,
        h('p', { class: 'setup-note' }, 'A chave fica salva só neste navegador. Para valer para todos que abrirem o site, coloque-a em js/config.js (veja o README).')
      ));
  }

  BRI.ui = {
    typeLabel, detailHref, favItem, spinner, errorBox, emptyState, posterImage,
    favButton, card, personCard, skeletonCards, carousel, lazyRow, pagedGrid, chips, pageHead, hero, setupCard
  };
})(window);
