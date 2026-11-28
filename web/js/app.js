// Rotas e telas do app. Sem frameworks: hash routing + templates.

import { CONFIG } from './config.js';
import { api } from './api.js';
import {
  esc, fmtMoney, fmtPct, fmtMonth, fmtMonthShort, fmtDate, daysBetween, freshness,
  icon, hBars, vBars, stacked, badge, applyDims, toast,
} from './ui.js';

const USOS = ['Todos', 'Comum', 'Higor', 'Ângela'];
const state = {
  months: [],
  month: null,
  uso: 'Todos',
  today: CONFIG.MODE === 'demo' ? '2026-11-27' : new Date().toISOString().slice(0, 10),
};

const $view = document.getElementById('view');
const $topbar = document.getElementById('topbar');
const $tabbar = document.getElementById('tabbar');
const $banner = document.getElementById('banner');

const TABS = [
  { route: 'inicio', label: 'Início', icon: 'home' },
  { route: 'gastos', label: 'Gastos', icon: 'chart' },
  { route: 'investimentos', label: 'Investir', icon: 'invest' },
  { route: 'previsto', label: 'Previsto', icon: 'calendar' },
  { route: 'mais', label: 'Mais', icon: 'more' },
];

// ---------- Infra de render ----------

function parseRoute() {
  const [route = 'inicio', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { route, param: rest.length ? decodeURIComponent(rest.join('/')) : null };
}

function renderTabbar(active) {
  $tabbar.innerHTML = TABS.map((t) => `<a href="#/${t.route}" class="tab ${active === t.route ? 'is-active' : ''}" ${active === t.route ? 'aria-current="page"' : ''}>${icon(t.icon)}<span>${t.label}</span></a>`).join('');
}

function renderTopbar({ title, back, monthPicker }) {
  const idx = state.months.indexOf(state.month);
  $topbar.innerHTML = `
    <div class="topbar-row">
      ${back ? `<a class="icon-btn" href="${back}" aria-label="Voltar">${icon('back')}</a>` : title ? '' : `<span class="brand">${esc(CONFIG.APP_NAME)}</span>`}
      ${title ? `<h1 class="title ${back ? '' : 'title-left'}">${esc(title)}</h1>` : '<span></span>'}
      ${monthPicker ? `<div class="month-picker">
        <button class="icon-btn" data-action="month-prev" aria-label="Mês anterior" ${idx <= 0 ? 'disabled' : ''}>${icon('left')}</button>
        <span class="month-label">${esc(fmtMonthShort(state.month))}</span>
        <button class="icon-btn" data-action="month-next" aria-label="Próximo mês" ${idx >= state.months.length - 1 ? 'disabled' : ''}>${icon('right')}</button>
      </div>` : '<span></span>'}
    </div>
    ${monthPicker ? `<div class="chips" role="group" aria-label="Filtrar por uso">${USOS.map((u) => `<button class="chip ${state.uso === u ? 'is-active' : ''}" data-action="uso" data-value="${esc(u)}" aria-pressed="${state.uso === u}">${esc(u)}</button>`).join('')}</div>` : ''}`;
}

function mount(html) {
  $view.innerHTML = html;
  applyDims($view);
  $view.focus({ preventScroll: true });
}

const card = (title, body, extra = '') => `<section class="card">${title ? `<header class="card-head"><h2>${esc(title)}</h2>${extra}</header>` : ''}${body}</section>`;

// ---------- Telas ----------

function viewLogin() {
  document.body.classList.add('is-login');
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
    </div>`;
  if (CONFIG.MODE === 'live') initGoogleSignIn();
}

async function viewHome() {
  renderTopbar({ monthPicker: true });
  const [sum, cats, split, insights, accounts] = await Promise.all([
    api.summary(state.month, state.uso), api.categories(state.month, state.uso),
    api.usoSplit(state.month), api.insights(), api.accounts(),
  ]);
  const kpis = `<div class="kpis">
    <div class="kpi"><span>Receitas</span><strong class="pos">${fmtMoney(sum.receitas)}</strong></div>
    <div class="kpi"><span>Despesas</span><strong>${fmtMoney(sum.despesas)}</strong></div>
    <div class="kpi"><span>Saldo do mês</span><strong class="${sum.saldo >= 0 ? 'pos' : 'neg'}">${fmtMoney(sum.saldo)}</strong></div>
    <div class="kpi"><span>Taxa de poupança</span><strong>${fmtPct(sum.poupanca)}</strong></div>
  </div>`;
  const ins = insights.slice(0, 3).map(insightItem).join('');
  const topCats = cats.slice(0, 6);
  mount(`
    ${kpis}
    ${card('Insights', ins ? `<ul class="insights">${ins}</ul>` : '<p class="muted">Os insights aparecem depois da primeira análise.</p>', ins ? `<a class="link" href="#/mais/insights">Ver todos</a>` : '')}
    ${card(`Gastos por categoria · ${fmtMonth(state.month)}`, hBars(topCats, { href: (i) => `#/gastos/${encodeURIComponent(i.categoria)}` }), `<a class="link" href="#/gastos">Todas</a>`)}
    ${state.uso === 'Todos' ? card('Despesas por uso', stacked([
      { label: 'Comum', valor: split.Comum || 0 }, { label: 'Higor', valor: split.Higor || 0 }, { label: 'Ângela', valor: split['Ângela'] || 0 },
    ])) : ''}
    ${card('Contas', accountGroups(accounts, { compact: true }), `<a class="link" href="#/mais/contas">Detalhes</a>`)}
  `);
}

/** Contas do dia a dia no topo; as de pouco movimento ficam recolhidas embaixo. */
function accountGroups(accounts, { compact = false } = {}) {
  const item = (a) => accountItem(a, { compact });
  let dia = accounts.filter((a) => a.diaADia);
  let outras = accounts.filter((a) => !a.diaADia);
  if (!dia.length) { dia = outras; outras = []; }
  const resto = outras.length
    ? `<details class="more"><summary><span>Pouco movimento · ${outras.length}</span></summary><ul class="list">${outras.map(item).join('')}</ul></details>`
    : '';
  return `<ul class="list">${dia.map(item).join('')}</ul>${resto}`;
}

function insightItem(i) {
  const tag = { economia: 'Economia', 'dinheiro-parado': 'Dinheiro parado', vencimento: 'Vencimento', reembolso: 'Reembolso', vazamento: 'Vazamento' }[i.tipo] || 'Insight';
  return `<li class="insight insight-${esc(i.tipo)}">${icon('bulb', 'ico ico-sm')}<div><span class="insight-tag">${esc(tag)}</span><strong>${esc(i.titulo)}</strong><p>${esc(i.texto)}</p></div></li>`;
}

function accountItem(a, { compact = false } = {}) {
  const f = freshness(a.saldoEm, state.today);
  const moeda = a.moeda && a.saldoMoeda != null ? ` <span class="muted">(${esc(a.moeda)} ${a.saldoMoeda.toLocaleString(CONFIG.LOCALE, { minimumFractionDigits: 2 })})</span>` : '';
  if (compact) {
    const quando = a.saldoEm ? ` · extrato até ${fmtDate(a.saldoEm)}` : '';
    return `<li class="row"><div><strong>${esc(a.nome)}</strong><span class="stamp ${f.cls}">${esc(f.label)}${quando}</span></div>
      <div class="row-value ${a.saldo < 0 ? 'neg' : ''}">${fmtMoney(a.saldo)}${moeda}</div></li>`;
  }
  const stamp = a.saldoEm ? `${esc(f.label)} · extrato até ${fmtDate(a.saldoEm)} · carga ${fmtDate(a.ultimaCarga)}` : `${esc(f.label)} · carga ${fmtDate(a.ultimaCarga)}`;
  return `<li class="row">
    <div><strong>${esc(a.nome)}</strong><span class="sub">${esc(a.tipo)} · ${esc(a.titular)}${a.conferido === false ? ' · saldo calculado' : ''}</span>
      <span class="stamp ${f.cls}">${stamp}</span></div>
    <div class="row-value ${a.saldo < 0 ? 'neg' : ''}">${fmtMoney(a.saldo)}${moeda}</div></li>`;
}

async function viewGastos() {
  renderTopbar({ title: 'Gastos', monthPicker: true });
  const cats = await api.categories(state.month, state.uso);
  const total = cats.reduce((s, c) => s + c.total, 0);
  mount(`
    <p class="lead">Total de despesas em ${esc(fmtMonth(state.month).toLowerCase())}: <strong>${fmtMoney(total)}</strong>${state.uso !== 'Todos' ? ` · uso ${esc(state.uso)}` : ''}</p>
    ${card('Por categoria', hBars(cats, { href: (i) => `#/gastos/${encodeURIComponent(i.categoria)}` }))}
    <p class="fine">A variação compara com a média dos 3 meses anteriores. Toque numa categoria para ver o detalhe.</p>`);
}

async function viewCategoria(cat) {
  renderTopbar({ title: cat, back: '#/gastos', monthPicker: true });
  const d = await api.categoryDetail(cat, state.month, state.uso);
  const trend = d.trend.map((t) => ({ key: t.mes, label: fmtMonthShort(t.mes), valor: t.total }));
  const media = trend.length > 1 ? trend.slice(0, -1).reduce((s, t) => s + t.valor, 0) / (trend.length - 1) : null;
  const porUso = Object.entries(d.porUso).map(([label, valor]) => ({ label, valor }));
  const porConta = Object.entries(d.porConta).sort((a, b) => b[1] - a[1]);
  mount(`
    ${card('Últimos 6 meses', vBars(trend, { highlight: state.month }) + (media ? `<p class="fine">Média dos meses anteriores: ${fmtMoney(media)}</p>` : ''))}
    ${porUso.length ? card('Por uso', stacked(porUso)) : ''}
    ${porConta.length ? card('Por conta ou cartão', `<ul class="list">${porConta.map(([n, v]) => `<li class="row"><span>${esc(n)}</span><span class="row-value">${fmtMoney(v)}</span></li>`).join('')}</ul>`) : ''}
    ${card(`Lançamentos · ${fmtMonth(state.month)}`, d.lancamentos.length
      ? `<ul class="list">${d.lancamentos.map((t) => `<li class="row"><div><strong>${esc(t.descricao)}</strong><span class="sub">${fmtDate(t.data)} · ${esc(t.contaNome)} · ${esc(t.uso)}</span></div><span class="row-value">${fmtMoney(-t.valor)}</span></li>`).join('')}</ul>`
      : '<p class="muted">Nenhum lançamento neste mês.</p>')}`);
}

async function viewInvestimentos() {
  renderTopbar({ title: 'Investimentos' });
  const { itens, patrimonio } = await api.investments();
  const total = patrimonio.length ? patrimonio[patrimonio.length - 1].valor : null;
  const first = patrimonio.length ? patrimonio[0].valor : null;
  const vencendo = itens.filter((i) => i.vencimento && daysBetween(state.today, i.vencimento) <= 90);
  mount(`
    <div class="kpis kpis-2">
      <div class="kpi"><span>Patrimônio investido</span><strong>${fmtMoney(total)}</strong></div>
      <div class="kpi"><span>Variação no período</span><strong class="pos">${total == null ? '—' : fmtMoney(total - first)}</strong></div>
    </div>
    ${!patrimonio.length ? card('Evolução do patrimônio', '<p class="muted">O histórico começa a ser montado com os extratos de investimento.</p>') : card('Evolução do patrimônio', vBars(patrimonio.map((p) => ({ key: p.mes, label: fmtMonthShort(p.mes), valor: p.valor })), { highlight: patrimonio[patrimonio.length - 1]?.mes }))}
    ${vencendo.length ? card('Vencimentos próximos', `<ul class="list">${vencendo.map((i) => `<li class="row"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(i.instituicao)} · vence ${fmtDate(i.vencimento)}</span></div>${badge(`${daysBetween(state.today, i.vencimento)} dias`, 'warn')}</li>`).join('')}</ul>`) : ''}
    ${card('Carteira', itens.length ? `<ul class="invest-list">${itens.map(investItem).join('')}</ul>` : '<p class="muted">A carteira é preenchida a partir das posições exportadas de cada banco.</p>')}
    <p class="fine">Valores líquidos estimados descontam IOF e IR. A análise compara manter com resgatar e reaplicar; a decisão é de vocês.</p>`);
}

function investItem(i) {
  const venc = i.vencimento ? `vence ${fmtDate(i.vencimento)}` : 'sem vencimento';
  const tags = [i.isento ? badge('Isento de IR', 'ok') : '', i.fgc ? badge('FGC') : badge('Sem FGC', 'muted'), i.moeda ? badge(i.moeda) : ''].join('');
  const veredCls = /Manter|Levar/.test(i.veredito) ? 'ok' : /compensa/.test(i.veredito) ? 'warn' : 'muted';
  return `<li class="invest">
    <div class="invest-top"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(i.instituicao)} · ${esc(i.titular)} · ${esc(i.taxa)}</span></div><span class="row-value">${fmtMoney(i.saldo)}</span></div>
    <div class="invest-tags">${tags}</div>
    <dl class="invest-grid">
      <div><dt>Aplicado</dt><dd>${fmtMoney(i.aplicado)}</dd></div>
      <div><dt>Rendimento</dt><dd class="pos">${fmtMoney(i.saldo - i.aplicado)}</dd></div>
      <div><dt>Liquidez</dt><dd>${esc(i.liquidez)} · ${esc(venc)}</dd></div>
      <div><dt>Se resgatar hoje</dt><dd>${i.liquidoHoje == null ? 'Só no vencimento' : fmtMoney(i.liquidoHoje)}</dd></div>
      ${i.equivalente ? `<div><dt>Equivale a CDB</dt><dd>${esc(i.equivalente)}</dd></div>` : ''}
      <div><dt>Objetivo</dt><dd>${esc(i.objetivo)}</dd></div>
    </dl>
    <div class="verdict ${veredCls}">${esc(i.veredito)}${i.diferenca != null ? ` · ${fmtMoney(Math.abs(i.diferenca))} ${i.diferenca < 0 ? 'a mais mantendo' : 'a mais trocando'}` : ''}</div>
  </li>`;
}

async function viewPrevisto() {
  renderTopbar({ title: 'Previsto · 12 meses' });
  const rows = await api.forecast();
  const data = rows.map((r) => {
    const rec = r.itens.filter((i) => i.valor > 0).reduce((s, i) => s + i.valor, 0);
    const desp = -r.itens.filter((i) => i.valor < 0).reduce((s, i) => s + i.valor, 0);
    return { ...r, rec, desp, saldo: rec - desp };
  });
  const maxDesp = Math.max(...data.map((d) => d.desp));
  mount(`
    ${card('Despesas fixas previstas', vBars(data.map((d) => ({ key: d.mes, label: fmtMonthShort(d.mes).slice(0, 3), valor: d.desp })), { highlight: data.find((d) => d.desp === maxDesp)?.mes }) + '<p class="fine">Destaque no mês de maior despesa fixa.</p>')}
    ${data.map((d) => `<details class="card month-card"><summary><span><strong>${esc(fmtMonth(d.mes))}</strong><span class="sub">Receitas ${fmtMoney(d.rec)} · Despesas ${fmtMoney(d.desp)}</span></span><span class="row-value ${d.saldo >= 0 ? 'pos' : 'neg'}">${fmtMoney(d.saldo)}</span></summary>
      <ul class="list">${d.itens.map((i) => `<li class="row"><span>${esc(i.descricao)}</span><span class="row-value ${i.valor > 0 ? 'pos' : ''}">${fmtMoney(i.valor)}</span></li>`).join('')}</ul></details>`).join('')}
    <p class="fine">Contas variáveis usam a média dos últimos meses. Quando a conta real chega, o previsto do mês é trocado pelo valor real.</p>`);
}

async function viewMais(section) {
  if (section === 'insights') {
    renderTopbar({ title: 'Insights', back: '#/inicio' });
    const ins = await api.insights();
    return mount(card('', ins.length ? `<ul class="insights">${ins.map(insightItem).join('')}</ul>` : '<p class="muted">Os insights aparecem depois da primeira análise.</p>'));
  }
  if (section === 'contas') {
    renderTopbar({ title: 'Contas', back: '#/mais' });
    const accs = await api.accounts();
    const dia = accs.filter((a) => a.diaADia);
    const outras = accs.filter((a) => !a.diaADia);
    const lista = (xs) => `<ul class="list">${xs.map((a) => accountItem(a)).join('')}</ul>`;
    return mount(
      (dia.length ? card('Dia a dia', lista(dia)) : '')
      + (outras.length ? card('Pouco movimento', lista(outras)) : '')
      + '<p class="fine">A ordem segue o movimento dos últimos 90 dias e se ajusta sozinha. Em dia: até 7 dias · Atenção: 8 a 30 · Desatualizado: mais de 30.</p>');
  }
  if (section === 'reembolsos') {
    renderTopbar({ title: 'Reembolsos', back: '#/mais' });
    const rs = await api.reimbursements();
    const aberto = rs.filter((r) => r.status !== 'Quitado' && r.status !== 'Encerrado').reduce((s, r) => s + (r.combinado - r.recebido), 0);
    if (!rs.length) return mount(card('', '<p class="muted">Nenhum reembolso em aberto.</p>'));
    return mount(`<p class="lead">A receber: <strong>${fmtMoney(aberto)}</strong></p>` + card('', `<ul class="list">${rs.map((r) => `<li class="row"><div><strong>${esc(r.descricao)}</strong><span class="sub">${esc(r.quemDeve)} · recebido ${fmtMoney(r.recebido)} de ${fmtMoney(r.combinado)}${r.dias != null ? ` · há ${r.dias} dias` : ''}</span></div>${badge(r.status, r.status === 'Quitado' ? 'ok' : r.status === 'Parcial' ? 'warn' : 'bad')}</li>`).join('')}</ul>`));
  }
  renderTopbar({ title: 'Mais' });
  mount(`
    ${card('', `<ul class="menu">
      <li><a href="#/mais/reembolsos">Reembolsos a receber</a></li>
      <li><a href="#/mais/contas">Contas e atualização</a></li>
      <li><a href="#/mais/insights">Todos os insights</a></li>
    </ul>`)}
    ${card('Sobre', `<p class="muted">${CONFIG.MODE === 'demo' ? 'Modo demonstração: todos os dados são fictícios.' : 'Dados protegidos: só usuários autorizados recebem informações da API.'}</p>`)}
    <button class="btn btn-ghost btn-neutral" data-action="refresh">Atualizar dados</button>
    <button class="btn btn-ghost" data-action="logout">Sair</button>`);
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
        try { await api.loginWithGoogle(credential); await start(); }
        catch (e) { viewLogin(); toast(e.code === 'FORBIDDEN' ? 'Este e-mail não tem acesso.' : 'Não foi possível entrar.'); }
      },
      ux_mode: 'popup',
    });
    window.google.accounts.id.renderButton(document.getElementById('gsi-button'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'pt-BR' });
  };
  document.head.appendChild(script);
}

// ---------- Eventos ----------

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'login-demo') { await api.loginDemo(); await start(); }
  if (action === 'logout') { await api.logout(); location.hash = ''; viewLogin(); }
  if (action === 'month-prev' || action === 'month-next') {
    const i = state.months.indexOf(state.month) + (action === 'month-next' ? 1 : -1);
    if (i >= 0 && i < state.months.length) { state.month = state.months[i]; route(); }
  }
  if (action === 'uso') { state.uso = el.dataset.value; route(); }
  if (action === 'refresh') {
    el.disabled = true;
    try { await api.reload(); toast('Dados atualizados.'); } catch { toast('Não foi possível atualizar.'); }
    el.disabled = false;
  }
});

window.addEventListener('hashchange', () => route());

async function route() {
  if (!api.isAuthenticated()) return viewLogin();
  document.body.classList.remove('is-login');
  const { route: r, param } = parseRoute();
  renderTabbar(r);
  if (!api.isLoaded()) mount('<div class="loading" role="status"><span class="spinner"></span>Carregando seus dados…</div>');
  try {
    if (r === 'gastos' && param) await viewCategoria(param);
    else if (r === 'gastos') await viewGastos();
    else if (r === 'investimentos') await viewInvestimentos();
    else if (r === 'previsto') await viewPrevisto();
    else if (r === 'mais') await viewMais(param);
    else await viewHome();
    window.scrollTo(0, 0);
  } catch (e) {
    if (e.code === 'UNAUTHENTICATED') return viewLogin();
    mount(card('Algo deu errado', `<p class="muted">${esc(e.message)}</p>`));
  }
}

async function start() {
  const { months, current } = await api.months();
  state.months = months;
  state.month = state.month || current;
  if (!location.hash) history.replaceState(null, '', '#/inicio');
  await route();
}

if (CONFIG.MODE === 'demo') $banner.hidden = false;
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* sem SW */ });
}
api.isAuthenticated() ? start() : viewLogin();
