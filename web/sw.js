// Service worker: guarda apenas o "casco" do app (HTML, CSS, JS, ícones).
// Nunca guarda respostas da API: dados financeiros não ficam em cache no aparelho.

const VERSION = 'md-v2';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/api.js',
  './js/ui.js',
  './js/config.js',
  './js/mock-data.js',
  './assets/icons/icon-192.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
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
  // Rede primeiro (sempre a versão mais nova), cache como fallback offline.
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request)),
  );
});
