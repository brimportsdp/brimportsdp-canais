/* catalog.js — página inicial, página de filmes, "explorar" (grade completa), detalhes de filme e de pessoa.
 * Também expõe peças compartilhadas com series.js (cabeçalho de detalhes, elenco, trailer). */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, clear, formatTime, formatRuntime, yearOf, formatDate, languageName, regionName } = BRI.utils;
  const ui = BRI.ui;
  const api = () => BRI.api;

  /* ---------- gêneros ---------- */
  const GENRE_FALLBACK = {
    movie: { 28: 'Ação', 12: 'Aventura', 16: 'Animação', 35: 'Comédia', 80: 'Crime', 99: 'Documentário', 18: 'Drama', 10751: 'Família', 14: 'Fantasia', 36: 'História', 27: 'Terror', 10402: 'Música', 9648: 'Mistério', 10749: 'Romance', 878: 'Ficção científica', 53: 'Suspense', 10752: 'Guerra', 37: 'Faroeste' },
    tv: { 10759: 'Ação e Aventura', 16: 'Animação', 35: 'Comédia', 80: 'Crime', 99: 'Documentário', 18: 'Drama', 10751: 'Família', 10762: 'Infantil', 9648: 'Mistério', 10765: 'Ficção e Fantasia', 10768: 'Guerra e Política', 37: 'Faroeste' }
  };

  /** Linha por gênero: título provisório local, trocado pelo nome oficial da API assim que chega. */
  function genreRow(type, gid, ctx, prefix) {
    const label = (name) => (prefix ? prefix + name.toLowerCase() : name);
    const fallback = GENRE_FALLBACK[type][gid] || 'Gênero';
    const el = ui.lazyRow({
      title: label(fallback),
      load: (signal) => api().discover(type, { genre: gid }, signal),
      seeAll: `#/explorar/${type}/genre-${gid}`
    }, ctx);
    api().genres(type).then((map) => {
      if (!ctx.alive || !map[gid]) return;
      const t = el.querySelector('.row-title');
      if (t) t.textContent = label(map[gid]);
    });
    return el;
  }

  const listRow = (ctx, title, type, category) => ui.lazyRow({
    title,
    load: (signal) => api().list(type, category, 1, signal),
    seeAll: `#/explorar/${type}/${category}`
  }, ctx);

  const trendingRow = (ctx, title, type) => ui.lazyRow({
    title,
    load: (signal) => api().trending(type, 'week', 1, signal),
    seeAll: `#/explorar/${type}/trending`
  }, ctx);

  /* ---------- hero carregado de forma assíncrona ---------- */
  function heroSlot(ctx, loader) {
    const slot = h('div', { class: 'hero-slot' }, h('div', { class: 'hero-skeleton skeleton' }));
    loader(ctx.signal).then((res) => {
      if (!ctx.alive) return;
      const el = ui.hero(res.items, ctx);
      if (!el) { slot.remove(); return; }
      clear(slot);
      slot.appendChild(el);
    }).catch((err) => {
      if (!ctx.alive || BRI.utils.isAbort(err)) return;
      slot.remove();
    });
    return slot;
  }

  /** Redireciona para o aviso de configuração quando falta a chave do TMDB. */
  function needsKey(ctx, extra) {
    if (api().isConfigured()) return false;
    ctx.mount(h('div', { class: 'page' }, ui.setupCard(), extra || null));
    return true;
  }

  /* ---------- início ---------- */
  function homePage(ctx) {
    const root = h('div', { class: 'page page-home' });
    ctx.mount(root);

    if (!api().isConfigured()) {
      root.appendChild(ui.setupCard());
      root.appendChild(BRI.favorites.continueRow(ctx));
      root.appendChild(BRI.favorites.myListRow(ctx));
      root.appendChild(BRI.channels.row());
      return;
    }

    root.appendChild(heroSlot(ctx, (signal) => api().trending('all', 'day', 1, signal)));
    root.appendChild(BRI.favorites.continueRow(ctx));
    root.appendChild(BRI.favorites.myListRow(ctx));
    root.appendChild(trendingRow(ctx, 'Filmes em destaque', 'movie'));
    root.appendChild(trendingRow(ctx, 'Séries em destaque', 'tv'));
    root.appendChild(BRI.channels.row());
    root.appendChild(listRow(ctx, 'Filmes populares', 'movie', 'popular'));
    root.appendChild(listRow(ctx, 'Lançamentos', 'movie', 'upcoming'));
    [28, 35, 27, 18, 878].forEach((g) => root.appendChild(genreRow('movie', g, ctx, 'Filmes de ')));
    root.appendChild(listRow(ctx, 'Séries populares', 'tv', 'popular'));
  }

  /* ---------- filmes ---------- */
  function moviesPage(ctx) {
    if (needsKey(ctx)) return;
    const root = h('div', { class: 'page page-home' });
    ctx.mount(root);
    root.appendChild(heroSlot(ctx, (signal) => api().trending('movie', 'week', 1, signal)));
    root.appendChild(h('h1', { class: 'sr-only' }, 'Filmes'));
    root.appendChild(listRow(ctx, 'Populares', 'movie', 'popular'));
    root.appendChild(listRow(ctx, 'Em cartaz', 'movie', 'now_playing'));
    root.appendChild(listRow(ctx, 'Lançamentos', 'movie', 'upcoming'));
    root.appendChild(listRow(ctx, 'Mais bem avaliados', 'movie', 'top_rated'));
    [28, 12, 35, 18, 27, 53, 878, 10749, 16, 99].forEach((g) => root.appendChild(genreRow('movie', g, ctx)));
  }

  /* ---------- explorar (grade completa com paginação) ---------- */
  const EXPLORE = {
    movie: { popular: 'Filmes populares', now_playing: 'Filmes em cartaz', upcoming: 'Lançamentos', top_rated: 'Filmes mais bem avaliados', trending: 'Filmes em destaque' },
    tv: { popular: 'Séries populares', on_the_air: 'Séries no ar', airing_today: 'Séries no ar hoje', top_rated: 'Séries mais bem avaliadas', trending: 'Séries em destaque' }
  };

  async function explorePage(ctx, params) {
    if (needsKey(ctx)) return;
    const type = params.type, cat = params.cat;
    if (type !== 'movie' && type !== 'tv') throw new (api().ApiError)('NOT_FOUND');
    const genreMatch = /^genre-(\d{1,6})$/.exec(cat);
    // lista branca: só categorias conhecidas viram caminho de API
    const known = Object.prototype.hasOwnProperty.call(EXPLORE[type], cat);
    if (!genreMatch && !known) throw new (api().ApiError)('NOT_FOUND');

    let title = known ? EXPLORE[type][cat] : '';
    const titleEl = h('h1', { class: 'page-title' }, title || '…');
    if (genreMatch) {
      const gid = +genreMatch[1];
      const prefix = type === 'movie' ? 'Filmes de ' : 'Séries de ';
      const fb = GENRE_FALLBACK[type][gid];
      titleEl.textContent = fb ? prefix + fb.toLowerCase() : 'Por gênero';
      api().genres(type).then((map) => { if (ctx.alive && map[gid]) titleEl.textContent = prefix + map[gid].toLowerCase(); });
    }
    ctx.title(title);

    const fetchPage = (page, signal) => {
      if (genreMatch) return api().discover(type, { genre: +genreMatch[1], page }, signal);
      if (cat === 'trending') return api().trending(type, 'week', page, signal);
      return api().list(type, cat, page, signal);
    };
    const grid = ui.pagedGrid({ ctx, fetchPage, emptyTitle: 'Nada por aqui', emptyText: 'Tente outra categoria.' });
    ctx.mount(h('div', { class: 'page' },
      h('div', { class: 'page-head' },
        h('div', null,
          h('a', { class: 'back-link', href: type === 'movie' ? '#/filmes' : '#/series' }, icon('arrow-left'), type === 'movie' ? 'Filmes' : 'Séries'),
          titleEl)),
      grid));
    grid.loadNext();
  }

  /* ---------- peças compartilhadas de detalhes ---------- */
  function certification(d, type) {
    try {
      if (type === 'movie') {
        const br = (d.release_dates && d.release_dates.results || []).find((r) => r.iso_3166_1 === 'BR');
        const c = br && br.release_dates.map((x) => x.certification).find(Boolean);
        return c || '';
      }
      const br = (d.content_ratings && d.content_ratings.results || []).find((r) => r.iso_3166_1 === 'BR');
      return (br && br.rating) || '';
    } catch (e) { return ''; }
  }

  function pickTrailer(videos) {
    const list = ((videos && videos.results) || []).filter((v) => v.site === 'YouTube' && /^[\w-]{11}$/.test(v.key || ''));
    const rank = (v) => ({ Trailer: 0, Teaser: 1 }[v.type] ?? 2) * 10 + ({ pt: 0, en: 1 }[v.iso_639_1] ?? 2);
    list.sort((a, b) => rank(a) - rank(b));
    return list[0] || null;
  }

  function openTrailer(video, title) {
    const embed = BRI.sources.toYouTubeEmbed(video.key);
    if (!embed) return;
    const frame = h('iframe', {
      class: 'trailer-iframe', src: embed, title: `Trailer de ${title}`,
      allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', allowfullscreen: true,
      referrerpolicy: 'strict-origin-when-cross-origin'
    });
    BRI.utils.modal({
      title: `Trailer · ${title}`, className: 'modal-wide',
      content: h('div', null,
        h('div', { class: 'trailer-frame' }, frame),
        h('p', { class: 'modal-text small' }, 'Não carregou? ',
          h('a', { href: `https://www.youtube.com/watch?v=${video.key}`, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir no YouTube')))
    });
  }

  function castRow(d) {
    const cast = ((d.credits && d.credits.cast) || []).slice(0, 16)
      .map((p) => ({ id: p.id, name: p.name, photo: p.profile_path || '', character: p.character || '' }))
      .filter((p) => p.id && p.name);
    if (!cast.length) return null;
    return ui.carousel({ title: 'Elenco', nodes: cast.map(ui.personCard), className: 'row-cast' });
  }

  function similarRow(d, type) {
    const items = ((d.similar && d.similar.results) || []).map((r) => api().normalize(r, type)).filter(Boolean).slice(0, 18);
    if (!items.length) return null;
    return ui.carousel({ title: type === 'movie' ? 'Filmes semelhantes' : 'Séries semelhantes', items });
  }

  function noSourceNotice(text, href) {
    return h('div', { class: 'notice' }, icon('info'),
      h('div', null,
        h('strong', null, 'Sem fonte autorizada'),
        h('p', null, text),
        h('a', { class: 'notice-link', href }, 'Cadastrar fonte autorizada')));
  }

  /** Cabeçalho comum de detalhes (filme e série). */
  function detailShell(d, type) {
    const isMovie = type === 'movie';
    const title = (isMovie ? d.title : d.name) || '';
    const original = (isMovie ? d.original_title : d.original_name) || '';
    const date = (isMovie ? d.release_date : d.first_air_date) || '';
    const year = yearOf(date);
    const epRuntime = !isMovie ? ((d.episode_run_time || [])[0] || (d.last_episode_to_air && d.last_episode_to_air.runtime) || 0) : 0;
    const runtime = formatRuntime(isMovie ? d.runtime : epRuntime);
    const cert = certification(d, type);
    const rating = d.vote_count > 0 ? d.vote_average : 0;
    const countries = isMovie
      ? (d.production_countries || []).map((c) => regionName(c.iso_3166_1))
      : (d.origin_country || []).map((c) => regionName(c));

    const item = { type, id: d.id, title, poster: d.poster_path || '', year };
    const actions = h('div', { class: 'detail-actions' });
    const extra = h('div', { class: 'detail-extra' });

    const bg = d.backdrop_path
      ? h('img', { class: 'detail-bg-img', alt: '', decoding: 'async', srcset: api().imgSet(d.backdrop_path, [780, 1280]), sizes: '100vw', src: api().img(d.backdrop_path, 'w1280') })
      : null;
    if (bg) bg.addEventListener('error', () => bg.remove());

    const facts = [
      ['Título original', original && original !== title ? original : ''],
      ['Idioma original', languageName(d.original_language)],
      ['País', countries.filter(Boolean).join(', ')],
      [isMovie ? 'Lançamento' : 'Estreia', formatDate(date)],
      !isMovie ? ['Status', { 'Returning Series': 'Em andamento', Ended: 'Finalizada', Canceled: 'Cancelada', 'In Production': 'Em produção' }[d.status] || d.status || ''] : null
    ].filter((f) => f && f[1]);

    const root = h('section', { class: 'detail' },
      h('div', { class: 'detail-bg' }, bg, h('div', { class: 'detail-shade' })),
      h('div', { class: 'detail-main' },
        h('div', { class: 'detail-poster' }, ui.posterImage(d.poster_path, title)),
        h('div', { class: 'detail-info' },
          h('a', { class: 'back-link', href: '#', onClick: (e) => { e.preventDefault(); BRI.nav.back(isMovie ? '#/filmes' : '#/series'); } }, icon('arrow-left'), 'Voltar'),
          h('h1', { class: 'detail-title' }, title),
          d.tagline ? h('p', { class: 'detail-tagline' }, d.tagline) : null,
          h('div', { class: 'detail-meta' },
            rating ? h('span', { class: 'meta-rating', title: 'Nota média no TMDB' }, icon('star', { fill: true }), rating.toFixed(1)) : null,
            year ? h('span', null, year) : null,
            cert ? h('span', { class: 'cert', title: 'Classificação indicativa' }, /^\d+$/.test(cert) ? cert : cert === 'L' ? 'L' : cert) : null,
            runtime ? h('span', null, runtime) : null,
            h('span', null, ui.typeLabel(type))),
          (d.genres && d.genres.length)
            ? h('div', { class: 'chips-static' }, d.genres.map((g) => h('a', { class: 'chip chip-link', href: `#/explorar/${type}/genre-${g.id}` }, g.name)))
            : null,
          h('p', { class: 'detail-overview' }, d.overview || 'Sinopse não disponível em português para este título.'),
          actions,
          extra,
          facts.length ? h('dl', { class: 'detail-facts' }, facts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))) : null
        )));
    return { root, actions, extra, item, title };
  }

  function trailerButton(d, title) {
    const trailer = pickTrailer(d.videos);
    if (!trailer) return null;
    return h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => openTrailer(trailer, title) }, icon('play'), 'Trailer');
  }

  /* ---------- detalhes do filme ---------- */
  async function moviePage(ctx, params) {
    if (needsKey(ctx)) return;
    const id = parseInt(params.id, 10);
    if (!id) throw new (api().ApiError)('NOT_FOUND');
    ctx.mount(ui.spinner('Carregando filme'));
    const d = await api().details('movie', id, ctx.signal);
    if (!ctx.alive) return;
    ctx.title(d.title);

    const shell = detailShell(d, 'movie');
    const src = BRI.sources.getMovie(id);
    const prog = BRI.storage.getProgress(BRI.storage.keyMovie(id));

    if (src) {
      const label = prog && prog.completed ? 'Assistir novamente'
        : prog && prog.time > BRI.config.MIN_RESUME_SECONDS ? `Continuar de ${formatTime(prog.time)}` : 'Assistir';
      shell.actions.appendChild(h('a', { class: 'btn btn-primary btn-lg', href: `#/assistir/filme/${id}` }, icon('play'), label));
    } else {
      shell.actions.appendChild(h('button', { class: 'btn btn-primary btn-lg', type: 'button', disabled: true, 'aria-describedby': 'nosrc' }, icon('play'), 'Assistir'));
    }
    shell.actions.appendChild(ui.favButton(shell.item, { label: true }));
    const tb = trailerButton(d, shell.title);
    if (tb) shell.actions.appendChild(tb);

    if (!src) {
      const n = noSourceNotice('Este título está no catálogo, mas ainda não há uma fonte de reprodução autorizada cadastrada para ele.', `#/config?add=movie:${id}`);
      n.id = 'nosrc';
      shell.extra.appendChild(n);
    } else if (src.license) {
      shell.extra.appendChild(h('p', { class: 'source-license' }, icon('check'), 'Fonte autorizada: ' + src.license));
    }

    ctx.mount(h('div', { class: 'page page-detail' }, shell.root, castRow(d), similarRow(d, 'movie')));
  }

  /* ---------- pessoa ---------- */
  async function personPage(ctx, params) {
    if (needsKey(ctx)) return;
    const id = parseInt(params.id, 10);
    if (!id) throw new (api().ApiError)('NOT_FOUND');
    ctx.mount(ui.spinner());
    const p = await api().person(id, ctx.signal);
    if (!ctx.alive) return;
    ctx.title(p.name);
    const photoSrc = api().img(p.photo, 'w342');
    const bio = p.bio || 'Biografia não disponível em português.';
    const bioEl = h('p', { class: 'person-bio clamp' }, bio);
    const more = bio.length > 380 ? h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onClick: (e) => { const c = bioEl.classList.toggle('clamp'); e.currentTarget.textContent = c ? 'Ler mais' : 'Ler menos'; } }, 'Ler mais') : null;
    ctx.mount(h('div', { class: 'page' },
      h('a', { class: 'back-link', href: '#', onClick: (e) => { e.preventDefault(); BRI.nav.back('#/'); } }, icon('arrow-left'), 'Voltar'),
      h('div', { class: 'person-head' },
        photoSrc ? h('img', { class: 'person-hero', src: photoSrc, alt: p.name, width: 342, height: 513 }) : h('div', { class: 'person-fallback big' }, icon('user')),
        h('div', null,
          h('h1', { class: 'page-title' }, p.name),
          h('p', { class: 'page-sub' }, [p.birthday ? formatDate(p.birthday) : '', p.place].filter(Boolean).join(' · ')),
          bioEl, more)),
      p.credits.length ? h('h2', { class: 'section-title' }, 'Conhecido(a) por') : null,
      p.credits.length ? h('div', { class: 'grid', role: 'list' }, p.credits.map(ui.card)) : null));
  }

  BRI.catalog = { detailShell, castRow, similarRow, trailerButton, noSourceNotice, needsKey, genreRow, listRow, heroSlot, GENRE_FALLBACK };

  BRI.nav.route('/', { name: 'home', nav: 'home', title: '' }, homePage);
  BRI.nav.route('/filmes', { name: 'movies', nav: 'movies', title: 'Filmes' }, moviesPage);
  BRI.nav.route('/explorar/:type/:cat', { name: 'explore', nav: 'movies', title: 'Explorar' }, explorePage);
  BRI.nav.route('/filme/:id', { name: 'movie', nav: 'movies', title: 'Filme' }, moviePage);
  BRI.nav.route('/pessoa/:id', { name: 'person', nav: null, title: 'Pessoa' }, personPage);
})(window);
