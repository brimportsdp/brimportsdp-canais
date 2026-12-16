/* storage.js — toda a persistência local (LocalStorage) centralizada e validada.
 * Se o LocalStorage estiver vazio, bloqueado ou corrompido, o app continua funcionando
 * (com dados em memória) e nunca lança erro para a interface. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const NS = 'bri:v1:';

  /* ---------- camada segura ---------- */
  const memory = {};
  let persistent = true;
  try {
    const t = NS + '__t';
    global.localStorage.setItem(t, '1');
    global.localStorage.removeItem(t);
  } catch (e) { persistent = false; }

  function rawGet(key) {
    if (!persistent) return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
    try { return global.localStorage.getItem(NS + key); } catch (e) { return null; }
  }
  function rawSet(key, str) {
    if (!persistent) { memory[key] = str; return true; }
    try { global.localStorage.setItem(NS + key, str); return true; } catch (e) { memory[key] = str; return false; }
  }
  function rawDel(key) {
    delete memory[key];
    if (persistent) { try { global.localStorage.removeItem(NS + key); } catch (e) { /* ignore */ } }
  }

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max || 300) : '');
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

  function read(key, fallback) {
    const raw = rawGet(key);
    if (raw === null || raw === undefined) return fallback();
    try { return JSON.parse(raw); } catch (e) { rawDel(key); return fallback(); }
  }

  function emit(what) {
    try { global.dispatchEvent(new CustomEvent('bri:storage', { detail: { what } })); } catch (e) { /* ignore */ }
  }

  /* ---------- favoritos ---------- */
  const FAV_TYPES = ['movie', 'tv', 'channel'];

  function cleanFavorite(f) {
    if (!isObj(f) || !FAV_TYPES.includes(f.type)) return null;
    const id = typeof f.id === 'number' ? f.id : str(f.id, 80);
    if (id === '' || id === 0) return null;
    return {
      key: `${f.type}:${id}`, type: f.type, id,
      title: str(f.title, 200) || 'Sem título',
      poster: str(f.poster, 300),   // caminho TMDB (/abc.jpg), logo do canal ou vazio
      year: str(f.year, 8),
      addedAt: num(f.addedAt, Date.now())
    };
  }

  function getFavorites() {
    const list = read('favorites', () => []);
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const f = cleanFavorite(raw);
      if (f && !seen.has(f.key)) { seen.add(f.key); out.push(f); }
    }
    return out;
  }
  function saveFavorites(list) {
    const seen = new Set();
    const clean = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const f = cleanFavorite(raw);
      if (f && !seen.has(f.key)) { seen.add(f.key); clean.push(f); }
    }
    rawSet('favorites', JSON.stringify(clean));
    emit('favorites');
    return clean;
  }
  function isFavorite(type, id) {
    const key = `${type}:${id}`;
    return getFavorites().some((f) => f.key === key);
  }
  function addFavorite(item) {
    const f = cleanFavorite(item);
    if (!f) return false;
    const list = getFavorites();
    if (list.some((x) => x.key === f.key)) return false; // sem duplicar
    list.unshift(f);
    saveFavorites(list);
    return true;
  }
  function removeFavorite(type, id) {
    const key = `${type}:${id}`;
    const list = getFavorites();
    const next = list.filter((f) => f.key !== key);
    if (next.length === list.length) return false;
    saveFavorites(next);
    return true;
  }
  /** Retorna true se, depois da chamada, o item está na lista. */
  function toggleFavorite(item) {
    if (isFavorite(item.type, item.id)) { removeFavorite(item.type, item.id); return false; }
    addFavorite(item);
    return true;
  }
  function clearFavorites() { rawDel('favorites'); emit('favorites'); }

  /* ---------- progresso (continue assistindo + episódios assistidos) ---------- */
  function cleanProgress(e) {
    if (!isObj(e) || typeof e.key !== 'string') return null;
    if (e.type !== 'movie' && e.type !== 'episode') return null;
    const out = {
      key: str(e.key, 80), type: e.type,
      title: str(e.title, 200) || 'Sem título',
      subtitle: str(e.subtitle, 200),
      poster: str(e.poster, 300),
      time: Math.max(0, num(e.time, 0)),
      duration: Math.max(0, num(e.duration, 0)),
      updatedAt: num(e.updatedAt, Date.now()),
      completed: !!e.completed,
      dismissed: !!e.dismissed
    };
    if (e.type === 'movie') out.movieId = num(e.movieId, 0);
    else {
      out.seriesId = num(e.seriesId, 0);
      out.season = num(e.season, 0);
      out.episode = num(e.episode, 0);
      out.episodeId = num(e.episodeId, 0);
    }
    return out;
  }

  function getProgressMap() {
    const m = read('progress', () => ({}));
    if (!isObj(m)) return {};
    const out = {};
    for (const k of Object.keys(m)) {
      const e = cleanProgress(Object.assign({ key: k }, m[k]));
      if (e) out[e.key] = e;
    }
    return out;
  }
  /** getProgress(key) -> entrada | null ; getProgress() -> mapa completo */
  function getProgress(key) {
    const map = getProgressMap();
    if (key === undefined) return map;
    return map[key] || null;
  }
  function saveProgress(entry) {
    const e = cleanProgress(entry);
    if (!e) return false;
    const map = getProgressMap();
    map[e.key] = e; // salvar progresso novo sempre reaparece em "Continue assistindo"
    // limite de tamanho: descarta os mais antigos
    const keys = Object.keys(map);
    const max = BRI.config.MAX_PROGRESS_ENTRIES;
    if (keys.length > max) {
      keys.sort((a, b) => map[a].updatedAt - map[b].updatedAt)
        .slice(0, keys.length - max).forEach((k) => delete map[k]);
    }
    rawSet('progress', JSON.stringify(map));
    emit('progress');
    return true;
  }
  function removeProgress(key) {
    const map = getProgressMap();
    if (!map[key]) return false;
    delete map[key];
    rawSet('progress', JSON.stringify(map));
    emit('progress');
    return true;
  }
  /** Tira da lista "Continue assistindo" sem perder a marca de episódio assistido. */
  function dismissProgress(key) {
    const map = getProgressMap();
    const e = map[key];
    if (!e) return false;
    if (e.completed) { e.dismissed = true; rawSet('progress', JSON.stringify(map)); emit('progress'); return true; }
    return removeProgress(key);
  }
  function clearProgress() { rawDel('progress'); emit('progress'); }
  function isWatched(key) { const e = getProgress(key); return !!(e && e.completed); }

  /** Itens para a seção "Continue assistindo": 1 por filme e 1 (o mais recente) por série. */
  function getContinueWatching() {
    const removeDone = getSettings().removeCompleted;
    const list = Object.values(getProgressMap())
      .filter((e) => !e.dismissed && (e.time > BRI.config.MIN_RESUME_SECONDS || e.completed))
      .filter((e) => !(e.completed && removeDone))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const seenSeries = new Set();
    const out = [];
    for (const e of list) {
      if (e.type === 'episode') {
        if (seenSeries.has(e.seriesId)) continue;
        seenSeries.add(e.seriesId);
      }
      out.push(e);
    }
    return out;
  }

  /* ---------- configurações ---------- */
  const DEFAULT_SETTINGS = {
    apiKey: '',
    accent: 'amber',          // amber | violet | teal | red | blue
    autoplayNext: true,
    removeCompleted: true,
    defaultQuality: 'auto',   // auto | high | low
    subtitlesDefault: false,
    subtitleSize: 'md',       // sm | md | lg
    volume: 1,
    muted: false
  };
  const ACCENTS = ['amber', 'violet', 'teal', 'red', 'blue'];

  function cleanSettings(s) {
    const d = DEFAULT_SETTINGS;
    s = isObj(s) ? s : {};
    return {
      apiKey: str(s.apiKey, 400).trim(),
      accent: ACCENTS.includes(s.accent) ? s.accent : d.accent,
      autoplayNext: typeof s.autoplayNext === 'boolean' ? s.autoplayNext : d.autoplayNext,
      removeCompleted: typeof s.removeCompleted === 'boolean' ? s.removeCompleted : d.removeCompleted,
      defaultQuality: ['auto', 'high', 'low'].includes(s.defaultQuality) ? s.defaultQuality : d.defaultQuality,
      subtitlesDefault: typeof s.subtitlesDefault === 'boolean' ? s.subtitlesDefault : d.subtitlesDefault,
      subtitleSize: ['sm', 'md', 'lg'].includes(s.subtitleSize) ? s.subtitleSize : d.subtitleSize,
      volume: Math.min(1, Math.max(0, num(s.volume, d.volume))),
      muted: typeof s.muted === 'boolean' ? s.muted : d.muted
    };
  }
  let settingsCache = null;
  function getSettings() {
    if (!settingsCache) settingsCache = cleanSettings(read('settings', () => ({})));
    return Object.assign({}, settingsCache);
  }
  function saveSettings(partial) {
    const merged = cleanSettings(Object.assign({}, getSettings(), partial));
    settingsCache = merged;
    rawSet('settings', JSON.stringify(merged));
    emit('settings');
    return Object.assign({}, merged);
  }

  /* ---------- histórico ---------- */
  function getHistory() {
    const list = read('history', () => []);
    if (!Array.isArray(list)) return [];
    return list.filter((h) => isObj(h) && typeof h.key === 'string')
      .map((h) => ({ key: str(h.key, 80), type: str(h.type, 12), title: str(h.title, 200), subtitle: str(h.subtitle, 200), at: num(h.at, 0) }));
  }
  function saveHistory(item) {
    if (!isObj(item) || typeof item.key !== 'string') return false;
    const list = getHistory().filter((h) => h.key !== item.key);
    list.unshift({ key: str(item.key, 80), type: str(item.type, 12), title: str(item.title, 200), subtitle: str(item.subtitle, 200), at: Date.now() });
    rawSet('history', JSON.stringify(list.slice(0, BRI.config.MAX_HISTORY_ENTRIES)));
    emit('history');
    return true;
  }
  function clearHistory() { rawDel('history'); emit('history'); }

  /* ---------- buscas recentes ---------- */
  function getRecentSearches() {
    const l = read('searches', () => []);
    return Array.isArray(l) ? l.filter((s) => typeof s === 'string').slice(0, 8) : [];
  }
  function addRecentSearch(q) {
    q = str(q, 80).trim();
    if (q.length < 2) return;
    const l = getRecentSearches().filter((s) => s.toLowerCase() !== q.toLowerCase());
    l.unshift(q);
    rawSet('searches', JSON.stringify(l.slice(0, 8)));
  }
  function removeRecentSearch(q) {
    rawSet('searches', JSON.stringify(getRecentSearches().filter((s) => s !== q)));
  }
  function clearRecentSearches() { rawDel('searches'); }

  /* ---------- fontes cadastradas neste aparelho (painel de admin) ---------- */
  function getLocalData(name) {
    const v = read(name, () => ({}));
    return isObj(v) ? v : {};
  }
  function saveLocalData(name, obj) {
    rawSet(name, JSON.stringify(isObj(obj) ? obj : {}));
    emit(name);
  }
  const getLocalChannels = () => { const v = read('localChannels', () => []); return Array.isArray(v) ? v : []; };
  const saveLocalChannels = (list) => { rawSet('localChannels', JSON.stringify(Array.isArray(list) ? list : [])); emit('localChannels'); };
  const getLocalSources = () => getLocalData('localSources');
  const saveLocalSources = (obj) => saveLocalData('localSources', obj);

  function clearApiCache() {
    try {
      const rm = [];
      for (let i = 0; i < global.sessionStorage.length; i++) {
        const k = global.sessionStorage.key(i);
        if (k && k.startsWith(NS + 'api:')) rm.push(k);
      }
      rm.forEach((k) => global.sessionStorage.removeItem(k));
    } catch (e) { /* ignore */ }
  }

  const keyMovie = (id) => `movie:${id}`;
  const keyEpisode = (tvId, season, episode) => `tv:${tvId}:s${season}e${episode}`;

  BRI.storage = {
    NS, persistent, DEFAULT_SETTINGS, ACCENTS, keyMovie, keyEpisode,
    getFavorites, saveFavorites, addFavorite, removeFavorite, isFavorite, toggleFavorite, clearFavorites,
    getProgress, saveProgress, removeProgress, dismissProgress, clearProgress, isWatched, getContinueWatching,
    getSettings, saveSettings,
    getHistory, saveHistory, clearHistory,
    getRecentSearches, addRecentSearch, removeRecentSearch, clearRecentSearches,
    getLocalChannels, saveLocalChannels, getLocalSources, saveLocalSources,
    clearApiCache
  };
})(window);
