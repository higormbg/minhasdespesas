// Rotas e telas do app. Sem frameworks: hash routing + templates.

import { CONFIG } from './config.js?v=1.14.0';
import { api, txDoMes } from './api.js?v=1.14.0';
import { lock } from './lock.js?v=1.14.0';
import {
  esc, pad2, diasNoMes, shiftMonth, fmtMoney, fmtPct, fmtPctRef, isHidden, maskDesc, fmtMonth, fmtMonthShort, fmtDate, daysBetween, freshness,
  icon, hBars, vBars, dayBars, stacked, badge, applyDims, toast, setHidden, bankAvatar, donut, gBars, fmtNum, maskText, fmtInt, fmtCompact, fmtMoneyShort,
} from './ui.js?v=1.14.0';
import { analisar, analiseHtml, prazoResgate } from './analise.js?v=1.14.0';
import { calcularRentabilidade, rentabilidadeCard } from './rentabilidade.js?v=1.14.0';
import { porque, podarPorque, ligarPorque } from './porque.js?v=1.14.0';
import * as ex from './explica.js?v=1.14.0';

const USOS = ['Todos', 'Comum', 'Higor', 'Ângela'];
const PRIVACY_KEY = 'md_ocultar_valores';
const prefGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const prefSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem storage */ } };
// Data de hoje no fuso do aparelho (toISOString é UTC: depois das 21h já virava o dia seguinte).
function hojeLocal() {
  if (CONFIG.MODE === 'demo') return '2026-11-27';
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

const state = {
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

const $view = document.getElementById('view');
const $topbar = document.getElementById('topbar');
const $tabbar = document.getElementById('tabbar');

// Plataforma: o layout vem do CSS (tamanho da tela e tipo de toque). Estas classes só ajustam
// detalhes do iPhone/iPad (Safari) e do app instalado na tela de início.
(() => {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  document.documentElement.classList.toggle('is-ios', ios);
  document.documentElement.classList.toggle('is-standalone', instalado);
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

// ---------- Infra de render ----------

function parseRoute() {
  const [route = 'inicio', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { route, param: rest.length ? decodeURIComponent(rest.join('/')) : null };
}

function renderTabbar(active) {
  if (active === 'gastos' || active === 'lancamentos') active = 'relatorios';
  $tabbar.innerHTML = `<span class="brand side-brand desk-only"><span class="brand-mark">${icon('chart')}</span>${esc(CONFIG.APP_NAME)}</span>` + TABS.map((t) => `<a href="#/${t.route}" class="tab ${active === t.route ? 'is-active' : ''}" ${active === t.route ? 'aria-current="page"' : ''}>${icon(t.icon)}<span>${t.label}</span></a>`).join('');
}

function renderTopbar({ title, back, monthPicker, usoChips, visao }) {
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
    ${monthPicker || usoChips || visao ? visaoToggle() : ''}`;
}

/** Chave das datas do cartão: pelo vencimento da fatura (padrão) ou pelo dia da compra. */
function visaoToggle() {
  const v = api.visao();
  const b = (val, label) => `<button type="button" class="${v === val ? 'is-active' : ''}" aria-pressed="${v === val}" data-action="visao" data-value="${val}">${label}</button>`;
  return `<div class="visao-row"><span>Cartão pela data de</span><div class="visao-seg" role="group" aria-label="Datas das compras no cartão">${b('pagamento', 'Pagamento')}${b('compra', 'Compra')}</div></div>`;
}

function mount(html) {
  $view.innerHTML = html;
  applyDims($view);
  podarPorque();
  $view.focus({ preventScroll: true });
}

const card = (title, body, extra = '') => `<section class="card">${title ? `<header class="card-head"><h2>${esc(title)}</h2>${extra}</header>` : ''}${body}</section>`;

/** Link para a lista de lançamentos já filtrada. mes e uso viram filtros globais ao abrir. */
function lancHref(params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''));
  return `#/lancamentos/${encodeURIComponent(qs.toString())}`;
}

/** Contexto comum das explicações ("Por que esse número?"). */
const pqLinks = (extra = {}) => ({
  receitas: lancHref({ tipo: 'Receita' }), despesas: lancHref({ tipo: 'Despesa' }), todos: lancHref({}),
  previsto: '#/previsto', contas: '#/mais/contas', investimentos: '#/investimentos', metas: '#/relatorios/metas', ...extra,
});
const pqMes = async (month = state.month) => ({ d: await api.dataset(), month, uso: state.uso, visao: api.visao(), links: pqLinks() });

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const fmtStamp = (ms) => (ms ? new Date(ms).toLocaleString(CONFIG.LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDay = (iso) => `${WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Esqueleto mostrado enquanto os dados chegam (evita tela vazia na abertura). */
function skeleton() {
  return `<div class="skel-wrap" role="status" aria-busy="true"><span class="sr-only">Carregando seus dados…</span>
    <div class="kpis">${'<div class="kpi skel"></div>'.repeat(4)}</div>
    <div class="card skel skel-card"></div><div class="card skel skel-card"></div></div>`;
}

// ---------- Telas ----------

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
      <p class="credit">v${esc(CONFIG.VERSION)} · Desenvolvido por ${esc(CONFIG.AUTHOR)}</p>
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
      <p class="credit">v${esc(CONFIG.VERSION)} · Desenvolvido por ${esc(CONFIG.AUTHOR)}</p>
    </div>`;
}

async function tryUnlock() {
  if (await lock.verify()) { await start(); return true; }
  return false;
}

// ---------- Patrimônio (contas + investimentos) ----------

const TIPOS_INVEST = new Set(['Investimento', 'Conta de investimento']);

/** Soma o que é conferido: investimentos (posição atual) + saldo das contas − faturas abertas. */
function patrimonioTotal(accounts, invest) {
  const investido = invest.itens.reduce((s, i) => s + (i.saldo || 0), 0);
  let emConta = 0;
  let faturas = 0;
  accounts.filter((a) => !TIPOS_INVEST.has(a.tipo) && a.conferido && a.saldo != null).forEach((a) => {
    if (a.tipo === 'Cartão de crédito') faturas += a.saldo; else emConta += a.saldo;
  });
  return { investido, emConta, faturas, total: investido + emConta + faturas };
}

// ---------- Contas a pagar ----------

const billsByKey = new Map();

function quandoTxt(b) {
  if (b.dias < 0) return { txt: `atrasada ${-b.dias} ${b.dias === -1 ? 'dia' : 'dias'}`, cls: 'bad' };
  if (b.dias === 0) return { txt: 'vence hoje', cls: 'bad' };
  if (b.dias === 1) return { txt: 'vence amanhã', cls: 'warn' };
  return { txt: `em ${b.dias} dias`, cls: b.dias <= 3 ? 'warn' : '' };
}

/** Lembrete no Início: o que vence nos próximos 7 dias e o que atrasou, com "Já paguei". */
function aPagarCard(list) {
  billsByKey.clear();
  list.forEach((b) => billsByKey.set(b.key, b));
  const abertas = list.filter((b) => !b.pago);
  const pagas = list.filter((b) => b.pago);
  if (!abertas.length && !pagas.length) return '';
  const linha = (b) => {
    const q = quandoTxt(b);
    const dia = b.data.slice(8, 10);
    const valor = b.valor != null ? porque(fmtMoney(b.valor), () => ex.conta_a_pagar(b)) : '<span class="muted">ver fatura</span>';
    return `<li class="bill ${b.pago ? 'is-paid' : ''}">
      <span class="prev-dia ${q.cls && !b.pago ? `is-${q.cls}` : ''}"><strong>${dia}</strong><em>${WEEKDAYS[new Date(`${b.data}T12:00:00Z`).getUTCDay()]}</em></span>
      <div><strong>${esc(b.fatura ? b.descricao : maskDesc(b.descricao, b.categoria || 'Conta prevista'))}</strong><span class="sub">${esc(b.conta || '')}${b.pago ? ` · pago${b.pagoPor ? ` (${esc(b.pagoPor === 'extrato' ? 'extrato' : b.pagoPor.split('@')[0])})` : ''}` : ` · <span class="bill-when ${q.cls}">${q.txt}</span>`}</span></div>
      <div class="bill-right"><span class="row-value">${valor}</span>
        ${b.realizado ? '' : b.pago
    ? `<button class="link-btn" data-action="despagar" data-key="${esc(b.key)}">Desfazer</button>`
    : `<button class="btn-pay" data-action="pagar" data-key="${esc(b.key)}">${icon('check', 'ico ico-sm')}Paguei</button>`}</div></li>`;
  };
  const atrasadas = abertas.filter((b) => b.dias < 0).length;
  const titulo = abertas.length ? `A pagar · ${abertas.length}${atrasadas ? ` · ${atrasadas} atrasada${atrasadas > 1 ? 's' : ''}` : ''}` : 'A pagar · tudo em dia';
  return `<section class="card bills ${atrasadas ? 'has-late' : ''}"><header class="card-head"><h2>${esc(titulo)}</h2><span class="fine">próximos 7 dias</span></header>
    ${abertas.length ? `<ul class="list">${abertas.map(linha).join('')}</ul>` : '<p class="muted">Nada vencendo nos próximos 7 dias.</p>'}
    ${pagas.length ? `<details class="more"><summary><span>Pagas · ${pagas.length}</span></summary><ul class="list">${pagas.map(linha).join('')}</ul></details>` : ''}
  </section>`;
}

/* ---------- Lembretes (seguros, impostos, assinaturas anuais, renovações de acesso) ---------- */
const lembretesById = new Map();
const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const repeteTxt = (n) => (!n ? 'uma vez' : n === 12 ? 'todo ano' : n === 1 ? 'todo mês' : `a cada ${n} meses`);

function lembreteQuando(l) {
  if (l.dias < 0) return { txt: `venceu há ${-l.dias} ${l.dias === -1 ? 'dia' : 'dias'}`, cls: 'bad' };
  if (l.dias === 0) return { txt: 'vence hoje', cls: 'bad' };
  if (l.dias <= 7) return { txt: `vence em ${l.dias} ${l.dias === 1 ? 'dia' : 'dias'}`, cls: 'warn' };
  if (l.vence.slice(0, 7) === state.today.slice(0, 7)) return { txt: 'vence este mês', cls: 'warn' };
  return { txt: l.dias <= 62 ? `vence em ${l.dias} dias` : `vence ${fmtMonthShort(l.vence.slice(0, 7))}`, cls: '' };
}

function lembreteLinha(l, { completo = false } = {}) {
  const feito = l.feitoRecente && !l.pendente;
  const data = feito && l.anterior ? l.anterior : l.vence;
  const q = lembreteQuando(l);
  const nome = maskDesc(l.item, l.tipo || 'Lembrete');
  const sub = feito
    ? `feito em ${fmtDate(l.feitoEm).slice(0, 5)}${l.feitoPor ? ` (${esc(l.feitoPor)})` : ''}${l.repete ? ` · próximo ${esc(fmtMonthShort(l.vence.slice(0, 7)))}` : ''}`
    : `${isHidden() ? '' : `${esc(l.tipo || 'Lembrete')} · `}<span class="bill-when ${l.pendente ? q.cls : ''}">${q.txt}</span>${completo ? ` · ${repeteTxt(l.repete)}` : ''}`;
  const como = l.como && !isHidden() && (completo || l.pendente) ? `<span class="fine lemb-como${completo ? '' : ' is-clamp'}">${esc(l.como)}</span>` : '';
  const botao = feito
    ? `<button class="link-btn" data-action="lemb-desfazer" data-id="${esc(l.id)}">Desfazer</button>`
    : (l.pendente || completo) && !(!l.repete && l.feitoEm)
      ? `<button class="btn-pay" data-action="lemb-feito" data-id="${esc(l.id)}" aria-label="Já fiz: ${esc(nome)}">${icon('check', 'ico ico-sm')}Já fiz</button>` : '';
  return `<li class="bill lemb${completo ? ' is-full' : ''} ${feito ? 'is-paid' : ''}">
    <span class="prev-dia ${l.pendente && q.cls ? `is-${q.cls}` : ''}"><strong>${data.slice(8, 10)}</strong><em>${MESES_ABREV[Number(data.slice(5, 7)) - 1]}</em></span>
    <div><strong>${esc(nome)}</strong><span class="sub">${sub}</span>${como}</div>
    <div class="bill-right">${l.valor != null ? `<span class="row-value">${porque(fmtMoney(l.valor), () => ex.lembrete(l))}</span>` : ''}${botao}</div></li>`;
}

/** Início: o que vence neste mês, o que já venceu e o que está dentro do aviso, com "Já fiz". */
function lembretesCard(list) {
  list.forEach((l) => lembretesById.set(l.id, l));
  const abertos = list.filter((l) => l.pendente);
  const feitos = list.filter((l) => l.feitoRecente && !l.pendente);
  if (!abertos.length && !feitos.length) return '';
  const atrasados = abertos.filter((l) => l.dias < 0).length;
  const titulo = abertos.length ? `Lembretes · ${abertos.length}${atrasados ? ` · ${atrasados} vencido${atrasados > 1 ? 's' : ''}` : ''}` : 'Lembretes · em dia';
  return `<section class="card bills ${atrasados ? 'has-late' : ''}"><header class="card-head"><h2>${esc(titulo)}</h2><a class="link" href="#/mais/lembretes">Todos</a></header>
    ${abertos.length ? `<ul class="list">${abertos.map((l) => lembreteLinha(l)).join('')}</ul>` : '<p class="muted">Nada vencendo agora.</p>'}
    ${feitos.length ? `<details class="more"><summary><span>Feitos · ${feitos.length}</span></summary><ul class="list">${feitos.map((l) => lembreteLinha(l)).join('')}</ul></details>` : ''}
  </section>`;
}

/* ---------- Saldos por grupo (Início e Mais › Contas) ---------- */
const GRUPOS_SALDO = [
  { titulo: 'Contas', tipos: ['Conta corrente', 'Conta internacional', 'Dinheiro'], visiveis: 4 },
  { titulo: 'Cartões de crédito', tipos: ['Cartão de crédito'], visiveis: 3, rotuloTotal: 'faturas abertas (como o banco mostra, com as parcelas)' },
  { titulo: 'Benefícios', tipos: ['Benefício'], visiveis: 2 },
];
const GRUPO_INVEST = { titulo: 'Investimentos e FGTS', tipos: ['Investimento', 'Conta de investimento', 'FGTS'], visiveis: 99 };

/**
 * Um grupo de saldos: as mais movimentadas primeiro (a lista já vem nessa ordem) e o resto
 * escondido em "Mais N". Com tudo = true (página Contas), mostra todas.
 */
function grupoSaldos(g, accounts, { tudo = false } = {}) {
  const xs = accounts.filter((a) => g.tipos.includes(a.tipo));
  if (!xs.length) return '';
  const total = xs.reduce((s, a) => s + (a.saldo || 0), 0);
  const n = tudo ? xs.length : g.visiveis;
  const item = (a) => accountItem(a, { compact: true });
  const resto = xs.slice(n);
  return `<section class="saldo-grupo"><header class="saldo-grupo-head"><h3>${esc(g.titulo)}</h3>
      <span class="row-value ${total < 0 ? 'neg' : ''}" title="${esc(g.rotuloTotal || 'total')}">${porque(fmtMoney(total), () => ex.grupoContas(g, xs, { links: pqLinks() }))}</span></header>
    <ul class="list">${xs.slice(0, n).map(item).join('')}</ul>
    ${resto.length ? `<details class="more"><summary><span>Mais ${resto.length} ${resto.length > 1 ? 'contas' : 'conta'}</span></summary><ul class="list">${resto.map(item).join('')}</ul></details>` : ''}
  </section>`;
}

/** Início: saldo de cada conta, cartão e benefício, sem precisar ir em Mais. */
function linhaOpenFinance(accounts) {
  const n = accounts.filter((a) => a.openFinance).length;
  if (!n || !OF_INFO || !OF_INFO.sinc) return '';
  const bancos = Object.entries(OF_INFO.bancos || {}).map(([b, t]) => `${esc(b)} ${quandoSinc(t)}`).join(' · ');
  const banco = bancos ? ` · dados do banco: ${bancos}` : OF_INFO.banco ? ` · dados do banco de ${quandoSinc(OF_INFO.banco)}` : '';
  return `<p class="fine of-linha"><span class="tag-of">sinc</span> Open Finance em ${n} ${n > 1 ? 'contas' : 'conta'} · última importação ${quandoSinc(OF_INFO.sinc)}${banco}</p>`;
}

function saldosCard(accounts) {
  const corpo = GRUPOS_SALDO.map((g) => grupoSaldos(g, accounts)).join('') + linhaOpenFinance(accounts);
  return corpo ? card('Saldos', corpo, '<a class="link" href="#/mais/contas">Detalhes</a>') : '';
}

function patrimonioCard(p, accounts, invest) {
  const pq = (parte, html) => porque(html, () => ex.patrimonio(parte, { accounts, invest, p, links: pqLinks() }));
  return `<a class="card networth" href="#/investimentos">
    <span class="networth-label">Patrimônio</span>
    <strong class="networth-total">${pq('total', fmtMoney(p.total))}</strong>
    <dl class="networth-grid">
      <div><dt>Investimentos</dt><dd>${pq('investido', fmtMoney(p.investido))}</dd></div>
      <div><dt>Em contas</dt><dd>${pq('contas', fmtMoney(p.emConta))}</dd></div>
      <div><dt>Faturas abertas</dt><dd class="${p.faturas < 0 ? 'neg' : ''}">${pq('faturas', fmtMoney(p.faturas))}</dd></div>
    </dl>
    <span class="fine">Só saldos conferidos nos extratos.</span>
  </a>`;
}

// ---------- Metas do mês (orçamento) ----------

/** Fração do mês já passada: 1 para meses fechados, 0 para futuros. */
function ritmoDoMes(month) {
  const atual = state.today.slice(0, 7);
  if (month < atual) return 1;
  if (month > atual) return 0;
  return Number(state.today.slice(8, 10)) / diasNoMes(month);
}

/**
 * dentro | atencao | acima (passou da meta). Pela data da compra, "atenção" é gastar mais rápido
 * que o mês anda. Pelo pagamento as faturas caem de uma vez no vencimento, então o ritmo não
 * serve: "atenção" é chegar a 90% da meta.
 */
function statusMeta(m, ritmo, modo) {
  if (!m.valor) return m.gasto > 0.004 ? 'acima' : 'dentro';
  const pct = m.gasto / m.valor;
  if (pct > 1.0001) return 'acima';
  if (modo === 'pagamento') return pct >= 0.9 ? 'atencao' : 'dentro';
  if (ritmo < 1 && pct > 0.3 && pct > ritmo + 0.15) return 'atencao';
  return 'dentro';
}
const rotMeta = (st, modo) => ({ dentro: 'Dentro', atencao: modo === 'pagamento' ? 'Perto do limite' : 'Acima do ritmo', acima: 'Passou' }[st]);

/** Lançamentos da meta: as categorias dela e, se a meta for de uma pessoa ou do casal, esse uso. */
function metaHref(m) {
  return lancHref({ tipo: 'Despesa', cats: m.categorias.join(';'), meta: m.nome, uso: m.uso === 'Todos' ? 'Todos' : m.uso });
}

function metaRow(m, ritmo, month, modo, prox) {
  const st = statusMeta(m, ritmo, modo);
  const pct = m.valor ? Math.min(m.gasto / m.valor, 1) * 100 : (m.gasto > 0 ? 100 : 0);
  const resta = m.valor - m.gasto;
  const diasRest = month === state.today.slice(0, 7) ? diasNoMes(month) - Number(state.today.slice(8, 10)) + 1 : 0;
  let sub;
  let rot = rotMeta(st, modo);
  if (!m.valor) { rot = 'Falta marcar'; sub = m.gasto > 0.004 ? 'de quem foi cada gasto' : ''; }
  else if (resta < -0.004) { rot = `Passou ${fmtMoney(-resta)}`; sub = ''; }
  else sub = `Restam ${fmtMoney(resta)}${modo !== 'pagamento' && diasRest > 1 && resta > 0 ? ` · ${fmtMoney(resta / diasRest)} por dia` : ''}`;
  if (m.proximo > 0.004 && prox) sub = `${sub ? `${sub} · ` : ''}${fmtMoney(m.proximo)} já no cartão para ${fmtMonthShort(prox).slice(0, 3)}`;
  return `<li><a class="meta-row st-${st}" href="${metaHref(m)}">
    <div class="meta-top"><strong>${esc(m.nome)}</strong><span class="meta-val">${porque(`${fmtMoney(m.gasto)}${m.valor ? ` <em>de ${fmtMoney(m.valor)}</em>` : ''}`, async () => ex.meta(m, { d: await api.dataset(), month, ritmo, modo, links: { meta: metaHref(m) } }))}</span></div>
    <div class="meta-bar" role="img" aria-label="${esc(m.nome)}: ${isHidden() ? 'valor oculto' : `${Math.round(m.valor ? (m.gasto / m.valor) * 100 : 0)}% da meta`}"><i data-w="${pct.toFixed(1)}"></i>${modo !== 'pagamento' && ritmo > 0 && ritmo < 1 ? `<b data-l="${(ritmo * 100).toFixed(1)}"></b>` : ''}</div>
    <span class="meta-sub"><span class="meta-st">${esc(rot)}</span>${sub ? ` · ${esc(sub)}` : ''}</span></a></li>`;
}

/**
 * Gastos anuais (aba Anuais): quanto guardar por mês para não estourar o mês do vencimento,
 * o próximo a vencer e o que caiu neste mês fora da rotina (anuais e extraordinários).
 */
function anuaisCard(r, month) {
  const lista = r.anuais || [];
  const fr = r.foraRotina || { E: 0, A: 0 };
  if (!lista.length && !fr.E && !fr.A) return '';
  const total = lista.reduce((s, a) => s + a.valor, 0);
  const mesAtual = Number(month.slice(5, 7));
  const distancia = (m) => (m == null ? 99 : (m - mesAtual + 12) % 12);
  const ordenada = [...lista].sort((a, b) => distancia(a.mes) - distancia(b.mes));
  const nomeMes = (m) => (m ? fmtMonthShort(`2000-${String(m).padStart(2, '0')}`).slice(0, 3) : '—');
  const itens = ordenada.map((a) => `<li class="row"><div><strong>${esc(a.item)}</strong><span class="sub">${esc(nomeMes(a.mes))}${a.como ? ` · ${esc(a.como)}` : ''}${distancia(a.mes) === 0 ? ' · vence este mês' : ''}</span></div><span class="row-value">${fmtMoney(a.valor)}</span></li>`).join('');
  const caiu = [fr.A ? `anuais ${fmtMoney(fr.A)}` : null, fr.E ? `extraordinários ${fmtMoney(fr.E)}` : null].filter(Boolean).join(' · ');
  return card('Gastos anuais', `${total ? `<p class="lead-txt">Guardar <b>${fmtMoney(total / 12)}</b> por mês (${fmtMoney(total)} por ano).</p>` : ''}
    ${itens ? `<ul class="list">${itens}</ul>` : ''}
    ${caiu ? `<p class="fine">Neste mês, fora das metas: ${caiu}. Esses gastos ficam no total do mês, mas não contam nas metas nem nas médias.</p>` : '<p class="fine">IPVA, licenciamento e seguros não contam nas metas do mês: são pagos com o que foi guardado. Para incluir um item, edite a aba Anuais da planilha (ou me peça).</p>'}`);
}

/** Card de metas: compacto no Início, completo em Relatórios › Metas. */
function metasCard(r, month, { compacto = false } = {}) {
  const modo = r.visao;
  const ritmo = ritmoDoMes(month);
  const sim = r.simulacao;
  const row = (m) => metaRow(m, ritmo, month, modo, r.prox);
  const visiveis = r.itens.filter((m) => m.valor > 0 || m.gasto > 0.004);
  if (!visiveis.length) return '';
  const casal = visiveis.filter((m) => !m.pessoal && m.valor > 0);
  const pessoais = visiveis.filter((m) => m.pessoal);
  // Antes das metas quase tudo estava como Comum: "sem dono" na simulação não diz nada.
  const semDono = sim ? [] : visiveis.filter((m) => !m.valor);
  const ordem = { acima: 0, atencao: 1, dentro: 2 };
  const totalMeta = casal.reduce((s, m) => s + m.valor, 0);
  const totalGasto = casal.reduce((s, m) => s + m.gasto, 0);
  const totalProx = casal.reduce((s, m) => s + (m.proximo || 0), 0);
  const dentro = casal.filter((m) => statusMeta(m, ritmo, modo) === 'dentro').length;
  const titulo = sim ? `Como teria sido · ${fmtMonth(month)}` : `${compacto ? 'Metas' : 'Orçamento do casal'} · ${fmtMonth(month)}`;
  const avisoSim = sim ? `<p class="fine">Simulação: as metas começam em ${esc(fmtMonth(r.inicio).toLowerCase())}. Mostra como este mês teria ficado com as metas de hoje. O valor livre fica incompleto, porque antes quase tudo estava marcado como Comum.</p>` : '';
  const resumo = `<p class="lead-txt">Casal: ${porque(`<b>${fmtMoney(totalGasto)}</b> de ${fmtMoney(totalMeta)}`, () => ex.metasCasal(casal, { month, links: pqLinks() }))} · ${dentro} de ${casal.length} metas dentro${modo !== 'pagamento' && ritmo > 0 && ritmo < 1 ? ` · ${Math.round(ritmo * 100)}% do mês passou` : ''}${totalProx > 0.004 ? ` · ${fmtMoney(totalProx)} já no cartão para ${esc(fmtMonthShort(r.prox).slice(0, 3))}` : ''}</p>`;
  const comoConta = modo === 'pagamento'
    ? 'Pela data de pagamento: compra no cartão conta no mês em que a fatura vence. O que você compra agora no cartão já aparece como "já no cartão" para o mês seguinte.'
    : 'Pela data da compra: cada compra conta no mês em que foi feita. A linha fina na barra é o ritmo do mês: se a barra passa dela, o gasto está andando mais rápido que o mês.';
  if (compacto) {
    const destaque = [...casal].sort((a, b) => ordem[statusMeta(a, ritmo, modo)] - ordem[statusMeta(b, ritmo, modo)] || (b.valor ? b.gasto / b.valor : 0) - (a.valor ? a.gasto / a.valor : 0)).slice(0, 4);
    return card(titulo, `${resumo}${avisoSim}
      <ul class="meta-list">${pessoais.map(row).join('')}${destaque.map(row).join('')}${semDono.map(row).join('')}</ul>`,
    '<a class="link" href="#/relatorios/metas">Todas</a>');
  }
  const foraCats = Object.entries(r.foraCats).filter(([, v]) => Math.abs(v) > 0.004).sort((a, b) => b[1] - a[1]);
  return `${card(titulo, `${resumo}${avisoSim}<ul class="meta-list">${casal.map(row).join('')}</ul>`)}
    ${pessoais.length ? card('Valor livre de cada um', `<ul class="meta-list">${pessoais.map(row).join('')}</ul>
      <p class="fine">Roupas, cuidados pessoais, apostas, compras e lazer de cada um. O que sobrar é de quem economizou.</p>`) : ''}
    ${semDono.length ? card('Falta marcar de quem foi', `<ul class="meta-list">${semDono.map(row).join('')}</ul>`) : ''}
    ${anuaisCard(r, month)}
    ${foraCats.length ? card(`Fora das metas · ${fmtMoney(r.fora)}`, `<ul class="list">${foraCats.map(([c, v]) => `<li><a class="row row-link" href="${lancHref({ cat: c, tipo: 'Despesa' })}"><span>${esc(c)}</span><span class="row-value">${fmtMoney(v)}</span></a></li>`).join('')}</ul>`) : ''}
    <p class="fine">${comoConta} A chave "Cartão pela data de" no topo troca entre os dois jeitos. Reembolsos do mês: ${fmtMoney(r.reembolsos)}. Para mudar um valor, edite a aba Metas da planilha (ou me peça).</p>`;
}

async function viewHome() {
  renderTopbar({ monthPicker: true });
  const [sum, lembs, , insights, accounts, invest, contas, forecast, metas, aporte, livre] = await Promise.all([
    api.summary(state.month, state.uso), api.lembretes(state.today), api.openFinance().then((x) => { OF_INFO = x; }),
    api.insights(), api.accounts(), api.investments(), api.bills(state.today), api.forecast(),
    api.metas(state.month), api.aporte(state.month), api.dinheiroLivre(state.today),
  ]);
  // Mês corrente ou futuro com entradas/saídas ainda previstas: mostra como o mês deve fechar.
  // (Em meses futuros, na visão por pagamento, já há faturas de cartão; o salário só vem no Previsto.)
  const prevBruto = state.uso === 'Todos' && state.month >= state.today.slice(0, 7) ? forecast.find((f) => f.mes === state.month) : null;
  // Só o que ainda falta: itens já realizados já estão nos lançamentos, e o item "Fatura" de
  // compras já feitas também (são os próprios lançamentos do mês).
  const prevMes = prevBruto ? { ...prevBruto, itens: prevBruto.itens.filter((i) => !i.fatura && (!i.status || i.status === 'Previsto')) } : null;
  const falta = prevMes ? prevMes.itens.reduce((s, i) => s + i.valor, 0) : 0;
  // Taxa de poupança projetada: receitas e despesas que ainda faltam no mês entram na conta.
  const recFim = sum.receitas + (prevMes ? prevMes.itens.reduce((s, i) => s + Math.max(i.valor, 0), 0) : 0);
  const despFim = sum.despesas - (prevMes ? prevMes.itens.reduce((s, i) => s + Math.min(i.valor, 0), 0) : 0);
  const taxaFim = falta && recFim > 0 ? (recFim - despFim) / recFim : null;
  // Mês futuro: o Previsto tem contas fixas, parcelas e salários, mas não o gasto do dia a dia.
  const rotFim = state.month > state.today.slice(0, 7) ? 'com o previsto' : 'fim do mês';
  const pk = (tipo, html) => porque(html, async () => ex.mes(tipo, await pqMes()));
  const pf = (tipo, html) => porque(html, () => ex.mesFim(tipo, { sum, pend: prevMes.itens, month: state.month, futuro: state.month > state.today.slice(0, 7), links: pqLinks() }));
  const kpis = `<div class="kpis">
    <a class="kpi kpi-link" href="${lancHref({ tipo: 'Receita' })}"><span>Receitas</span><strong class="pos">${pk('receitas', fmtMoney(sum.receitas))}</strong>${falta && recFim !== sum.receitas ? `<em class="kpi-hint">${rotFim}: <b class="pos">${pf('receitas', fmtMoney(recFim))}</b></em>` : ''}</a>
    <a class="kpi kpi-link" href="${lancHref({ tipo: 'Despesa' })}"><span>Despesas</span><strong>${pk('despesas', fmtMoney(sum.despesas))}</strong>${falta && Math.abs(despFim - sum.despesas) > 0.004 ? `<em class="kpi-hint">${rotFim}: <b>${pf('despesas', fmtMoney(despFim))}</b></em>` : ''}</a>
    <a class="kpi kpi-link" href="${falta ? '#/previsto' : lancHref({})}"><span>Saldo do mês</span><strong class="${sum.saldo >= 0 ? 'pos' : 'neg'}">${pk('saldo', fmtMoney(sum.saldo))}</strong>${falta ? `<em class="kpi-hint">${rotFim}: <b class="${sum.saldo + falta >= 0 ? 'pos' : 'neg'}">${pf('saldo', fmtMoney(sum.saldo + falta))}</b></em>` : ''}</a>
    <a class="kpi kpi-link" href="${lancHref({})}"><span>Taxa de poupança</span><strong>${pk('poupanca', fmtPct(sum.poupanca))}</strong>${taxaFim !== null ? `<em class="kpi-hint">${rotFim}: <b class="${taxaFim >= 0 ? 'pos' : 'neg'}">${pf('poupanca', fmtPct(taxaFim))}</b></em>` : ''}</a>
  </div>`;
  const ins = insights.slice(0, 2).map(insightItem).join('');
  mount(`
    ${aPagarCard(contas)}
    ${lembretesCard(lembs)}
    ${kpis}
    ${aporteCard(aporte, state.month, falta && prevMes ? prevMes : null)}
    ${metasCard(metas, state.month, { compacto: true })}
    ${state.uso === 'Todos' && state.month === state.today.slice(0, 7) ? livreCard(livre) : ''}
    ${state.uso === 'Todos' ? patrimonioCard(patrimonioTotal(accounts, invest), accounts, invest) : ''}
    ${saldosCard(accounts)}
    ${ins ? card('Insights', `<ul class="insights">${ins}</ul>`, `<a class="link" href="#/mais/insights">Ver todos</a>`) : ''}
  `);
  if (prefGet('md_dica_porque') !== '1') { prefSet('md_dica_porque', '1'); toast('Novo: toque em qualquer valor para ver o que é e de onde vem.'); }
}

/**
 * Aporte do mês: quanto sobrou da renda depois das despesas, comparado com a meta de aporte,
 * e quanto de fato foi para os investimentos (transferências para as contas de investimento).
 */
/** Início: quanto do dinheiro parado nas contas pode ir para investimento sem faltar até o dia 5. */
function livreCard(L) {
  if (!L || !L.contas.length) return '';
  const dm = (iso) => fmtDate(iso).slice(0, 5);
  const linha = (rot, v, extra = '') => `<li class="row"><div><span>${rot}</span>${extra ? `<span class="sub">${extra}</span>` : ''}</div><div class="row-value ${v < 0 ? 'neg' : ''}">${fmtMoney(v)}</div></li>`;
  const totalFat = L.faturas.reduce((s, f) => s + f.valor, 0);
  const estimadas = L.faturas.filter((f) => f.estimada).length;
  const fat = L.faturas.map((f) => `${esc(f.conta.replace(/ Cart[aã]o$/i, ''))} ${dm(f.venc)}${f.estimada ? ' ≈' : ''}`).join(' · ');
  const topo = L.livre > 0
    ? `<p class="hero-num">${porque(fmtMoney(L.livre), () => ex.livre(L))}</p><p class="muted">pode ir para investimento hoje, deixando ${fmtMoney(L.colchao)} de colchão nas contas até ${dm(L.horizonte)}.</p>`
    : `<p class="hero-num">${porque(fmtMoney(0), () => ex.livre(L))}</p><p class="muted">Agora não sobra: até ${dm(L.horizonte)} o saldo das contas fica abaixo do colchão de ${fmtMoney(L.colchao)}. Espere a próxima entrada.</p>`;
  return card('Dinheiro livre para investir', `${topo}
    <details class="more"><summary><span>Como chegou nesse valor</span></summary><ul class="list">
      ${linha('Hoje nas contas correntes', L.caixa, L.contas.map((c) => esc(c.nome)).join(' · '))}
      ${linha(`Entradas previstas até ${dm(L.horizonte)}`, L.entradas, 'salários e outras receitas do Previsto')}
      ${linha('Saídas previstas fora do cartão', L.saidas, 'aluguel, contas, impostos do Previsto')}
      ${linha(`Faturas até ${dm(L.horizonte)}`, -totalFat, `${fat}${estimadas ? ' (≈ estimada pela média de 90 dias)' : ''}`)}
      ${linha('Gastos do dia a dia fora do cartão', -L.diaADia, 'média dos últimos 90 dias')}
      ${linha(`Ponto mais baixo (${dm(L.dataMinimo)})`, L.minimo)}
      ${linha(`Previsto em ${dm(L.horizonte)}`, L.final)}
    </ul></details>
    <p class="fine">Conta só conta corrente e carteira; ficam de fora Wise e Avenue, vales e aplicações. O colchão muda em Parametros › Colchão nas contas. É uma conta sobre os dados da planilha, não recomendação de investimento.</p>`);
}

function aporteCard(a, month, prevMes) {
  if (!a || !a.meta) return '';
  const atualOuFuturo = month >= state.today.slice(0, 7);
  // Mês atual ou futuro: soma o que ainda está previsto (salário, contas fixas), sem o dia a dia.
  const falta = prevMes ? prevMes.itens.reduce((s, i) => s + i.valor, 0) : 0;
  const sobraFim = a.sobra + falta;
  const base = atualOuFuturo && prevMes ? sobraFim : a.sobra;
  const pct = Math.max(0, Math.min(base / a.meta, 1)) * 100;
  const st = base >= a.meta ? 'dentro' : base > 0 ? 'atencao' : 'acima';
  const rot = base >= a.meta ? 'Meta batida' : base > 0 ? `Faltam ${fmtMoney(a.meta - base)}` : 'Gastou mais do que ganhou';
  const rotFim = month > state.today.slice(0, 7) ? 'com o previsto' : 'fim do mês';
  const linhas = [
    `Renda ${fmtMoney(a.renda)} − despesas ${fmtMoney(a.despesas)} = <b class="${a.sobra >= 0 ? 'pos' : 'neg'}">${fmtMoney(a.sobra)}</b>${atualOuFuturo && prevMes ? ` · ${rotFim}: <b class="${sobraFim >= 0 ? 'pos' : 'neg'}">${fmtMoney(sobraFim)}</b>` : ''}`,
    a.aplicado != null ? `Aplicado nos investimentos no mês: <b>${fmtMoney(a.aplicado)}</b>` : null,
  ].filter(Boolean);
  return card(`Aporte · ${fmtMonth(month)}`, `<ul class="meta-list"><li><div class="meta-row st-${st}">
      <div class="meta-top"><strong>Sobra para investir</strong><span class="meta-val">${porque(`${fmtMoney(base)} <em>de ${fmtMoney(a.meta)}</em>`, () => ex.aporte(a, { month, pend: atualOuFuturo && prevMes ? prevMes.itens : null, links: pqLinks() }))}</span></div>
      <div class="meta-bar" role="img" aria-label="${isHidden() ? 'Meta de aporte, valor oculto' : `${Math.round(pct)}% da meta de aporte`}"><i data-w="${pct.toFixed(1)}"></i></div>
      <span class="meta-sub"><span class="meta-st">${esc(rot)}</span></span></div></li></ul>
    <p class="fine">${linhas.join('<br>')}</p>
    <p class="fine">Sobra = salários e outras receitas (sem rendimentos dos investimentos) menos as despesas do mês. Meta em Parametros › Meta de aporte mensal.</p>`);
}

function insightItem(i) {
  const tag = { economia: 'Economia', 'dinheiro-parado': 'Dinheiro parado', vencimento: 'Vencimento', reembolso: 'Reembolso', vazamento: 'Vazamento', previsao: 'Previsão' }[i.tipo] || 'Insight';
  return `<li class="insight insight-${esc(i.tipo)}">${icon('bulb', 'ico ico-sm')}<div><span class="insight-tag">${esc(tag)}</span><strong>${esc(maskText(i.titulo))}</strong><p>${isHidden() ? 'Detalhes ocultos no modo privado.' : esc(maskText(i.texto))}</p></div></li>`;
}

/** "hoje 12:25", "ontem 18:25" ou "30/11 18:25", no fuso do aparelho. */
function quandoSinc(isoTs) {
  if (!isoTs) return '';
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return '';
  const dia = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const hora = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const dif = Math.round((Date.parse(state.today) - Date.parse(dia)) / 86400000);
  return `${dif === 0 ? 'hoje' : dif === 1 ? 'ontem' : fmtDate(dia).slice(0, 5)} ${hora}`;
}
let OF_INFO = null; // preenchido ao montar Início e Contas

function accountItem(a, { compact = false } = {}) {
  const f = freshness(a.saldoEm, state.today);
  const valor = porque(fmtMoney(a.saldo), async () => ex.conta(a, { d: await api.dataset(), today: state.today, of: OF_INFO, sinc: quandoSinc, links: { conta: lancHref({ conta: a.nome }) } }));
  const moeda = a.moeda && a.saldoMoeda != null ? ` <span class="muted">(${esc(a.moeda)} ${fmtNum(a.saldoMoeda)})</span>` : '';
  // Hora em que o Meu Pluggy buscou os dados deste banco (se houver); senão, a da última importação.
  const doBanco = OF_INFO && OF_INFO.bancos ? OF_INFO.bancos[a.banco] : null;
  const sinc = a.openFinance && OF_INFO && (doBanco || OF_INFO.sinc) ? quandoSinc(doBanco || OF_INFO.sinc) : '';
  const tagOf = a.openFinance ? '<span class="tag-of" title="Atualizada sozinha pelo Open Finance">sinc</span>' : '';
  if (compact) {
    const quando = sinc ? ` · banco ${sinc}` : a.saldoEm ? ` · extrato até ${fmtDate(a.saldoEm).slice(0, 5)}` : '';
    const selo = a.faturaPaga
      ? `<span class="stamp warn">Fatura paga em ${fmtDate(a.faturaPaga).slice(0, 5)} · falta a próxima</span>`
      : `<span class="stamp ${f.cls}">${esc(f.label)}${quando}</span>`;
    return `<li><a class="row row-link" href="${lancHref({ conta: a.nome })}">${bankAvatar(a.banco, a.nome)}<div><strong>${esc(a.nome)}${tagOf}</strong>${selo}</div>
      <div class="row-value ${a.saldo < 0 ? 'neg' : ''}">${valor}${moeda}</div></a></li>`;
  }
  const dm = (iso) => fmtDate(iso).slice(0, 5);
  const stamp = a.faturaPaga ? `Fatura paga em ${dm(a.faturaPaga)} · falta conferir a próxima`
    : a.saldoEm ? `${esc(f.label)} · extrato ${dm(a.saldoEm)} · carga ${dm(a.ultimaCarga)}` : `${esc(f.label)} · carga ${dm(a.ultimaCarga)}`;
  return `<li><a class="row row-link" href="${lancHref({ conta: a.nome })}">${bankAvatar(a.banco, a.nome)}
    <div><strong>${esc(a.nome)}${tagOf}</strong><span class="sub">${esc(a.tipo)} · ${esc(a.titular)}${a.conferido === false ? ' · saldo calculado' : ''}${sinc ? ` · Open Finance, dados do banco ${sinc}` : ''}</span>
      <span class="stamp ${a.faturaPaga ? 'warn' : f.cls}">${stamp}</span></div>
    <div class="row-value ${a.saldo < 0 ? 'neg' : ''}">${valor}${moeda}</div></a></li>`;
}

const SEGS = [
  { id: 'categorias', label: 'Categorias' },
  { id: 'metas', label: 'Metas' },
  { id: 'balanco', label: 'Balanço' },
  { id: 'ano', label: 'Ano' },
  { id: 'diario', label: 'Por dia' },
];
const segBar = (cur) => `<nav class="seg" aria-label="Relatórios">${SEGS.map((x) => `<a href="#/relatorios/${x.id}" class="${x.id === cur ? 'is-active' : ''}" ${x.id === cur ? 'aria-current="page"' : ''}>${x.label}</a>`).join('')}</nav>`;

async function viewRelatorios(param) {
  const [seg, sub, sub2] = String(param || '').split('/');
  // Liquidez mudou para Investir.
  if (seg === 'liquidez') { location.replace('#/investimentos/liquidez'); return; }
  const cur = SEGS.some((x) => x.id === seg) ? seg : 'categorias';
  if (cur === 'ano') {
    renderTopbar({ title: 'Relatórios', usoChips: true });
    return mount(segBar(cur) + periodoHtml(await api.dataset(), sub, sub2 === 'receitas' ? 'Receita' : 'Despesa'));
  }
  renderTopbar({ title: 'Relatórios', monthPicker: true });
  if (cur === 'balanco') return mount(segBar(cur) + await balancoHtml());
  if (cur === 'metas') {
    const html = metasCard(await api.metas(state.month), state.month);
    return mount(segBar(cur) + (html || card('Metas', '<p class="muted">Nenhuma meta cadastrada. Crie na aba Metas da planilha (ou me peça).</p>')));
  }
  if (cur === 'diario') {
    const dd = await api.daily(state.month, state.uso, state.today);
    return mount(segBar(cur) + dailyCard(dd));
  }
  const tipo = sub === 'receitas' ? 'Receita' : 'Despesa';
  const [cats, sum, split] = await Promise.all([api.categories(state.month, state.uso, tipo), api.summary(state.month, state.uso), api.usoSplit(state.month)]);
  // Reembolsos sem categoria de gasto: a diferença entre a soma das categorias e o gasto líquido do mês.
  const abat = tipo === 'Despesa' ? Math.max(0, cats.reduce((x, c) => x + c.total, 0) - sum.despesas) : 0;
  const porUso = tipo === 'Despesa' && state.uso === 'Todos' ? card('Despesas por uso', stacked([
    { label: 'Comum', valor: split.Comum || 0 }, { label: 'Higor', valor: split.Higor || 0 }, { label: 'Ângela', valor: split['Ângela'] || 0 },
  ], { href: (p) => lancHref({ tipo: 'Despesa', uso: p.label }) })) : '';
  return mount(segBar(cur) + categoriasHtml(cats, tipo, abat) + porUso);
}

/** Linha de fechamento das categorias: reembolsos recebidos abatem o gasto. */
function abatLinha(abat, liquido) {
  return `<div class="abat"><span>Reembolsos recebidos</span><span class="pos">−${fmtMoney(abat)}</span></div>
    <div class="abat abat-total"><span>Gasto líquido</span><strong>${fmtMoney(liquido)}</strong></div>`;
}

/** Despesas | Receitas (links) e o seletor de ordem das listas de categorias. */
function tipoCatSeg(tipo, href) {
  return `<nav class="seg seg-sub" aria-label="Despesas ou receitas">${[['Despesa', 'Despesas'], ['Receita', 'Receitas']].map(([v, l]) => `<a href="${href(v)}" class="${tipo === v ? 'is-active' : ''}" ${tipo === v ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
}
function ordemCatSel(comVariacao) {
  const ops = [['valor', 'Maior valor'], ['nome', 'Nome (A–Z)'], ...(comVariacao ? [['variacao', 'Maior alta']] : [])];
  const cur = ops.some(([v]) => v === state.catOrdem) ? state.catOrdem : 'valor';
  return `<select class="sel sel-mini" data-action="cat-ordem" aria-label="Ordenar categorias">${ops.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
}
/** Ordena mantendo a cor de cada categoria (a cor segue a categoria, não a posição). */
function ordenarCats(lista, valor, variacao) {
  const cor = new Map([...lista].sort((a, b) => valor(b) - valor(a)).map((c, i) => [c, i < 8 ? i : 9]));
  const ord = state.catOrdem;
  const out = [...lista];
  if (ord === 'nome') out.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  else if (ord === 'variacao' && variacao) out.sort((a, b) => (variacao(b) ?? -Infinity) - (variacao(a) ?? -Infinity) || valor(b) - valor(a));
  else out.sort((a, b) => valor(b) - valor(a));
  return out.map((c) => ({ ...c, cor: cor.get(c) }));
}

/** Categorias: rosca com as 8 maiores (+ Outras) e lista com valor, % e variação. */
function categoriasHtml(cats, tipo = 'Despesa', abat = 0) {
  const rec = tipo === 'Receita';
  const nomeTipo = rec ? 'Receitas' : 'Despesas';
  const seg = tipoCatSeg(tipo, (v) => (v === 'Receita' ? '#/relatorios/categorias/receitas' : '#/relatorios/categorias'));
  const total = cats.reduce((s, c) => s + c.total, 0);
  if (!total) return seg + card(`${nomeTipo} por categoria`, `<p class="muted">Nenhuma ${rec ? 'receita' : 'despesa'} neste mês.</p>`);
  const top = cats.slice(0, 8).map((c, i) => ({ ...c, cor: i }));
  const resto = cats.slice(8);
  const partes = resto.length ? [...top, { categoria: 'Outras', total: resto.reduce((s, c) => s + c.total, 0), cor: 8, outras: true }] : top;
  const lista = ordenarCats(cats.map((c) => ({ ...c, nome: c.categoria })), (c) => c.total, (c) => c.variacao);
  const href = (c) => (rec ? lancHref({ tipo: 'Receita', cat: c.categoria }) : `#/gastos/${encodeURIComponent(c.categoria)}`);
  const linha = (c) => {
    const alta = rec ? c.variacao < -0.1 : c.variacao > 0.1;
    const baixa = rec ? c.variacao > 0.1 : c.variacao < -0.1;
    const delta = c.variacao == null ? '' : ` · <span class="delta ${alta ? 'up' : baixa ? 'down' : ''}">${c.variacao > 0 ? '+' : ''}${fmtPct(c.variacao)} vs média</span>`;
    return `<li><a class="cat-row" href="${href(c)}"><span class="dot c${c.cor}"></span>
      <span class="cat-name">${esc(c.categoria)}</span>
      <span class="cat-val"><span>${porque(fmtMoney(c.total), async () => ex.categoria(c, { d: await api.dataset(), month: state.month, uso: state.uso, tipo, total, links: { cat: href(c) } }))}</span><em>${fmtPct(c.total / total)}${delta}</em></span>${icon('right')}</a></li>`;
  };
  return `${seg}${card(`${nomeTipo} · ${fmtMonth(state.month)}`,
    donut(partes.map((p) => ({ valor: p.total, cor: p.cor })), { total, label: nomeTipo })
    + `<div class="list-tools">${ordemCatSel(true)}</div><ul class="cat-list">${lista.map(linha).join('')}</ul>`
    + (abat >= 0.5 ? abatLinha(abat, total - abat) : ''),
    `<a class="link" href="${lancHref({ tipo })}">Lançamentos</a>`)}
    <p class="fine">Percentual sobre o total de ${nomeTipo.toLowerCase()} do mês. A variação compara com a média dos 3 meses anteriores.${rec && cats.some((c) => c.categoria === 'Venda de imóvel') ? ' Inclui a venda de imóvel, que fica fora das entradas no resto do app.' : ''}${state.uso !== 'Todos' ? ` Filtro: uso ${esc(state.uso)}.` : ''}</p>`;
}

// ---------- Liquidez: quanto dá para tirar, de onde e quando ----------

function liquidezHtml(itens) {
  const valor = (i) => (i.liquidoHoje != null ? i.liquidoHoje : i.saldo || 0);
  const hoje = itens.filter((i) => prazoResgate(i) === 0);
  const dias = itens.filter((i) => prazoResgate(i) > 0).sort((a, b) => prazoResgate(a) - prazoResgate(b));
  const presos = itens.filter((i) => prazoResgate(i) == null).sort((a, b) => (a.vencimento || '9999').localeCompare(b.vencimento || '9999'));
  const soma = (xs, f = valor) => xs.reduce((s, i) => s + f(i), 0);
  const tHoje = soma(hoje);
  const tDias = soma(dias);
  const tPresos = soma(presos, (i) => i.saldo || 0);
  const total = tHoje + tDias + tPresos || 1;
  if (!itens.length) return card('Liquidez', '<p class="muted">A carteira é preenchida a partir das posições exportadas de cada banco.</p>');

  const banco = (i) => i.plataforma || i.instituicao || '—';
  const porBanco = {};
  hoje.forEach((i) => { (porBanco[banco(i)] = porBanco[banco(i)] || []).push(i); });
  const blocoHoje = Object.entries(porBanco).sort((a, b) => soma(b[1]) - soma(a[1])).map(([nome, xs]) => `
    <details class="more liq-bank"><summary>${bankAvatar(nome, nome)}<span><strong>${esc(nome)}</strong><span class="sub">${xs.length} ${xs.length === 1 ? 'aplicação' : 'aplicações'}</span></span><span class="row-value pos">${fmtMoney(soma(xs))}</span></summary>
      <ul class="list">${xs.sort((a, b) => valor(b) - valor(a)).map((i) => `<li class="row"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(i.taxa)}${i.objetivo ? ` · ${esc(i.objetivo)}` : ''}</span></div><span class="row-value">${fmtMoney(valor(i))}</span></li>`).join('')}</ul></details>`).join('');

  const blocoDias = dias.map((i) => `<li class="row"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(banco(i))} · ${esc(i.liquidez)}: cai em ${prazoResgate(i)} ${prazoResgate(i) === 1 ? 'dia útil' : 'dias'}</span></div><span class="row-value">${fmtMoney(valor(i))}</span></li>`).join('');

  const porAno = {};
  presos.forEach((i) => { const a = i.vencimento ? i.vencimento.slice(0, 4) : 'Sem data'; (porAno[a] = porAno[a] || []).push(i); });
  const blocoPresos = Object.entries(porAno).map(([ano, xs]) => `
    <details class="more"><summary><span><strong>Vence em ${esc(ano)}</strong><span class="sub">${xs.length} ${xs.length === 1 ? 'aplicação' : 'aplicações'}</span></span><span class="row-value">${fmtMoney(soma(xs, (i) => i.saldo || 0))}</span></summary>
      <ul class="list">${xs.map((i) => { const d = i.vencimento ? daysBetween(state.today, i.vencimento) : null; return `<li class="row"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(banco(i))} · ${i.vencimento ? `${fmtDate(i.vencimento)} · ${d < 0 ? 'vencido' : d <= 90 ? `em ${d} dias` : `em ${Math.round(d / 30)} meses`}` : 'sem data'}</span></div><span class="row-value">${fmtMoney(i.saldo)}</span></li>`; }).join('')}</ul></details>`).join('');

  return `<div class="kpis">
      <div class="kpi"><span>Pode tirar hoje</span><strong class="pos">${porque(fmtMoney(tHoje), () => ex.liquidez('Pode tirar hoje', 'Aplicações com resgate no mesmo dia, pelo valor líquido estimado (já sem IR e IOF).', Object.entries(porBanco).map(([n, xs]) => ({ rot: n, sub: `${xs.length} ${xs.length === 1 ? 'aplicação' : 'aplicações'}`, v: soma(xs) })), tHoje))}</strong></div>
      <div class="kpi"><span>Em até ${Math.max(0, ...dias.map(prazoResgate)) || 30} dias</span><strong>${porque(fmtMoney(tDias), () => ex.liquidez('Em poucos dias', 'Aplicações que caem na conta alguns dias depois do pedido de resgate, pelo valor líquido estimado.', dias.map((i) => ({ rot: i.produto, sub: `${banco(i)} · ${prazoResgate(i)} ${prazoResgate(i) === 1 ? 'dia útil' : 'dias'}`, v: valor(i) })), tDias))}</strong></div>
    </div>
    ${card('Quando o dinheiro fica livre', `${stacked([{ label: 'Hoje', valor: tHoje }, { label: 'Em dias', valor: tDias }, { label: 'No vencimento', valor: tPresos }])}`, `<span class="fine">${fmtPct(tHoje / total)} livre hoje</span>`)}
    ${card(`Pode tirar hoje · ${fmtMoney(tHoje)}`, blocoHoje || '<p class="muted">Nenhuma aplicação com resgate diário.</p>')}
    ${dias.length ? card(`Em poucos dias · ${fmtMoney(tDias)}`, `<ul class="list">${blocoDias}</ul>`) : ''}
    ${card(`Só no vencimento · ${fmtMoney(tPresos)}`, blocoPresos || '<p class="muted">Nada preso até o vencimento.</p>')}
    <p class="fine">"Hoje" e "em dias" mostram o valor líquido estimado (já sem IR e IOF). "No vencimento" mostra o saldo bruto. Alguns desses (CDBs do Nubank, debêntures, CRI) podem ser vendidos antes no mercado, mas pelo preço do dia, que pode ser menor.</p>`;
}

/** Balanço: entradas x saídas dos últimos 12 meses até o mês escolhido, com tabela mês a mês. */
async function balancoHtml() {
  const idx = state.months.indexOf(state.month);
  const meses = state.months.slice(Math.max(0, idx - 11), idx + 1);
  const mesHoje = state.today.slice(0, 7);
  // Mês atual e futuros: soma o que ainda está no Previsto (só em "Todos": o Previsto não tem uso).
  const forecast = state.uso === 'Todos' ? await api.forecast() : [];
  const pendente = (m) => {
    const f = m >= mesHoje && forecast.find((x) => x.mes === m);
    const itens = f ? f.itens.filter((i) => !i.fatura && (!i.status || i.status === 'Previsto')) : [];
    return { rec: itens.reduce((t, i) => t + Math.max(i.valor, 0), 0), desp: -itens.reduce((t, i) => t + Math.min(i.valor, 0), 0) };
  };
  const linhas = await Promise.all(meses.map(async (m) => {
    const s = await api.summary(m, state.uso);
    const p = pendente(m);
    const temPrev = p.rec > 0 || p.desp > 0;
    return {
      key: m, label: fmtMonthShort(m).slice(0, 3), mes: m, entradas: s.receitas, saidas: s.despesas, resultado: s.saldo, saidasRotina: s.despesasRotina,
      ...(temPrev ? { prevEntradas: s.receitas + p.rec, prevSaidas: s.despesas + p.desp, prevResultado: s.saldo + p.rec - p.desp } : {}),
    };
  }));
  // Média só dos meses fechados: o mês atual e os futuros ainda estão incompletos.
  const fechados = linhas.filter((l) => l.mes < mesHoje);
  // Média sem os gastos fora da rotina (extraordinários e anuais), para não distorcer.
  const tot = fechados.reduce((a, l) => ({ e: a.e + l.entradas, s: a.s + l.saidasRotina }), { e: 0, s: 0 });
  const n = fechados.length || 1;
  const cur = linhas[linhas.length - 1];
  const cls = (v) => (v >= 0 ? 'in' : 'out');
  const prevTxt = (v, c) => `<small class="tbl-prev ${c}">prev. ${fmtNum(v)}</small>`;
  const algumPrev = linhas.some((l) => l.prevResultado !== undefined);
  const rotPrev = state.month > mesHoje ? 'com o previsto' : 'fim do mês';
  const tabela = `<div class="scroll-x"><table class="tbl"><thead><tr><th>Mês</th><th>Entradas</th><th>Saídas</th><th>Resultado</th></tr></thead><tbody>
    ${[...linhas].reverse().map((l) => `<tr class="${l.key === state.month ? 'is-current' : ''}">
      <td><a href="${lancHref({ mes: l.mes })}">${esc(fmtMonthShort(l.mes))}</a></td>
      <td class="in">${fmtNum(l.entradas)}${l.prevEntradas !== undefined && l.prevEntradas !== l.entradas ? prevTxt(l.prevEntradas, 'in') : ''}</td>
      <td class="out">${fmtNum(l.saidas)}${l.prevSaidas !== undefined && Math.abs(l.prevSaidas - l.saidas) > 0.004 ? prevTxt(l.prevSaidas, 'out') : ''}</td>
      <td class="${cls(l.resultado)}">${fmtNum(l.resultado)}${l.prevResultado !== undefined ? prevTxt(l.prevResultado, cls(l.prevResultado)) : ''}</td></tr>`).join('')}
    </tbody>${fechados.length ? `<tfoot><tr><td>Média</td><td>${fmtNum(tot.e / n)}</td><td>${fmtNum(tot.s / n)}</td><td>${fmtNum((tot.e - tot.s) / n)}</td></tr></tfoot>` : ''}</table></div>`;
  const hint = (v, c) => `<em class="kpi-hint">${rotPrev}: <b class="${c}">${fmtMoney(v)}</b></em>`;
  return `<div class="kpis">
      <a class="kpi kpi-link" href="${lancHref({ tipo: 'Receita' })}"><span>Entradas · ${esc(fmtMonthShort(state.month))}</span><strong class="pos">${porque(fmtMoney(cur?.entradas), async () => ex.mes('receitas', await pqMes()))}</strong>${cur?.prevEntradas !== undefined && cur.prevEntradas !== cur.entradas ? hint(cur.prevEntradas, 'pos') : ''}</a>
      <a class="kpi kpi-link" href="${lancHref({ tipo: 'Despesa' })}"><span>Saídas · ${esc(fmtMonthShort(state.month))}</span><strong class="neg">${porque(fmtMoney(cur?.saidas), async () => ex.mes('despesas', await pqMes()))}</strong>${cur?.prevSaidas !== undefined && Math.abs(cur.prevSaidas - cur.saidas) > 0.004 ? hint(cur.prevSaidas, 'neg') : ''}</a>
    </div>
    ${card('Entradas x Saídas', `${gBars(linhas, { highlight: state.month, href: (p) => lancHref({ mes: p.key }) })}
      <div class="legend-inline"><span><i class="li-in"></i>Entradas</span><span><i class="li-out"></i>Saídas</span>${algumPrev ? '<span><i class="li-prev"></i>Previsto</span>' : ''}</div>`,
      `<span class="fine">${linhas.length} ${linhas.length === 1 ? 'mês' : 'meses'}</span>`)}
    ${card('Mês a mês', tabela, '<span class="fine">em R$</span>')}
    <p class="fine">Entradas sem venda de imóvel; reembolsos abatem as saídas; transferências entre contas e pagamento de fatura não entram.${algumPrev ? ' "prev." e a parte clara das barras somam o que ainda está no Previsto (salários, contas fixas, parcelas), sem o gasto do dia a dia.' : ''} A média usa só os meses fechados e deixa de fora os gastos extraordinários e anuais. Toque num mês para ver os lançamentos.</p>`;
}

// ---------- Ano e semestre: o período inteiro, um mês compensando o outro ----------


/** Opções de período: cada ano com dados, seus semestres (quando diferem do ano) e os últimos 12 meses. */
function periodos(months, today) {
  const atual = today.slice(0, 7);
  const anos = [...new Set(months.map((m) => m.slice(0, 4)))].sort().reverse();
  const dentro = (de, ate) => months.filter((m) => m >= de && m <= ate).join();
  const out = [];
  anos.forEach((y) => {
    out.push({ id: y, label: y, nome: `o ano de ${y}`, de: `${y}-01`, ate: `${y}-12` });
    const doAno = dentro(`${y}-01`, `${y}-12`);
    [['2', '07', '12'], ['1', '01', '06']].forEach(([s, a, b]) => {
      const meses = dentro(`${y}-${a}`, `${y}-${b}`);
      if (meses && meses !== doAno) out.push({ id: `${y}-S${s}`, label: `${s}º sem ${y.slice(2)}`, nome: `o ${s}º semestre de ${y}`, de: `${y}-${a}`, ate: `${y}-${b}` });
    });
  });
  out.push({ id: '12m', label: '12 meses', nome: 'os últimos 12 meses', de: shiftMonth(atual, -11), ate: atual });
  return out;
}

/** Totais de um mês: entradas (sem venda de imóvel), rendimentos, saídas e despesas por categoria. */
function totaisDoMes(tx) {
  const r = { entradas: 0, rendimentos: 0, saidas: 0, imovel: 0, cats: {}, recs: {} };
  tx.forEach((t) => {
    if (t.t === 'Receita') {
      if (t.c === 'Venda de imóvel' || t.c === 'Doação recebida' || t.x) { r.imovel += t.v; return; }
      r.entradas += t.v;
      r.recs[t.c] = (r.recs[t.c] || 0) + t.v;
      if (t.c === 'Rendimentos') r.rendimentos += t.v;
    } else if (t.t === 'Despesa') {
      r.saidas -= t.v;
      r.cats[t.c] = (r.cats[t.c] || 0) - t.v;
    }
  });
  return r;
}

function periodoDados(d, p, uso, today) {
  const atual = today.slice(0, 7);
  const doUso = (t) => !uso || uso === 'Todos' || t.u === uso;
  const temDados = new Set(d.months);
  const doMes = (m) => txDoMes(d, m).filter(doUso);

  // Base para estimar gastos que o Previsto não cobre (mercado, cartão): média dos 6 últimos meses fechados.
  const fechados = d.months.filter((m) => m < atual).slice(-6);
  const mediaSaidas = fechados.length ? fechados.reduce((s, m) => s + totaisDoMes(doMes(m)).saidas, 0) / fechados.length : 0;
  const prev = Object.fromEntries((d.forecast || []).map((f) => [f.mes, f.itens.filter((i) => !i.status || i.status === 'Previsto')]));
  const projeta = !uso || uso === 'Todos';

  const linhas = [];
  for (let m = p.de; m <= p.ate; m = shiftMonth(m, 1)) {
    const estado = m < atual ? 'fechado' : m === atual ? 'parcial' : 'futuro';
    if (estado !== 'futuro' && !temDados.has(m)) continue;
    if (estado === 'futuro' && !projeta) continue;
    const r = totaisDoMes(doMes(m));
    const l = { mes: m, estado, ...r, resultado: r.entradas - r.saidas };
    if (projeta && estado !== 'fechado') {
      const itens = prev[m] || [];
      const recPrev = itens.reduce((s, i) => s + Math.max(i.valor, 0), 0);
      const despPrev = -itens.reduce((s, i) => s + Math.min(i.valor, 0), 0);
      const entradas = r.entradas + recPrev;
      const saidas = Math.max(r.saidas + despPrev, mediaSaidas);
      l.proj = { entradas, saidas, resultado: entradas - saidas };
    }
    linhas.push(l);
  }
  const reais = linhas.filter((l) => l.estado !== 'futuro');
  const parcial = reais.find((l) => l.estado === 'parcial');
  const fracao = parcial ? Math.min(1, Number(today.slice(8, 10)) / diasNoMes(parcial.mes)) : 0;
  const n = reais.filter((l) => l.estado === 'fechado').length + fracao;
  const soma = (xs, f) => xs.reduce((s, l) => s + f(l), 0);
  const tot = {
    entradas: soma(reais, (l) => l.entradas), saidas: soma(reais, (l) => l.saidas),
    rendimentos: soma(reais, (l) => l.rendimentos), imovel: soma(reais, (l) => l.imovel),
  };
  tot.resultado = tot.entradas - tot.saidas;
  tot.taxa = tot.entradas > 0 ? tot.resultado / tot.entradas : null;

  // Categorias do período, com média por mês.
  const cats = {};
  const recs = {};
  reais.forEach((l) => {
    Object.entries(l.cats).forEach(([c, v]) => { cats[c] = (cats[c] || 0) + v; });
    Object.entries(l.recs).forEach(([c, v]) => { recs[c] = (recs[c] || 0) + v; });
  });

  // Projeção do fechamento: meses fechados como foram + o resto estimado.
  const comProj = linhas.some((l) => l.proj);
  const fim = comProj ? linhas.reduce((a, l) => {
    const x = l.proj || l;
    return { entradas: a.entradas + x.entradas, saidas: a.saidas + x.saidas };
  }, { entradas: 0, saidas: 0 }) : null;
  if (fim) { fim.resultado = fim.entradas - fim.saidas; fim.taxa = fim.entradas > 0 ? fim.resultado / fim.entradas : null; }

  // Período anterior do mesmo tamanho, só se estiver todo fechado e com dados.
  const tam = (() => { let k = 0; for (let m = p.de; m <= p.ate; m = shiftMonth(m, 1)) k += 1; return k; })();
  const antDe = shiftMonth(p.de, -tam), antAte = shiftMonth(p.de, -1);
  let anterior = null;
  const antMeses = []; for (let m = antDe; m <= antAte; m = shiftMonth(m, 1)) antMeses.push(m);
  if (antMeses.every((m) => temDados.has(m) && m < atual)) {
    const ts = antMeses.map((m) => totaisDoMes(doMes(m)));
    const c = {};
    const r = {};
    ts.forEach((t) => {
      Object.entries(t.cats).forEach(([k, v]) => { c[k] = (c[k] || 0) + v; });
      Object.entries(t.recs).forEach(([k, v]) => { r[k] = (r[k] || 0) + v; });
    });
    anterior = { n: antMeses.length, saidas: soma(ts, (t) => t.saidas), resultado: soma(ts, (t) => t.entradas - t.saidas), cats: c, recs: r,
      nome: tam === 6 ? `semestre anterior` : tam === 12 ? '12 meses anteriores' : 'período anterior' };
  }

  // O que puxou o pior e o melhor mês, comparando com a média dos outros meses fechados.
  const fech = reais.filter((l) => l.estado === 'fechado');
  const motivo = (l) => {
    const outros = fech.filter((o) => o !== l);
    if (!outros.length) return null;
    const media = (k, f) => outros.reduce((s, o) => s + (f(o)[k] || 0), 0) / outros.length;
    const desp = Object.keys(l.cats).map((c) => ({ c, v: l.cats[c], m: media(c, (o) => o.cats), tipo: 'despesa' }));
    const rec = Object.keys(l.recs).map((c) => ({ c, v: l.recs[c], m: media(c, (o) => o.recs), tipo: 'receita' }));
    return { desp: desp.sort((a, b) => (b.v - b.m) - (a.v - a.m))[0], rec: rec.sort((a, b) => (b.v - b.m) - (a.v - a.m))[0] };
  };
  const ordenados = [...fech].sort((a, b) => a.resultado - b.resultado);
  const pior = ordenados[0] || null;
  const melhor = ordenados[ordenados.length - 1] || null;

  return { p, linhas, reais, n, tot, cats, recs, fim, anterior, mediaSaidas, parcial, fracao,
    pior: pior && { ...pior, motivo: motivo(pior) }, melhor: melhor && melhor !== pior ? { ...melhor, motivo: motivo(melhor) } : null };
}

/** Barras divergentes do resultado de cada mês: acima de zero sobrou, abaixo faltou. */
function barrasResultado(linhas, { destaque = [] } = {}) {
  const W = 340, H = 190, topo = 16, base = 36;
  const val = (l) => (l.proj && l.estado !== 'fechado' ? l.proj.resultado : l.resultado);
  const max = Math.max(1, ...linhas.map((l) => Math.max(val(l), 0)));
  const min = Math.min(0, ...linhas.map((l) => Math.min(val(l), 0)));
  const alt = H - topo - base;
  const y = (v) => topo + ((max - v) / (max - min)) * alt;
  const slot = W / linhas.length;
  const bw = Math.min(26, slot * 0.62);
  const zero = y(0);
  const barras = linhas.map((l, i) => {
    const v = val(l);
    const x = i * slot + (slot - bw) / 2;
    const h = Math.max(2, Math.abs(y(v) - zero));
    const yy = v >= 0 ? zero - h : zero;
    const cls = `${v >= 0 ? 'db-pos' : 'db-neg'}${l.estado !== 'fechado' ? ' db-est' : ''}`;
    const rot = fmtMonthShort(l.mes).slice(0, 3);
    const marca = destaque.includes(l.mes)
      ? `<text class="db-val" x="${(x + bw / 2).toFixed(1)}" y="${(v >= 0 ? yy - 4 : yy + h + 11).toFixed(1)}" text-anchor="middle">${esc(fmtCompact(v))}</text>` : '';
    const quando = l.estado === 'futuro' ? ' (estimado)' : l.estado === 'parcial' ? ' (em andamento)' : '';
    return `<a href="${lancHref({ mes: l.mes })}" aria-label="${esc(fmtMonthShort(l.mes))}${quando}: ${v >= 0 ? 'sobrou' : 'faltou'} ${esc(fmtMoney(Math.abs(v)))}">
      <title>${esc(fmtMonthShort(l.mes))}${quando}: ${esc(fmtMoney(v))}</title>
      <rect class="db-hit" x="${(i * slot).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H}"></rect>
      <rect class="${cls}" x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3"></rect>
      ${marca}<text class="db-lab" x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(rot)}</text></a>`;
  }).join('');
  return `<svg class="divbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Resultado de cada mês">
    <line class="db-zero" x1="0" x2="${W}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}"></line>${barras}</svg>`;
}

function periodoHtml(d, sel, tipoCat = 'Despesa') {
  const opcoes = periodos(d.months, state.today);
  const p = opcoes.find((o) => o.id === sel) || opcoes[0];
  const a = periodoDados(d, p, state.uso, state.today);
  const chips = `<div class="chips chips-periodo" role="group" aria-label="Período">${opcoes.map((o) => `<a class="chip ${o.id === p.id ? 'is-active' : ''}" href="#/relatorios/ano/${o.id}${tipoCat === 'Receita' ? '/receitas' : ''}" ${o.id === p.id ? 'aria-current="page"' : ''}>${esc(o.label)}</a>`).join('')}</div>`;
  if (!a.reais.length) return chips + card('Período', '<p class="muted">Ainda não há lançamentos neste período.</p>');

  const { tot, n } = a;
  const ate = a.parcial ? ` até ${fmtDate(state.today).slice(0, 5)}` : '';
  const pp = (tipo, html) => porque(html, () => ex.periodo(tipo, a, { links: pqLinks() }));
  const kpis = `<div class="kpis">
    <div class="kpi"><span>Entradas${ate}</span><strong class="pos">${pp('entradas', fmtMoney(tot.entradas))}</strong></div>
    <div class="kpi"><span>Saídas${ate}</span><strong class="neg">${pp('saidas', fmtMoney(tot.saidas))}</strong></div>
    <div class="kpi"><span>${tot.resultado >= 0 ? 'Sobrou' : 'Faltou'}</span><strong class="${tot.resultado >= 0 ? 'pos' : 'neg'}">${pp('resultado', fmtMoney(Math.abs(tot.resultado)))}</strong></div>
    <div class="kpi"><span>Taxa de poupança</span><strong>${pp('taxa', fmtPct(tot.taxa))}</strong></div>
  </div>`;

  // Um mês compensa o outro (só meses fechados; o mês corrente ainda pode mudar).
  const fech = a.reais.filter((l) => l.estado === 'fechado');
  const neg = fech.filter((l) => l.resultado < 0);
  const pos = fech.filter((l) => l.resultado >= 0);
  const somaNeg = neg.reduce((s, l) => s + l.resultado, 0);
  const somaPos = pos.reduce((s, l) => s + l.resultado, 0);
  const saldoFech = somaPos + somaNeg;
  const qtd = (k, um, varios) => `${k} ${k === 1 ? um : varios}`;
  const frase = !fech.length ? 'O primeiro mês do período ainda está em andamento.'
    : neg.length
      ? `Dos ${qtd(fech.length, 'mês fechado', 'meses fechados')}, ${neg.length === fech.length ? 'todos ficaram' : `${neg.length} ${neg.length === 1 ? 'ficou' : 'ficaram'}`} no vermelho (faltaram ${fmtMoneyShort(-somaNeg)} somando todos)${pos.length ? ` e ${pos.length} ${pos.length === 1 ? 'sobrou' : 'sobraram'} ${fmtMoneyShort(somaPos)}` : ''}. No saldo, ${saldoFech >= 0 ? `sobraram ${fmtMoneyShort(saldoFech)}` : `faltaram ${fmtMoneyShort(-saldoFech)}`}: média de ${fmtMoneyShort(saldoFech / fech.length)} por mês.`
      : `Nenhum dos ${qtd(fech.length, 'mês fechado', 'meses fechados')} ficou no vermelho: sobraram ${fmtMoneyShort(somaPos)}, média de ${fmtMoneyShort(somaPos / fech.length)} por mês.`;
  const motivoTxt = (l, ruim) => {
    const m = l.motivo;
    if (!m) return '';
    const d1 = m.desp && m.desp.v - m.desp.m;
    const r1 = m.rec && m.rec.v - m.rec.m;
    if (ruim) return d1 > 0 ? ` Puxado por ${esc(m.desp.c)}: ${fmtMoneyShort(m.desp.v)} (média ${fmtMoneyShort(m.desp.m)}).` : '';
    if (r1 > 0 && (!d1 || r1 >= -d1)) return ` Entrou ${esc(m.rec.c)} acima do normal: ${fmtMoneyShort(m.rec.v)} (média ${fmtMoneyShort(m.rec.m)}).`;
    return '';
  };
  const destaques = [a.pior?.mes, a.melhor?.mes].filter(Boolean);
  const extremos = [
    a.melhor ? `<li class="row"><div><strong>Melhor mês · ${esc(fmtMonthShort(a.melhor.mes))}</strong><span class="sub">${a.melhor.resultado >= 0 ? 'Sobrou' : 'Faltou'} ${fmtMoneyShort(Math.abs(a.melhor.resultado))}.${motivoTxt(a.melhor, false)}</span></div></li>` : '',
    a.pior ? `<li class="row"><div><strong>${a.pior.resultado < 0 ? 'Mês mais apertado' : 'Mês que menos sobrou'} · ${esc(fmtMonthShort(a.pior.mes))}</strong><span class="sub">${a.pior.resultado >= 0 ? 'Sobrou' : 'Faltou'} ${fmtMoneyShort(Math.abs(a.pior.resultado))}.${motivoTxt(a.pior, true)}</span></div></li>` : '',
  ].join('');
  const temEst = a.linhas.some((l) => l.estado !== 'fechado' && l.proj);
  const compensa = card('Um mês compensa o outro', `${barrasResultado(a.linhas, { destaque: destaques })}
    <div class="legend-inline"><span><i class="li-in"></i>Sobrou</span><span><i class="li-out"></i>Faltou</span>${temEst ? '<span><i class="li-est"></i>Estimado</span>' : ''}</div>
    <p class="lead-txt">${frase}</p>${extremos ? `<ul class="list">${extremos}</ul>` : ''}`);

  // Como deve fechar.
  const proximos = a.linhas.filter((l) => l.estado === 'futuro').map((l) => fmtMonthShort(l.mes).slice(0, 3));
  const fecha = a.fim && a.linhas.some((l) => l.estado === 'futuro') ? card(`Como ${p.nome} deve fechar`, `<div class="kpis kpis-2">
      <div class="kpi"><span>Sobra estimada</span><strong class="${a.fim.resultado >= 0 ? 'pos' : 'neg'}">${fmtMoneyShort(a.fim.resultado)}</strong></div>
      <div class="kpi"><span>Taxa de poupança</span><strong>${fmtPct(a.fim.taxa)}</strong></div></div>
    <p class="fine">Soma o que já aconteceu com o que falta${proximos.length ? ` (resto de ${esc(fmtMonthShort(a.parcial?.mes || state.today.slice(0, 7)).slice(0, 3))} e ${esc(proximos.join(', '))})` : ' do mês'}: entradas do Previsto e, nas saídas, o Previsto ou a média de gastos dos últimos 6 meses (${fmtMoneyShort(a.mediaSaidas)}), o que for maior.</p>`) : '';

  // Meta de aporte (sobra sem contar rendimentos).
  const metaMes = d.perfil?.aposentadoria?.metaAporte;
  const aporte = tot.resultado - tot.rendimentos;
  const metaCard = metaMes && (state.uso === 'Todos') ? (() => {
    const alvo = metaMes * n;
    const w = Math.max(0, Math.min(100, (aporte / (alvo || 1)) * 100));
    const cls = aporte >= alvo ? 'is-ok' : aporte >= alvo * 0.7 ? 'is-warn' : 'is-bad';
    return card('Meta de aporte', `<div class="meter ${cls}" role="img" aria-label="${isHidden() ? 'Meta, valor oculto' : `${Math.round(w)}% da meta`}"><div class="meter-fill" data-w="${w.toFixed(1)}"></div></div>
      <p class="lead-txt">${aporte >= 0 ? `Sobraram ${fmtMoneyShort(aporte)}` : `Faltaram ${fmtMoneyShort(-aporte)}`} sem contar rendimentos, ${aporte >= alvo ? 'acima' : 'abaixo'} da meta de ${fmtMoneyShort(alvo)} para o período (${fmtMoneyShort(metaMes)} por mês). Média: ${fmtMoneyShort(aporte / (n || 1))} por mês.</p>`,
    aporte > 0 ? `<span class="fine">${fmtPct(aporte / (alvo || 1))} da meta</span>` : '');
  })() : '';

  // Comparação com o período anterior.
  const ant = a.anterior;
  const comp = ant ? (() => {
    const gMes = tot.saidas / (n || 1), gAnt = ant.saidas / ant.n;
    const sMes = tot.resultado / (n || 1), sAnt = ant.resultado / ant.n;
    const v = (gMes - gAnt) / (gAnt || 1);
    return `<p class="fine">Comparando com o ${esc(ant.nome)}: gastos de ${fmtMoneyShort(gMes)} por mês (${v > 0 ? '+' : ''}${fmtPct(v)}) e sobra de ${fmtMoneyShort(sMes)} por mês (antes ${fmtMoneyShort(sAnt)}).</p>`;
  })() : '';

  // Para onde foi (despesas) ou de onde veio (receitas) o dinheiro.
  const rec = tipoCat === 'Receita';
  const fonte = rec ? a.recs : a.cats;
  const fonteAnt = ant ? (rec ? ant.recs : ant.cats) : null;
  const media = (c, v) => {
    if (!fonteAnt) return null;
    const mAnt = (fonteAnt[c] || 0) / ant.n;
    return mAnt > 0 ? (v / (n || 1) - mAnt) / mAnt : null;
  };
  const brutas = Object.entries(fonte).filter(([, v]) => v > 0).map(([nome, v]) => ({ nome, v, var: media(nome, v) }));
  const lista = ordenarCats(brutas, (c) => c.v, ant ? (c) => c.var : null);
  const totalCats = brutas.reduce((s, c) => s + c.v, 0) || 1;
  const abatPeriodo = rec ? 0 : Math.max(0, totalCats - tot.saidas);
  const linhaCat = (c) => {
    const x = c.var;
    const alta = rec ? x < -0.1 : x > 0.1;
    const baixa = rec ? x > 0.1 : x < -0.1;
    const delta = x == null ? '' : ` · <span class="delta ${alta ? 'up' : baixa ? 'down' : ''}">${x > 0 ? '+' : ''}${fmtPct(x)}</span>`;
    return `<li><div class="cat-row"><span class="dot c${c.cor}"></span><span class="cat-name">${esc(c.nome)}</span>
      <span class="cat-val"><span>${fmtMoney(c.v)}</span><em>${fmtPct(c.v / totalCats)} · ${fmtMoneyShort(c.v / (n || 1))}/mês${delta}</em></span></div></li>`;
  };
  const topo = lista.slice(0, 8).map(linhaCat).join('');
  const resto = lista.slice(8).map(linhaCat).join('');
  const segCat = tipoCatSeg(tipoCat, (v) => `#/relatorios/ano/${p.id}${v === 'Receita' ? '/receitas' : ''}`);
  const cats = card(rec ? 'De onde veio' : 'Para onde foi', `${segCat}<div class="list-tools">${ordemCatSel(Boolean(ant))}</div>
    ${lista.length ? `<ul class="cat-list">${topo}</ul>${resto ? `<details class="more"><summary>Ver as outras ${lista.length - 8}</summary><ul class="cat-list">${resto}</ul></details>` : ''}` : `<p class="muted">Nenhuma ${rec ? 'receita' : 'despesa'} no período.</p>`}
    ${abatPeriodo >= 0.5 ? abatLinha(abatPeriodo, tot.saidas) : ''}
    ${ant ? `<p class="fine">A variação compara a média por mês com o ${esc(ant.nome)}.</p>` : ''}`,
  `<span class="fine">${lista.length} categorias</span>`);

  // Mês a mês com acumulado.
  let acum = 0;
  const corpo = a.reais.map((l) => { acum += l.resultado; return { ...l, acum }; }).reverse().map((l) => `<tr class="${l.estado === 'parcial' ? 'is-current' : ''}">
      <td><a href="${lancHref({ mes: l.mes })}">${esc(fmtMonthShort(l.mes))}${l.estado === 'parcial' ? '*' : ''}</a></td>
      <td class="in">${fmtInt(l.entradas)}</td><td class="out">${fmtInt(l.saidas)}</td>
      <td class="${l.resultado >= 0 ? 'in' : 'out'}">${fmtInt(l.resultado)}</td><td>${fmtInt(l.acum)}</td></tr>`).join('');
  const tabela = card('Mês a mês', `<div class="scroll-x"><table class="tbl"><thead><tr><th>Mês</th><th>Entradas</th><th>Saídas</th><th>Resultado</th><th>Acumulado</th></tr></thead>
    <tbody>${corpo}</tbody><tfoot><tr><td>Total</td><td>${fmtInt(tot.entradas)}</td><td>${fmtInt(tot.saidas)}</td><td>${fmtInt(tot.resultado)}</td><td></td></tr></tfoot></table></div>`,
  '<span class="fine">em R$</span>');

  const notas = [
    'Entradas sem venda de imóvel; reembolsos abatem as saídas em vez de contar como entrada; transferências entre contas, aplicações e pagamento de fatura não entram.',
    tot.rendimentos ? `Os rendimentos (${fmtMoneyShort(tot.rendimentos)}) estão nas entradas.` : '',
    tot.imovel ? `Ficaram de fora a venda de imóvel e outras receitas extraordinárias (já descontados comissão e impostos): ${fmtMoneyShort(tot.imovel)}.` : '',
    a.parcial ? `* ${fmtMonthShort(a.parcial.mes)} ainda em andamento; nas médias conta como ${fmtPctRef(a.fracao)} de mês.` : '',
    state.uso !== 'Todos' ? `Filtro: uso ${esc(state.uso)} (sem estimativa de fechamento).` : '',
  ].filter(Boolean).join(' ');

  return `${chips}${kpis}${comp}${compensa}${fecha}${metaCard}${cats}${tabela}<p class="fine">${notas}</p>`;
}

function dailyCard(dd) {
  const comGasto = dd.days.filter((d) => d.itens.length);
  if (!comGasto.length) return card('Despesas por dia', '<p class="muted">Nenhuma despesa neste mês.</p>');
  const stats = `<div class="day-stats">
    <div><span>Média por dia</span><strong>${fmtMoney(dd.media)}</strong></div>
    <div><span>Maior dia${dd.maior ? ` · ${fmtDate(dd.maior.dia).slice(0, 5)}` : ''}</span><strong>${dd.maior ? fmtMoney(dd.maior.total) : '—'}</strong></div>
  </div>`;
  const dias = comGasto.map((d) => `<details class="day"><summary>
      <span><strong>${esc(fmtDay(d.dia))}</strong><span class="sub">${d.itens.length} ${d.itens.length === 1 ? 'lançamento' : 'lançamentos'}</span></span>
      <span class="day-right"><span class="row-value">${fmtMoney(d.total)}</span><span class="sub">acum. ${fmtMoney(d.acumulado)}</span></span></summary>
      <ul class="list">${d.itens.map(txItem).join('')}</ul></details>`).join('');
  return card('Despesas por dia', `${dayBars(dd.days, { highlight: dd.maior?.dia })}${stats}<div class="days">${dias}</div>`,
    `<span class="fine">${dd.corridos ? `${dd.corridos} dias corridos` : ''}</span>`);
}

/**
 * Linha de lançamento. Despesa aparece positiva; receita com + e em verde.
 * Reembolso ou estorno (despesa positiva) aparece em verde com "−": abate o gasto.
 */
function txItem(t, { showDate = false } = {}) {
  const rec = t.t === 'Receita';
  const pqt = (html) => porque(html, () => ex.lancamento(t, { links: { conta: lancHref({ conta: t.a, mes: t.d.slice(0, 7) }) } }));
  const meta = [showDate ? fmtDate(t.d) : null, t.dc ? `compra ${fmtDate(t.dc).slice(0, 5)}` : null, t.c, t.a, t.u,
    t.x === 'E' ? 'extraordinário' : t.x === 'A' ? 'anual' : null].filter(Boolean).map(esc).join(' · ');
  if (!rec && t.v > 0) {
    return `<li class="row"><div><strong>${esc(maskDesc(t.s, 'Reembolso'))}</strong><span class="sub">${meta} · abate o gasto</span></div>
      <span class="row-value pos">${pqt(`−${fmtMoney(t.v)}`)}</span></li>`;
  }
  // Receita negativa (ex.: variação cambial para baixo) aparece com "−", sem o "+".
  const pos = rec && t.v >= 0;
  return `<li class="row"><div><strong>${esc(maskDesc(t.s, t.c || 'Lançamento'))}</strong><span class="sub">${meta}</span></div>
    <span class="row-value ${pos ? 'pos' : ''}">${pqt(`${pos ? '+' : ''}${fmtMoney(rec ? t.v : -t.v)}`)}</span></li>`;
}

/** Por viagem (Viagem) ou por subcategoria: total pago, o que falta no Previsto e o período. */
function porSubCard(cat, lista) {
  if (!lista || !lista.length) return '';
  const viagem = /viagem/i.test(cat);
  const periodo = (g) => {
    const a = fmtMonthShort(g.de.slice(0, 7));
    const b = fmtMonthShort(g.ate.slice(0, 7));
    return a === b ? a : `${a} a ${b}`;
  };
  const itens = lista.map((g) => {
    const linhas = g.itens.slice().reverse().map((t) => `<li class="row"><div><strong>${esc(maskDesc(t.descricao))}</strong><span class="sub">${fmtDate(t.data)} · ${esc(t.contaNome)}</span></div><span class="row-value ${t.valor > 0 ? 'pos' : ''}">${t.valor > 0 ? '−' : ''}${fmtMoney(Math.abs(t.valor))}</span></li>`).join('');
    const pend = g.pendentes.map((p) => `<li class="row"><div><strong>${esc(maskDesc(p.descricao, 'Previsto'))}</strong><span class="sub">previsto · ${esc(fmtMonthShort(p.mes))} · ${esc(p.contaNome || '')}</span></div><span class="row-value muted">${fmtMoney(-p.valor)}</span></li>`).join('');
    const sub = [`pago ${fmtMoney(g.pago)}`, g.falta ? `falta ${fmtMoney(g.falta)}` : null, periodo(g)].filter(Boolean).join(' · ');
    return `<details class="more sub-grupo"><summary><span><strong>${esc(g.nome)}</strong><span class="sub">${sub}</span></span><span class="row-value">${fmtMoney(g.pago + g.falta)}</span></summary>
      <ul class="list">${pend}${linhas}</ul></details>`;
  }).join('');
  const total = lista.reduce((s, g) => s + g.pago + g.falta, 0);
  return card(viagem ? 'Por viagem' : 'Por subcategoria', `${itens}
    <p class="fine">Histórico inteiro, não só o mês. "Falta" são parcelas ainda no Previsto. Só entram lançamentos marcados com ${viagem ? 'o nome da viagem' : 'subcategoria'} na planilha.</p>`,
  `<span class="fine">${fmtMoney(total)}</span>`);
}

async function viewCategoria(cat) {
  renderTopbar({ title: cat, back: '#/relatorios/categorias', monthPicker: true });
  const d = await api.categoryDetail(cat, state.month, state.uso);
  const trend = d.trend.map((t) => ({ key: t.mes, label: fmtMonthShort(t.mes), valor: t.total }));
  const media = trend.length > 1 ? trend.slice(0, -1).reduce((s, t) => s + t.valor, 0) / (trend.length - 1) : null;
  const porUso = Object.entries(d.porUso).map(([label, valor]) => ({ label, valor }));
  const porConta = Object.entries(d.porConta).sort((a, b) => b[1] - a[1]);
  mount(`
    ${card('Últimos 6 meses', vBars(trend, { highlight: state.month, href: (p) => lancHref({ mes: p.key, cat, tipo: 'Despesa' }) }) + (media ? `<p class="fine">Média dos meses anteriores: ${fmtMoney(media)}. Toque num mês para ver os lançamentos.</p>` : ''))}
    ${porUso.length ? card('Por uso', stacked(porUso, { href: (p) => lancHref({ cat, tipo: 'Despesa', uso: p.label }) })) : ''}
    ${porSubCard(cat, d.porSub)}
    ${porConta.length ? card('Por conta ou cartão', `<ul class="list">${porConta.map(([n, v]) => `<li><a class="row row-link" href="${lancHref({ cat, tipo: 'Despesa', conta: n })}"><span>${esc(n)}</span><span class="row-value">${fmtMoney(v)}</span></a></li>`).join('')}</ul>`) : ''}
    ${card(`Lançamentos · ${fmtMonth(state.month)}`, d.lancamentos.length
      ? `<ul class="list">${d.lancamentos.map((t) => `<li class="row"><div><strong>${esc(maskDesc(t.descricao))}</strong><span class="sub">${fmtDate(t.data)} · ${esc(t.contaNome)} · ${esc(t.uso)}</span></div><span class="row-value">${fmtMoney(-t.valor)}</span></li>`).join('')}</ul>`
      : '<p class="muted">Nenhum lançamento neste mês.</p>')}`);
}

// ---------- Lançamentos (destino de todo número clicável) ----------

let lancCtx = null; // filtros da tela aberta, para a busca não recarregar tudo

const ORDENS = [['recentes', 'Mais recentes'], ['antigos', 'Mais antigos'], ['maior', 'Maior valor'], ['menor', 'Menor valor'], ['az', 'Descrição (A–Z)']];
const TIPOS_SEG = [['', 'Tudo'], ['Despesa', 'Despesas'], ['Receita', 'Receitas']];
const opcoes = (lista, atual, vazio) => `<option value="">${esc(vazio)}</option>${lista.map((v) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(v)}</option>`).join('')}`;

async function viewLancamentos(param) {
  const p = new URLSearchParams(param || '');
  // mes e uso são filtros globais (topo da tela): aplica e tira da URL.
  let mudou = false;
  if (p.has('mes')) { if (state.months.includes(p.get('mes'))) state.month = p.get('mes'); p.delete('mes'); mudou = true; }
  if (p.has('uso')) { if (USOS.includes(p.get('uso'))) state.uso = p.get('uso'); p.delete('uso'); mudou = true; }
  if (mudou) history.replaceState(null, '', lancHref(Object.fromEntries(p)));
  if (p.get('dia') && !p.get('dia').startsWith(state.month)) p.delete('dia');

  renderTopbar({ title: 'Lançamentos', back: 'history', monthPicker: true });
  const filtros = { tipo: p.get('tipo'), cat: p.get('cat'), conta: p.get('conta'), dia: p.get('dia'),
    cats: p.get('cats') ? p.get('cats').split(';').filter(Boolean) : null };
  lancCtx = { ...filtros, month: state.month, uso: state.uso, q: '', ordem: state.lancOrdem };
  const atuais = Object.fromEntries(p.entries());
  const com = (k, v) => { const o = { ...atuais }; if (v) o[k] = v; else delete o[k]; return lancHref(o); };

  // Opções dos filtros: o que existe no mês para o tipo escolhido.
  const base = await api.transactions({ month: state.month, uso: state.uso, tipo: filtros.tipo, cats: filtros.cats });
  const cats = [...new Set(base.map((t) => t.c).concat(filtros.cat || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const contas = [...new Set(base.map((t) => t.a).concat(filtros.conta || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const tipoSeg = `<nav class="seg" aria-label="Tipo">${TIPOS_SEG.map(([v, l]) => `<a href="${com('tipo', v)}" class="${(filtros.tipo || '') === v ? 'is-active' : ''}" ${(filtros.tipo || '') === v ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
  const chipX = (rot, href, aria) => `<a class="chip is-active chip-x" href="${href}" aria-label="${esc(aria)}">${esc(rot)}<span aria-hidden="true">×</span></a>`;
  const semMeta = () => { const o = { ...atuais }; delete o.cats; delete o.meta; return lancHref(o); };
  const chips = [
    filtros.cats ? chipX(`Meta: ${p.get('meta') || filtros.cats.join(', ')}`, semMeta(), 'Remover filtro da meta') : '',
    filtros.dia ? chipX(fmtDate(filtros.dia), com('dia', ''), `Remover filtro do dia ${fmtDate(filtros.dia)}`) : '',
  ].join('');
  const dia = chips ? `<div class="chips chips-filtros">${chips}</div>` : '';
  mount(`
    ${tipoSeg}
    <div class="lanc-filtros">
      <select class="sel ${filtros.cat ? 'is-set' : ''}" data-action="lanc-sel" data-key="cat" aria-label="Categoria">${opcoes(cats, filtros.cat, 'Todas as categorias')}</select>
      <select class="sel ${filtros.conta ? 'is-set' : ''}" data-action="lanc-sel" data-key="conta" aria-label="Conta">${opcoes(contas, filtros.conta, 'Todas as contas')}</select>
    </div>
    ${dia}
    <div class="lanc-tools">
      <input class="search" type="search" data-action="busca" placeholder="Buscar" aria-label="Buscar descrição, categoria ou conta" autocomplete="off">
      <select class="sel sel-ordem" data-action="lanc-ordem" aria-label="Ordenar">${ORDENS.map(([v, l]) => `<option value="${v}" ${v === state.lancOrdem ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div id="lanc-result">${await lancResult()}</div>`);
}

async function lancResult() {
  const tx = await api.transactions(lancCtx);
  if (!tx.length) return card('', '<p class="muted">Nenhum lançamento com esses filtros neste mês.</p>');
  const rec = tx.filter((t) => t.t === 'Receita').reduce((s, t) => s + t.v, 0);
  const gastos = -tx.filter((t) => t.t === 'Despesa' && t.v < 0).reduce((s, t) => s + t.v, 0);
  const abat = tx.filter((t) => t.t === 'Despesa' && t.v > 0).reduce((s, t) => s + t.v, 0);
  const partes = [];
  if (lancCtx.tipo !== 'Despesa' && (rec || lancCtx.tipo === 'Receita')) partes.push(`${lancCtx.tipo ? 'Total' : 'Receitas'} <strong class="pos">${fmtMoney(rec)}</strong>`);
  if (lancCtx.tipo !== 'Receita' && (gastos || !abat)) partes.push(`${lancCtx.tipo && !abat ? 'Total' : 'Despesas'} <strong>${fmtMoney(gastos)}</strong>`);
  if (lancCtx.tipo !== 'Receita' && abat) partes.push(`Reembolsos <strong class="pos">−${fmtMoney(abat)}</strong>`);
  const resumo = partes.join(' · ');
  const cabeca = `<p class="lead">${tx.length} ${tx.length === 1 ? 'lançamento' : 'lançamentos'} · ${resumo}</p>`;
  // Ordenado por valor ou nome: lista corrida, com a data em cada linha.
  if (!['recentes', 'antigos'].includes(lancCtx.ordem || 'recentes')) {
    return `${cabeca}${card('', `<ul class="list">${tx.map((t) => txItem(t, { showDate: true })).join('')}</ul>`)}`;
  }
  const porDia = [];
  tx.forEach((t) => { const g = porDia[porDia.length - 1]; if (g && g.dia === t.d) g.itens.push(t); else porDia.push({ dia: t.d, itens: [t] }); });
  const grupos = porDia.map((g) => {
    const gd = -g.itens.filter((t) => t.t === 'Despesa').reduce((s, t) => s + t.v, 0);
    const gr = g.itens.filter((t) => t.t === 'Receita').reduce((s, t) => s + t.v, 0);
    const tot = gd > 0 ? fmtMoney(gd) : gr > 0 ? `<span class="pos">+${fmtMoney(gr)}</span>`
      : gd < 0 ? `<span class="pos">−${fmtMoney(-gd)}</span>` : fmtMoney(0);
    return `<li class="lanc-day"><div class="lanc-day-head"><span>${esc(fmtDay(g.dia))}</span><span>${tot}</span></div>
      <ul class="list">${g.itens.map((t) => txItem(t)).join('')}</ul></li>`;
  }).join('');
  return `${cabeca}${card('', `<ul class="lanc-days">${grupos}</ul>`)}`;
}

const pctCdi = (taxa) => { const m = /([\d.,]+)% do CDI/.exec(taxa || ''); return m ? Number(m[1].replace(',', '.')) : null; };

/** Pontos de atenção da carteira: troca que compensa, taxa promocional, limite do FGC. */
function investAlerts(itens) {
  const out = [];
  itens.forEach((i) => {
    if (/compensa/.test(i.veredito)) out.push({ i, cls: 'warn', txt: `Resgatar e reaplicar compensa${i.diferenca != null ? ` · ${fmtMoney(Math.abs(i.diferenca))} a mais em 1 ano` : ''}` });
    const p = pctCdi(i.taxa);
    if (i.taxaAte || i.taxaLimite) {
      // Regra conhecida (planilha: Taxa vale ate / Limite da taxa / Taxa fora da regra / Regra da taxa).
      const pct = p != null ? `${String(p).replace('.', ',')}% do CDI` : i.taxa;
      const mil = (v) => (v % 1000 === 0 ? `R$ ${v / 1000} mil` : fmtMoney(v));
      const fora = i.taxaFora ? i.taxaFora.charAt(0).toLowerCase() + i.taxaFora.slice(1) : '';
      const dias = i.taxaAte ? daysBetween(state.today, i.taxaAte) : null;
      const partes = [];
      let cls = 'muted';
      if (dias != null && dias < 0) {
        partes.push(`A taxa de ${pct} acabou em ${fmtDate(i.taxaAte)}${fora ? `; agora deve render ${fora}` : ''}. Confira e atualize a taxa.`);
        cls = 'warn';
      } else {
        const quando = dias == null ? '' : `, até ${fmtDate(i.taxaAte)} (${dias === 0 ? 'último dia' : `faltam ${dias} ${dias === 1 ? 'dia' : 'dias'}`})`;
        partes.push(`${pct}${i.taxaLimite ? ` sobre até ${mil(i.taxaLimite)}` : ''}${quando}.`);
        if (fora) partes.push(`${i.taxaLimite ? 'Acima do limite' : 'Depois do prazo'}: ${fora}.`);
        if (dias != null && dias <= 30) cls = 'warn';
      }
      if (i.taxaLimite && (i.saldo || 0) > i.taxaLimite + 0.004) {
        partes.push(`${fmtMoney(i.saldo - i.taxaLimite)} estão acima do limite.`);
        cls = 'warn';
      }
      if (/Mercado Livre/i.test(i.taxaRegra || '') && /perde/i.test(i.taxaRegra || '')) partes.push('O rendimento só vale para compras no Mercado Livre: se sacar para outro uso, perde o que rendeu.');
      out.push({ i, cls, txt: partes.join(' ') });
    } else if (p != null && p >= 125 && i.liquidez === 'Diária') out.push({ i, cls: 'muted', txt: `${String(p).replace('.', ',')}% do CDI com resgate diário: costuma ser taxa promocional. Confira até quando vale.` });
    if (i.alertaFgc) out.push({ i, cls: 'bad', txt: i.alertaFgc });
  });
  return out;
}

const investSeg = (cur) => `<nav class="seg" aria-label="Investimentos">${[['', 'Carteira'], ['liquidez', 'Liquidez']].map(([id, l]) => `<a href="#/investimentos${id ? `/${id}` : ''}" class="${id === cur ? 'is-active' : ''}" ${id === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;

async function viewInvestimentos(param) {
  renderTopbar({ title: 'Investimentos' });
  if (param === 'liquidez') {
    const { itens } = await api.investments();
    return mount(investSeg('liquidez') + liquidezHtml(itens));
  }
  const inv = await api.investments();
  const { itens: raw, patrimonio } = inv;
  const rent = calcularRentabilidade(inv, state.today);
  const itens = [...raw].sort((a, b) => (b.saldo || 0) - (a.saldo || 0));
  const total = itens.reduce((s, i) => s + (i.saldo || 0), 0);
  const rendimento = itens.reduce((s, i) => s + ((i.saldo || 0) - (i.aplicado || 0)), 0);
  const agenda = itens
    .filter((i) => i.vencimento && daysBetween(state.today, i.vencimento) <= 90)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const alertas = investAlerts(itens);
  mount(`
    ${investSeg('')}
    <div class="kpis kpis-2">
      <div class="kpi"><span>Patrimônio investido</span><strong>${porque(fmtMoney(total), () => ex.carteira('total', itens, { links: { liquidez: '#/investimentos/liquidez' } }))}</strong></div>
      <div class="kpi"><span>Rendimento acumulado</span><strong class="${rendimento >= 0 ? 'pos' : 'neg'}">${porque(fmtMoney(rendimento), () => ex.carteira('rendimento', itens, {}))}</strong></div>
    </div>
    ${alertas.length ? card(`Atenção · ${alertas.length}`, `<ul class="list">${alertas.map((a) => `<li class="row alert-row"><div><strong>${esc(a.i.produto)}</strong><span class="sub">${esc(a.i.instituicao)} · ${fmtMoney(a.i.saldo)}</span><span class="alert-txt ${a.cls}">${esc(a.txt)}</span></div></li>`).join('')}</ul>`) : ''}
    ${card('Agenda de vencimentos · 90 dias', agenda.length
      ? `<ul class="list">${agenda.map((i) => { const d = daysBetween(state.today, i.vencimento); return `<li class="row"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(i.instituicao)} · ${fmtDate(i.vencimento)} · ${fmtMoney(i.saldo)}</span></div>${badge(d < 0 ? 'Vencido' : d === 0 ? 'Hoje' : `${d} dias`, d <= 30 ? 'bad' : 'warn')}</li>`; }).join('')}</ul>`
      : '<p class="muted">Nada vence nos próximos 90 dias.</p>')}
    ${evolucaoCard(patrimonio, itens.length)}
    ${rentabilidadeCard(rent, { card, modo: state.rentModo })}
    ${porBancoCard(itens, total)}
    ${card(`Carteira · ${filtrados(itens).length}${state.invPlat ? ` · ${esc(state.invPlat)}` : ''}`, itens.length ? `<ul class="invest-list">${filtrados(itens).map(investItem).join('')}</ul>` : '<p class="muted">A carteira é preenchida a partir das posições exportadas de cada banco.</p>')}
    <p class="fine">Valores líquidos estimados descontam IOF e IR. A análise compara manter com resgatar e reaplicar; a decisão é de vocês.</p>`);
}

/** Evolução: meses com menos investimentos do que hoje aparecem como "parcial" (falta banco carregado). */
function evolucaoCard(patrimonio, totalItens) {
  if (!patrimonio.length) return card('Evolução do patrimônio', '<p class="muted">O histórico começa a ser montado com os extratos de investimento.</p>');
  const parcial = (p) => p.n != null && p.n < totalItens;
  const pts = patrimonio.map((p) => ({ key: p.mes, label: fmtMonthShort(p.mes) + (parcial(p) ? '*' : ''), valor: p.valor, partial: parcial(p) }));
  const algum = pts.some((p) => p.partial);
  return card('Evolução do patrimônio', vBars(pts, { highlight: patrimonio[patrimonio.length - 1]?.mes })
    + (algum ? '<p class="fine">* Mês parcial: ainda faltam saldos de alguns investimentos naquela data, então a diferença não é rendimento. Fica completo conforme os extratos mensais chegam.</p>' : ''));
}

const filtrados = (itens) => (state.invPlat ? itens.filter((i) => i.plataforma === state.invPlat) : itens);

/** Quanto há em cada banco/corretora; tocar filtra a carteira. */
function porBancoCard(itens, total) {
  const por = {};
  itens.forEach((i) => { if (i.plataforma) por[i.plataforma] = (por[i.plataforma] || { valor: 0, n: 0 }); if (i.plataforma) { por[i.plataforma].valor += i.saldo || 0; por[i.plataforma].n += 1; } });
  const lista = Object.entries(por).sort((a, b) => b[1].valor - a[1].valor);
  if (!lista.length) return '';
  return card('Por banco', `<ul class="list">${lista.map(([nome, x]) => `<li><button class="row row-link plat-row ${state.invPlat === nome ? 'is-active' : ''}" data-action="inv-plat" data-value="${esc(nome)}" aria-pressed="${state.invPlat === nome}">
      ${bankAvatar(nome, nome)}<div><strong>${esc(nome)}</strong><span class="sub">${x.n} ${x.n === 1 ? 'investimento' : 'investimentos'} · ${fmtPct(total ? x.valor / total : 0)}</span></div>
      <span class="row-value">${fmtMoney(x.valor)}</span></button></li>`).join('')}</ul>`,
  state.invPlat ? '<button class="link-btn" data-action="inv-plat" data-value="">Ver todos</button>' : '<span class="fine">toque para filtrar</span>');
}

function investItem(i) {
  const venc = i.vencimento ? `vence ${fmtDate(i.vencimento)}` : 'sem vencimento';
  const tags = [i.isento ? badge('Isento de IR', 'ok') : '', i.fgc ? badge('FGC') : badge('Sem FGC', 'muted'), i.moeda ? badge(i.moeda) : ''].join('');
  const veredCls = /Manter|Levar/.test(i.veredito) ? 'ok' : /compensa/.test(i.veredito) ? 'warn' : 'muted';
  return `<li class="invest">
    <div class="invest-top">${i.plataforma ? bankAvatar(i.plataforma, i.plataforma) : ''}<div><strong>${esc(i.produto)}</strong><span class="sub">${i.plataforma ? `<b class="plat">${esc(i.plataforma)}</b> · ` : ''}${i.instituicao && i.instituicao !== i.plataforma ? `emissor ${esc(i.instituicao)} · ` : ''}${esc(i.titular)} · ${esc(i.taxa)}</span></div><span class="row-value">${porque(fmtMoney(i.saldo), () => ex.aplicacao(i))}</span></div>
    <div class="invest-tags">${tags}</div>
    <dl class="invest-grid">
      <div><dt>Aplicado</dt><dd>${fmtMoney(i.aplicado)}</dd></div>
      <div><dt>Rendimento</dt><dd class="${i.saldo - i.aplicado < 0 ? 'neg' : 'pos'}">${fmtMoney(i.aplicado == null ? null : i.saldo - i.aplicado)}</dd></div>
      <div><dt>Liquidez</dt><dd>${esc(i.liquidez)} · ${esc(venc)}</dd></div>
      <div><dt>Se resgatar hoje</dt><dd>${i.liquidoHoje == null ? 'Só no vencimento' : fmtMoney(i.liquidoHoje)}</dd></div>
      ${i.equivalente ? `<div><dt>Equivale a CDB</dt><dd>${esc(i.equivalente)}</dd></div>` : ''}
      <div><dt>Objetivo</dt><dd>${esc(i.objetivo)}</dd></div>
    </dl>
    <div class="verdict ${veredCls}">${esc(i.veredito)}${i.diferenca != null ? ` · ${fmtMoney(Math.abs(i.diferenca))} ${i.diferenca < 0 ? 'a mais mantendo' : 'a mais trocando'}` : ''}</div>
  </li>`;
}

// ---------- Novo lançamento (manual) ----------

/** "1.234,56" / "1234.56" / "35" → número. */
function parseValor(txt) {
  const t = String(txt || '').replace(/[^\d,.-]/g, '');
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

const novo = { tipo: 'Despesa', uso: 'Comum' };
let novoSug = new Map();

async function viewNovo() {
  renderTopbar({ title: 'Novo lançamento', back: 'history' });
  const { categorias, contas, padrao, sugestoes } = await api.formOptions();
  const cats = categorias.filter((c) => c.tipo === novo.tipo);
  // Descrições mais usadas do tipo escolhido (no máximo 300), para o teclado sugerir.
  novoSug = sugestoes[novo.tipo] || new Map();
  const sug = isHidden() ? [] : [...novoSug].sort((a, b) => b[1].n - a[1].n).slice(0, 300);
  const segBtns = (name, opts, cur) => `<div class="seg seg-btn" role="radiogroup">${opts.map((o) => `<button type="button" role="radio" aria-checked="${o === cur}" class="${o === cur ? 'is-active' : ''}" data-action="novo-${name}" data-value="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  mount(`<form class="card form" data-form="novo" novalidate>
    ${segBtns('tipo', ['Despesa', 'Receita'], novo.tipo)}
    <label class="field field-valor"><span>Valor</span>
      <div class="money-input"><em>R$</em><input name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" required></div></label>
    <label class="field"><span>Descrição</span><input name="descricao" maxlength="120" autocomplete="off" placeholder="Ex.: Feira do sábado" list="novo-sug" data-action="novo-desc" required></label>
    <datalist id="novo-sug">${sug.map(([k]) => `<option value="${esc(k)}"></option>`).join('')}</datalist>
    <label class="field"><span>Categoria</span><select name="categoria" required>
      ${cats.map((c) => `<option>${esc(c.nome)}</option>`).join('')}</select></label>
    <label class="field"><span>Conta</span><select name="conta" required>
      ${contas.map((c) => `<option ${c === padrao ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <div class="field"><span>Uso</span>${segBtns('uso', USOS.filter((u) => u !== 'Todos'), novo.uso)}</div>
    <label class="field"><span>Data</span><input type="date" name="data" value="${esc(state.today)}" required></label>
    <label class="field"><span>Observação <em>(opcional)</em></span><input name="observacao" maxlength="200" autocomplete="off"></label>
    <button class="btn btn-primary" type="submit">Salvar lançamento</button>
    <p class="fine">Use para o que não aparece em extrato (dinheiro, por exemplo). Quando o extrato chegar, o Claude junta com o lançamento do banco para não contar duas vezes.</p>
  </form>`);
}

// Salário, adiantamento e 13º: quando o dia cai no fim de semana, a empresa paga na sexta antes.
const PAGAMENTO_SALARIO = /sal[áa]rio|adiantamento|13º|d[ée]cimo/i;

/** Dia em que o item deve acontecer no mês: limita ao último dia e antecipa salário de fim de semana. */
function diaPrevisto(mes, item) {
  const [y, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let dia = Math.min(item.dia, ultimo);
  let antecipado = false;
  if (item.valor > 0 && PAGAMENTO_SALARIO.test(item.descricao || '')) {
    const wd = new Date(Date.UTC(y, m - 1, dia)).getUTCDay();
    const volta = wd === 6 ? 1 : wd === 0 ? 2 : 0;
    if (volta && dia - volta >= 1) { dia -= volta; antecipado = true; }
  }
  return { dia, antecipado };
}

/** Itens do mês em ordem de dia, com data e conta (quando a planilha informa o dia). */
function previstoItens(d) {
  const itens = d.itens.filter((i) => !state.prevTipo || i.tipo === state.prevTipo || (!i.tipo && (state.prevTipo === 'Receita') === (i.valor > 0)))
    .map((i) => ({ ...i, quando: i.dia ? diaPrevisto(d.mes, i) : null }))
    .sort((a, b) => (a.quando?.dia ?? 99) - (b.quando?.dia ?? 99) || a.valor - b.valor);
  return itens.map((i) => {
    let quando = '';
    if (i.quando) {
      const { dia } = i.quando;
      const iso = `${d.mes}-${String(dia).padStart(2, '0')}`;
      const passou = iso < state.today;
      quando = `<span class="prev-dia ${passou ? 'is-past' : ''}"><strong>${String(dia).padStart(2, '0')}</strong><em>${WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()]}</em></span>`;
    } else {
      quando = '<span class="prev-dia"><strong>—</strong></span>';
    }
    const sub = [i.conta, i.compraEm ? `compra ${i.compraEm.slice(8, 10)}/${i.compraEm.slice(5, 7)} · vence na fatura` : null, i.quando?.antecipado ? `antecipado: dia ${i.dia} cai no fim de semana` : null,
      i.status && i.status !== 'Previsto' ? i.status : null].filter(Boolean).map(esc).join(' · ');
    return `<li class="row prev-row">${quando}<div><strong>${esc(i.fatura ? i.descricao : maskDesc(i.descricao, i.categoria || (i.valor > 0 ? 'Receita prevista' : 'Despesa prevista')))}</strong>${sub ? `<span class="sub">${sub}</span>` : ''}</div><span class="row-value ${i.valor > 0 ? 'pos' : ''}">${fmtMoney(i.valor)}</span></li>`;
  });
}

/** Mês corrente: o que já aconteceu + o que ainda falta = fechamento previsto. */
function fechamentoCard(real, prev) {
  const rec = real.receitas + prev.rec;
  const desp = real.despesas + prev.desp;
  const saldo = rec - desp;
  return card(`Fechamento previsto · ${fmtMonth(prev.mes)}`, `
    <table class="tbl tbl-close"><thead><tr><th></th><th>Já foi</th><th>Falta</th><th>Fim do mês</th></tr></thead><tbody>
      <tr><td>Receitas</td><td>${fmtNum(real.receitas)}</td><td class="in">${prev.rec ? '+' + fmtNum(prev.rec) : '—'}</td><td class="in"><strong>${fmtNum(rec)}</strong></td></tr>
      <tr><td>Despesas</td><td>${fmtNum(real.despesas)}</td><td class="out">${prev.desp ? '+' + fmtNum(prev.desp) : '—'}</td><td class="out"><strong>${fmtNum(desp)}</strong></td></tr>
    </tbody><tfoot><tr><td>Saldo</td><td class="${real.saldo >= 0 ? 'in' : 'out'}">${fmtNum(real.saldo)}</td><td></td><td class="${saldo >= 0 ? 'in' : 'out'}"><strong>${fmtNum(saldo)}</strong></td></tr></tfoot></table>
    <p class="fine">Em R$. "Falta" é o Previsto até o fim do mês (${(() => { const rs = prev.pendentes.filter((i) => i.valor > 0); if (!rs.length) return 'nenhuma receita'; return isHidden() ? `${rs.length} ${rs.length === 1 ? 'receita prevista' : 'receitas previstas'}` : rs.map((i) => esc(i.descricao)).join(', '); })()}). ${api.visao() === 'compra' ? 'Compras no cartão contam no dia da compra.' : 'Compras no cartão contam no mês em que a fatura vence; as já feitas aparecem como "Fatura" nos meses seguintes.'}</p>`);
}

/** Saldo de cada mês e acumulado, a partir do fechamento previsto do mês atual. */
function saldoAcumuladoCard(data, atual, real, media, mediaRend, pat) {
  const modo = state.prevModo || (media ? 'media' : 'previsto');
  // Ponto de partida: patrimônio conferido hoje. Do mês atual soma só o que ainda falta
  // (o que já aconteceu está nos saldos das contas).
  let acc = pat.total;
  const linhas = data.map((d) => {
    let rec = d.rec;
    let desp = d.desp;
    let saldo;
    if (atual && d.mes === atual.mes) {
      saldo = rec - desp; // só o que falta
      rec += real.receitas; desp += real.despesas;
    } else {
      if (modo === 'media') { if (media > desp) desp = media; rec += mediaRend; }
      saldo = rec - desp;
    }
    acc += saldo;
    return { mes: d.mes, rec, desp, saldo: atual && d.mes === atual.mes ? rec - desp : saldo, acc };
  });
  const cls = (v) => (v >= 0 ? 'in' : 'out');
  const tabela = `<div class="scroll-x"><table class="tbl"><thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Saldo</th><th>Patrimônio</th></tr></thead><tbody>
    <tr><td>hoje</td><td></td><td></td><td></td><td><strong>${fmtNum(pat.total)}</strong></td></tr>
    ${linhas.map((l) => `<tr class="${atual && l.mes === atual.mes ? 'is-current' : ''}"><td>${esc(fmtMonthShort(l.mes))}</td><td>${fmtNum(l.rec)}</td><td>${fmtNum(l.desp)}</td><td class="${cls(l.saldo)}">${fmtNum(l.saldo)}</td><td class="${cls(l.acc)}"><strong>${fmtNum(l.acc)}</strong></td></tr>`).join('')}
    </tbody></table></div>`;
  const toggle = media ? `<div class="seg seg-btn" role="radiogroup">
      <button type="button" class="${modo === 'media' ? 'is-active' : ''}" data-action="prev-modo" data-value="media" aria-checked="${modo === 'media'}">Com gasto médio</button>
      <button type="button" class="${modo === 'previsto' ? 'is-active' : ''}" data-action="prev-modo" data-value="previsto" aria-checked="${modo === 'previsto'}">Só o previsto</button></div>` : '';
  const ultimo = linhas[linhas.length - 1];
  const variacao = ultimo ? ultimo.acc - pat.total : 0;
  return card('Saldo do mês e patrimônio projetado', `${toggle}
    ${vBars(linhas.map((l) => ({ key: l.mes, label: fmtMonthShort(l.mes).slice(0, 3), valor: Math.max(l.acc, 0) })), { highlight: ultimo?.mes })}
    <p class="fine">Em 12 meses: <b class="${variacao >= 0 ? 'pos' : 'neg'}">${variacao >= 0 ? '+' : ''}${fmtMoney(variacao)}</b> sobre o patrimônio de hoje.</p>
    ${tabela}
    <p class="fine">Em R$. Parte do patrimônio conferido hoje (investimentos + contas − faturas, dos dois) e soma o saldo de cada mês${atual ? `; de ${esc(fmtMonth(atual.mes).toLowerCase())} só entra o que ainda falta` : ''}.
    ${modo === 'media' ? `"Com gasto médio": despesas = contas fixas previstas ou a média real dos últimos 3 meses (${fmtMoney(media)}), o que for maior, porque o gasto do dia a dia não está no Previsto; receitas = previstas + rendimentos médios dos investimentos (${fmtMoney(mediaRend)}/mês).` : '"Só o previsto": só contas fixas, parcelas e salários cadastrados, sem gasto do dia a dia e sem rendimentos.'}</p>`,
    `<span class="fine">${ultimo ? `${esc(fmtMonthShort(ultimo.mes))}: <b class="${cls(ultimo.acc) === 'in' ? 'pos' : 'neg'}">${fmtMoney(ultimo.acc)}</b>` : ''}</span>`);
}

async function viewPrevisto() {
  renderTopbar({ title: 'Previsto · 12 meses', visao: true });
  const rows = await api.forecast();
  const mesAtual = state.today.slice(0, 7);
  // Nos totais entra só o que ainda não aconteceu: o que já veio está nos lançamentos.
  const pendente = (i) => !i.status || i.status === 'Previsto';
  const data = rows.filter((r) => r.mes >= mesAtual).map((r) => {
    const conta = r.mes === mesAtual ? r.itens.filter(pendente) : r.itens;
    const rec = conta.filter((i) => i.valor > 0).reduce((s, i) => s + i.valor, 0);
    const desp = Math.abs(conta.filter((i) => i.valor < 0).reduce((s, i) => s + i.valor, 0));
    // Fatura de compras já feitas: já está no saldo devedor do cartão (patrimônio de hoje).
    const fat = Math.abs(conta.filter((i) => i.fatura && i.valor < 0).reduce((s, i) => s + i.valor, 0));
    return { ...r, rec, desp, saldo: rec - desp, pendentes: conta, fat };
  });
  // Na projeção do patrimônio a fatura já feita não sai de novo: ela já foi descontada hoje.
  const dataProj = data.map((d) => (d.fat ? { ...d, desp: d.desp - d.fat, saldo: d.saldo + d.fat } : d));
  // O mês corrente só tem o que ainda falta (o resto já está nos lançamentos): fora do gráfico.
  const cheios = data.filter((d) => d.mes > mesAtual);
  const atual = data.find((d) => d.mes === mesAtual);
  const real = atual ? await api.summary(mesAtual, 'Todos') : null;
  // Gasto médio real dos 3 últimos meses fechados (para projetar o que não é conta fixa).
  const passados = await Promise.all([1, 2, 3].map((k) => api.summary(shiftMonth(mesAtual, -k), 'Todos')));
  const comDados = passados.filter((p) => p.despesas > 0);
  // Sem extraordinários e anuais: esses já estão no Previsto ou não se repetem.
  const media = comDados.length ? comDados.reduce((s, p) => s + p.despesasRotina, 0) / comDados.length : 0;
  // Rendimentos dos investimentos (média dos mesmos meses): também não estão no Previsto.
  const rends = await Promise.all(comDados.map((p) => api.transactions({ month: p.month, cat: 'Rendimentos', tipo: 'Receita' })));
  const mediaRend = comDados.length ? rends.reduce((s, xs) => s + xs.reduce((a, t) => a + t.v, 0), 0) / comDados.length : 0;
  const [accounts, invest] = await Promise.all([api.accounts(), api.investments()]);
  const pat = patrimonioTotal(accounts, invest);
  // O filtro (Tudo / Despesas / Receitas) muda o gráfico, o total de cada mês e os itens.
  const tipo = state.prevTipo;
  const qtd = (d, t) => d.pendentes.filter((i) => (t === 'Receita' ? i.valor > 0 : i.valor < 0)).length;
  const conta = (k, um, varios) => `${k} ${k === 1 ? um : varios}`;
  const resumoMes = (d) => (tipo === 'Receita' ? conta(qtd(d, 'Receita'), 'receita prevista', 'receitas previstas')
    : tipo === 'Despesa' ? conta(qtd(d, 'Despesa'), 'despesa prevista', 'despesas previstas')
      : `Receitas ${fmtMoney(d.rec)} · Despesas ${fmtMoney(d.desp)}`);
  const valorMes = (d) => (tipo === 'Receita' ? `<span class="row-value pos">${fmtMoney(d.rec)}</span>`
    : tipo === 'Despesa' ? `<span class="row-value">${fmtMoney(d.desp)}</span>`
      : `<span class="row-value ${d.saldo >= 0 ? 'pos' : 'neg'}">${porque(fmtMoney(d.saldo), () => ex.previstoMes(d, { atual: d.mes === mesAtual, links: {} }))}</span>`);
  const campo = tipo === 'Receita' ? 'rec' : 'desp';
  const maior = Math.max(...cheios.map((d) => d[campo]));
  const grafico = card(tipo === 'Receita' ? 'Receitas previstas' : 'Despesas fixas previstas',
    vBars(cheios.map((d) => ({ key: d.mes, label: fmtMonthShort(d.mes).slice(0, 3), valor: d[campo] })), { highlight: cheios.find((d) => d[campo] === maior)?.mes })
    + `<p class="fine">Destaque no mês de ${tipo === 'Receita' ? 'maior receita prevista' : 'maior despesa fixa'}.</p>`);
  mount(`
    ${atual ? fechamentoCard(real, atual) : ''}
    ${saldoAcumuladoCard(dataProj, atual, real, media, mediaRend, pat)}
    <nav class="seg seg-btn seg-sub" role="radiogroup" aria-label="Filtrar o Previsto">${TIPOS_SEG.map(([v, l]) => `<button type="button" role="radio" aria-checked="${state.prevTipo === v}" class="${state.prevTipo === v ? 'is-active' : ''}" data-action="prev-tipo" data-value="${v}">${l}</button>`).join('')}</nav>
    ${grafico}
    ${data.map((d) => `<details class="card month-card"><summary><span><strong>${esc(fmtMonth(d.mes))}${d.mes === mesAtual ? ' · até o fim do mês' : ''}</strong><span class="sub">${d.mes === mesAtual ? 'Só o que ainda falta entrar ou sair; o resto já está nos lançamentos. ' : ''}${resumoMes(d)}</span></span>${valorMes(d)}</summary>
      <ul class="list">${previstoItens(d).join('') || '<li class="row muted">Nada com esse filtro neste mês.</li>'}</ul></details>`).join('')}
    <p class="fine">Contas variáveis usam a média dos últimos meses. Quando a conta real chega, o previsto do mês é trocado pelo valor real.</p>`);
}

// A análise roda simulações; com os mesmos dados e o mesmo dia, reaproveita o resultado.
const analiseCache = new WeakMap();
async function viewAnalise() {
  renderTopbar({ title: 'Saúde financeira', visao: true });
  const d = await api.dataset();
  let c = analiseCache.get(d);
  if (!c || c.today !== state.today) analiseCache.set(d, (c = { today: state.today, a: analisar(d, state.today) }));
  mount(analiseHtml(c.a));
}

async function viewMais(section) {
  if (section === 'insights') {
    renderTopbar({ title: 'Insights', back: '#/inicio' });
    const ins = await api.insights();
    return mount(card('', ins.length ? `<ul class="insights">${ins.map(insightItem).join('')}</ul>` : '<p class="muted">Os insights aparecem depois da primeira análise.</p>'));
  }
  if (section === 'contas') {
    renderTopbar({ title: 'Contas', back: '#/mais' });
    const [accs] = await Promise.all([api.accounts(), api.openFinance().then((x) => { OF_INFO = x; })]);
    return mount(
      [...GRUPOS_SALDO, GRUPO_INVEST].map((g) => {
        const html = grupoSaldos(g, accs, { tudo: true });
        return html ? card('', html) : '';
      }).join('')
      + linhaOpenFinance(accs).replace('fine of-linha', 'fine of-linha is-page')
      + '<p class="fine">Contas com a etiqueta <b>sinc</b> são atualizadas sozinhas pelo Open Finance (6h, 12h e 18h); as outras, pelos extratos e prints. Em cada grupo, as mais movimentadas nos últimos 90 dias vêm primeiro; a ordem se ajusta sozinha. Em dia: até 7 dias · Atenção: 8 a 30 · Desatualizado: mais de 30.</p>');
  }
  if (section === 'lembretes') {
    renderTopbar({ title: 'Lembretes', back: '#/mais' });
    const ls = await api.lembretes(state.today);
    ls.forEach((l) => lembretesById.set(l.id, l));
    const agora = ls.filter((l) => l.pendente || (l.feitoRecente && !l.pendente));
    const depois = ls.filter((l) => !agora.includes(l) && !(!l.repete && l.feitoEm));
    const lista = (xs) => `<ul class="list">${xs.map((l) => lembreteLinha(l, { completo: true })).join('')}</ul>`;
    return mount(
      (agora.length ? card('Agora', lista(agora)) : '')
      + (depois.length ? card('Próximos', lista(depois)) : '')
      + (!ls.length ? card('', '<p class="muted">Nenhum lembrete cadastrado.</p>') : '')
      + '<p class="fine">Aparecem no Início no mês em que vencem (ou antes, pelo aviso de cada um). "Já fiz" pula a data para o próximo ciclo; dá para desfazer. Renovou antes? Pode marcar aqui mesmo. Para incluir ou mudar, edite a aba Lembretes da planilha (ou me peça). O vencimento do Open Finance entra sozinho.</p>');
  }
  if (section === 'reembolsos') {
    renderTopbar({ title: 'Reembolsos', back: '#/mais' });
    const rs = await api.reimbursements();
    const aberto = rs.filter((r) => r.status !== 'Quitado' && r.status !== 'Encerrado').reduce((s, r) => s + (r.combinado - r.recebido), 0);
    if (!rs.length) return mount(card('', '<p class="muted">Nenhum reembolso em aberto.</p>'));
    return mount(`<p class="lead">A receber: <strong>${fmtMoney(aberto)}</strong></p>` + card('', `<ul class="list">${rs.map((r) => `<li class="row"><div><strong>${esc(maskDesc(r.descricao, 'Reembolso'))}</strong><span class="sub">${esc(maskDesc(r.quemDeve, 'Pessoa'))} · recebido ${fmtMoney(r.recebido)} de ${fmtMoney(r.combinado)}${r.dias != null ? ` · há ${r.dias} dias` : ''}</span></div>${badge(r.status, r.status === 'Quitado' ? 'ok' : r.status === 'Parcial' ? 'warn' : 'bad')}</li>`).join('')}</ul>`));
  }
  renderTopbar({ title: 'Mais' });
  mount(`
    ${card('', `<ul class="menu">
      <li><a href="#/mais/lembretes">Lembretes e vencimentos</a></li>
      <li><a href="#/mais/reembolsos">Reembolsos a receber</a></li>
      <li><a href="#/mais/contas">Contas e saldos</a></li>
      <li><a href="#/mais/insights">Todos os insights</a></li>
      <li><a href="${lancHref({})}">Todos os lançamentos do mês</a></li>
    </ul>`)}
    ${CONFIG.MODE === 'live' ? card('Segurança', `<div id="lock-box"><p class="muted">Verificando o aparelho…</p></div>`) : ''}
    ${card('Sobre', `<p class="muted">${CONFIG.MODE === 'demo' ? 'Modo demonstração: todos os dados são fictícios.' : 'Dados protegidos: só usuários autorizados recebem informações da API.'}</p>
      <dl class="about">
        <div><dt>Versão</dt><dd>${esc(CONFIG.VERSION)} · ${CONFIG.BUILD ? esc(CONFIG.BUILD) : fmtDate(CONFIG.RELEASE_DATE)}</dd></div>
        ${CONFIG.MODE === 'live' ? '<div><dt>Última publicada</dt><dd id="ver-pub">…</dd></div>' : ''}
        <div><dt>Desenvolvido por</dt><dd>${esc(CONFIG.AUTHOR)}</dd></div>
        ${CONFIG.MODE === 'live' ? `<div><dt>Dados conferidos</dt><dd>${fmtStamp(api.status().checkedAt)}</dd></div>` : ''}
      </dl>`)}
    ${CONFIG.MODE === 'live' ? '<button class="btn btn-ghost btn-neutral" data-action="check-update">Procurar versão nova</button>' : ''}
    <button class="btn btn-ghost btn-neutral" data-action="refresh">Atualizar dados</button>
    <button class="btn btn-ghost" data-action="logout">Sair</button>`);
  if (CONFIG.MODE === 'live') { renderLockBox(); conferirVersao({ silencioso: true }); }
}

async function renderLockBox() {
  const box = document.getElementById('lock-box');
  if (!box) return;
  const ok = await lock.supported();
  if (!box.isConnected) return;
  if (!ok) { box.innerHTML = '<p class="muted">Este aparelho não oferece Face ID, Touch ID ou senha do aparelho para o app.</p>'; return; }
  box.innerHTML = lock.enabled()
    ? `<p class="muted">${icon('lock', 'ico ico-sm')} Bloqueio ligado: o app pede Face ID ao abrir e ao voltar depois de 5 minutos.</p>
       <button class="btn btn-ghost btn-neutral" data-action="lock-off">Desligar bloqueio</button>`
    : `<p class="muted">Peça Face ID ao abrir o app, como no app do banco. Fica só neste aparelho.</p>
       <button class="btn btn-primary" data-action="lock-on">Ligar bloqueio com Face ID</button>`;
}

// ---------- Login com Google (modo live) ----------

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

// ---------- Eventos ----------

ligarPorque();

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'login-demo') { await api.loginDemo(); await start(); }
  if (action === 'novo-tipo' || action === 'novo-uso') {
    const key = action === 'novo-tipo' ? 'tipo' : 'uso';
    if (novo[key] === el.dataset.value) return;
    novo[key] = el.dataset.value;
    if (key === 'tipo') {
      // Guarda o que já foi digitado e redesenha (as categorias mudam com o tipo).
      const f = document.querySelector('[data-form="novo"]');
      const keep = f ? Object.fromEntries(new FormData(f)) : {};
      await viewNovo();
      const g = document.querySelector('[data-form="novo"]');
      ['valor', 'descricao', 'data', 'observacao', 'conta'].forEach((k) => { if (keep[k] && g.elements[k]) g.elements[k].value = keep[k]; });
    } else {
      el.parentElement.querySelectorAll('button').forEach((b) => { const on = b === el; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', String(on)); });
    }
    return;
  }
  if (action === 'pagar' || action === 'despagar') {
    const b = billsByKey.get(el.dataset.key);
    if (!b) return;
    el.disabled = true;
    try {
      await api.markPaid(b, action === 'pagar');
      toast(action === 'pagar' ? `${b.fatura ? b.descricao : maskDesc(b.descricao, 'Conta')}: marcado como pago.` : 'Desfeito.');
    } catch (e) {
      toast(e.message || 'Não foi possível salvar.');
      api.reload().catch(() => {});
    }
    return;
  }
  if (action === 'lemb-feito' || action === 'lemb-desfazer') {
    const l = lembretesById.get(el.dataset.id);
    if (!l) return;
    el.disabled = true;
    try {
      await api.markLembrete(l, action === 'lemb-feito', state.today);
      toast(action === 'lemb-feito' ? `${maskDesc(l.item, l.tipo || 'Lembrete')}: feito.${l.repete ? ` Próximo em ${fmtMonthShort(shiftMonth(l.vence.slice(0, 7), l.repete))}.` : ''}` : 'Desfeito.');
    } catch (e) {
      toast(e.message || 'Não foi possível salvar.');
      api.reload().catch(() => {});
    }
    return;
  }
  if (action === 'visao') {
    if (api.visao() === el.dataset.value) return;
    api.setVisao(el.dataset.value);
    const { months, current } = await api.months(hojeLocal().slice(0, 7));
    state.months = months;
    if (!months.includes(state.month)) state.month = current;
    toast(el.dataset.value === 'compra' ? 'Cartão pela data da compra.' : 'Cartão pela data de pagamento da fatura.');
    route({ keepScroll: true });
    return;
  }
  if (action === 'rent-modo') {
    state.rentModo = el.dataset.value;
    route({ keepScroll: true });
    return;
  }
  if (action === 'prev-tipo') {
    state.prevTipo = el.dataset.value;
    route({ keepScroll: true });
    return;
  }
  if (action === 'prev-modo') {
    state.prevModo = el.dataset.value;
    route({ keepScroll: true });
    return;
  }
  if (action === 'inv-plat') {
    state.invPlat = state.invPlat === el.dataset.value || !el.dataset.value ? null : el.dataset.value;
    route({ keepScroll: true });
    return;
  }
  if (action === 'unlock') {
    el.disabled = true;
    if (!(await tryUnlock())) { toast('Não foi possível confirmar. Tente de novo.'); if (el.isConnected) el.disabled = false; }
  }
  if (action === 'lock-on') {
    el.disabled = true;
    try { await lock.enable(); toast('Bloqueio ligado.'); } catch { toast('Bloqueio não ativado.'); }
    renderLockBox();
  }
  if (action === 'lock-off') {
    el.disabled = true;
    toast(await lock.disable() ? 'Bloqueio desligado.' : 'Não foi possível confirmar.');
    renderLockBox();
  }
  if (action === 'logout') { await api.logout(); location.hash = ''; viewLogin(); }
  if (action === 'month-prev' || action === 'month-next') {
    const i = state.months.indexOf(state.month) + (action === 'month-next' ? 1 : -1);
    if (i >= 0 && i < state.months.length) { state.month = state.months[i]; route(); }
  }
  if (action === 'uso') { state.uso = el.dataset.value; route(); }
  if (action === 'back') { if (history.length > 1) history.back(); else location.hash = '#/inicio'; }
  if (action === 'reload') location.reload();
  if (action === 'update-app') atualizarVersao(el.dataset.alvo);
  if (action === 'check-update') {
    el.disabled = true;
    await conferirVersao({ silencioso: false });
    if (el.isConnected) el.disabled = false;
  }
  if (action === 'privacy') {
    state.hidden = !state.hidden;
    setHidden(state.hidden);
    document.body.classList.toggle('is-private', state.hidden);
    prefSet(PRIVACY_KEY, state.hidden ? '1' : '0');
    route({ keepScroll: true });
  }
  if (action === 'refresh') {
    el.disabled = true;
    try { await api.reload(); toast('Dados atualizados.'); } catch { toast('Não foi possível atualizar.'); }
    if (el.isConnected) el.disabled = false;
  }
});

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
  const { route: r } = parseRoute();
  const box = document.getElementById('lanc-result');
  if (r === 'lancamentos' && box && lancCtx) { box.innerHTML = await lancResult(); applyDims(box); return; }
  route({ keepScroll: true });
});

document.addEventListener('submit', async (ev) => {
  const f = ev.target.closest('[data-form="novo"]');
  if (!f) return;
  ev.preventDefault();
  const dados = Object.fromEntries(new FormData(f));
  const valor = parseValor(dados.valor);
  const erro = !(valor > 0) ? 'Informe um valor maior que zero.'
    : !String(dados.descricao || '').trim() ? 'Informe a descrição.'
      : !dados.data ? 'Informe a data.' : null;
  if (erro) { toast(erro); return; }
  const btn = f.querySelector('[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Salvando…';
  try {
    await api.createTx({
      tipo: novo.tipo, valor, descricao: dados.descricao.trim(), categoria: dados.categoria,
      conta: dados.conta, uso: novo.uso, data: dados.data, observacao: (dados.observacao || '').trim(),
    });
    toast('Lançamento salvo.');
    const mes = dados.data.slice(0, 7);
    if (state.months.includes(mes)) state.month = mes;
    location.hash = lancHref({ mes, dia: dados.data });
  } catch (e) {
    toast(e.message || 'Não foi possível salvar.');
    if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Salvar lançamento'; }
  }
});

// Novo lançamento: descrição já usada antes traz a categoria e o uso da última vez.
document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (!el.dataset || el.dataset.action !== 'novo-desc') return;
  const s = novoSug.get(el.value.trim());
  if (!s) return;
  const f = el.form;
  if ([...f.elements.categoria.options].some((o) => o.value === s.c)) f.elements.categoria.value = s.c;
  if (s.u && s.u !== novo.uso) {
    const b = f.querySelector(`[data-action="novo-uso"][data-value="${CSS.escape(s.u)}"]`);
    if (b) { novo.uso = s.u; b.parentElement.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-checked', String(on)); }); }
  }
});

// Filtros em listas (select): categoria/conta mudam a URL; ordenação fica guardada no aparelho.
document.addEventListener('change', async (ev) => {
  const el = ev.target;
  const action = el.dataset && el.dataset.action;
  if (action === 'lanc-sel') {
    const { param } = parseRoute();
    const p = new URLSearchParams(param || '');
    if (el.value) p.set(el.dataset.key, el.value); else p.delete(el.dataset.key);
    location.hash = lancHref(Object.fromEntries(p));
  } else if (action === 'lanc-ordem') {
    state.lancOrdem = el.value;
    prefSet('md_ordem_lanc', el.value);
    if (lancCtx) {
      lancCtx.ordem = el.value;
      const box = document.getElementById('lanc-result');
      if (box) { box.innerHTML = await lancResult(); applyDims(box); }
    }
  } else if (action === 'cat-ordem') {
    state.catOrdem = el.value;
    prefSet('md_ordem_cat', el.value);
    route({ keepScroll: true });
  }
});

let buscaTimer = null;
document.addEventListener('input', (ev) => {
  if (ev.target.dataset.action !== 'busca' || !lancCtx) return;
  clearTimeout(buscaTimer);
  buscaTimer = setTimeout(async () => {
    lancCtx.q = ev.target.value;
    const box = document.getElementById('lanc-result');
    if (box) { box.innerHTML = await lancResult(); applyDims(box); }
  }, 150);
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
    if (r === 'lancamentos') await viewLancamentos(param);
    else if (r === 'gastos' && param) await viewCategoria(param);
    else if (r === 'gastos' || r === 'relatorios') await viewRelatorios(param);
    else if (r === 'investimentos') await viewInvestimentos(param);
    else if (r === 'previsto') await viewPrevisto();
    else if (r === 'analise') await viewAnalise();
    else if (r === 'novo') { novo.tipo = 'Despesa'; novo.uso = 'Comum'; await viewNovo(); }
    else if (r === 'mais') await viewMais(param);
    else await viewHome();
    if (!keepScroll) window.scrollTo(0, 0);
    toggleFab(['inicio', 'relatorios', 'gastos', 'lancamentos'].includes(r));
  } catch (e) {
    if (e.code === 'UNAUTHENTICATED') return viewLogin();
    mount(card('Algo deu errado', `<p class="muted">${esc(e.message)}</p>
      <button class="btn btn-primary btn-retry" data-action="reload">Tentar de novo</button>`));
  }
}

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
// ---------- Versão do app ----------
// O app guarda o "casco" (HTML, CSS, JS) no aparelho para abrir na hora. Quando sai versão nova,
// o app descobre sozinho (ao abrir, ao voltar para ele e a cada 30 min) e mostra a barra
// "Atualizar"; o toque baixa a versão nova e recarrega, sem fechar e abrir o app.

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
async function conferirVersao({ silencioso }) {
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
  // 2) Plano B: apaga o casco guardado e baixa tudo de novo do servidor.
  try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* sem cache */ }
  try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.unregister(); } catch { /* sem SW */ }
  location.replace(`${location.pathname}?v=${encodeURIComponent(alvo || Date.now())}${location.hash}`);
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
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

api.isAuthenticated() ? start() : viewLogin();
