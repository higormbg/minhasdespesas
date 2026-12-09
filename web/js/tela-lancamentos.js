// Tela Lançamentos: a lista filtrada, destino de todo número que leva aos lançamentos.

import { api } from './api.js?v=1.21.0';
import { esc, fmtMoney, fmtDate, applyDims } from './ui.js?v=1.21.0';
import {
  parseRoute, USOS, prefSet, state, renderTopbar, mount, card, lancHref, fmtDay, TIPOS_SEG, registrarAcoes,
} from './nucleo.js?v=1.21.0';
import { txItem } from './blocos.js?v=1.21.0';

let lancCtx = null; // filtros da tela aberta, para a busca não recarregar tudo

const ORDENS = [['recentes', 'Mais recentes'], ['antigos', 'Mais antigos'], ['maior', 'Maior valor'], ['menor', 'Menor valor'], ['az', 'Descrição (A–Z)']];

const opcoes = (lista, atual, vazio) => `<option value="">${esc(vazio)}</option>${lista.map((v) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(v)}</option>`).join('')}`;

export async function viewLancamentos(param) {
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
  const semMeta = () => { const o = { ...atuais }; delete o.cats; delete o.meta; delete o.grupo; return lancHref(o); };
  // Grupo de categorias: de uma meta ("Meta: Lazer") ou da fatia "Outras" da rosca ("Outras categorias").
  const rotGrupo = p.get('grupo') || `Meta: ${p.get('meta') || (filtros.cats || []).join(', ')}`;
  const chips = [
    filtros.cats ? chipX(rotGrupo, semMeta(), `Remover filtro: ${rotGrupo}`) : '',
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

/** Dados novos com a lista aberta: redesenha só o resultado (mantém a busca digitada). */
export async function atualizarLista() {
  const box = document.getElementById('lanc-result');
  if (!box || !lancCtx) return false;
  box.innerHTML = await lancResult();
  applyDims(box);
  return true;
}

let buscaTimer = null;
registrarAcoes('change', {
  'lanc-sel': (el) => {
    const p = new URLSearchParams(parseRoute().param || '');
    if (el.value) p.set(el.dataset.key, el.value); else p.delete(el.dataset.key);
    location.hash = lancHref(Object.fromEntries(p));
  },
  'lanc-ordem': async (el) => {
    state.lancOrdem = el.value;
    prefSet('md_ordem_lanc', el.value);
    if (lancCtx) { lancCtx.ordem = el.value; await atualizarLista(); }
  },
});
registrarAcoes('input', {
  busca: (el) => {
    if (!lancCtx) return;
    clearTimeout(buscaTimer);
    buscaTimer = setTimeout(() => { lancCtx.q = el.value; atualizarLista(); }, 150);
  },
});
