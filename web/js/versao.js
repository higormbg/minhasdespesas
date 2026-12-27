// Versão do app. O app guarda o "casco" (HTML, CSS, JS) no aparelho para abrir na hora. Quando
// sai versão nova, o app descobre sozinho (ao abrir, ao voltar para ele e a cada 30 min) e mostra
// a barra "Atualizar"; o toque baixa a versão nova e recarrega, sem fechar e abrir o app.

import { CONFIG } from './config.js?v=1.31.1';
import { toast } from './ui.js?v=1.31.1';
import { registrarAcoes } from './nucleo.js?v=1.31.1';

/** Versão publicada no site, lida do sw.js direto do servidor (o ?t= fura o cache da CDN). */
async function versaoPublicada() {
  const res = await fetch(`./sw.js?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(String(res.status));
  const m = (await res.text()).match(/const VERSION = 'md-([\d.]+)'/);
  return m ? m[1] : null;
}

function maisNova(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

function mostrarBarra(alvo) {
  let bar = document.querySelector('.update-bar');
  if (!bar) {
    bar = document.createElement('button');
    bar.className = 'update-bar';
    document.body.appendChild(bar);
  }
  bar.dataset.action = 'update-app';
  bar.dataset.alvo = alvo || '';
  bar.textContent = alvo ? `Versão ${alvo} disponível · toque para atualizar` : 'Nova versão disponível · toque para atualizar';
}

let ultimaConferencia = 0;

let ultimaPublicada = null;

export async function conferirVersao({ silencioso }) {
  if (CONFIG.MODE !== 'live' || location.protocol !== 'https:') return;
  if (silencioso && Date.now() - ultimaConferencia < 60 * 1000) {
    const dd = document.getElementById('ver-pub');
    if (dd && ultimaPublicada) dd.textContent = ultimaPublicada;
    return;
  }
  ultimaConferencia = Date.now();
  let pub = null;
  try { pub = await versaoPublicada(); } catch { /* sem rede */ }
  if (pub) ultimaPublicada = pub;
  const dd = document.getElementById('ver-pub');
  if (dd) dd.textContent = pub || 'sem conexão';
  if (pub && maisNova(pub, CONFIG.VERSION)) {
    mostrarBarra(pub);
    if (!silencioso) toast(`Versão ${pub} disponível.`);
  } else if (!silencioso) {
    toast(pub ? 'O app já está na versão mais recente.' : 'Sem conexão para conferir.');
  }
}

/** Pergunta ao service worker ativo qual versão ele guardou. */
function versaoDoSW() {
  const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
  if (!sw) return Promise.resolve(null);
  return new Promise((resolve) => {
    const t = setTimeout(() => { navigator.serviceWorker.removeEventListener('message', ouvir); resolve(null); }, 1500);
    function ouvir(ev) {
      if (!ev.data || !ev.data.version) return;
      clearTimeout(t);
      navigator.serviceWorker.removeEventListener('message', ouvir);
      resolve(ev.data.version.replace('md-', ''));
    }
    navigator.serviceWorker.addEventListener('message', ouvir);
    sw.postMessage('version');
  });
}

let atualizando = false;

async function atualizarVersao(alvo) {
  if (atualizando) return;
  atualizando = true;
  const bar = document.querySelector('.update-bar');
  if (bar) { bar.disabled = true; bar.textContent = 'Baixando a versão nova…'; }
  try { alvo = alvo || await versaoPublicada(); } catch { /* segue sem alvo */ }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      // 1) Caminho normal: o service worker novo baixa tudo, assume a página e recarregamos.
      const ja = await versaoDoSW();
      if (!(alvo && ja === alvo)) {
        const assumiu = new Promise((resolve) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true });
          setTimeout(() => resolve(false), 20000);
        });
        await reg.update();
        await assumiu;
      }
      // Se já recarregou uma vez para esta versão e a tela seguiu na antiga, vai direto ao plano B.
      const chave = `md_upd_${alvo || 'x'}`;
      let tentou = false;
      try { tentou = Boolean(sessionStorage.getItem(chave)); sessionStorage.setItem(chave, '1'); } catch { /* sem storage */ }
      if (!tentou && (!alvo || (await versaoDoSW()) === alvo)) { location.reload(); return; }
    }
  } catch { /* cai no plano B */ }
  // 2) Plano B: apaga o casco guardado (só o deste app) e baixa tudo de novo do servidor.
  try { for (const k of await caches.keys()) if (k.startsWith('md-')) await caches.delete(k); } catch { /* sem cache */ }
  try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.unregister(); } catch { /* sem SW */ }
  location.replace(`${location.pathname}?v=${encodeURIComponent(alvo || Date.now())}${location.hash}`);
}

/** Registra o service worker e passa a conferir versão nova (chamado uma vez pelo app.js). */
export function iniciarVersao() {
  if (!('serviceWorker' in navigator && location.protocol === 'https:')) return;
  const tinhaVersao = Boolean(navigator.serviceWorker.controller);
  const aberto = Date.now();
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!tinhaVersao || atualizando) return;
    // Versão nova chegou logo na abertura: recarrega sozinho, antes de a pessoa começar a usar.
    if (Date.now() - aberto < 8000 && !sessionStorage.getItem('md_auto_reload')) {
      try { sessionStorage.setItem('md_auto_reload', '1'); } catch { /* sem storage */ }
      location.reload();
      return;
    }
    mostrarBarra(null);
  });
  // Rede de segurança: a tela roda o código de uma versão e o service worker já é de outra.
  versaoDoSW().then((v) => {
    if (!v || v === CONFIG.VERSION) return;
    const chave = `md_ver_reload_${v}`;
    try { if (sessionStorage.getItem(chave)) { mostrarBarra(v); return; } sessionStorage.setItem(chave, '1'); } catch { return; }
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // No iPhone o app fica em segundo plano e não recarrega: confere ao voltar para ele.
    const conferir = () => { reg.update().catch(() => {}); conferirVersao({ silencioso: true }); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') conferir(); });
    setInterval(conferir, 30 * 60 * 1000);
    conferir();
  }).catch(() => { /* sem SW */ });
  // Veio de uma atualização forçada (?v=): limpa o endereço.
  if (/[?&]v=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
}

registrarAcoes('click', {
  'update-app': (el) => atualizarVersao(el.dataset.alvo),
  'check-update': async (el) => {
    el.disabled = true;
    await conferirVersao({ silencioso: false });
    if (el.isConnected) el.disabled = false;
  },
});
