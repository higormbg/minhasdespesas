// Casco do app: login, bloqueio, roteador (carrega cada tela sob demanda) e eventos globais.
// As telas ficam em tela-*.js; o que é compartilhado, em nucleo.js e blocos.js.

import { CONFIG } from './config.js?v=1.30.1';
import { api } from './api.js?v=1.30.1';
import { lock } from './lock.js?v=1.30.1';
import { esc, icon, toast, setHidden } from './ui.js?v=1.30.1';
import { ligarPorque } from './porque.js?v=1.30.1';
import {
  parseRoute, PRIVACY_KEY, prefSet, hojeLocal, state, $view, $topbar, $tabbar, renderTopbar, mount, card, skeleton, registrarAcoes, acaoDe, nav,
} from './nucleo.js?v=1.30.1';
import { iniciarVersao } from './versao.js?v=1.30.1';

// Plataforma: o layout vem do CSS (tamanho da tela e tipo de toque). Estas classes só ajustam
// detalhes do iPhone/iPad (Safari) e do app instalado na tela de início.
(() => {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  document.documentElement.classList.toggle('is-ios', ios);
  document.documentElement.classList.toggle('is-standalone', instalado);
})();
// Estilos das telas de detalhe (css/telas.css): chegam logo depois da abertura, sem travar o Início.
(() => {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = `css/telas.css?v=${CONFIG.VERSION}`;
  document.head.appendChild(l);
})();
const $banner = document.getElementById('banner');

const TABS = [
  { route: 'inicio', label: 'Início', icon: 'home' },
  { route: 'relatorios', label: 'Relatórios', icon: 'chart' },
  { route: 'investimentos', label: 'Investir', icon: 'invest' },
  { route: 'previsto', label: 'Previsto', icon: 'calendar' },
  { route: 'analise', label: 'Análise', icon: 'pulse' },
  { route: 'mais', label: 'Mais', icon: 'more' },
];

function renderTabbar(active) {
  if (active === 'gastos' || active === 'lancamentos') active = 'relatorios';
  $tabbar.innerHTML = `<span class="brand side-brand desk-only"><span class="brand-mark">${icon('chart')}</span>${esc(CONFIG.APP_NAME)}</span>` + TABS.map((t) => `<a href="#/${t.route}" class="tab ${active === t.route ? 'is-active' : ''}" ${active === t.route ? 'aria-current="page"' : ''}>${icon(t.icon)}<span>${t.label}</span></a>`).join('');
}

function viewLogin() {
  document.body.classList.add('is-login');
  toggleFab(false);
  $topbar.innerHTML = '';
  $tabbar.innerHTML = '';
  $view.innerHTML = `
    <div class="login">
      <div class="login-logo">${icon('chart', 'ico ico-xl')}</div>
      <h1>${esc(CONFIG.APP_NAME)}</h1>
      <p class="muted">Finanças da casa, num lugar só.</p>
      ${CONFIG.MODE === 'demo'
        ? `<button class="btn btn-primary" data-action="login-demo">Entrar na demonstração</button>
           <p class="fine">Modo demonstração: todos os dados são fictícios.</p>`
        : `<div id="gsi-button"></div><p class="fine">${icon('lock', 'ico ico-sm')} Acesso restrito a usuários autorizados.</p>`}
      <p class="credit">v${esc(CONFIG.VERSION)}${CONFIG.AJUSTE ? ` · ajuste ${esc(CONFIG.AJUSTE)}` : ''} · Desenvolvido por ${esc(CONFIG.AUTHOR)}</p>
    </div>`;
  if (CONFIG.MODE === 'live') initGoogleSignIn();
}

function viewLock() {
  document.body.classList.add('is-login');
  toggleFab(false);
  $topbar.innerHTML = '';
  $tabbar.innerHTML = '';
  $view.innerHTML = `
    <div class="login">
      <div class="login-logo">${icon('lock', 'ico ico-xl')}</div>
      <h1>${esc(CONFIG.APP_NAME)}</h1>
      <p class="muted">App bloqueado.</p>
      <button class="btn btn-primary" data-action="unlock">Desbloquear com Face ID</button>
      <button class="btn btn-ghost btn-neutral" data-action="logout">Sair e entrar com o Google</button>
      <p class="credit">v${esc(CONFIG.VERSION)}${CONFIG.AJUSTE ? ` · ajuste ${esc(CONFIG.AJUSTE)}` : ''} · Desenvolvido por ${esc(CONFIG.AUTHOR)}</p>
    </div>`;
}

