// Corrigir um lançamento pelo app: categoria (da lista cadastrada), descrição e uso, ou dividir
// o valor em partes (rateio: parte presente, parte gasto pessoal…). Data, valor total e conta
// vêm do banco e não mudam por aqui. Carregado só no primeiro toque no lápis.

import { api, CAT_REVISAR } from './api.js?v=1.19.0';
import { esc, fmtMoney, fmtDate, icon, toast, parseValor } from './ui.js?v=1.19.0';
import { USOS } from './nucleo.js?v=1.19.0';

const MAX_PARTES = 6;
let dlg = null;
let atual = null; // { t, tipo, cats, sug, total, dividir, partes }
let origem = null;

function criar() {
  const d = document.createElement('dialog');
  d.className = 'pq-sheet ed-sheet';
  d.setAttribute('aria-labelledby', 'ed-titulo');
  d.innerHTML = '<div class="pq-corpo"></div>';
  d.addEventListener('click', (ev) => {
    if (ev.target === d || ev.target.closest('[data-ed-fechar]')) { ev.preventDefault(); fechar(); return; }
    if (!atual) return;
    const u = ev.target.closest('[data-ed-uso]');
    if (u) {
      d.querySelectorAll('[data-ed-uso]').forEach((b) => { const on = b === u; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', String(on)); });
    }
    const s = ev.target.closest('[data-ed-sug]');
    if (s) { const sel = d.querySelector('select[name="categoria"]'); sel.value = s.dataset.edSug; }
    if (ev.target.closest('[data-ed-dividir]')) { atual.dividir = true; desenhar(true); }
    if (ev.target.closest('[data-ed-juntar]')) { guardarPartes(); atual.dividir = false; desenhar(); }
    if (ev.target.closest('[data-ed-mais]')) { guardarPartes(); atual.partes.push(novaParte()); desenhar(true); }
    const tira = ev.target.closest('[data-ed-tira]');
    if (tira) { guardarPartes(); atual.partes.splice(Number(tira.dataset.edTira), 1); desenhar(); }
  });
  d.addEventListener('input', (ev) => { if (atual && ev.target.closest('[data-ed-valor]')) mostrarResto(); });
  d.addEventListener('submit', (ev) => { ev.preventDefault(); salvar(); });
  d.addEventListener('cancel', (ev) => { ev.preventDefault(); fechar(); });
  document.body.appendChild(d);
  // Voltar do Android/navegador fecha o formulário em vez de sair da tela.
  window.addEventListener('popstate', () => { if (dlg && dlg.open) fecharDialogo(); });
  return d;
}

function fecharDialogo() {
  if (!dlg || !dlg.open) return;
  dlg.close();
  document.documentElement.classList.remove('pq-aberto');
  if (origem && origem.isConnected) origem.focus({ preventScroll: true });
  origem = null;
  atual = null;
}

function fechar() {
  if (history.state && history.state.ed) history.back();
  else fecharDialogo();
}

/** Tipo como está na planilha (o reembolso recebido aparece como despesa positiva no app). */
const tipoPlanilha = (t) => (t.t === 'Despesa' && t.c === 'Reembolso' ? 'Receita' : t.t);
const usos = () => USOS.filter((u) => u !== 'Todos');
const opcoesCat = (cats, cat, vazio) => `${cats.some((c) => c.nome === cat) ? '' : `<option value="" selected disabled>${esc(vazio)}</option>`}
  ${cats.map((c) => `<option ${c.nome === cat ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}`;
const fmtCampo = (v) => (v ? v.toFixed(2).replace('.', ',') : '');

function novaParte() {
  const { t, cats } = atual;
  return { valor: 0, categoria: cats.some((c) => c.nome === t.c) ? t.c : '', descricao: t.s, uso: t.u };
}

/** Lê o que foi digitado nas partes antes de redesenhar. */
function guardarPartes() {
  if (!dlg || !atual || !atual.dividir) return;
  dlg.querySelectorAll('[data-ed-parte]').forEach((el) => {
    const p = atual.partes[Number(el.dataset.edParte)];
    if (!p) return;
    const v = el.querySelector('[data-ed-valor]');
    if (v) p.valor = parseValor(v.value) || 0;
    p.categoria = el.querySelector('select[name="pcat"]').value;
    p.descricao = el.querySelector('input[name="pdesc"]').value;
    p.uso = el.querySelector('select[name="puso"]').value;
  });
}

/** A primeira parte fica com o que sobra do total. */
function resto() {
  const outras = atual.partes.slice(1).reduce((s, p) => s + (p.valor || 0), 0);
  return Math.round((atual.total - outras) * 100) / 100;
}

function mostrarResto() {
  guardarPartes();
  const r = resto();
  const el = dlg.querySelector('[data-ed-resto]');
  if (el) { el.textContent = fmtMoney(r); el.classList.toggle('neg', r <= 0); }
}

function parteHtml(p, i) {
  const valor = i === 0
    ? `<div class="field"><span>Valor</span><p class="ed-resto"><strong data-ed-resto class="${resto() <= 0 ? 'neg' : ''}">${fmtMoney(resto())}</strong> <span class="fine">o que sobra do total</span></p></div>`
    : `<label class="field"><span>Valor</span><div class="money-input"><em>R$</em><input data-ed-valor inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(fmtCampo(p.valor))}"></div></label>`;
  return `<fieldset class="ed-parte" data-ed-parte="${i}">
    <legend>Parte ${i + 1}${i > 1 ? ` <button type="button" class="ed-tira" data-ed-tira="${i}" aria-label="Tirar a parte ${i + 1}">${icon('close')}</button>` : ''}</legend>
    ${valor}
    <label class="field"><span>Categoria</span><select name="pcat">${opcoesCat(atual.cats, p.categoria, 'Escolha')}</select></label>
    <label class="field"><span>Descrição</span><input name="pdesc" maxlength="120" autocomplete="off" value="${esc(p.descricao)}"></label>
    <label class="field"><span>Uso</span><select name="puso">${usos().map((u) => `<option ${u === p.uso ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
  </fieldset>`;
}

function desenhar(focoValor) {
  const { t, tipo, cats, sug, dividir } = atual;
  const valor = tipo === 'Receita' ? t.v : -t.v;
  const corpo = dividir
    ? `<p class="fine">Divida entre categorias ou pessoas (ex.: parte presente, parte gasto pessoal). A soma é sempre o total que o banco cobrou.</p>
      ${atual.partes.map(parteHtml).join('')}
      ${atual.partes.length < MAX_PARTES ? '<button type="button" class="btn ed-sec" data-ed-mais>+ Outra parte</button>' : ''}
      <button class="btn btn-primary" type="submit">Salvar divisão</button>
      <button type="button" class="btn ed-sec" data-ed-juntar>Não dividir</button>`
    : `<label class="field"><span>Categoria</span><select name="categoria" required>${opcoesCat(cats, t.c, 'Escolha a categoria')}</select></label>
      ${sug ? `<p class="fine ed-sug">Da última vez: <button type="button" class="ed-chip" data-ed-sug="${esc(sug)}">${esc(sug)}</button></p>` : ''}
      <label class="field"><span>Descrição</span><input name="descricao" maxlength="120" autocomplete="off" value="${esc(t.s)}" required></label>
      <div class="field"><span>Uso</span><div class="seg seg-btn" role="radiogroup" aria-label="Uso">${usos().map((u) => `<button type="button" role="radio" data-ed-uso="${esc(u)}" aria-checked="${u === t.u}" class="${u === t.u ? 'is-active' : ''}">${esc(u)}</button>`).join('')}</div></div>
      <button class="btn btn-primary" type="submit">Salvar</button>
      ${atual.total >= 0.02 ? '<button type="button" class="btn ed-sec" data-ed-dividir>Dividir o valor</button>' : ''}`;
  dlg.querySelector('.pq-corpo').innerHTML = `<form class="form ed-form" novalidate>
    <header class="pq-head"><div><span class="pq-eyebrow">${dividir ? 'Dividir lançamento' : 'Editar lançamento'}</span><h2 id="ed-titulo">${esc(t.s)}</h2></div>
      <button type="button" class="icon-btn" data-ed-fechar aria-label="Fechar">${icon('close')}</button></header>
    <p class="ed-info">${esc(fmtDate(t.dc || t.d))} · ${esc(t.a || '')} · <strong>${esc(fmtMoney(valor))}</strong></p>
    ${corpo}
    <p class="fine">Data, valor total e conta vêm do banco e não mudam aqui. A mudança fica registrada na auditoria.</p>
  </form>`;
  if (focoValor) {
    const campos = dlg.querySelectorAll('[data-ed-valor]');
    if (campos.length) campos[campos.length - 1].focus();
  }
}

export async function abrirEdicao(t, el) {
  const { categorias, sugestoes } = await api.formOptions();
  const tipo = tipoPlanilha(t);
  const cats = categorias.filter((c) => c.tipo === tipo && c.nome !== CAT_REVISAR);
  const revisar = t.c === CAT_REVISAR || !cats.some((c) => c.nome === t.c);
  // Sugestão: a categoria usada da última vez numa compra com a mesma descrição.
  const prev = (sugestoes[tipo] || new Map()).get((t.s || '').trim());
  const sug = revisar && prev && prev.c !== CAT_REVISAR && cats.some((c) => c.nome === prev.c) ? prev.c : null;
  atual = { t, tipo, cats, sug, total: Math.round(Math.abs(t.v) * 100) / 100, dividir: false, partes: [] };
  atual.partes = [novaParte(), novaParte()];
  if (!dlg) dlg = criar();
  desenhar();
  origem = el;
  if (!dlg.open) {
    dlg.showModal();
    document.documentElement.classList.add('pq-aberto');
    history.pushState({ ed: true }, '');
  }
  dlg.querySelector(revisar ? 'select[name="categoria"]' : '[data-ed-fechar]').focus({ preventScroll: true });
}

async function enviar(btn, fn, ok) {
  btn.disabled = true;
  const txt = btn.textContent;
  btn.textContent = 'Salvando…';
  try {
    await fn();
    fechar();
    toast(ok);
  } catch (e) {
    btn.disabled = false;
    btn.textContent = txt;
    toast(e.message || 'Não foi possível salvar.');
    if (/mudou/.test(e.message || '')) api.reload().catch(() => {});
  }
}

async function salvar() {
  if (!atual || !dlg) return;
  const { t } = atual;
  const f = dlg.querySelector('form');
  const btn = f.querySelector('[type="submit"]');
  if (atual.dividir) {
    guardarPartes();
    const partes = atual.partes.map((p, i) => ({ ...p, valor: i === 0 ? resto() : p.valor, descricao: (p.descricao || '').trim() || t.s }));
    const ruim = partes.findIndex((p) => !(p.valor > 0));
    if (ruim !== -1) { toast(ruim === 0 ? 'As outras partes passam do total.' : `Informe o valor da parte ${ruim + 1}.`); return; }
    const semCat = partes.findIndex((p) => !p.categoria);
    if (semCat !== -1) { toast(`Escolha a categoria da parte ${semCat + 1}.`); return; }
    await enviar(btn, () => api.splitTx(t, partes), `Dividido em ${partes.length} partes.`);
    return;
  }
  const categoria = f.categoria.value;
  const descricao = f.descricao.value.trim();
  const uso = dlg.querySelector('[data-ed-uso].is-active')?.dataset.edUso || t.u;
  if (!categoria) { toast('Escolha a categoria.'); f.categoria.focus(); return; }
  if (!descricao) { toast('Informe a descrição.'); f.descricao.focus(); return; }
  const mud = {};
  if (categoria !== t.c) mud.categoria = categoria;
  if (descricao !== t.s) mud.descricao = descricao;
  if (uso !== t.u) mud.uso = uso;
  if (!Object.keys(mud).length) { fechar(); return; }
  await enviar(btn, () => api.editTx(t, mud), 'Lançamento atualizado.');
}
