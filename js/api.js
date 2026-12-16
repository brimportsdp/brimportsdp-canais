/* api.js — todas as chamadas à API do TMDB.
 * O TMDB é usado SÓ para metadados e imagens (nunca como fonte de reprodução).
 * Recursos: timeout, cancelamento, retry leve, cache em memória + sessionStorage,
 * deduplicação de requisições simultâneas, mensagens de erro amigáveis. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const cfg = BRI.config;

  const MESSAGES = {
    NO_KEY: 'Falta a chave da API do TMDB. Cole a sua em Configurações.',
    AUTH: 'O TMDB recusou a chave. Confira se ela foi copiada inteira em Configurações.',
    NOT_FOUND: 'Não encontramos esse conteúdo no TMDB.',
    RATE: 'O TMDB limitou as consultas por um instante. Tente de novo em alguns segundos.',
    TIMEOUT: 'A conexão demorou demais. Verifique sua internet e tente novamente.',
    NETWORK: 'Sem conexão com o TMDB. Verifique sua internet e tente novamente.',
    INVALID: 'O TMDB respondeu algo inesperado. Tente novamente em instantes.',
    HTTP: 'O TMDB está com problemas no momento. Tente novamente em instantes.',
    ABORT: 'Requisição cancelada.'
  };

  class ApiError extends Error {
    constructor(code, status) {
      super(MESSAGES[code] || MESSAGES.HTTP);
      this.name = 'ApiError';
      this.code = code;
      this.status = status || 0;
    }
  }

  function friendly(err) {
    if (err instanceof ApiError) return err.message;
    return 'Algo deu errado. Tente novamente.';
  }

  /* ---------- cache ---------- */
  const mem = new Map();       // chave -> { t, data }
  const inflight = new Map();  // chave -> Promise
  const SS_PREFIX = BRI.storage.NS + 'api:';

  function cacheGet(key) {
    const hit = mem.get(key);
    if (hit) {
      if (Date.now() - hit.t < cfg.CACHE_TTL_MS) return hit.data;
      mem.delete(key);
    }
    try {
      const raw = global.sessionStorage.getItem(SS_PREFIX + key);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && Date.now() - o.t < cfg.CACHE_TTL_MS) { mem.set(key, o); return o.data; }
        global.sessionStorage.removeItem(SS_PREFIX + key);
      }
    } catch (e) { /* ignore */ }
    return undefined;
  }
  function cacheSet(key, data) {
    const o = { t: Date.now(), data };
    mem.set(key, o);
    if (mem.size > 250) mem.delete(mem.keys().next().value);
    try {
      const s = JSON.stringify(o);
      if (s.length < 120000) global.sessionStorage.setItem(SS_PREFIX + key, s);
    } catch (e) { /* cota cheia: tudo bem, ainda há o cache em memória */ }
  }
  function clearCache() { mem.clear(); inflight.clear(); BRI.storage.clearApiCache(); }

  /* ---------- requisição ---------- */
  function isConfigured() { return !!cfg.getApiKey(); }

  function isBearer(key) { return key.length > 60 || key.startsWith('eyJ'); }

  async function fetchOnce(url, headers, signal) {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, cfg.REQUEST_TIMEOUT_MS);
    const onAbort = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) { clearTimeout(timer); throw new ApiError('ABORT'); }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      let res;
      try {
        res = await fetch(url, { signal: ctrl.signal, headers });
      } catch (e) {
        if (timedOut) throw new ApiError('TIMEOUT');
        if (signal && signal.aborted) throw new ApiError('ABORT');
        throw new ApiError('NETWORK');
      }
      if (res.status === 401 || res.status === 403) throw new ApiError('AUTH', res.status);
      if (res.status === 404) throw new ApiError('NOT_FOUND', 404);
      if (res.status === 429) throw new ApiError('RATE', 429);
      if (!res.ok) throw new ApiError('HTTP', res.status);
      let data;
      try { data = await res.json(); } catch (e) { throw new ApiError('INVALID'); }
      if (data === null || typeof data !== 'object') throw new ApiError('INVALID');
      return data;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  async function request(path, params, opts) {
    opts = opts || {};
    const key = cfg.getApiKey();
    if (!key) throw new ApiError('NO_KEY');

    const q = Object.assign({ language: cfg.LANGUAGE }, params || {});
    const sp = new URLSearchParams();
    Object.keys(q).sort().forEach((k) => { if (q[k] !== undefined && q[k] !== null && q[k] !== '') sp.set(k, q[k]); });
    const cacheKey = path + '?' + sp.toString();

    if (!opts.noCache) {
      const cached = cacheGet(cacheKey);
      if (cached !== undefined) return cached;
    }
    // requisições idênticas em andamento compartilham a mesma Promise
    // (só quando não há signal próprio, para não cancelar o pedido de outra tela)
    if (!opts.signal && inflight.has(cacheKey)) return inflight.get(cacheKey);

    const headers = { Accept: 'application/json' };
    const reqParams = new URLSearchParams(sp);
    if (isBearer(key)) headers.Authorization = 'Bearer ' + key;
    else reqParams.set('api_key', key);
    const url = cfg.TMDB_BASE + path + '?' + reqParams.toString();

    const run = (async () => {
      let lastErr;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const data = await fetchOnce(url, headers, opts.signal);
          cacheSet(cacheKey, data);
          return data;
        } catch (e) {
          lastErr = e;
          const retryable = e instanceof ApiError && (e.code === 'NETWORK' || (e.code === 'HTTP' && e.status >= 500));
          if (!retryable || attempt === 1) break;
          await BRI.utils.sleep(700);
        }
      }
      throw lastErr;
    })();

    if (!opts.signal) {
      inflight.set(cacheKey, run);
      run.then(() => inflight.delete(cacheKey), () => inflight.delete(cacheKey));
    }
    return run;
  }

  /* ---------- imagens ---------- */
  function img(path, size) {
    if (!path || typeof path !== 'string' || path[0] !== '/') return '';
    return `${cfg.IMG_BASE}/${size || 'w342'}${path}`;
  }
  function imgSet(path, sizes) {
    if (!path || typeof path !== 'string' || path[0] !== '/') return '';
    return sizes.map((s) => `${img(path, 'w' + s)} ${s}w`).join(', ');
  }

  /* ---------- normalização (formato único para a interface) ---------- */
  function normalize(raw, typeHint) {
    if (!raw || typeof raw !== 'object' || !raw.id) return null;
    const type = raw.media_type === 'tv' || raw.media_type === 'movie' ? raw.media_type : typeHint;
    if (type !== 'movie' && type !== 'tv') return null;
    const isMovie = type === 'movie';
    const title = (isMovie ? raw.title : raw.name) || raw.original_title || raw.original_name || '';
    if (!title) return null;
    const date = (isMovie ? raw.release_date : raw.first_air_date) || '';
    return {
      id: raw.id, type, title,
      original: (isMovie ? raw.original_title : raw.original_name) || '',
      year: BRI.utils.yearOf(date), date,
      poster: raw.poster_path || '', backdrop: raw.backdrop_path || '',
      rating: typeof raw.vote_average === 'number' && raw.vote_count > 0 ? raw.vote_average : 0,
      overview: raw.overview || '',
      genreIds: Array.isArray(raw.genre_ids) ? raw.genre_ids : []
    };
  }
  function normalizeList(data, typeHint) {
    const results = Array.isArray(data.results) ? data.results : [];
    return {
      items: results.map((r) => normalize(r, typeHint)).filter(Boolean),
      page: data.page || 1,
      totalPages: Math.min(data.total_pages || 1, 500)
    };
  }

  /* ---------- endpoints ---------- */
  const base = { include_adult: 'false' };

  async function list(type, category, page, signal) {
    const regionParam = type === 'movie' ? { region: cfg.REGION } : {};
    const d = await request(`/${type}/${category}`, Object.assign({ page: page || 1 }, regionParam), { signal });
    return normalizeList(d, type);
  }

  async function trending(type, windowName, page, signal) {
    const d = await request(`/trending/${type}/${windowName || 'week'}`, { page: page || 1 }, { signal });
    return normalizeList(d, type);
  }

  async function discover(type, opts, signal) {
    opts = opts || {};
    const params = Object.assign({}, base, {
      sort_by: opts.sort || 'popularity.desc',
      'vote_count.gte': opts.minVotes || 100,
      page: opts.page || 1,
      with_genres: opts.genre
    });
    const d = await request(`/discover/${type}`, params, { signal });
    return normalizeList(d, type);
  }

  async function genres(type) {
    try {
      const d = await request(`/genre/${type}/list`, {});
      const map = {};
      (d.genres || []).forEach((g) => { map[g.id] = g.name; });
      return map;
    } catch (e) { return {}; }
  }

  async function details(type, id, signal) {
    const extra = type === 'movie'
      ? 'credits,similar,videos,release_dates'
      : 'credits,similar,videos,content_ratings';
    return request(`/${type}/${id}`, { append_to_response: extra, include_video_language: 'pt,en,null' }, { signal });
  }

  async function season(tvId, number, signal) {
    return request(`/tv/${tvId}/season/${number}`, {}, { signal });
  }

  async function search(query, page, signal) {
    const d = await request('/search/multi', Object.assign({}, base, { query, page: page || 1 }), { signal });
    const results = Array.isArray(d.results) ? d.results : [];
    const items = [];
    const people = [];
    for (const r of results) {
      if (r.media_type === 'person') {
        if (r.id && r.name) people.push({ id: r.id, name: r.name, photo: r.profile_path || '', dept: r.known_for_department || '' });
      } else {
        const n = normalize(r);
        if (n) items.push(n);
      }
    }
    return { items, people, page: d.page || 1, totalPages: Math.min(d.total_pages || 1, 500), total: d.total_results || 0 };
  }

  async function person(id, signal) {
    const d = await request(`/person/${id}`, { append_to_response: 'combined_credits' }, { signal });
    const cast = (d.combined_credits && Array.isArray(d.combined_credits.cast)) ? d.combined_credits.cast : [];
    const seen = new Set();
    const credits = [];
    cast.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
    for (const c of cast) {
      const n = normalize(c);
      if (!n) continue;
      const k = n.type + n.id;
      if (seen.has(k)) continue;
      seen.add(k);
      credits.push(n);
      if (credits.length >= 48) break;
    }
    return { id: d.id, name: d.name || '', bio: d.biography || '', photo: d.profile_path || '', birthday: d.birthday || '', place: d.place_of_birth || '', credits };
  }

  /** Testa a chave atual sem usar cache. */
  async function testKey() {
    await request('/configuration', {}, { noCache: true });
    return true;
  }

  BRI.api = {
    ApiError, friendly, isConfigured, clearCache,
    img, imgSet, normalize,
    list, trending, discover, genres, details, season, search, person, testKey
  };
})(window);
