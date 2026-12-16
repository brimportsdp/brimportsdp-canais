/* sw.js — Service Worker do BRIMPORTSDP CANAIS
 * - Guarda o "esqueleto" do app (HTML/CSS/JS/ícones) para abrir mesmo sem internet.
 * - data/*.json: sempre tenta a rede primeiro (para você atualizar canais/fontes) e usa o cache só se estiver offline.
 * - Capas e banners do TMDB: cache com limite.
 * - NUNCA guarda: chamadas à API do TMDB, vídeos, playlists HLS, segmentos ou qualquer pedido com Range.
 * Para forçar atualização dos arquivos do app, aumente o número em CACHE_VERSION. */
const CACHE_VERSION = 'v1.0.0';
const SHELL_CACHE = `bri-shell-${CACHE_VERSION}`;
const IMG_CACHE = `bri-img-${CACHE_VERSION}`;
const IMG_LIMIT = 150;

const SHELL = [
  './', 'index.html', 'manifest.json',
  'css/style.css', 'css/responsive.css',
  'js/config.js', 'js/utils.js', 'js/storage.js', 'js/api.js', 'js/sources.js', 'js/ui.js',
  'js/navigation.js', 'js/favorites.js', 'js/catalog.js', 'js/series.js', 'js/channels.js',
  'js/search.js', 'js/player.js', 'js/settings.js', 'js/app.js',
  'assets/logo.png', 'assets/favicon.png',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bri-') && k !== SHELL_CACHE && k !== IMG_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trimCache(name, limit) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > limit) await Promise.all(keys.slice(0, keys.length - limit).map((k) => cache.delete(k)));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return;           // vídeo/áudio: deixa passar direto
  if (req.destination === 'video' || req.destination === 'audio') return;

  const url = new URL(req.url);

  // Imagens do TMDB: stale-while-revalidate com limite
  if (url.hostname === 'image.tmdb.org') {
    event.respondWith((async () => {
      const cache = await caches.open(IMG_CACHE);
      const cached = await cache.match(req);
      const net = fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) { cache.put(req, res.clone()).then(() => trimCache(IMG_CACHE, IMG_LIMIT)); }
        return res;
      }).catch(() => cached);
      return cached || net;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return; // API do TMDB, CDN, streams: nada de cache

  // Fontes e canais: rede primeiro
  if (url.pathname.includes('/data/')) {
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // Navegação: devolve o index em cache se estiver offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Arquivos do app: usa o cache e atualiza em segundo plano
  event.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(SHELL_CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
