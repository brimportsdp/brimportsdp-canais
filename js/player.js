/* player.js — player de vídeo (HTML5 + HLS.js) para fontes AUTORIZADAS.
 *
 * Aceita MP4, WebM, HLS (.m3u8) e YouTube (embed). Não tenta contornar DRM, bloqueios de CORS
 * nem restrições de reprodução: se a fonte não toca, o player explica por quê.
 * Funções principais (nomes do briefing): start (open), stop, switchSource, checkError,
 * saveProgress, restoreProgress, updateState. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, clear, formatTime, loadScript, toast, isAbort, debounce } = BRI.utils;
  const cfg = BRI.config;

  const HLS_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js';
  const LOAD_TIMEOUT_MS = 25000;
  const MIME = { mp4: 'video/mp4', webm: 'video/webm' };
  const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

  let P = null; // instância atual do player

  const isSafariNative = () => /^((?!chrome|android|crios|fxios).)*safari/i.test(global.navigator.userAgent);

  /* =====================================================================
   * Montagem da interface
   * ===================================================================== */
  function buildUI() {
    const pbtn = (cls, label, ic, onClick) =>
      h('button', { class: 'pbtn ' + cls, type: 'button', 'aria-label': label, title: label, onClick }, icon(ic));

    const video = h('video', { class: 'player-video', playsinline: true, preload: 'auto' });
    const frame = h('div', { class: 'player-frame', hidden: true });
    const titleEl = h('h1', { class: 'player-title' });
    const subEl = h('p', { class: 'player-sub' });
    const back = pbtn('pbtn-back', 'Voltar', 'arrow-left', () => BRI.nav.back(P && P.meta ? P.meta.detailsHref : '#/'));

    const loading = h('div', { class: 'player-loading', role: 'status' }, h('div', { class: 'spinner' }), h('span', { class: 'sr-only' }, 'Carregando vídeo'));
    const bigPlay = h('button', { class: 'player-bigplay', type: 'button', 'aria-label': 'Reproduzir' }, icon('play'));

    const errTitle = h('h2', { class: 'player-error-title' });
    const errMsg = h('p', { class: 'player-error-msg' });
    const errHint = h('p', { class: 'player-error-hint' });
    const errActions = h('div', { class: 'player-error-actions' });
    const error = h('div', { class: 'player-error', role: 'alert', hidden: true }, icon('info', { class: 'player-error-ico' }), errTitle, errMsg, errHint, errActions);

    const seek = h('input', { class: 'seek', type: 'range', min: '0', max: '1000', step: '1', value: '0', 'aria-label': 'Barra de progresso' });
    const live = h('span', { class: 'live-badge', hidden: true }, h('i', { class: 'dot' }), 'AO VIVO');
    const time = h('span', { class: 'ptime' }, '0:00 / 0:00');
    const playBtn = pbtn('pbtn-play', 'Reproduzir', 'play');
    const rewBtn = pbtn('pbtn-seek', 'Voltar 10 segundos', 'rewind');
    const fwdBtn = pbtn('pbtn-seek', 'Avançar 10 segundos', 'forward');
    const volBtn = pbtn('pbtn-vol', 'Silenciar', 'volume');
    const vol = h('input', { class: 'vol', type: 'range', min: '0', max: '100', step: '1', value: '100', 'aria-label': 'Volume' });
    const prevCh = pbtn('pbtn-zap', 'Canal anterior', 'prev');
    const nextCh = pbtn('pbtn-zap', 'Próximo canal', 'next');
    const nextEpBtn = pbtn('pbtn-nextep', 'Próximo episódio', 'next');
    const subsBtn = pbtn('pbtn-subs', 'Legendas', 'captions');
    const setBtn = pbtn('pbtn-set', 'Velocidade e qualidade', 'gear');
    const fsBtn = pbtn('pbtn-fs', 'Tela cheia', 'maximize');
    [prevCh, nextCh, nextEpBtn, subsBtn].forEach((b) => { b.hidden = true; });

    const menu = h('div', { class: 'player-menu', role: 'menu', hidden: true });
    const controls = h('div', { class: 'player-controls' },
      h('div', { class: 'seek-row' }, seek),
      h('div', { class: 'ctrl-row' },
        playBtn, rewBtn, fwdBtn, h('div', { class: 'vol-group' }, volBtn, vol), time, live,
        h('span', { class: 'ctrl-spacer' }),
        prevCh, nextCh, nextEpBtn, subsBtn, setBtn, fsBtn));

    const nextText = h('p', { class: 'player-next-text' });
    const nextGo = h('button', { class: 'btn btn-primary', type: 'button' }, icon('play'), 'Assistir agora');
    const nextCancel = h('button', { class: 'btn btn-ghost', type: 'button' }, 'Cancelar');
    const nextOverlay = h('div', { class: 'player-next', hidden: true }, h('div', { class: 'player-next-card' }, h('h3', null, 'Próximo episódio'), nextText, h('div', { class: 'player-next-actions' }, nextGo, nextCancel)));

    const root = h('div', { class: 'player controls-on is-loading', tabindex: '-1' },
      video, frame,
      h('div', { class: 'player-top' }, back, h('div', { class: 'player-titles' }, titleEl, subEl)),
      loading, bigPlay, error, nextOverlay, menu, controls);

    return { root, video, frame, titleEl, subEl, loading, bigPlay, error, errTitle, errMsg, errHint, errActions,
      seek, live, time, playBtn, rewBtn, fwdBtn, volBtn, vol, prevCh, nextCh, nextEpBtn, subsBtn, setBtn, fsBtn,
      menu, nextOverlay, nextText, nextGo, nextCancel, controls };
  }

  /* =====================================================================
   * Resolução do que vai tocar (metadados + fonte autorizada)
   * ===================================================================== */
  async function resolve(spec, signal) {
    const optional = async (fn) => { try { return await fn(); } catch (e) { if (isAbort(e)) throw e; return null; } };
    if (spec.kind !== 'channel' && !(spec.id > 0)) throw new BRI.api.ApiError('NOT_FOUND');
    if (spec.kind === 'episode' && !(spec.season >= 0 && spec.episode >= 1)) throw new BRI.api.ApiError('NOT_FOUND');

    if (spec.kind === 'movie') {
      const d = await optional(() => BRI.api.details('movie', spec.id, signal));
      return {
        meta: {
          kind: 'movie', key: BRI.storage.keyMovie(spec.id), movieId: spec.id,
          title: d ? d.title : `Filme ${spec.id}`, subtitle: d ? BRI.utils.yearOf(d.release_date) : '',
          poster: d ? d.poster_path || '' : '', detailsHref: `#/filme/${spec.id}`
        },
        source: BRI.sources.getMovie(spec.id),
        addHref: `#/config?add=movie:${spec.id}`
      };
    }
    if (spec.kind === 'episode') {
      const [series, season] = await Promise.all([
        optional(() => BRI.api.details('tv', spec.id, signal)),
        optional(() => BRI.api.season(spec.id, spec.season, signal))
      ]);
      const ep = season && (season.episodes || []).find((e) => e.episode_number === spec.episode);
      return {
        meta: {
          kind: 'episode', key: BRI.storage.keyEpisode(spec.id, spec.season, spec.episode),
          seriesId: spec.id, season: spec.season, episode: spec.episode, episodeId: ep ? ep.id : 0,
          title: series ? series.name : `Série ${spec.id}`,
          subtitle: `T${spec.season}:E${spec.episode}${ep && ep.name ? ' · ' + ep.name : ''}`,
          poster: series ? series.poster_path || '' : '', detailsHref: `#/serie/${spec.id}?s=${spec.season}`
        },
        source: BRI.sources.getEpisode(spec.id, spec.season, spec.episode),
        addHref: `#/config?add=tv:${spec.id}:${spec.season}:${spec.episode}`
      };
    }
    // canal
    const ch = BRI.sources.getChannel(spec.id);
    if (!ch) {
      return { meta: { kind: 'channel', key: 'channel:' + spec.id, title: 'Canal não encontrado', subtitle: '', detailsHref: '#/canais' }, source: null, reason: 'notfound', addHref: '#/config?add=channel' };
    }
    return {
      meta: { kind: 'channel', key: 'channel:' + ch.id, channelId: ch.id, title: ch.name, subtitle: ch.category, detailsHref: '#/canais' },
      source: BRI.sources.isPlayable(ch) ? ch.source : null,
      reason: ch.enabled ? 'nosource' : 'disabled',
      addHref: '#/config?add=channel'
    };
  }

  /* =====================================================================
   * Abrir / encerrar
   * ===================================================================== */
  function open(ctx, spec) {
    if (P) stop();
    const el = buildUI();
    ctx.mount(el.root);
    P = {
      ctx, el, spec: null, meta: null, source: null, hls: null, levels: [],
      loadId: 0, attachId: 0, destroyed: false, mediaActive: false,
      lastSave: 0, endedFlag: false, started: false, live: false, seeking: false,
      netRetries: 0, mediaRetries: 0, nextEp: null, loadTimer: null, hideTimer: null,
      nextTimer: null, menuKind: null, wake: null, cleanup: []
    };
    bind();
    ctx.onCleanup(stop);
    return loadTarget(spec);
  }

  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    P.cleanup.push(() => target.removeEventListener(type, fn, opts));
  }

  function stop() {
    const p = P;
    if (!p) return;
    saveProgress(true);
    p.destroyed = true;
    clearTimeout(p.loadTimer); clearTimeout(p.hideTimer); clearInterval(p.nextTimer);
    p.cleanup.splice(0).forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
    P = null;
    try { if (p.hls) p.hls.destroy(); } catch (e) { /* ignore */ }
    try { p.el.video.pause(); p.el.video.removeAttribute('src'); p.el.video.load(); } catch (e) { /* ignore */ }
    try { if (p.wake) p.wake.release(); } catch (e) { /* ignore */ }
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
      if (global.screen.orientation && global.screen.orientation.unlock) global.screen.orientation.unlock();
    } catch (e) { /* ignore */ }
    try {
      if ('mediaSession' in global.navigator) {
        global.navigator.mediaSession.metadata = null;
        ['play', 'pause', 'seekbackward', 'seekforward', 'nexttrack'].forEach((a) => { try { global.navigator.mediaSession.setActionHandler(a, null); } catch (e) { /* ignore */ } });
      }
    } catch (e) { /* ignore */ }
  }

  async function loadTarget(spec) {
    if (!P) return;
    const my = ++P.loadId;
    saveProgress(true);
    detachMedia();
    closeMenu();
    hideNext();
    setFlag('is-loading', true);
    setFlag('has-error', false);
    P.el.error.hidden = true;
    P.nextEp = null;
    P.el.nextEpBtn.hidden = true;

    let r;
    try { r = await resolve(spec, P.ctx.signal); } catch (err) {
      if (!P || P.destroyed || isAbort(err)) return;
      showError({ title: 'Não foi possível carregar', message: BRI.api.friendly(err), back: true });
      return;
    }
    if (!P || P.destroyed || my !== P.loadId) return;

    P.spec = spec; P.meta = r.meta; P.live = false;
    P.el.titleEl.textContent = r.meta.title;
    P.el.subEl.textContent = r.meta.subtitle || '';
    P.ctx.title(r.meta.title);
    paintZap();

    if (!r.source) {
      const reasons = {
        notfound: ['Canal não encontrado', 'Esse canal não existe mais na sua lista.'],
        disabled: ['Canal desativado', 'Ative o canal em data/channels.json ou nas Configurações para assistir.'],
        nosource: ['Sem fonte autorizada', 'Ainda não há uma fonte de reprodução autorizada cadastrada para este conteúdo.']
      };
      const [t, m] = reasons[r.reason || 'nosource'];
      showError({ title: t, message: m, hint: 'O BRIMPORTSDP CANAIS só reproduz fontes que o administrador cadastrou com autorização.', add: r.addHref, back: true });
      return;
    }

    switchSource(r.source);

    if (r.meta.kind === 'episode') {
      BRI.series.nextEpisode(r.meta.seriesId, r.meta.season, r.meta.episode, P.ctx.signal).then((n) => {
        if (!P || P.destroyed || my !== P.loadId || !n) return;
        P.nextEp = n;
        P.el.nextEpBtn.hidden = false;
        P.el.nextEpBtn.title = `Próximo: T${n.season}:E${n.episode}`;
      }).catch(() => { /* sem próximo episódio: tudo bem */ });
    }
  }

  /* =====================================================================
   * Fonte de mídia
   * ===================================================================== */
  function detachMedia() {
    if (!P) return;
    P.mediaActive = false;
    clearTimeout(P.loadTimer);
    try { if (P.hls) P.hls.destroy(); } catch (e) { /* ignore */ }
    P.hls = null; P.levels = []; P.netRetries = 0; P.mediaRetries = 0;
    const v = P.el.video;
    try { v.pause(); } catch (e) { /* ignore */ }
    v.removeAttribute('src');
    v.removeAttribute('crossorigin');
    while (v.firstChild) v.removeChild(v.firstChild);
    try { v.load(); } catch (e) { /* ignore */ }
    clear(P.el.frame);
    P.el.frame.hidden = true;
    setFlag('is-embed', false);
  }

  /** Troca a fonte em reprodução (nova fonte, tentar de novo, próximo canal/episódio). */
  async function switchSource(src) {
    if (!P) return;
    const my = ++P.attachId;
    detachMedia();
    P.source = src; P.endedFlag = false; P.started = false; P.live = false;
    setFlag('has-error', false);
    P.el.error.hidden = true;
    setFlag('is-loading', true);
    updateState();

    if (src.type === 'youtube') { attachYouTube(src); return; }

    const v = P.el.video;
    if (src.subtitles && src.subtitles.length) {
      v.crossOrigin = 'anonymous'; // legendas de outro endereço exigem CORS
      src.subtitles.forEach((s, i) => v.appendChild(h('track', { kind: 'subtitles', label: s.label, srclang: s.lang, src: s.url, default: false, dataset: { i } })));
      Array.from(v.textTracks).forEach((t) => { t.mode = 'disabled'; });
    }

    let mode = 'native';
    if (src.type === 'hls') {
      if (isSafariNative() && v.canPlayType('application/vnd.apple.mpegurl')) mode = 'native';
      else {
        try { await loadScript(HLS_URL); } catch (e) {
          if (!P || my !== P.attachId) return;
          if (v.canPlayType('application/vnd.apple.mpegurl')) mode = 'native';
          else { checkError({ kind: 'hlslib' }); return; }
        }
        if (!P || my !== P.attachId) return;
        if (mode !== 'native') {
          if (global.Hls && global.Hls.isSupported()) mode = 'hlsjs';
          else if (v.canPlayType('application/vnd.apple.mpegurl')) mode = 'native';
          else { checkError({ kind: 'unsupported' }); return; }
        }
      }
    } else if (!v.canPlayType(MIME[src.type] || '')) {
      checkError({ kind: 'unsupported' });
      return;
    }

    P.mediaActive = true;
    P.loadTimer = setTimeout(() => checkError({ kind: 'timeout' }), LOAD_TIMEOUT_MS);
    applyAudioPrefs();

    if (mode === 'hlsjs') startHlsJs(src);
    else { v.src = src.url; v.load(); tryPlay(); }
  }

  function startHlsJs(src) {
    const Hls = global.Hls;
    const v = P.el.video;
    const hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 60 });
    P.hls = hls;
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      P.levels = hls.levels.map((l, i) => ({ index: i, height: l.height || 0, bitrate: l.bitrate || 0 }));
      applyDefaultQuality();
      tryPlay();
    });
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (!data || !data.fatal || P.hls !== hls) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        if (P.netRetries++ < 2) { hls.startLoad(); return; }
        checkError({ kind: 'network', detail: data.details });
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        if (P.mediaRetries++ < 2) { hls.recoverMediaError(); return; }
        checkError({ kind: 'decode', detail: data.details });
      } else checkError({ kind: 'media', detail: data.details });
    });
    hls.loadSource(src.url);
    hls.attachMedia(v);
  }

  function attachYouTube(src) {
    const f = h('iframe', {
      class: 'player-iframe', src: src.url, title: P.meta ? P.meta.title : 'Vídeo',
      allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', allowfullscreen: true,
      referrerpolicy: 'strict-origin-when-cross-origin'
    });
    const my = P.attachId;
    f.addEventListener('load', () => {
      if (!P || my !== P.attachId) return;
      setFlag('is-loading', false);
      markStarted();
    });
    P.el.frame.hidden = false;
    P.el.frame.appendChild(f);
    setFlag('is-embed', true);
    setFlag('controls-on', true);
    paintMenuButtons();
  }

  function applyDefaultQuality() {
    const pref = BRI.storage.getSettings().defaultQuality;
    if (!P || !P.hls || !P.levels.length || pref === 'auto') return;
    const score = (l) => l.height || l.bitrate;
    const sorted = P.levels.slice().sort((a, b) => score(a) - score(b));
    P.hls.currentLevel = (pref === 'high' ? sorted[sorted.length - 1] : sorted[0]).index;
  }

  function applyAudioPrefs() {
    const s = BRI.storage.getSettings();
    const v = P.el.video;
    v.volume = s.volume;
    v.muted = s.muted;
    P.el.vol.value = String(Math.round((s.muted ? 0 : s.volume) * 100));
    P.el.root.classList.remove('subs-sm', 'subs-md', 'subs-lg');
    P.el.root.classList.add('subs-' + s.subtitleSize);
  }

  function tryPlay() {
    if (!P) return;
    const p = P.el.video.play();
    if (p && p.catch) p.catch((e) => {
      if (!P) return;
      if (e && e.name === 'NotAllowedError') { setFlag('is-loading', false); updateState(); } // o usuário toca em ▶
      else if (e && e.name === 'NotSupportedError') checkError({ kind: 'media', code: 4, detail: e.message });
      else if (e && e.name !== 'AbortError') checkError({ kind: 'play', detail: e.name });
    });
  }

  /* =====================================================================
   * Erros
   * ===================================================================== */
  const MEDIA_MESSAGES = {
    1: 'A reprodução foi interrompida.',
    2: 'Falha de rede ao carregar o vídeo.',
    3: 'O navegador não conseguiu decodificar este vídeo.',
    4: 'Formato ou endereço do vídeo não suportado.'
  };

  /** Verifica o erro, traduz para uma mensagem clara e mostra as opções ao usuário. */
  function checkError(err) {
    if (!P || P.destroyed) return;
    clearTimeout(P.loadTimer);
    let message = 'Não foi possível reproduzir esta fonte.';
    let hint = 'A fonte pode estar fora do ar, ter mudado de endereço ou bloquear o acesso a partir de outros sites (CORS).';
    switch (err && err.kind) {
      case 'unsupported': message = 'Seu navegador não reproduz este formato de vídeo.'; hint = 'Tente outro navegador (Chrome, Edge, Firefox ou Safari atualizados).'; break;
      case 'hlslib': message = 'Não foi possível carregar o suporte a HLS.'; hint = 'Verifique sua internet (o suporte é baixado do CDN jsDelivr) e tente de novo.'; break;
      case 'timeout': message = 'A fonte demorou demais para responder.'; break;
      case 'network': message = 'Falha de rede ao carregar a transmissão.'; break;
      case 'decode': message = 'O navegador não conseguiu decodificar este vídeo.'; hint = 'O arquivo pode estar corrompido ou usar um codec não suportado.'; break;
      case 'play': message = 'O navegador bloqueou o início da reprodução.'; hint = 'Toque em reproduzir para tentar novamente.'; break;
      case 'media': message = MEDIA_MESSAGES[err.code] || message; break;
      default: break;
    }
    if (P.meta && P.meta.kind === 'channel') BRI.sources.markChannelStatus(P.meta.channelId, 'offline');
    if (err && err.detail) console.warn('[player]', err.kind, err.detail);
    showError({ title: 'Não foi possível reproduzir', message, hint, retry: true, back: true });
  }

  function showError(o) {
    if (!P) return;
    const e = P.el;
    e.errTitle.textContent = o.title || 'Erro';
    e.errMsg.textContent = o.message || '';
    e.errHint.textContent = o.hint || '';
    e.errHint.hidden = !o.hint;
    clear(e.errActions);
    if (o.retry) e.errActions.appendChild(h('button', { class: 'btn btn-primary', type: 'button', onClick: () => { if (P && P.source) switchSource(P.source); } }, 'Tentar novamente'));
    if (o.add) e.errActions.appendChild(h('a', { class: 'btn btn-primary', href: o.add }, 'Cadastrar fonte autorizada'));
    if (o.back) e.errActions.appendChild(h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => BRI.nav.back(P && P.meta ? P.meta.detailsHref : '#/') }, 'Voltar'));
    e.error.hidden = false;
    setFlag('has-error', true);
    setFlag('is-loading', false);
    setFlag('controls-on', true);
  }

  /* =====================================================================
   * Progresso (salvar / recuperar)
   * ===================================================================== */
  function saveProgress(force) {
    if (!P || !P.meta || P.meta.kind === 'channel' || !P.source || P.source.type === 'youtube') return;
    const v = P.el.video;
    const dur = v.duration;
    if (!isFinite(dur) || dur <= 0) return;
    if (!force && Date.now() - P.lastSave < 5000) return;
    const t = v.currentTime;
    const completed = P.endedFlag || t / dur >= cfg.COMPLETED_THRESHOLD;
    if (t < cfg.MIN_RESUME_SECONDS && !completed) return;
    P.lastSave = Date.now();
    const m = P.meta;
    BRI.storage.saveProgress({
      key: m.key, type: m.kind === 'movie' ? 'movie' : 'episode',
      movieId: m.movieId, seriesId: m.seriesId, season: m.season, episode: m.episode, episodeId: m.episodeId,
      title: m.title, subtitle: m.subtitle, poster: m.poster,
      time: completed ? dur : t, duration: dur, completed
    });
  }

  /** Onde retomar (segundos), ou 0 para começar do início. */
  function restoreProgress() {
    if (!P || !P.meta || P.meta.kind === 'channel') return 0;
    const e = BRI.storage.getProgress(P.meta.key);
    const dur = P.el.video.duration;
    if (!e || e.completed || e.time < cfg.MIN_RESUME_SECONDS) return 0;
    if (isFinite(dur) && dur > 0 && e.time > dur * cfg.COMPLETED_THRESHOLD) return 0;
    return e.time;
  }

  /* =====================================================================
   * Estado da interface
   * ===================================================================== */
  function setFlag(name, on) { if (P) P.el.root.classList.toggle(name, !!on); }

  function setIcon(btn, name) {
    clear(btn);
    btn.appendChild(icon(name));
  }

  function paintMenuButtons() {
    if (!P) return;
    const v = P.el.video;
    const tracks = Array.from(v.textTracks || []).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
    P.el.subsBtn.hidden = !tracks.length || P.source.type === 'youtube';
    P.el.setBtn.hidden = P.source.type === 'youtube';
    P.el.rewBtn.hidden = P.el.fwdBtn.hidden = P.live;
  }

  function paintZap() {
    if (!P) return;
    const isCh = P.meta && P.meta.kind === 'channel';
    const many = isCh && BRI.sources.playableChannels().length > 1;
    P.el.prevCh.hidden = P.el.nextCh.hidden = !many;
  }

  /** Sincroniza botões, tempo, barras e flags com o estado real do <video>. */
  function updateState() {
    if (!P) return;
    const e = P.el, v = e.video;
    const paused = v.paused || v.ended;
    setFlag('is-paused', paused);
    if (e.playBtn._paused !== paused) {
      e.playBtn._paused = paused;
      setIcon(e.playBtn, paused ? 'play' : 'pause');
      e.playBtn.setAttribute('aria-label', paused ? 'Reproduzir' : 'Pausar');
      e.playBtn.title = paused ? 'Reproduzir' : 'Pausar';
    }
    const muted = v.muted || v.volume === 0;
    if (e.volBtn._muted !== muted) {
      e.volBtn._muted = muted;
      setIcon(e.volBtn, muted ? 'mute' : 'volume');
      e.volBtn.setAttribute('aria-label', muted ? 'Ativar som' : 'Silenciar');
    }
    const dur = v.duration;
    const live = P.mediaActive && dur === Infinity;
    if (live !== P.live) { P.live = live; paintMenuButtons(); }
    e.live.hidden = !live;
    e.time.hidden = live;
    e.seek.hidden = live;
    if (!live && isFinite(dur) && dur > 0) {
      const cur = v.currentTime;
      if (!P.seeking) e.seek.value = String(Math.round((cur / dur) * 1000));
      const played = (cur / dur) * 100;
      let buf = 0;
      try { for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= cur + 0.5) buf = Math.max(buf, v.buffered.end(i)); } catch (err) { /* ignore */ }
      e.seek.style.setProperty('--played', played + '%');
      e.seek.style.setProperty('--buf', Math.max(played, (buf / dur) * 100) + '%');
      e.time.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
      e.seek.setAttribute('aria-valuetext', `${formatTime(cur)} de ${formatTime(dur)}`);
    }
  }

  function markStarted() {
    if (!P || P.started) return;
    P.started = true;
    const m = P.meta;
    if (!m) return;
    if (m.kind === 'channel') BRI.sources.markChannelStatus(m.channelId, 'online');
    BRI.storage.saveHistory({ key: m.key, type: m.kind, title: m.title, subtitle: m.subtitle });
    try {
      if ('mediaSession' in global.navigator && global.MediaMetadata) {
        const art = BRI.api.img(m.poster, 'w342');
        global.navigator.mediaSession.metadata = new global.MediaMetadata({ title: m.title, artist: m.subtitle || BRI.config.APP_NAME, artwork: art ? [{ src: art, sizes: '342x513', type: 'image/jpeg' }] : [] });
        const v = P.el.video;
        const set = (a, fn) => { try { global.navigator.mediaSession.setActionHandler(a, fn); } catch (err) { /* ignore */ } };
        set('play', () => v.play());
        set('pause', () => v.pause());
        set('seekbackward', () => skip(-10));
        set('seekforward', () => skip(10));
        set('nexttrack', P.nextEp ? goNext : null);
      }
    } catch (err) { /* ignore */ }
  }

  async function requestWake() {
    try {
      if (!P || P.wake || !('wakeLock' in global.navigator)) return;
      const w = await global.navigator.wakeLock.request('screen');
      if (!P) { w.release(); return; }
      P.wake = w;
      w.addEventListener('release', () => { if (P && P.wake === w) P.wake = null; });
    } catch (e) { /* ignore */ }
  }
  function releaseWake() { try { if (P && P.wake) { P.wake.release(); P.wake = null; } } catch (e) { /* ignore */ } }

  /* =====================================================================
   * Ações
   * ===================================================================== */
  function togglePlay() {
    if (!P) return;
    const v = P.el.video;
    if (P.source && P.source.type === 'youtube') return;
    if (v.paused || v.ended) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
  }

  function skip(sec) {
    if (!P || P.live) return;
    const v = P.el.video;
    if (isFinite(v.duration)) v.currentTime = BRI.utils.clamp(v.currentTime + sec, 0, v.duration);
    showControls();
  }

  function toggleMute() {
    if (!P) return;
    const v = P.el.video;
    if (v.muted || v.volume === 0) { v.muted = false; if (v.volume === 0) v.volume = 0.5; } else v.muted = true;
  }

  function toggleFullscreen() {
    if (!P) return;
    const d = document, r = P.el.root, v = P.el.video;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      return;
    }
    if (r.requestFullscreen) {
      r.requestFullscreen().then(() => {
        try { if (global.screen.orientation && global.screen.orientation.lock) global.screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ignore */ }
      }).catch(() => {});
    } else if (r.webkitRequestFullscreen) r.webkitRequestFullscreen();
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); // iPhone
  }

  function goNext() {
    if (!P || !P.nextEp || !P.meta) return;
    const n = P.nextEp;
    const id = P.meta.seriesId;
    BRI.nav.replace(`#/assistir/serie/${id}/${n.season}/${n.episode}`);
    loadTarget({ kind: 'episode', id, season: n.season, episode: n.episode });
  }

  function zap(dir) {
    if (!P || !P.meta || P.meta.kind !== 'channel') return;
    const list = BRI.sources.playableChannels();
    if (list.length < 2) return;
    const i = list.findIndex((c) => c.id === P.meta.channelId);
    const next = list[(i + dir + list.length) % list.length];
    BRI.nav.replace(`#/assistir/canal/${next.id}`);
    loadTarget({ kind: 'channel', id: next.id });
  }

  function showNext() {
    if (!P || !P.nextEp) return;
    const e = P.el;
    const n = P.nextEp;
    const auto = BRI.storage.getSettings().autoplayNext;
    let left = 8;
    const paint = () => { e.nextText.textContent = auto ? `T${n.season}:E${n.episode} começa em ${left}s` : `T${n.season}:E${n.episode} está pronto.`; };
    paint();
    e.nextOverlay.hidden = false;
    clearInterval(P.nextTimer);
    if (auto) {
      P.nextTimer = setInterval(() => {
        if (!P) return;
        left -= 1;
        if (left <= 0) { hideNext(); goNext(); } else paint();
      }, 1000);
    }
    setTimeout(() => e.nextGo.focus({ preventScroll: true }), 50);
  }
  function hideNext() {
    if (!P) return;
    clearInterval(P.nextTimer);
    P.el.nextOverlay.hidden = true;
  }

  /* ---------- controles: mostrar/ocultar ---------- */
  function showControls() {
    if (!P) return;
    setFlag('controls-on', true);
    clearTimeout(P.hideTimer);
    const v = P.el.video;
    if (!v.paused && !P.menuKind && P.el.error.hidden) {
      P.hideTimer = setTimeout(() => { if (P && !P.menuKind) setFlag('controls-on', false); }, 3200);
    }
  }
  function hideControls() { if (P && !P.menuKind && !P.el.video.paused) setFlag('controls-on', false); }

  /* ---------- menus (legendas / velocidade e qualidade) ---------- */
  function closeMenu() {
    if (!P) return;
    P.menuKind = null;
    P.el.menu.hidden = true;
    clear(P.el.menu);
  }

  function menuGroup(title, items) {
    return h('div', { class: 'menu-group', role: 'group', 'aria-label': title },
      h('p', { class: 'menu-title' }, title),
      items.map((it) => h('button', {
        class: 'menu-item' + (it.active ? ' active' : ''), type: 'button', role: 'menuitemradio', 'aria-checked': it.active ? 'true' : 'false',
        onClick: () => { it.onSelect(); closeMenu(); showControls(); }
      }, h('span', { class: 'menu-check' }, it.active ? icon('check') : null), it.label)));
  }

  function openMenu(kind) {
    if (!P) return;
    if (P.menuKind === kind) { closeMenu(); return; }
    const v = P.el.video;
    clear(P.el.menu);
    P.menuKind = kind;
    if (kind === 'subs') {
      const tracks = Array.from(v.textTracks).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
      const showing = tracks.find((t) => t.mode === 'showing');
      P.el.menu.appendChild(menuGroup('Legendas', [
        { label: 'Desativadas', active: !showing, onSelect: () => tracks.forEach((t) => { t.mode = 'disabled'; }) },
        ...tracks.map((t, i) => ({ label: t.label || `Legenda ${i + 1}`, active: t === showing, onSelect: () => tracks.forEach((x) => { x.mode = x === t ? 'showing' : 'disabled'; }) }))
      ]));
    } else {
      if (!P.live) {
        P.el.menu.appendChild(menuGroup('Velocidade', SPEEDS.map((s) => ({
          label: s === 1 ? 'Normal' : `${s}x`, active: v.playbackRate === s, onSelect: () => { v.playbackRate = s; }
        }))));
      }
      if (P.hls && P.levels.length > 1) {
        const cur = P.hls.autoLevelEnabled ? -1 : P.hls.currentLevel;
        const levels = P.levels.slice().sort((a, b) => (b.height || b.bitrate) - (a.height || a.bitrate));
        P.el.menu.appendChild(menuGroup('Qualidade', [
          { label: 'Automática', active: cur === -1, onSelect: () => { P.hls.currentLevel = -1; } },
          ...levels.map((l) => ({ label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)} kbps`, active: cur === l.index, onSelect: () => { P.hls.currentLevel = l.index; } }))
        ]));
      }
    }
    P.el.menu.hidden = false;
    setFlag('controls-on', true);
    const first = P.el.menu.querySelector('.menu-item.active') || P.el.menu.querySelector('.menu-item');
    if (first) first.focus({ preventScroll: true });
  }

  /* =====================================================================
   * Ligação dos eventos
   * ===================================================================== */
  function bind() {
    const e = P.el, v = e.video;
    const saveVolume = debounce(() => BRI.storage.saveSettings({ volume: v.volume, muted: v.muted }), 400);

    /* vídeo */
    on(v, 'loadedmetadata', () => {
      if (!P) return;
      clearTimeout(P.loadTimer);
      const t = restoreProgress();
      if (t > 0) {
        v.currentTime = t;
        toast(`Retomando de ${formatTime(t)}`, { action: { label: 'Do início', onClick: () => { if (P) P.el.video.currentTime = 0; } } });
      }
      if (BRI.storage.getSettings().subtitlesDefault) {
        const first = Array.from(v.textTracks).find((x) => x.kind === 'subtitles' || x.kind === 'captions');
        if (first) first.mode = 'showing';
      }
      paintMenuButtons();
      updateState();
    });
    on(v, 'loadeddata', () => { if (P) clearTimeout(P.loadTimer); });
    on(v, 'canplay', () => { setFlag('is-loading', false); updateState(); });
    on(v, 'playing', () => {
      if (!P) return;
      clearTimeout(P.loadTimer);
      setFlag('is-loading', false);
      setFlag('has-error', false);
      e.error.hidden = true;
      markStarted();
      requestWake();
      updateState();
      showControls();
    });
    on(v, 'waiting', () => { if (P && P.mediaActive && !v.paused) setFlag('is-loading', true); });
    on(v, 'pause', () => { releaseWake(); saveProgress(true); updateState(); setFlag('controls-on', true); });
    on(v, 'play', updateState);
    on(v, 'timeupdate', () => { updateState(); saveProgress(false); });
    on(v, 'progress', updateState);
    on(v, 'durationchange', updateState);
    on(v, 'volumechange', () => { updateState(); e.vol.value = String(Math.round((v.muted ? 0 : v.volume) * 100)); saveVolume(); });
    on(v, 'ended', () => { P.endedFlag = true; releaseWake(); saveProgress(true); updateState(); if (P.nextEp) showNext(); });
    on(v, 'error', () => {
      if (!P || !P.mediaActive) return;
      if (P.hls) return; // erros do HLS.js são tratados pelos eventos dele
      checkError({ kind: 'media', code: v.error ? v.error.code : 0, detail: v.error && v.error.message });
    });

    /* botões */
    e.playBtn.addEventListener('click', togglePlay);
    e.bigPlay.addEventListener('click', togglePlay);
    e.rewBtn.addEventListener('click', () => skip(-10));
    e.fwdBtn.addEventListener('click', () => skip(10));
    e.volBtn.addEventListener('click', toggleMute);
    e.vol.addEventListener('input', () => { v.volume = e.vol.value / 100; v.muted = v.volume === 0; });
    e.fsBtn.addEventListener('click', toggleFullscreen);
    e.nextEpBtn.addEventListener('click', goNext);
    e.prevCh.addEventListener('click', () => zap(-1));
    e.nextCh.addEventListener('click', () => zap(1));
    e.subsBtn.addEventListener('click', () => openMenu('subs'));
    e.setBtn.addEventListener('click', () => openMenu('set'));
    e.nextGo.addEventListener('click', () => { hideNext(); goNext(); });
    e.nextCancel.addEventListener('click', hideNext);

    e.seek.addEventListener('input', () => {
      P.seeking = true;
      const dur = v.duration;
      if (isFinite(dur)) e.time.textContent = `${formatTime((e.seek.value / 1000) * dur)} / ${formatTime(dur)}`;
    });
    e.seek.addEventListener('change', () => {
      const dur = v.duration;
      if (isFinite(dur)) v.currentTime = (e.seek.value / 1000) * dur;
      P.seeking = false;
    });

    /* toque / clique na tela */
    on(e.root, 'pointerup', (ev) => {
      if (ev.target.closest('.player-controls, .player-top, .player-menu, .player-error, .player-next, .player-bigplay, .player-iframe')) return;
      if (P.menuKind) { closeMenu(); return; }
      if (ev.pointerType === 'touch') {
        if (e.root.classList.contains('controls-on') && !v.paused) setFlag('controls-on', false); else showControls();
      } else togglePlay();
    });
    on(e.root, 'dblclick', (ev) => { if (!ev.target.closest('.player-controls, .player-menu, .player-error, .player-next')) toggleFullscreen(); });
    on(e.root, 'mousemove', showControls);
    on(e.root, 'touchstart', showControls, { passive: true });
    on(e.root, 'focusin', showControls);

    /* teclado */
    on(document, 'keydown', (ev) => {
      if (!P || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (document.body.classList.contains('modal-open')) return;
      const tag = ev.target && ev.target.tagName;
      if (ev.key === 'Escape') { if (P.menuKind) { closeMenu(); ev.preventDefault(); } return; }
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const onButton = tag === 'BUTTON' || tag === 'A';
      switch (ev.key) {
        case ' ': if (onButton) return; togglePlay(); break;
        case 'k': togglePlay(); break;
        case 'ArrowRight': skip(10); break;
        case 'ArrowLeft': skip(-10); break;
        case 'ArrowUp': v.volume = Math.min(1, v.volume + 0.1); v.muted = false; break;
        case 'ArrowDown': v.volume = Math.max(0, v.volume - 0.1); break;
        case 'f': toggleFullscreen(); break;
        case 'm': toggleMute(); break;
        case 'c': { const t = Array.from(v.textTracks).find((x) => x.kind === 'subtitles' || x.kind === 'captions'); if (t) t.mode = t.mode === 'showing' ? 'disabled' : 'showing'; break; }
        case 'n': if (P.nextEp) goNext(); break;
        default: return;
      }
      ev.preventDefault();
      showControls();
    });

    on(document, 'fullscreenchange', () => {
      if (!P) return;
      const fs = !!document.fullscreenElement;
      setIcon(e.fsBtn, fs ? 'minimize' : 'maximize');
      e.fsBtn.setAttribute('aria-label', fs ? 'Sair da tela cheia' : 'Tela cheia');
    });
    on(document, 'visibilitychange', () => { if (document.hidden) saveProgress(true); else if (!v.paused) requestWake(); });
    on(global, 'pagehide', () => saveProgress(true));
  }

  /* =====================================================================
   * Rotas
   * ===================================================================== */
  const meta = { name: 'player', nav: null, title: 'Reproduzindo' };
  BRI.nav.route('/assistir/filme/:id', meta, (ctx, p) => open(ctx, { kind: 'movie', id: parseInt(p.id, 10) }));
  BRI.nav.route('/assistir/serie/:id/:season/:episode', meta, (ctx, p) =>
    open(ctx, { kind: 'episode', id: parseInt(p.id, 10), season: parseInt(p.season, 10), episode: parseInt(p.episode, 10) }));
  BRI.nav.route('/assistir/canal/:id', meta, (ctx, p) => open(ctx, { kind: 'channel', id: p.id }));

  BRI.player = { start: open, stop, switchSource, checkError, saveProgress, restoreProgress, updateState };
})(window);
