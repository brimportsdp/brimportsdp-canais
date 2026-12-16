/* search.js — pesquisa de filmes, séries e pessoas (TMDB), pelo campo do menu e pela página própria.
 * Usa debounce, cancela buscas antigas e só mostra o resultado da busca mais recente. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, clear, debounce, $ } = BRI.utils;
  const ui = BRI.ui;
  const cfg = BRI.config;

  let active = null; // controlador da página de busca aberta (ou null)

  function searchPage(ctx, params, query) {
    if (BRI.catalog.needsKey(ctx)) return;

    const input = h('input', {
      type: 'search', class: 'input input-lg', id: 'search-input', placeholder: 'Filmes, séries, pessoas…',
      autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', 'aria-label': 'Buscar filmes, séries e pessoas'
    });
    const clearBtn = h('button', { class: 'icon-btn search-clear', type: 'button', 'aria-label': 'Limpar pesquisa', hidden: true }, icon('x'));
    const form = h('form', { class: 'search-box', role: 'search' }, icon('search', { class: 'search-ico' }), input, clearBtn);
    const body = h('div', { class: 'search-body' });

    let typeFilter = 'all';
    let runId = 0;
    let controller = null;
    let lastQuery = null;

    const navInput = $('#nav-search-input');

    function setUrl(q) { BRI.nav.replace('#/buscar' + BRI.nav.buildQuery({ q })); }

    /* ---- estado inicial: buscas recentes + em alta ---- */
    function paintIdle() {
      clear(body);
      const recents = BRI.storage.getRecentSearches();
      if (recents.length) {
        const list = h('div', { class: 'recent-list' });
        recents.forEach((q) => list.appendChild(h('span', { class: 'recent-item' },
          h('button', { class: 'recent-q', type: 'button', onClick: () => setQuery(q, { focus: false, save: true }) }, icon('search'), q),
          h('button', { class: 'recent-x', type: 'button', 'aria-label': `Remover ${q} das buscas recentes`, onClick: () => { BRI.storage.removeRecentSearch(q); paintIdle(); } }, icon('x')))));
        body.appendChild(h('section', { class: 'recent' },
          h('div', { class: 'row-head' }, h('h2', { class: 'row-title' }, 'Buscas recentes'),
            h('button', { class: 'row-all btn-link', type: 'button', onClick: () => { BRI.storage.clearRecentSearches(); paintIdle(); } }, 'Limpar')),
          list));
      }
      body.appendChild(ui.lazyRow({ title: 'Em alta hoje', load: (signal) => BRI.api.trending('all', 'day', 1, signal) }, ctx));
    }

    /* ---- execução da busca ---- */
    function run(q, opts) {
      opts = opts || {};
      q = q.trim();
      if (q === lastQuery && !opts.force) return;
      lastQuery = q;
      if (controller) controller.abort();
      const myId = ++runId;
      setUrl(q);
      if (q.length < cfg.SEARCH_MIN_CHARS) {
        clear(body);
        if (q.length === 0) paintIdle();
        else body.appendChild(h('p', { class: 'search-hint' }, `Digite pelo menos ${cfg.SEARCH_MIN_CHARS} letras.`));
        return;
      }
      if (opts.save) BRI.storage.addRecentSearch(q);

      controller = new AbortController();
      const sub = {
        signal: controller.signal,
        get alive() { return ctx.alive && myId === runId; }
      };
      let people = [];
      const peopleHolder = h('div', { class: 'people-holder' });
      const status = h('p', { class: 'result-count', 'aria-live': 'polite' }, 'Buscando…');

      const grid = ui.pagedGrid({
        ctx: sub,
        emptyTitle: `Nada encontrado para “${q}”`,
        emptyText: 'Confira a ortografia ou tente outro título.',
        fetchPage: async (page, signal) => {
          const r = await BRI.api.search(q, page, signal);
          if (page === 1) people = r.people;
          const items = r.items.filter((it) => typeFilter === 'all' || it.type === typeFilter);
          return { items, page: r.page, totalPages: r.totalPages, total: r.total };
        },
        onLoaded: (res) => {
          status.textContent = `${res.total || 0} resultados para “${q}”`;
          clear(peopleHolder);
          if (people.length && (typeFilter === 'all')) {
            peopleHolder.appendChild(ui.carousel({ title: 'Pessoas', nodes: people.slice(0, 12).map(ui.personCard), className: 'row-cast' }));
          }
        }
      });
      // clique em um resultado conta como busca "confirmada" para o histórico
      grid.addEventListener('click', (e) => { if (e.target.closest('a')) BRI.storage.addRecentSearch(q); });

      const filters = ui.chips(
        [{ value: 'all', label: 'Tudo' }, { value: 'movie', label: 'Filmes' }, { value: 'tv', label: 'Séries' }],
        typeFilter,
        (v) => { typeFilter = v; run(q, { force: true }); },
        'Filtrar resultados'
      );

      clear(body);
      body.appendChild(filters);
      body.appendChild(status);
      body.appendChild(peopleHolder);
      body.appendChild(grid);
      grid.loadNext().then(() => { if (sub.alive && !grid.querySelector('.card') && !peopleHolder.firstChild) status.textContent = ''; });
    }

    const debounced = debounce((q) => run(q), cfg.SEARCH_DEBOUNCE_MS);

    function setQuery(q, o) {
      o = o || {};
      input.value = q;
      clearBtn.hidden = !q;
      if (navInput && !o.fromNav) navInput.value = q;
      debounced.cancel();
      if (o.fromNav) debounced(q); else run(q, { save: o.save });
      if (o.focus) input.focus();
    }

    input.addEventListener('input', () => {
      clearBtn.hidden = !input.value;
      if (navInput) navInput.value = input.value;
      debounced(input.value);
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); debounced.cancel(); run(input.value, { save: true, force: true }); input.blur(); });
    clearBtn.addEventListener('click', () => setQuery('', { focus: true }));

    active = { setQuery };
    ctx.onCleanup(() => {
      active = null;
      debounced.cancel();
      if (controller) controller.abort();
      if (navInput) navInput.value = '';
    });

    ctx.mount(h('div', { class: 'page page-search' }, h('h1', { class: 'sr-only' }, 'Buscar'), form, body));
    const q0 = (query.q || '').trim();
    input.value = q0;
    clearBtn.hidden = !q0;
    if (q0) run(q0, { force: true }); else { paintIdle(); lastQuery = ''; }
    if (!matchMedia('(pointer: coarse)').matches || !q0) setTimeout(() => { if (ctx.alive && !q0) input.focus({ preventScroll: true }); }, 60);
  }

  /** Liga o campo de busca do menu (desktop). */
  function bindNavbar() {
    const form = $('#nav-search');
    const input = $('#nav-search-input');
    if (!form || !input) return;
    const go = debounce((q) => submit(q), cfg.SEARCH_DEBOUNCE_MS);
    input.addEventListener('input', () => go(input.value));
    form.addEventListener('submit', (e) => { e.preventDefault(); go.cancel(); submit(input.value); });
    // no celular o ícone leva direto à página de busca
    form.querySelector('button').addEventListener('click', (e) => {
      if (!input.offsetParent || getComputedStyle(input).display === 'none') { e.preventDefault(); BRI.nav.go('#/buscar'); }
    });
  }

  function submit(q) {
    q = (q || '').trim();
    if (active) { active.setQuery(q, { fromNav: true }); return; }
    if (q.length >= cfg.SEARCH_MIN_CHARS) BRI.nav.go('#/buscar' + BRI.nav.buildQuery({ q }));
  }

  BRI.search = { bindNavbar };
  BRI.nav.route('/buscar', { name: 'search', nav: 'search', title: 'Buscar' }, searchPage);
})(window);
