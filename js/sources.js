/* sources.js — fontes de reprodução AUTORIZADAS (canais, filmes e episódios).
 *
 * O app não traz nenhum link embutido. As fontes vêm de:
 *   1) data/channels.json e data/sources.json  (valem para todos que abrirem o site)
 *   2) cadastro local feito em Configurações > Fontes autorizadas (vale só neste navegador)
 *
 * Toda URL é validada antes de chegar ao player. Não há contorno de DRM, nem listas de terceiros. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { safeUrl } = BRI.utils;

  const CATEGORIES = ['Entretenimento', 'Notícias', 'Esportes', 'Filmes', 'Documentários', 'Infantil', 'Música', 'Variedades', 'Outros'];
  const TYPES = ['mp4', 'webm', 'hls', 'youtube'];
  const TYPE_LABEL = { mp4: 'MP4', webm: 'WebM', hls: 'HLS (.m3u8)', youtube: 'YouTube (embed)' };

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max || 300) : '');

  const repo = { movies: {}, series: {}, channels: [] };
  const status = { sources: 'pending', channels: 'pending' }; // pending | ok | error
  let cache = null;

  /* ---------- YouTube ---------- */
  function toYouTubeEmbed(input) {
    if (typeof input !== 'string') return null;
    const s = input.trim();
    let id = null, channel = null;
    if (/^[\w-]{11}$/.test(s)) id = s;
    else {
      let u;
      try { u = new URL(s); } catch (e) { return null; }
      if (u.protocol !== 'https:') return null;
      const host = u.hostname.replace(/^(www|m)\./, '');
      const parts = u.pathname.split('/').filter(Boolean);
      if (host === 'youtu.be') id = parts[0];
      else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        if (u.pathname === '/watch') id = u.searchParams.get('v');
        else if (parts[0] === 'embed' && parts[1] === 'live_stream') channel = u.searchParams.get('channel');
        else if (parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'shorts') id = parts[1];
      }
    }
    if (id && /^[\w-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`;
    if (channel && /^UC[\w-]{22}$/.test(channel)) return `https://www.youtube-nocookie.com/embed/live_stream?channel=${channel}&autoplay=1&rel=0&playsinline=1`;
    return null;
  }

  function detectType(url) {
    if (typeof url !== 'string') return '';
    if (toYouTubeEmbed(url)) return 'youtube';
    let path = '';
    try { path = new URL(url, global.location.href).pathname.toLowerCase(); } catch (e) { return ''; }
    if (path.endsWith('.m3u8')) return 'hls';
    if (path.endsWith('.mp4') || path.endsWith('.m4v')) return 'mp4';
    if (path.endsWith('.webm')) return 'webm';
    return '';
  }

  /* ---------- normalização e validação ---------- */
  function normalizeSource(raw) {
    if (!isObj(raw)) return null;
    let type = str(raw.type || raw.streamType, 20).toLowerCase();
    if (type === 'm3u8') type = 'hls';
    if (!type) type = detectType(raw.url || raw.streamUrl);
    if (!TYPES.includes(type)) return null;
    const rawUrl = raw.url || raw.streamUrl;
    const url = type === 'youtube' ? toYouTubeEmbed(rawUrl) : safeUrl(rawUrl);
    if (!url) return null;
    const subtitles = [];
    if (Array.isArray(raw.subtitles) && type !== 'youtube') {
      for (const s of raw.subtitles.slice(0, 8)) {
        if (!isObj(s)) continue;
        const sUrl = safeUrl(s.url);
        if (sUrl) subtitles.push({ url: sUrl, label: str(s.label, 40) || 'Legenda', lang: str(s.lang, 10) || 'pt' });
      }
    }
    return { url, type, license: str(raw.license, 200), subtitles };
  }

  function cleanLogo(v) {
    const s = str(v, 400);
    if (!s) return '';
    if (/^https:\/\//i.test(s)) return safeUrl(s) || '';
    if (/^[\w\-./ ]+$/.test(s) && !s.includes('..') && !s.startsWith('/')) return s; // caminho relativo no próprio site
    return '';
  }

  function normalizeChannel(raw, origin) {
    if (!isObj(raw)) return null;
    const id = str(raw.id, 64);
    if (!/^[\w-]+$/.test(id)) return null;
    const name = str(raw.name, 80);
    if (!name) return null;
    const category = CATEGORIES.includes(raw.category) ? raw.category : 'Outros';
    const source = raw.streamUrl ? normalizeSource({ url: raw.streamUrl, type: raw.streamType, license: raw.license }) : null;
    return {
      id, name, category, origin,
      logo: cleanLogo(raw.logo),
      streamUrl: source ? source.url : '',
      streamType: source ? source.type : str(raw.streamType, 20),
      license: str(raw.license, 200),
      enabled: raw.enabled === true,
      source
    };
  }

  /* ---------- carregamento ---------- */
  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function load() {
    const [src, chs] = await Promise.allSettled([fetchJson('data/sources.json'), fetchJson('data/channels.json')]);
    if (src.status === 'fulfilled' && isObj(src.value)) {
      repo.movies = isObj(src.value.movies) ? src.value.movies : {};
      repo.series = isObj(src.value.series) ? src.value.series : {};
      status.sources = 'ok';
    } else status.sources = 'error';
    if (chs.status === 'fulfilled' && isObj(chs.value)) {
      repo.channels = Array.isArray(chs.value.channels) ? chs.value.channels : [];
      status.channels = 'ok';
    } else status.channels = 'error';
    cache = null;
  }

  /* ---------- fontes de filmes e episódios ---------- */
  const epKey = (s, e) => `${s}x${e}`;

  function mergedSources() {
    const local = BRI.storage.getLocalSources();
    const movies = Object.assign({}, repo.movies, isObj(local.movies) ? local.movies : {});
    const series = {};
    const allTv = new Set([...Object.keys(repo.series), ...Object.keys(isObj(local.series) ? local.series : {})]);
    for (const id of allTv) {
      series[id] = Object.assign({}, isObj(repo.series[id]) ? repo.series[id] : {}, isObj((local.series || {})[id]) ? local.series[id] : {});
    }
    return { movies, series };
  }

  function getMovie(id) {
    const m = mergedSources().movies[String(id)];
    return normalizeSource(m);
  }
  function getEpisode(tvId, season, episode) {
    const s = mergedSources().series[String(tvId)];
    return s ? normalizeSource(s[epKey(season, episode)]) : null;
  }
  const hasMovie = (id) => !!getMovie(id);
  const hasEpisode = (tvId, s, e) => !!getEpisode(tvId, s, e);

  /** Episódios com fonte cadastrada para uma série, em ordem. */
  function seriesEpisodes(tvId) {
    const s = mergedSources().series[String(tvId)];
    if (!s) return [];
    const out = [];
    for (const k of Object.keys(s)) {
      const m = /^(\d+)x(\d+)$/.exec(k);
      if (!m) continue;
      const src = normalizeSource(s[k]);
      if (src) out.push({ season: +m[1], episode: +m[2], source: src });
    }
    return out.sort((a, b) => a.season - b.season || a.episode - b.episode);
  }
  const hasSeries = (tvId) => seriesEpisodes(tvId).length > 0;

  /* ---------- canais ---------- */
  function channels() {
    if (cache) return cache;
    const map = new Map();
    for (const raw of repo.channels) {
      const c = normalizeChannel(raw, 'repo');
      if (c) map.set(c.id, c);
    }
    for (const raw of BRI.storage.getLocalChannels()) {
      const c = normalizeChannel(raw, 'local'); // o cadastro local vence o do repositório
      if (c) map.set(c.id, c);
    }
    cache = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return cache;
  }
  const getChannel = (id) => channels().find((c) => c.id === id) || null;
  const isPlayable = (c) => !!(c && c.enabled && c.source);
  const playableChannels = () => channels().filter(isPlayable);

  const CH_STATUS_KEY = BRI.storage.NS + 'chstatus';
  function readChStatus() {
    try { const o = JSON.parse(global.sessionStorage.getItem(CH_STATUS_KEY) || '{}'); return isObj(o) ? o : {}; } catch (e) { return {}; }
  }
  function markChannelStatus(id, value) {
    try {
      const o = readChStatus();
      o[id] = value;
      global.sessionStorage.setItem(CH_STATUS_KEY, JSON.stringify(o));
    } catch (e) { /* ignore */ }
  }
  /** Status conhecido do canal (nunca "chuta": sem teste, mostra só "Configurado"). */
  function channelStatus(c) {
    if (!c.enabled) return { key: 'disabled', label: 'Desativado' };
    if (!c.source) return { key: 'nosource', label: 'Sem fonte' };
    const s = readChStatus()[c.id];
    if (s === 'offline') return { key: 'offline', label: 'Fora do ar' };
    if (s === 'online') return { key: 'online', label: 'Disponível' };
    return { key: 'ready', label: 'Configurado' };
  }

  /* ---------- cadastro local (painel em Configurações) ---------- */
  function addLocalChannel(input) {
    const name = str(input.name, 80);
    if (!name) return { ok: false, error: 'Informe o nome do canal.' };
    let id = str(input.id, 64) || ('canal-' + name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40));
    if (!/^[\w-]+$/.test(id)) return { ok: false, error: 'O ID deve ter só letras, números, - e _.' };
    const source = normalizeSource({ url: input.url, type: input.type, license: input.license });
    if (!source) return { ok: false, error: 'URL inválida. Use https:// e um formato aceito (MP4, WebM, HLS .m3u8 ou YouTube).' };
    const logo = input.logo ? cleanLogo(input.logo) : '';
    if (input.logo && !logo) return { ok: false, error: 'Logo inválida. Use um endereço https:// ou um caminho como assets/channels/logo.png.' };
    const list = BRI.storage.getLocalChannels().filter((c) => c && c.id !== id);
    list.push({
      id, name, category: CATEGORIES.includes(input.category) ? input.category : 'Outros',
      logo, streamUrl: source.url, streamType: source.type, license: source.license, enabled: true
    });
    BRI.storage.saveLocalChannels(list);
    cache = null;
    return { ok: true, id };
  }
  function removeLocalChannel(id) {
    BRI.storage.saveLocalChannels(BRI.storage.getLocalChannels().filter((c) => c && c.id !== id));
    cache = null;
  }
  function setLocalChannelEnabled(id, enabled) {
    BRI.storage.saveLocalChannels(BRI.storage.getLocalChannels().map((c) => (c && c.id === id ? Object.assign({}, c, { enabled }) : c)));
    cache = null;
  }

  function addLocalTitleSource(input) {
    const tmdbId = parseInt(input.tmdbId, 10);
    if (!tmdbId || tmdbId < 1) return { ok: false, error: 'Informe o ID do TMDB (o número no final do endereço da página do título).' };
    const source = normalizeSource({ url: input.url, type: input.type, license: input.license, subtitles: input.subtitles });
    if (!source) return { ok: false, error: 'URL inválida. Use https:// e um formato aceito (MP4, WebM, HLS .m3u8 ou YouTube).' };
    const local = BRI.storage.getLocalSources();
    local.movies = isObj(local.movies) ? local.movies : {};
    local.series = isObj(local.series) ? local.series : {};
    if (input.kind === 'movie') {
      local.movies[String(tmdbId)] = source;
    } else {
      const s = parseInt(input.season, 10), e = parseInt(input.episode, 10);
      if (!(s >= 0) || !(e >= 1)) return { ok: false, error: 'Informe temporada e episódio (números).' };
      local.series[String(tmdbId)] = Object.assign({}, local.series[String(tmdbId)] || {}, { [epKey(s, e)]: source });
    }
    BRI.storage.saveLocalSources(local);
    return { ok: true };
  }
  function removeLocalTitleSource(kind, tmdbId, season, episode) {
    const local = BRI.storage.getLocalSources();
    if (kind === 'movie' && isObj(local.movies)) delete local.movies[String(tmdbId)];
    if (kind === 'episode' && isObj(local.series) && isObj(local.series[String(tmdbId)])) {
      delete local.series[String(tmdbId)][epKey(season, episode)];
      if (!Object.keys(local.series[String(tmdbId)]).length) delete local.series[String(tmdbId)];
    }
    BRI.storage.saveLocalSources(local);
  }

  /** Lista o que foi cadastrado neste aparelho (para o painel de administração). */
  function listLocal() {
    const out = [];
    for (const c of BRI.storage.getLocalChannels()) {
      const n = normalizeChannel(c, 'local');
      if (n) out.push({ kind: 'channel', id: n.id, label: n.name, detail: `${n.category} · ${n.enabled ? 'ativo' : 'desativado'}`, license: n.license });
    }
    const local = BRI.storage.getLocalSources();
    for (const id of Object.keys(isObj(local.movies) ? local.movies : {})) {
      const s = normalizeSource(local.movies[id]);
      if (s) out.push({ kind: 'movie', id, label: `Filme TMDB #${id}`, detail: TYPE_LABEL[s.type], license: s.license });
    }
    for (const id of Object.keys(isObj(local.series) ? local.series : {})) {
      for (const k of Object.keys(local.series[id])) {
        const m = /^(\d+)x(\d+)$/.exec(k);
        const s = normalizeSource(local.series[id][k]);
        if (m && s) out.push({ kind: 'episode', id, season: +m[1], episode: +m[2], label: `Série TMDB #${id} · T${m[1]} E${m[2]}`, detail: TYPE_LABEL[s.type], license: s.license });
      }
    }
    return out;
  }

  /** Arquivos prontos para substituir data/sources.json e data/channels.json (repositório + local). */
  function exportAll() {
    const merged = mergedSources();
    const chList = channels().map((c) => ({
      id: c.id, name: c.name, category: c.category, logo: c.logo,
      streamUrl: c.streamUrl, streamType: c.streamType, license: c.license, enabled: c.enabled
    }));
    return {
      sources: { movies: merged.movies, series: merged.series },
      channels: { categories: CATEGORIES, channels: chList }
    };
  }

  global.addEventListener('bri:storage', (e) => {
    if (e.detail && (e.detail.what === 'localChannels' || e.detail.what === 'localSources')) cache = null;
  });

  BRI.sources = {
    CATEGORIES, TYPES, TYPE_LABEL, status,
    load, normalizeSource, toYouTubeEmbed, detectType,
    getMovie, getEpisode, hasMovie, hasEpisode, hasSeries, seriesEpisodes,
    channels, getChannel, isPlayable, playableChannels, channelStatus, markChannelStatus,
    addLocalChannel, removeLocalChannel, setLocalChannelEnabled,
    addLocalTitleSource, removeLocalTitleSource, listLocal, exportAll
  };
})(window);