async function tryUnlock() {
  if (await lock.verify()) { await start(); return true; }
  return false;
}

function initGoogleSignIn() {
  if (!CONFIG.GOOGLE_CLIENT_ID) { toast('Client ID não configurado.'); return; }
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.async = true;
  script.onload = () => {
    window.google.accounts.id.initialize({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      callback: async ({ credential }) => {
        mount('<div class="loading" role="status"><span class="spinner"></span>Entrando…</div>');
        try { await api.loginWithGoogle(credential); lock.markUnlocked(); await start(); }
        catch (e) { viewLogin(); toast(e.code === 'FORBIDDEN' ? 'Este e-mail não tem acesso.' : 'Não foi possível entrar.'); }
      },
      ux_mode: 'popup',
    });
    window.google.accounts.id.renderButton(document.getElementById('gsi-button'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'pt-BR' });
  };
  document.head.appendChild(script);
}

// ---------- Telas (cada uma num arquivo, carregada na primeira vez que abre) ----------

const TELAS = {
  inicio: () => import('./tela-inicio.js?v=1.30.1'),
  relatorios: () => import('./tela-relatorios.js?v=1.30.1'),
  lancamentos: () => import('./tela-lancamentos.js?v=1.30.1'),
  investimentos: () => import('./tela-investimentos.js?v=1.30.1'),
  previsto: () => import('./tela-previsto.js?v=1.30.1'),
  analise: () => import('./tela-analise.js?v=1.30.1'),
  novo: () => import('./tela-novo.js?v=1.30.1'),
  mais: () => import('./tela-mais.js?v=1.30.1'),
};

/** Depois da primeira tela, baixa as outras em segundo plano: trocar de aba fica instantâneo. */
let preCarregou = false;
function preCarregarTelas() {
  if (preCarregou) return;
  preCarregou = true;
  const vai = () => Object.values(TELAS).forEach((f) => f().catch(() => { /* tenta de novo ao abrir */ }));
  if ('requestIdleCallback' in window) requestIdleCallback(vai, { timeout: 4000 }); else setTimeout(vai, 1500);
}

// ---------- Eventos ----------

ligarPorque();

// Um ouvinte por tipo de evento: cada tela registra as ações dela em nucleo.js (registrarAcoes).
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  const fn = el && acaoDe('click', el.dataset.action);
  if (fn) fn(el, ev);
});
['change', 'input'].forEach((tipo) => document.addEventListener(tipo, (ev) => {
  const el = ev.target;
  const fn = el.dataset && el.dataset.action && acaoDe(tipo, el.dataset.action);
  if (fn) fn(el, ev);
}));
document.addEventListener('submit', (ev) => {
  const f = ev.target.closest('[data-form]');
  const fn = f && acaoDe('submit', f.dataset.form);
  if (fn) fn(f, ev);
});

registrarAcoes('click', {
  'login-demo': async () => { await api.loginDemo(); await start(); },
  unlock: async (el) => {
    el.disabled = true;
    if (!(await tryUnlock())) { toast('Não foi possível confirmar. Tente de novo.'); if (el.isConnected) el.disabled = false; }
  },
  logout: async () => { await api.logout(); location.hash = ''; viewLogin(); },
  'month-prev': () => mudarMes(-1),
  'month-next': () => mudarMes(1),
  uso: (el) => { state.uso = el.dataset.value; route(); },
  back: () => { if (history.length > 1) history.back(); else location.hash = '#/inicio'; },
  reload: () => location.reload(),
  privacy: () => {
    state.hidden = !state.hidden;
    setHidden(state.hidden);
    document.body.classList.toggle('is-private', state.hidden);
    prefSet(PRIVACY_KEY, state.hidden ? '1' : '0');
    route({ keepScroll: true });
  },
  visao: async (el) => {
    if (api.visao() === el.dataset.value) return;
    api.setVisao(el.dataset.value);
    const { months, current } = await api.months(hojeLocal().slice(0, 7));
    state.months = months;
    if (!months.includes(state.month)) state.month = current;
    toast(el.dataset.value === 'compra' ? 'Cartão pela data da compra.' : 'Cartão pela data de pagamento da fatura.');
    route({ keepScroll: true });
  },
  refresh: async (el) => {
    el.disabled = true;
    try { await api.reload(); toast('Dados atualizados.'); } catch { toast('Não foi possível atualizar.'); }
    if (el.isConnected) el.disabled = false;
  },
});

