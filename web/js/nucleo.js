// Núcleo compartilhado pelas telas: estado, preferências, topo, montagem da tela, links e a
// central de ações (cada tela registra os botões dela; o app.js só despacha o evento).

import { CONFIG } from './config.js?v=1.28.0';
import { api } from './api.js?v=1.28.0';
import { esc, fmtMonthShort, icon, applyDims, setHidden } from './ui.js?v=1.28.0';
import { podarPorque } from './porque.js?v=1.28.0';

export function parseRoute() {
  const [route = 'inicio', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { route, param: rest.length ? decodeURIComponent(rest.join('/')) : null };
}

export const USOS = ['Todos', 'Comum', 'Higor', 'Ângela'];

export const PRIVACY_KEY = 'md_ocultar_valores';

export const prefGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

export const prefSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem storage */ } };

// Data de hoje no fuso do aparelho (toISOString é UTC: depois das 21h já virava o dia seguinte).
export function hojeLocal() {
  if (CONFIG.MODE === 'demo') return '2026-11-27';
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export const state = {
  months: [],
  month: null,
  uso: 'Todos',
  today: hojeLocal(),
  hidden: prefGet(PRIVACY_KEY) === '1',
  lancOrdem: prefGet('md_ordem_lanc') || 'recentes',
  catOrdem: prefGet('md_ordem_cat') || 'valor',
  prevTipo: '',
  rentModo: 'mes',
};

setHidden(state.hidden);
document.body.classList.toggle('is-private', state.hidden);

export const $view = document.getElementById('view');

export const $topbar = document.getElementById('topbar');

export const $tabbar = document.getElementById('tabbar');

export function renderTopbar({ title, back, monthPicker, usoChips, visao }) {
  const idx = state.months.indexOf(state.month);
  $topbar.innerHTML = `
    <div class="topbar-row">
      ${back === 'history' ? `<button class="icon-btn" data-action="back" aria-label="Voltar">${icon('back')}</button>`
        : back ? `<a class="icon-btn" href="${back}" aria-label="Voltar">${icon('back')}</a>` : title ? '' : `<span class="brand"><span class="brand-mark">${icon('chart')}</span>${esc(CONFIG.APP_NAME)}</span><h1 class="title title-left desk-only">Início</h1>`}
      ${title ? `<h1 class="title ${back ? '' : 'title-left'}">${esc(title)}</h1>` : '<span></span>'}
      <div class="topbar-actions">
        <button class="icon-btn eye" data-action="privacy" aria-pressed="${state.hidden}" aria-label="${state.hidden ? 'Mostrar valores' : 'Ocultar valores'}">${icon(state.hidden ? 'eyeOff' : 'eye')}</button>
        ${monthPicker ? `<div class="month-picker">
        <button class="icon-btn" data-action="month-prev" aria-label="Mês anterior" ${idx <= 0 ? 'disabled' : ''}>${icon('left')}</button>
        <span class="month-label">${esc(fmtMonthShort(state.month))}</span>
        <button class="icon-btn" data-action="month-next" aria-label="Próximo mês" ${idx >= state.months.length - 1 ? 'disabled' : ''}>${icon('right')}</button>
      </div>` : ''}
      </div>
    </div>
    ${monthPicker || usoChips ? `<div class="chips" role="group" aria-label="Filtrar por uso">${USOS.map((u) => `<button class="chip ${state.uso === u ? 'is-active' : ''}" data-action="uso" data-value="${esc(u)}" aria-pressed="${state.uso === u}">${esc(u)}</button>`).join('')}</div>` : ''}
    ${(monthPicker || usoChips || visao) && visao !== false ? visaoToggle() : ''}`;
}

/** Chave das datas do cartão: pelo vencimento da fatura (padrão) ou pelo dia da compra. */
function visaoToggle() {
  const v = api.visao();
  const b = (val, label) => `<button type="button" class="${v === val ? 'is-active' : ''}" aria-pressed="${v === val}" data-action="visao" data-value="${val}">${label}</button>`;
  return `<div class="visao-row"><span>Cartão pela data de</span><div class="visao-seg" role="group" aria-label="Datas das compras no cartão">${b('pagamento', 'Pagamento')}${b('compra', 'Compra')}</div></div>`;
}

export function mount(html) {
  $view.innerHTML = html;
  applyDims($view);
  podarPorque();
  $view.focus({ preventScroll: true });
}

export const card = (title, body, extra = '') => `<section class="card">${title ? `<header class="card-head"><h2>${esc(title)}</h2>${extra}</header>` : ''}${body}</section>`;

/** Link para a lista de lançamentos já filtrada. mes e uso viram filtros globais ao abrir. */
export function lancHref(params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''));
  return `#/lancamentos/${encodeURIComponent(qs.toString())}`;
}

/** Contexto comum das explicações ("Por que esse número?"). */
export const pqLinks = (extra = {}) => ({
  receitas: lancHref({ tipo: 'Receita' }), despesas: lancHref({ tipo: 'Despesa' }), todos: lancHref({}),
  previsto: '#/previsto', contas: '#/mais/contas', investimentos: '#/investimentos', metas: '#/relatorios/metas', ...extra,
});

export const pqMes = async (month = state.month, v) => ({ d: await api.dataset(v), month, uso: state.uso, visao: v || api.visao(), links: pqLinks() });

export const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export const fmtStamp = (ms) => (ms ? new Date(ms).toLocaleString(CONFIG.LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

export const fmtDay = (iso) => `${WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Esqueleto mostrado enquanto os dados chegam (evita tela vazia na abertura). */
export function skeleton() {
  return `<div class="skel-wrap" role="status" aria-busy="true"><span class="sr-only">Carregando seus dados…</span>
    <div class="kpis">${'<div class="kpi skel"></div>'.repeat(4)}</div>
    <div class="card skel skel-card"></div><div class="card skel skel-card"></div></div>`;
}

export const TIPOS_SEG = [['', 'Tudo'], ['Despesa', 'Despesas'], ['Receita', 'Receitas']];

// ---------- Central de ações ----------
// Cada tela registra o que os botões dela fazem (data-action), os campos (input/change) e os
// formulários (data-form). O app.js tem um único ouvinte por tipo de evento e despacha para cá.
const ACOES = { click: new Map(), change: new Map(), input: new Map(), submit: new Map() };
export function registrarAcoes(tipo, mapa) { Object.entries(mapa).forEach(([k, fn]) => ACOES[tipo].set(k, fn)); }
export const acaoDe = (tipo, k) => ACOES[tipo].get(k);

/** O roteador fica no app.js; as telas pedem para redesenhar por aqui (sem import circular). */
export const nav = { route: null };
export const redesenhar = () => nav.route({ keepScroll: true });

/** Explicação de um número, carregada só no primeiro toque (explica.js não pesa na abertura). */
export const explicar = (nome, ...args) => import('./explica.js?v=1.28.0').then((m) => m[nome](...args));
