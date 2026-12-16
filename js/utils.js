/* utils.js — helpers de DOM seguro, formatação, ícones, toasts e modais.
 * Todo conteúdo externo entra no DOM via textContent/atributos (nunca innerHTML) para evitar XSS. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});

  /* ---------- DOM ---------- */
  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  /** h('div', {class:'x', onClick: fn, dataset:{a:1}}, 'texto', outroNo) */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'text') el.textContent = v;
        else if (k.length > 2 && k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      }
    }
    return append(el, children);
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------- Ícones (SVG construído por DOM, sem innerHTML) ---------- */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    play: 'M6 3.5l14 8.5-14 8.5V3.5z',
    pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    plus: 'M12 5v14M5 12h14',
    check: 'M20 6L9 17l-5-5',
    search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM21 21l-4.35-4.35',
    home: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10',
    film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
    tv: 'M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM17 2l-5 5-5-5',
    layers: 'M12 2l10 5-10 5L2 7l10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
    bookmark: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
    settings: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
    'arrow-left': 'M19 12H5M12 19l-7-7 7-7',
    'chevron-left': 'M15 18l-6-6 6-6',
    'chevron-right': 'M9 18l6-6-6-6',
    x: 'M18 6L6 18M6 6l12 12',
    star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
    trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6',
    maximize: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3',
    minimize: 'M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3',
    volume: 'M11 5L6 9H2v6h4l5 4V5zM19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07',
    mute: 'M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6',
    next: 'M5 4l10 8-10 8V4zM19 5v14',
    prev: 'M19 20L9 12l10-8v16zM5 19V5',
    captions: 'M3 5h18v14H3zM7 12h3M14 12h3M7 15h5M15 15h3',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    heart: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z',
    rewind: 'M1 4v6h6M3.51 15a9 9 0 1 0 2.13-9.36L1 10',
    forward: 'M23 4v6h-6M20.49 15a9 9 0 1 1-2.13-9.36L23 10',
    gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
    external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'
  };
  const FILLED = new Set(['play', 'pause', 'next', 'prev']);

  function icon(name, opts) {
    opts = opts || {};
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'icon' + (opts.class ? ' ' + opts.class : ''));
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICONS[name] || ICONS.info);
    if (opts.fill || FILLED.has(name)) {
      path.setAttribute('fill', 'currentColor');
      path.setAttribute('stroke', name === 'next' || name === 'prev' ? 'currentColor' : 'none');
      path.setAttribute('stroke-width', '2');
      path.setAttribute('stroke-linejoin', 'round');
    } else {
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
    }
    svg.appendChild(path);
    return svg;
  }

  /** Preenche <span data-icon="nome"> estáticos do HTML. */
  function hydrateIcons(root) {
    $$('[data-icon]', root).forEach((el) => {
      if (el.firstChild) return;
      el.appendChild(icon(el.getAttribute('data-icon')));
    });
  }

  /* ---------- Funções gerais ---------- */
  function debounce(fn, ms) {
    let t = null;
    const d = (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
    d.cancel = () => clearTimeout(t);
    d.flush = (...args) => { clearTimeout(t); fn(...args); };
    return d;
  }

  function throttle(fn, ms) {
    let last = 0, timer = null;
    return (...args) => {
      const now = Date.now();
      const left = ms - (now - last);
      if (left <= 0) {
        clearTimeout(timer); timer = null; last = now; fn(...args);
      } else if (!timer) {
        timer = setTimeout(() => { timer = null; last = Date.now(); fn(...args); }, left);
      }
    };
  }

  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    sec = Math.floor(sec);
    const hh = Math.floor(sec / 3600);
    const mm = Math.floor((sec % 3600) / 60);
    const ss = sec % 60;
    const p = (n) => String(n).padStart(2, '0');
    return hh > 0 ? `${hh}:${p(mm)}:${p(ss)}` : `${mm}:${p(ss)}`;
  }

  function formatRuntime(min) {
    min = Number(min);
    if (!min || min < 1) return '';
    const hh = Math.floor(min / 60);
    const mm = Math.round(min % 60);
    if (hh && mm) return `${hh}h ${mm}min`;
    if (hh) return `${hh}h`;
    return `${mm}min`;
  }

  function yearOf(dateStr) {
    const m = /^(\d{4})/.exec(dateStr || '');
    return m ? m[1] : '';
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T12:00:00');
    if (isNaN(d)) return '';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function displayName(type, code) {
    if (!code) return '';
    try {
      const dn = new Intl.DisplayNames(['pt-BR'], { type });
      return dn.of(code) || code;
    } catch (e) { return code; }
  }
  const languageName = (code) => displayName('language', code);
  const regionName = (code) => displayName('region', code);

  /** Valida URL de mídia. Aceita https (e http apenas quando o próprio site roda em http, ex.: localhost). */
  function safeUrl(raw) {
    if (typeof raw !== 'string') return null;
    const s = raw.trim();
    if (!s || s.length > 2048) return null;
    try {
      const u = new URL(s, global.location.href);
      const okProto = u.protocol === 'https:' || (u.protocol === 'http:' && global.location.protocol !== 'https:');
      return okProto ? u.href : null;
    } catch (e) { return null; }
  }

  const scriptPromises = new Map();
  function loadScript(url) {
    if (scriptPromises.has(url)) return scriptPromises.get(url);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { scriptPromises.delete(url); reject(new Error('Falha ao carregar ' + url)); };
      document.head.appendChild(s);
    });
    scriptPromises.set(url, p);
    return p;
  }

  function parseQuery(qs) {
    const out = {};
    if (!qs) return out;
    for (const [k, v] of new URLSearchParams(qs)) out[k] = v;
    return out;
  }
  function buildQuery(obj) {
    const sp = new URLSearchParams();
    Object.entries(obj || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') sp.set(k, v); });
    const s = sp.toString();
    return s ? '?' + s : '';
  }

  function downloadJSON(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function isAbort(err) {
    return !!err && (err.name === 'AbortError' || err.code === 'ABORT');
  }

  /* ---------- Toast ---------- */
  function toast(message, opts) {
    opts = opts || {};
    const root = $('#toasts');
    if (!root) return { close() {} };
    const el = h('div', { class: 'toast' + (opts.type ? ' toast-' + opts.type : ''), role: 'status' },
      h('span', { class: 'toast-msg' }, message));
    let timer = null;
    const close = () => {
      clearTimeout(timer);
      el.classList.add('out');
      setTimeout(() => el.remove(), 250);
    };
    if (opts.action) {
      el.appendChild(h('button', {
        class: 'toast-action', type: 'button',
        onClick: () => { try { opts.action.onClick(); } finally { close(); } }
      }, opts.action.label));
    }
    root.appendChild(el);
    while (root.children.length > 3) root.firstChild.remove();
    timer = setTimeout(close, opts.duration || 4200);
    return { close };
  }

  /* ---------- Modal ---------- */
  function modal(opts) {
    opts = opts || {};
    const root = $('#modal-root');
    const previouslyFocused = document.activeElement;
    let closed = false;

    const closeBtn = h('button', { class: 'icon-btn modal-close', type: 'button', 'aria-label': 'Fechar' }, icon('x'));
    const box = h('div', {
      class: 'modal-box' + (opts.className ? ' ' + opts.className : ''),
      role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || 'Janela', tabindex: '-1'
    },
      h('div', { class: 'modal-head' }, h('h2', { class: 'modal-title' }, opts.title || ''), closeBtn),
      h('div', { class: 'modal-body' }, opts.content || null)
    );
    const backdrop = h('div', { class: 'modal-backdrop' }, box);

    function close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.classList.add('out');
      setTimeout(() => backdrop.remove(), 180);
      document.body.classList.remove('modal-open');
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus({ preventScroll: true });
      if (opts.onClose) opts.onClose(result);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Tab') {
        const f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', box).filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    closeBtn.addEventListener('click', () => close());
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
    document.addEventListener('keydown', onKey, true);
    root.appendChild(backdrop);
    document.body.classList.add('modal-open');
    setTimeout(() => (opts.focus || closeBtn).focus({ preventScroll: true }), 30);
    return { close, box };
  }

  function confirmDialog(message, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      let m;
      const ok = h('button', { class: 'btn btn-primary', type: 'button', onClick: () => { resolve(true); m.close(true); } }, opts.okLabel || 'Confirmar');
      const cancel = h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => m.close(false) }, 'Cancelar');
      m = modal({
        title: opts.title || 'Confirmar',
        className: 'modal-sm',
        content: h('div', null, h('p', { class: 'modal-text' }, message), h('div', { class: 'modal-actions' }, cancel, ok)),
        focus: cancel,
        onClose: (r) => { if (r !== true) resolve(false); }
      });
    });
  }

  BRI.utils = {
    h, append, clear, $, $$, icon, hydrateIcons, debounce, throttle, clamp, sleep,
    formatTime, formatRuntime, yearOf, formatDate, languageName, regionName,
    safeUrl, loadScript, parseQuery, buildQuery, downloadJSON, isAbort,
    toast, modal, confirm: confirmDialog
  };
})(window);