function mudarMes(k) {
  const i = state.months.indexOf(state.month) + k;
  if (i >= 0 && i < state.months.length) { state.month = state.months[i]; route(); }
}

// Dados guardados abrem na hora; quando a API confirma algo novo, a tela atual se redesenha.
let avisouOffline = false;
api.onChange(async (type) => {
  document.body.classList.toggle('is-syncing', type === 'sync');
  if (type === 'auth') { viewLogin(); toast('Sua sessão expirou. Entre de novo.'); return; }
  if (type === 'offline') {
    if (!avisouOffline) { avisouOffline = true; toast('Sem conexão: mostrando os dados salvos.'); }
    return;
  }
  if (type !== 'data' || !api.isAuthenticated()) return;
  const { months, current } = await api.months(hojeLocal().slice(0, 7));
  const estavaNoAtual = state.month === current || state.month === state.months[state.months.length - 1];
  state.months = months;
  if (!months.includes(state.month) || estavaNoAtual) state.month = current;
  // Lançamentos: redesenha só a lista (mantém a busca digitada).
  if (parseRoute().route === 'lancamentos' && await (await TELAS.lancamentos()).atualizarLista()) return;
  route({ keepScroll: true });
});

window.addEventListener('hashchange', () => route());

async function route({ keepScroll = false } = {}) {
  if (!api.isAuthenticated()) return viewLogin();
  if (lock.isLocked()) return viewLock();
  document.body.classList.remove('is-login');
  const { route: r, param } = parseRoute();
  state.today = hojeLocal();
  // Virou o mês com o app aberto (ou voltando do segundo plano): quem estava no mês atual vai para o novo.
  const mesHoje = state.today.slice(0, 7);
  if (state.mesHoje && mesHoje !== state.mesHoje && state.months.length) {
    if (!state.months.includes(mesHoje)) state.months = [...state.months, mesHoje].sort();
    if (state.month === state.mesHoje) state.month = mesHoje;
  }
  state.mesHoje = mesHoje;
  // O layout do computador muda por tela (colunas, largura); no celular nada muda.
  $view.dataset.r = r || 'inicio';
  $view.dataset.s = String(param || '').split('/')[0];
  const larga = ['balanco', 'diario'].includes($view.dataset.s);
  $view.dataset.layout = ['inicio', 'investimentos', 'analise', 'gastos', 'mais'].includes($view.dataset.r)
    || ($view.dataset.r === 'relatorios' && !larga) ? 'cols' : 'single';
  renderTabbar(r);
  if (!api.isLoaded()) mount(skeleton());
  try {
    if (r === 'lancamentos') await (await TELAS.lancamentos()).viewLancamentos(param);
    else if (r === 'gastos' && param) await (await TELAS.relatorios()).viewCategoria(param);
    else if (r === 'gastos' || r === 'relatorios') await (await TELAS.relatorios()).viewRelatorios(param);
    else if (r === 'investimentos') await (await TELAS.investimentos()).viewInvestimentos(param);
    else if (r === 'previsto') await (await TELAS.previsto()).viewPrevisto();
    else if (r === 'analise') await (await TELAS.analise()).viewAnalise();
    else if (r === 'novo') await (await TELAS.novo()).abrirNovo();
    else if (r === 'mais') await (await TELAS.mais()).viewMais(param);
    else await (await TELAS.inicio()).viewHome();
    if (!keepScroll) window.scrollTo(0, 0);
    toggleFab(['inicio', 'relatorios', 'gastos', 'lancamentos'].includes(r));
    preCarregarTelas();
  } catch (e) {
    if (e.code === 'UNAUTHENTICATED') return viewLogin();
    mount(card('Algo deu errado', `<p class="muted">${esc(e.message)}</p>
      <button class="btn btn-primary btn-retry" data-action="reload">Tentar de novo</button>`));
  }
}
nav.route = route;

