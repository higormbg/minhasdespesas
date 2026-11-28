// Service worker: guarda apenas o "casco" do app (HTML, CSS, JS, ícones).
// Nunca guarda respostas da API: dados financeiros não ficam em cache no aparelho.

// Mantenha igual a CONFIG.VERSION (js/config.js). Mudar este valor publica uma versão nova.
const VERSION = 'md-1.8.0';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/api.js',
  './js/ui.js',
  './js/config.js',
  './js/lock.js',
  './assets/icons/icon-192.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' garante que a versão nova venha da rede, não do cache HTTP.
  event.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Só intercepta GET do próprio site. API (outro domínio) passa direto, sem cache.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Cache primeiro (abre na hora) e atualiza o cache em segundo plano.
  event.respondWith(caches.open(VERSION).then(async (cache) => {
    const cached = await cache.match(event.request, { ignoreSearch: true });
    const network = fetch(event.request)
      .then((res) => { if (res.ok) cache.put(event.request, res.clone()); return res; })
      .catch(() => cached || Response.error());
    if (cached) { event.waitUntil(network); return cached; }
    return network;
  }));
});
