/* channels.js — seção CANAIS: cards, filtros por categoria, busca local, favoritos e atalho para o player. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, clear, debounce } = BRI.utils;
  const ui = BRI.ui;

  function initials(name) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'TV';
  }

  function logoNode(ch) {
    const fallback = () => h('span', { class: 'ch-initials', 'aria-hidden': 'true' }, initials(ch.name));
    if (!ch.logo) return fallback();
    const im = h('img', { class: 'ch-logo-img', alt: '', loading: 'lazy', decoding: 'async' });
    im.addEventListener('error', () => im.replaceWith(fallback()));
    im.src = ch.logo;
    return im;
  }

  function card(ch) {
    const playable = BRI.sources.isPlayable(ch);
    const st = BRI.sources.channelStatus(ch);
    const href = `#/assistir/canal/${ch.id}`;
    const inner = [
      h('div', { class: 'ch-logo' }, logoNode(ch)),
      h('div', { class: 'ch-info' },
        h('h3', { class: 'ch-name' }, ch.name),
        h('span', { class: 'ch-cat' }, ch.category)),
      h('span', { class: 'status status-' + st.key }, h('i', { class: 'dot' }), st.label)
    ];
    const main = playable
      ? h('a', { class: 'ch-main', href, 'aria-label': `Assistir ${ch.name}` }, inner)
      : h('div', { class: 'ch-main', 'aria-disabled': 'true' }, inner);
    return h('article', { class: 'ch-card' + (playable ? '' : ' is-off'), role: 'listitem' },
      main,
      h('div', { class: 'ch-foot' },
        playable
          ? h('a', { class: 'btn btn-sm btn-primary', href }, icon('play'), 'Assistir')
          : h('span', { class: 'ch-hint' }, ch.enabled ? 'Sem fonte válida' : 'Desativado'),
        ui.favButton({ type: 'channel', id: ch.id, title: ch.name, poster: ch.logo || '' })
      ));
  }

  function loadNotice() {
    if (BRI.sources.status.channels !== 'error') return null;
    return h('div', { class: 'notice notice-warn' }, icon('info'),
      h('div', null,
        h('strong', null, 'Não foi possível ler data/channels.json'),
        h('p', null, 'Se você abriu o arquivo index.html direto do computador, o navegador bloqueia a leitura. Use um servidor local ou publique no GitHub Pages (veja o README). Canais cadastrados em Configurações continuam funcionando.')));
  }

  function emptyChannels() {
    return ui.emptyState({
      icon: 'tv', title: 'Nenhum canal cadastrado ainda',
      text: 'O app não traz canais prontos: você cadastra apenas fontes que tem autorização para transmitir. Pode ser pelo arquivo data/channels.json ou direto aqui no app.',
      actions: [
        h('a', { class: 'btn btn-primary', href: '#/config?add=channel' }, icon('plus'), 'Cadastrar canal autorizado'),
        h('a', { class: 'btn btn-ghost', href: '#/config' }, 'Abrir configurações')
      ]
    });
  }

  /** Faixa de canais para a página inicial. */
  function row() {
    const list = BRI.sources.playableChannels();
    if (!list.length) {
      return h('section', { class: 'row row-channels-empty' },
        h('div', { class: 'cta-strip' },
          h('div', { class: 'cta-icon' }, icon('tv')),
          h('div', { class: 'cta-text' },
            h('h2', { class: 'row-title' }, 'Canais ao vivo'),
            h('p', null, 'Nenhum canal configurado ainda. Cadastre fontes que você tem autorização para transmitir.')),
          h('a', { class: 'btn btn-ghost btn-sm', href: '#/canais' }, 'Ver canais')));
    }
    return ui.carousel({ title: 'Canais disponíveis', nodes: list.slice(0, 20).map(card), seeAll: '#/canais', className: 'row-channels' });
  }

  function channelsPage(ctx, params, query) {
    const all = BRI.sources.channels();
    const notice = loadNotice();
    if (!all.length) {
      ctx.mount(h('div', { class: 'page' }, ui.pageHead('Canais', 'TV ao vivo com fontes autorizadas'), notice, emptyChannels()));
      return;
    }

    const cats = BRI.sources.CATEGORIES.filter((c) => all.some((ch) => ch.category === c));
    const options = [{ value: 'all', label: 'Todos' }, { value: 'fav', label: 'Favoritos' }].concat(cats.map((c) => ({ value: c, label: c })));
    let cat = options.some((o) => o.value === query.c) ? query.c : 'all';
    let text = '';

    const grid = h('div', { class: 'grid grid-channels', role: 'list' });
    const count = h('p', { class: 'result-count', 'aria-live': 'polite' });
    const search = h('input', { type: 'search', class: 'input', placeholder: 'Buscar canal', 'aria-label': 'Buscar canal', autocomplete: 'off' });

    function paint() {
      const favs = new Set(BRI.storage.getFavorites().filter((f) => f.type === 'channel').map((f) => String(f.id)));
      const t = text.trim().toLowerCase();
      const shown = all.filter((ch) =>
        (cat === 'all' || (cat === 'fav' ? favs.has(ch.id) : ch.category === cat)) &&
        (!t || ch.name.toLowerCase().includes(t)));
      clear(grid);
      if (!shown.length) {
        grid.appendChild(ui.emptyState({
          icon: 'tv',
          title: cat === 'fav' && !t ? 'Nenhum canal favorito' : 'Nenhum canal encontrado',
          text: cat === 'fav' && !t ? 'Toque no + de um canal para favoritar.' : 'Tente outro nome ou categoria.'
        }));
      } else shown.forEach((ch) => grid.appendChild(card(ch)));
      count.textContent = `${shown.length} ${shown.length === 1 ? 'canal' : 'canais'}`;
    }

    const filters = ui.chips(options, cat, (v) => { cat = v; BRI.nav.replace('#/canais' + (v === 'all' ? '' : '?c=' + encodeURIComponent(v))); paint(); }, 'Filtrar por categoria');
    const onType = debounce(() => { text = search.value; paint(); }, 150);
    search.addEventListener('input', onType);

    const on = (e) => { if (e.detail && e.detail.what === 'favorites' && cat === 'fav') paint(); };
    global.addEventListener('bri:storage', on);
    ctx.onCleanup(() => { onType.cancel(); global.removeEventListener('bri:storage', on); });

    paint();
    ctx.mount(h('div', { class: 'page' },
      ui.pageHead('Canais', 'TV ao vivo com fontes autorizadas', h('div', { class: 'page-tools' }, search)),
      notice, filters, count, grid));
  }

  BRI.channels = { card, row };
  BRI.nav.route('/canais', { name: 'channels', nav: 'channels', title: 'Canais' }, channelsPage);
})(window);
