/* series.js — página de séries e a navegação Série > Temporada > Episódio > Player. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, clear, formatRuntime, formatDate, formatTime } = BRI.utils;
  const ui = BRI.ui;
  const api = () => BRI.api;
  const S = () => BRI.storage;

  /* ---------- lista de séries ---------- */
  function seriesPage(ctx) {
    if (BRI.catalog.needsKey(ctx)) return;
    const root = h('div', { class: 'page page-home' });
    ctx.mount(root);
    root.appendChild(BRI.catalog.heroSlot(ctx, (signal) => api().trending('tv', 'week', 1, signal)));
    root.appendChild(h('h1', { class: 'sr-only' }, 'Séries'));
    root.appendChild(BRI.catalog.listRow(ctx, 'Populares', 'tv', 'popular'));
    root.appendChild(BRI.catalog.listRow(ctx, 'No ar', 'tv', 'on_the_air'));
    root.appendChild(BRI.catalog.listRow(ctx, 'No ar hoje', 'tv', 'airing_today'));
    root.appendChild(BRI.catalog.listRow(ctx, 'Mais bem avaliadas', 'tv', 'top_rated'));
    [10759, 35, 18, 80, 10765, 16, 99, 9648].forEach((g) => root.appendChild(BRI.catalog.genreRow('tv', g, ctx)));
  }

  /* ---------- próximo episódio (só se houver fonte autorizada) ---------- */
  async function nextEpisode(tvId, season, episode, signal) {
    const d = await api().details('tv', tvId, signal);
    const seasons = (d.seasons || []).map((s) => s.season_number).filter((n) => n > 0).sort((a, b) => a - b);
    const sd = await api().season(tvId, season, signal);
    const nums = (sd.episodes || []).map((e) => e.episode_number).sort((a, b) => a - b);
    let candidate = null;
    const inSeason = nums.find((n) => n > episode);
    if (inSeason !== undefined) candidate = { season, episode: inSeason };
    else {
      const nextSeason = seasons.find((n) => n > season);
      if (nextSeason !== undefined) {
        const sd2 = await api().season(tvId, nextSeason, signal);
        const first = (sd2.episodes || [])[0];
        if (first) candidate = { season: nextSeason, episode: first.episode_number };
      }
    }
    if (!candidate || !BRI.sources.hasEpisode(tvId, candidate.season, candidate.episode)) return null;
    return candidate;
  }

  /* ---------- detalhes da série ---------- */
  async function seriesDetail(ctx, params, query) {
    if (BRI.catalog.needsKey(ctx)) return;
    const id = parseInt(params.id, 10);
    if (!id) throw new (api().ApiError)('NOT_FOUND');
    ctx.mount(ui.spinner('Carregando série'));
    const d = await api().details('tv', id, ctx.signal);
    if (!ctx.alive) return;
    ctx.title(d.name);

    const shell = BRI.catalog.detailShell(d, 'tv');
    const seriesTitle = shell.title;

    // temporadas: regulares em ordem, especiais (0) por último
    const seasons = (d.seasons || []).filter((s) => typeof s.season_number === 'number')
      .sort((a, b) => (a.season_number === 0) - (b.season_number === 0) || a.season_number - b.season_number);

    /* botão principal: continuar / assistir */
    const mainBtnSlot = h('span', { class: 'main-btn-slot' });
    function paintMainButton() {
      clear(mainBtnSlot);
      const eps = BRI.sources.seriesEpisodes(id);
      if (!eps.length) {
        mainBtnSlot.appendChild(h('button', { class: 'btn btn-primary btn-lg', type: 'button', disabled: true, 'aria-describedby': 'nosrc' }, icon('play'), 'Assistir'));
        return;
      }
      const map = S().getProgress();
      const keyOf = (e) => S().keyEpisode(id, e.season, e.episode);
      const inProgress = eps.map((e) => ({ e, p: map[keyOf(e)] }))
        .filter((x) => x.p && !x.p.completed && x.p.time > BRI.config.MIN_RESUME_SECONDS)
        .sort((a, b) => b.p.updatedAt - a.p.updatedAt)[0];
      let target, label;
      if (inProgress) { target = inProgress.e; label = `Continuar T${target.season}:E${target.episode} (${formatTime(inProgress.p.time)})`; }
      else {
        const next = eps.find((e) => !(map[keyOf(e)] && map[keyOf(e)].completed));
        const anyDone = eps.some((e) => map[keyOf(e)] && map[keyOf(e)].completed);
        if (next) { target = next; label = `${anyDone ? 'Próximo' : 'Assistir'} T${next.season}:E${next.episode}`; }
        else { target = eps[0]; label = 'Assistir novamente'; }
      }
      mainBtnSlot.appendChild(h('a', { class: 'btn btn-primary btn-lg', href: `#/assistir/serie/${id}/${target.season}/${target.episode}` }, icon('play'), label));
    }
    paintMainButton();
    shell.actions.appendChild(mainBtnSlot);
    shell.actions.appendChild(ui.favButton(shell.item, { label: true }));
    const tb = BRI.catalog.trailerButton(d, seriesTitle);
    if (tb) shell.actions.appendChild(tb);

    if (!BRI.sources.hasSeries(id)) {
      const n = BRI.catalog.noSourceNotice('Esta série está no catálogo, mas ainda não há episódios com fonte de reprodução autorizada cadastrada.', `#/config?add=tv:${id}`);
      n.id = 'nosrc';
      shell.extra.appendChild(n);
    }

    const counts = [];
    if (d.number_of_seasons) counts.push(`${d.number_of_seasons} ${d.number_of_seasons === 1 ? 'temporada' : 'temporadas'}`);
    if (d.number_of_episodes) counts.push(`${d.number_of_episodes} episódios`);
    const countEl = counts.length ? h('p', { class: 'detail-counts' }, counts.join(' · ')) : null;

    /* seletor de temporada + episódios */
    const epHolder = h('div', { class: 'episodes' });
    const seasonLabel = (s) => (s.season_number === 0 ? 'Especiais' : (s.name && !/^Season \d+$/i.test(s.name) && !/^Temporada \d+$/i.test(s.name) ? `T${s.season_number} · ${s.name}` : `Temporada ${s.season_number}`));
    const sel = h('select', { class: 'select', id: 'season-select', 'aria-label': 'Escolher temporada' },
      seasons.map((s) => h('option', { value: String(s.season_number) }, `${seasonLabel(s)}${s.episode_count ? ` (${s.episode_count} ep.)` : ''}`)));

    let current = null;      // temporada aberta
    let currentData = null;  // dados da temporada aberta
    let reqId = 0;

    function defaultSeason() {
      const wanted = parseInt(query.s, 10);
      if (seasons.some((s) => s.season_number === wanted)) return wanted;
      const last = Object.values(S().getProgress())
        .filter((e) => e.type === 'episode' && e.seriesId === id)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (last && seasons.some((s) => s.season_number === last.season)) return last.season;
      const first = seasons.find((s) => s.season_number > 0) || seasons[0];
      return first ? first.season_number : null;
    }

    function toggleWatched(ep, n) {
      const key = S().keyEpisode(id, n, ep.episode_number);
      if (S().isWatched(key)) { S().removeProgress(key); return; }
      const dur = (ep.runtime || (d.episode_run_time || [])[0] || 40) * 60;
      S().saveProgress({
        key, type: 'episode', seriesId: id, season: n, episode: ep.episode_number, episodeId: ep.id || 0,
        title: seriesTitle, subtitle: `T${n}:E${ep.episode_number} · ${ep.name || 'Episódio ' + ep.episode_number}`,
        poster: d.poster_path || '', time: dur, duration: dur, completed: true
      });
    }

    function episodeRow(ep, n) {
      const num = ep.episode_number;
      const key = S().keyEpisode(id, n, num);
      const prog = S().getProgress(key);
      const src = BRI.sources.getEpisode(id, n, num);
      const watched = !!(prog && prog.completed);
      const pct = prog && !prog.completed && prog.duration > 0 ? Math.min(100, (prog.time / prog.duration) * 100) : 0;
      const stillSrc = api().img(ep.still_path, 'w300');
      const thumbInner = stillSrc
        ? h('img', { class: 'ep-img', src: stillSrc, alt: '', loading: 'lazy', decoding: 'async', onError: (e) => e.target.remove() })
        : h('span', { class: 'ep-num-big', 'aria-hidden': 'true' }, String(num));
      const playHref = `#/assistir/serie/${id}/${n}/${num}`;
      const name = ep.name || `Episódio ${num}`;
      const meta = [ep.runtime ? formatRuntime(ep.runtime) : '', ep.air_date ? formatDate(ep.air_date) : ''].filter(Boolean).join(' · ');

      return h('article', { class: 'ep' + (watched ? ' is-watched' : ''), role: 'listitem' },
        h('div', { class: 'ep-thumb' },
          src ? h('a', { class: 'ep-thumb-link', href: playHref, 'aria-label': `Assistir episódio ${num}: ${name}` }, thumbInner, h('span', { class: 'card-play', 'aria-hidden': 'true' }, icon('play')))
            : thumbInner,
          pct ? h('div', { class: 'progress-bar', 'aria-hidden': 'true' }, h('span', { style: { width: pct + '%' } })) : null),
        h('div', { class: 'ep-body' },
          h('div', { class: 'ep-head' },
            h('h3', { class: 'ep-title' }, `${num}. ${name}`),
            meta ? h('span', { class: 'ep-meta' }, meta) : null),
          h('p', { class: 'ep-overview' }, ep.overview || 'Sem sinopse disponível.'),
          h('div', { class: 'ep-actions' },
            src ? h('a', { class: 'btn btn-sm btn-primary', href: playHref }, icon('play'), prog && !prog.completed && prog.time > BRI.config.MIN_RESUME_SECONDS ? 'Continuar' : 'Assistir')
              : h('span', { class: 'ep-nosrc' }, 'Sem fonte autorizada'),
            h('button', {
              class: 'btn btn-sm btn-ghost' + (watched ? ' is-on' : ''), type: 'button', 'aria-pressed': watched ? 'true' : 'false',
              onClick: () => toggleWatched(ep, n)
            }, icon('check'), watched ? 'Assistido' : 'Marcar como assistido'))));
    }

    function paintEpisodes() {
      if (!currentData) return;
      clear(epHolder);
      const eps = currentData.episodes || [];
      if (!eps.length) { epHolder.appendChild(ui.emptyState({ icon: 'layers', title: 'Sem episódios listados', text: 'O TMDB ainda não tem episódios para esta temporada.' })); return; }
      const list = h('div', { class: 'ep-list', role: 'list' });
      eps.forEach((ep) => list.appendChild(episodeRow(ep, current)));
      epHolder.appendChild(list);
    }

    async function loadSeason(n) {
      current = n;
      const my = ++reqId;
      sel.value = String(n);
      clear(epHolder);
      epHolder.appendChild(h('div', { class: 'ep-list' }, [1, 2, 3].map(() => h('div', { class: 'ep ep-skeleton' }, h('div', { class: 'ep-thumb skeleton' }), h('div', { class: 'ep-body' }, h('div', { class: 'skeleton skeleton-line' }), h('div', { class: 'skeleton skeleton-line short' }))))));
      BRI.nav.replace(`#/serie/${id}?s=${n}`);
      try {
        const sd = await api().season(id, n, ctx.signal);
        if (!ctx.alive || my !== reqId) return;
        currentData = sd;
        paintEpisodes();
      } catch (err) {
        if (!ctx.alive || BRI.utils.isAbort(err) || my !== reqId) return;
        clear(epHolder);
        epHolder.appendChild(ui.errorBox(api().friendly(err), () => loadSeason(n)));
      }
    }

    sel.addEventListener('change', () => loadSeason(parseInt(sel.value, 10)));

    // progresso mudou (marcar assistido, voltar do player): atualiza botão e episódios
    const on = (e) => { if (e.detail && e.detail.what === 'progress') { paintMainButton(); paintEpisodes(); } };
    global.addEventListener('bri:storage', on);
    ctx.onCleanup(() => global.removeEventListener('bri:storage', on));

    const seasonsSection = seasons.length
      ? h('section', { class: 'seasons' },
        h('div', { class: 'seasons-head' }, h('h2', { class: 'section-title' }, 'Episódios'), h('label', { class: 'sr-only', for: 'season-select' }, 'Temporada'), sel),
        epHolder)
      : null;

    if (countEl) shell.extra.insertAdjacentElement('beforebegin', countEl);
    ctx.mount(h('div', { class: 'page page-detail' }, shell.root, seasonsSection, BRI.catalog.castRow(d), BRI.catalog.similarRow(d, 'tv')));

    const first = defaultSeason();
    if (first !== null) loadSeason(first);
  }

  BRI.series = { nextEpisode };
  BRI.nav.route('/series', { name: 'series', nav: 'series', title: 'Séries' }, seriesPage);
  BRI.nav.route('/serie/:id', { name: 'serie', nav: 'series', title: 'Série' }, seriesDetail);
})(window);
