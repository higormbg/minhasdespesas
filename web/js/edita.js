// Corrigir um lançamento pelo app: categoria (da lista cadastrada), descrição e uso.
// Data, valor e conta vêm do banco e não mudam por aqui. Carregado só no primeiro toque no lápis.

import { api, CAT_REVISAR } from './api.js?v=1.18.1';
import { esc, fmtMoney, fmtDate, icon, toast } from './ui.js?v=1.18.1';
import { USOS } from './nucleo.js?v=1.18.1';

let dlg = null;
let atual = null;
let origem = null;

function criar() {
  const d = document.createElement('dialog');
  d.className = 'pq-sheet ed-sheet';
  d.setAttribute('aria-labelledby', 'ed-titulo');
  d.innerHTML = '<div class="pq-corpo"></div>';
  d.addEventListener('click', (ev) => {
    if (ev.target === d || ev.target.closest('[data-ed-fechar]')) { ev.preventDefault(); fechar(); return; }
    const u = ev.target.closest('[data-ed-uso]');
    if (u) {
      d.querySelectorAll('[data-ed-uso]').forEach((b) => { const on = b === u; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', String(on)); });
    }
    const s = ev.target.closest('[data-ed-sug]');
    if (s) { const sel = d.querySelector('select[name="categoria"]'); sel.value = s.dataset.edSug; sel.dispatchEvent(new Event('change')); }
  });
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

export async function abrirEdicao(t, el) {
  const { categorias, sugestoes } = await api.formOptions();
  const tipo = tipoPlanilha(t);
  const cats = categorias.filter((c) => c.tipo === tipo && c.nome !== CAT_REVISAR);
  const revisar = t.c === CAT_REVISAR || !cats.some((c) => c.nome === t.c);
  // Sugestão: a categoria usada da última vez numa compra com a mesma descrição.
  const prev = (sugestoes[tipo] || new Map()).get((t.s || '').trim());
  const sug = revisar && prev && prev.c !== CAT_REVISAR && cats.some((c) => c.nome === prev.c) ? prev.c : null;
  const usos = USOS.filter((u) => u !== 'Todos');
  const valor = tipo === 'Receita' ? t.v : -t.v;
  atual = { t, tipo };
  if (!dlg) dlg = criar();
  dlg.querySelector('.pq-corpo').innerHTML = `<form class="form ed-form" novalidate>
    <header class="pq-head"><div><span class="pq-eyebrow">Editar lançamento</span><h2 id="ed-titulo">${esc(t.s)}</h2></div>
      <button type="button" class="icon-btn" data-ed-fechar aria-label="Fechar">${icon('close')}</button></header>
    <p class="ed-info">${esc(fmtDate(t.dc || t.d))} · ${esc(t.a || '')} · <strong>${esc(fmtMoney(valor))}</strong></p>
    <label class="field"><span>Categoria</span><select name="categoria" required>
      ${revisar ? '<option value="" selected disabled>Escolha a categoria</option>' : ''}
      ${cats.map((c) => `<option ${c.nome === t.c ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
    ${sug ? `<p class="fine ed-sug">Da última vez: <button type="button" class="ed-chip" data-ed-sug="${esc(sug)}">${esc(sug)}</button></p>` : ''}
    <label class="field"><span>Descrição</span><input name="descricao" maxlength="120" autocomplete="off" value="${esc(t.s)}" required></label>
    <div class="field"><span>Uso</span><div class="seg seg-btn" role="radiogroup" aria-label="Uso">${usos.map((u) => `<button type="button" role="radio" data-ed-uso="${esc(u)}" aria-checked="${u === t.u}" class="${u === t.u ? 'is-active' : ''}">${esc(u)}</button>`).join('')}</div></div>
    <button class="btn btn-primary" type="submit">Salvar</button>
    <p class="fine">Data, valor e conta vêm do banco e não mudam aqui. A mudança fica registrada na auditoria.</p>
  </form>`;
  origem = el;
  if (!dlg.open) {
    dlg.showModal();
    document.documentElement.classList.add('pq-aberto');
    history.pushState({ ed: true }, '');
  }
  dlg.querySelector(revisar ? 'select[name="categoria"]' : '[data-ed-fechar]').focus({ preventScroll: true });
}

async function salvar() {
  if (!atual || !dlg) return;
  const { t } = atual;
  const f = dlg.querySelector('form');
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
  const btn = f.querySelector('[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Salvando…';
  try {
    await api.editTx(t, mud);
    fechar();
    toast('Lançamento atualizado.');
  } catch (e) {
    btn.disabled = false;
    btn.textContent = 'Salvar';
    toast(e.message || 'Não foi possível salvar.');
    if (/mudou/.test(e.message || '')) api.reload().catch(() => {});
  }
}