function toggleFab(show) {
  let fab = document.getElementById('fab');
  document.body.classList.toggle('has-fab', Boolean(show));
  if (!show) { if (fab) fab.hidden = true; return; }
  if (!fab) {
    fab = document.createElement('a');
    fab.id = 'fab';
    fab.className = 'fab';
    fab.href = '#/novo';
    fab.setAttribute('aria-label', 'Novo lançamento');
    fab.innerHTML = `${icon('plus')}<span class="fab-label">Novo lançamento</span>`;
    document.body.appendChild(fab);
  }
  fab.hidden = false;
}

async function start() {
  if (lock.isLocked()) {
    viewLock();
    api.months().catch(() => { /* adianta os dados por trás do bloqueio */ });
    tryUnlock(); // pede Face ID direto; se o sistema exigir um toque, fica o botão
    return;
  }
  // Mostra o "casco" na hora; os dados chegam depois (antes, a tela ficava vazia/preta).
  document.body.classList.remove('is-login');
  if (!api.isLoaded()) {
    renderTopbar({});
    renderTabbar(parseRoute().route);
    mount(skeleton());
  }
  const { months, current } = await api.months(hojeLocal().slice(0, 7));
  state.months = months;
  state.month = state.month || current;
  if (!location.hash) history.replaceState(null, '', '#/inicio');
  await route();
}

if (CONFIG.MODE === 'demo') $banner.hidden = false;

// Bloqueio: ao sair do app esconde o conteúdo (prévia do seletor de apps) e,
// se voltar depois de 5 minutos, pede Face ID de novo.
document.addEventListener('visibilitychange', () => {
  const hidden = document.visibilityState === 'hidden';
  document.body.classList.toggle('is-shielded', hidden && lock.enabled());
  if (lock.onVisibility(hidden) && api.isAuthenticated()) { start(); return; }
  // Voltou ao app em outro mês (aberto desde o dia 30, por exemplo): redesenha no mês novo.
  if (!hidden && api.isAuthenticated() && api.isLoaded() && !lock.isLocked() && state.mesHoje && hojeLocal().slice(0, 7) !== state.mesHoje) route({ keepScroll: true });
});

// Puxar para baixo para atualizar (no topo da tela).
(() => {
  const LIMIAR = 80;
  let y0 = null;
  let dy = 0;
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.setAttribute('aria-hidden', 'true');
  ind.innerHTML = '<span class="spinner"></span><span class="ptr-txt"></span>';
  document.body.appendChild(ind);
  const ativo = () => api.isAuthenticated() && !lock.isLocked() && !document.body.classList.contains('is-login') && CONFIG.MODE === 'live';
  const pinta = () => {
    const h = Math.min(dy / 2, 64);
    ind.style.transform = `translateY(${h}px)`;
    ind.style.opacity = String(Math.min(h / 40, 1));
    ind.querySelector('.ptr-txt').textContent = dy > LIMIAR ? 'Solte para atualizar' : 'Puxe para atualizar';
  };
  const reset = () => { y0 = null; dy = 0; ind.classList.remove('is-loading'); ind.style.transform = ''; ind.style.opacity = '0'; };
  window.addEventListener('touchstart', (e) => {
    y0 = window.scrollY <= 0 && ativo() && e.touches.length === 1 ? e.touches[0].clientY : null;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0 || window.scrollY > 0) { dy = 0; return; }
    pinta();
  }, { passive: true });
  window.addEventListener('touchend', async () => {
    if (y0 == null) return;
    const disparou = dy > LIMIAR;
    y0 = null;
    if (!disparou) return reset();
    ind.classList.add('is-loading');
    ind.querySelector('.ptr-txt').textContent = 'Atualizando…';
    try { await api.reload(); toast('Dados atualizados.'); } catch { toast('Não foi possível atualizar.'); }
    reset();
  }, { passive: true });
})();

// Botão + some ao rolar para baixo (não tapa valores) e volta ao rolar para cima.
(() => {
  let ultimo = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (Math.abs(y - ultimo) < 8) return;
    document.body.classList.toggle('fab-recolhe', y > ultimo && y > 120);
    ultimo = y;
  }, { passive: true });
  window.addEventListener('hashchange', () => document.body.classList.remove('fab-recolhe'));
})();

iniciarVersao();
api.isAuthenticated() ? start() : viewLogin();
