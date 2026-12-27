// Service worker: guarda apenas o "casco" do app (HTML, CSS, JS, ícones).
// Nunca guarda respostas da API: dados financeiros não ficam em cache no aparelho.

// Mantenha igual a CONFIG.VERSION (js/config.js). Mudar este valor publica uma versão nova.
const VERSION = 'md-1.31.1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './css/telas.css',
  './fonts/inter.woff2',
  './js/app.js',
  './js/nucleo.js',
  './js/blocos.js',
  './js/api.js',
  './js/ui.js',
  './js/config.js',
  './js/lock.js',
  './js/porque.js',
  './js/versao.js',
  './js/tela-inicio.js',
  './js/tela-relatorios.js',
  './js/relatorio-ano.js',
  './js/graficos.js',
  './js/tela-lancamentos.js',
  './js/tela-investimentos.js',
  './js/tela-previsto.js',
  './js/tela-analise.js',
  './js/tela-novo.js',
  './js/tela-mais.js',
  './js/explica.js',
  './js/edita.js',
  './js/analise.js',
  './js/lidos.js',
  './js/rentabilidade.js',
  './assets/icons/icon-192.png',
  './assets/icons/apple-touch-icon.png',
];

// Busca cada arquivo direto do servidor. O "?v=" fura o cache da CDN do GitHub Pages, que pode
// entregar a versão anterior por alguns minutos depois de publicar; sem isso a versão nova
// guardava arquivos velhos e só aparecia depois de fechar e abrir o app.
async function fresh(url) {
  const res = await fetch(new Request(`${url}${url.includes('?') ? '&' : '?'}v=${VERSION}`, { cache: 'reload' }));
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const files = await Promise.all(SHELL.map(async (u) => [u, await fresh(u)]));
    // Confere se o config.js baixado é mesmo desta versão; se não for, a instalação falha
    // e o navegador tenta de novo mais tarde, em vez de guardar arquivos velhos.
    const cfg = files.find(([u]) => u === './js/config.js')[1];
    if (!(await cfg.clone().text()).includes(`'${VERSION.replace('md-', '')}'`)) throw new Error('config.js desatualizado');
    const cache = await caches.open(VERSION);
    await Promise.all(files.map(([u, res]) => cache.put(u, res)));
    await self.skipWaiting();
  })());
});

// O app pergunta a versão do service worker para conferir se está rodando o código certo.
self.addEventListener('message', (event) => {
  if (event.data === 'version' && event.source) event.source.postMessage({ version: VERSION });
});

// Os outros apps moram no mesmo endereço e dividem este espaço: só apaga o que é deste app (md-).
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('md-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Só intercepta GET do próprio site. API (outro domínio) passa direto, sem cache.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Conferência de versão (sw.js?t=…) vai sempre ao servidor.
  if (url.pathname.endsWith('/sw.js')) return;
  // Cache primeiro: o casco desta versão foi baixado inteiro na instalação e não é mais
  // sobrescrito. (Antes, uma cópia antiga do navegador podia voltar para o cache depois de
  // atualizar, e o app abria na versão anterior até fechar e abrir de novo.)
  event.respondWith(caches.open(VERSION).then(async (cache) => {
    const cached = await cache.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    return fetch(event.request);
  }));
});

// Aviso do termômetro (Web Push). A notificação chega sem conteúdo, de propósito: nenhum valor
// passa pelo serviço de push da Apple/Google. O texto é fixo e os detalhes aparecem no app.
self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification('Minhas Despesas', {
    body: 'O termômetro do casal mudou. Toque para ver.',
    icon: './assets/icons/icon-192.png',
    badge: './assets/icons/icon-192.png',
    tag: 'termometro',
    data: { url: './#/inicio' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const alvo = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aberta = janelas.find((c) => c.url.startsWith(self.registration.scope));
    if (aberta) { await aberta.focus(); if ('navigate' in aberta) await aberta.navigate(alvo).catch(() => {}); return; }
    await self.clients.openWindow(alvo);
  })());
});
