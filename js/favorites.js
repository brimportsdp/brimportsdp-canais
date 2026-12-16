/* favorites.js — "Minha Lista" (filmes, séries e canais) e a seção "Continue assistindo". */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, clear, formatTime } = BRI.utils;
  const ui = BRI.ui;
  const S = () => BRI.storage;

  /* ---------- Continue assistindo ---------- */
  function progressTargets(e) {
    if (e.type === 'episode') {
      return {
        play: `#/assistir/serie/${e.seriesId}/${e.season}/${e.episode}`,
        details: `#/serie/${e.seriesId}`,
        playable: BRI.sources.hasEpisode(e.seriesId, e.season, e.episode)
      };
    }
    return { play: `#/assistir/filme/${e.movieId}`, details: `#/filme/${e.movieId}`, playable: BRI.sources.hasMovie(e.movieId) };
  }

  function progressCard(e) {
    const t = progressTargets(e);
    const href = t.playable ? t.play : t.details;
    const pct = e.completed ? 100 : (e.duration > 0 ? Math.min(100, Math.max(2, (e.time / e.duration) * 100)) : 0);
    const left = e.duration > 0 && !e.completed ? Math.max(1, Math.round((e.duration - e.time) / 60)) : 0;
    const sub = e.completed ? 'Concluído' : (left ? `faltam ${left} min` : `em ${formatTime(e.time)}`);
    const label = t.playable ? `Continuar ${e.title}${e.subtitle ? ', ' + e.subtitle : ''}` : `${e.title}: ver detalhes`;
    return h('article', { class: 'card card-progress', role: 'listitem' },
      h('div', { class: 'card-poster' },
        h('a', { class: 'card-link', href, 'aria-label': label }, ui.posterImage(e.poster, e.title, { decorative: true })),
        t.playable ? h('span', { class: 'card-play', 'aria-hidden': 'true' }, icon('play')) : null,
        h('button', {
          class: 'card-remove', type: 'button', title: 'Remover de Continue assistindo',
          'aria-label': `Remover ${e.title} de Continue assistindo`,
          onClick: (ev) => { ev.preventDefault(); ev.stopPropagation(); S().dismissProgress(e.key); }
        }, icon('x')),
        h('div', { class: 'progress-bar', 'aria-hidden': 'true' }, h('span', { style: { width: pct + '%' } }))
      ),
      h('div', { class: 'card-meta' },
        h('span', { class: 'card-title', 'aria-hidden': 'true' }, e.title),
        h('span', { class: 'card-sub' }, [e.subtitle, sub].filter(Boolean).join(' · '))
      )
    );
  }

  /** Seção que se atualiza sozinha quando o progresso muda. Vazia = não aparece. */
  function continueRow(ctx) {
    const holder = h('div', { class: 'row-holder' });
    function paint() {
      clear(holder);
      const list = S().getContinueWatching();
      if (!list.length) return;
      holder.appendChild(ui.carousel({ title: 'Continue assistindo', nodes: list.map(progressCard), className: 'row-continue' }));
    }
    const on = (e) => { if (e.detail && (e.detail.what === 'progress' || e.detail.what === 'settings')) paint(); };
    global.addEventListener('bri:storage', on);
    ctx.onCleanup(() => global.removeEventListener('bri:storage', on));
    paint();
    return holder;
  }

  /* ---------- Minha Lista ---------- */
  function favToCard(f) {
    if (f.type === 'channel') {
      const ch = BRI.sources.getChannel(String(f.id)) || {
        id: String(f.id), name: f.title, category: 'Outros', logo: f.poster, enabled: false, source: null, origin: 'removed'
      };
      return BRI.channels.card(ch);
    }
    return ui.card({ type: f.type, id: f.id, title: f.title, poster: f.poster, year: f.year, rating: 0 });
  }

  function myListRow(ctx) {
    const holder = h('div', { class: 'row-holder' });
    function paint() {
      clear(holder);
      const favs = S().getFavorites();
      if (!favs.length) return;
      holder.appendChild(ui.carousel({ title: 'Minha lista', nodes: favs.slice(0, 24).map(favToCard), seeAll: '#/lista' }));
    }
    const on = (e) => { if (e.detail && e.detail.what === 'favorites') paint(); };
    global.addEventListener('bri:storage', on);
    ctx.onCleanup(() => global.removeEventListener('bri:storage', on));
    paint();
    return holder;
  }

  function listPage(ctx, params, query) {
    const FILTERS = [['all', 'Tudo'], ['movie', 'Filmes'], ['tv', 'Séries'], ['channel', 'Canais']];
    let filter = FILTERS.some((f) => f[0] === query.t) ? query.t : 'all';
    const holder = h('div', { class: 'list-holder' });
    const chipsSlot = h('div', { class: 'chips-slot' });

    function paint() {
      const favs = S().getFavorites();
      const counts = { all: favs.length, movie: 0, tv: 0, channel: 0 };
      favs.forEach((f) => { counts[f.type]++; });

      clear(chipsSlot);
      if (favs.length) {
        chipsSlot.appendChild(ui.chips(
          FILTERS.map(([v, l]) => ({ value: v, label: `${l} (${counts[v]})` })),
          filter,
          (v) => { filter = v; BRI.nav.replace('#/lista' + (v === 'all' ? '' : '?t=' + v)); paint(); },
          'Filtrar por tipo'
        ));
      }

      clear(holder);
      if (!favs.length) {
        holder.appendChild(ui.emptyState({
          icon: 'bookmark', title: 'Sua lista está vazia',
          text: 'Toque no + de qualquer filme, série ou canal para guardar aqui.',
          actions: [h('a', { class: 'btn btn-primary', href: '#/filmes' }, 'Explorar filmes'), h('a', { class: 'btn btn-ghost', href: '#/series' }, 'Ver séries')]
        }));
        return;
      }
      const shown = favs.filter((f) => filter === 'all' || f.type === filter);
      if (!shown.length) {
        holder.appendChild(ui.emptyState({ icon: 'bookmark', title: 'Nada nesta categoria ainda', text: 'Escolha outra aba acima.' }));
        return;
      }
      holder.appendChild(h('div', { class: 'grid', role: 'list' }, shown.map(favToCard)));
    }

    const on = (e) => { if (e.detail && e.detail.what === 'favorites') paint(); };
    global.addEventListener('bri:storage', on);
    ctx.onCleanup(() => global.removeEventListener('bri:storage', on));

    paint();
    ctx.mount(h('div', { class: 'page' },
      ui.pageHead('Minha Lista', 'Seus filmes, séries e canais favoritos, salvos neste aparelho.'),
      chipsSlot, holder));
  }

  BRI.favorites = { progressCard, continueRow, myListRow, favToCard };
  BRI.nav.route('/lista', { name: 'list', nav: 'list', title: 'Minha Lista' }, listPage);
})(window);
