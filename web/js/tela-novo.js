// Tela Novo lançamento (manual).

import { api } from './api.js?v=1.17.0';
import { esc, isHidden, toast } from './ui.js?v=1.17.0';
import { USOS, state, renderTopbar, mount, lancHref, registrarAcoes } from './nucleo.js?v=1.17.0';

/** "1.234,56" / "1234.56" / "35" → número. */
function parseValor(txt) {
  const t = String(txt || '').replace(/[^\d,.-]/g, '');
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

const novo = { tipo: 'Despesa', uso: 'Comum' };

let novoSug = new Map();

export async function viewNovo() {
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

/** Abre a tela zerada (Despesa, Comum). Trocar o tipo redesenha mantendo o que foi digitado. */
export function abrirNovo() { novo.tipo = 'Despesa'; novo.uso = 'Comum'; return viewNovo(); }

registrarAcoes('click', {
  'novo-tipo': (el) => escolher('tipo', el),
  'novo-uso': (el) => escolher('uso', el),
});

async function escolher(key, el) {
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
}

registrarAcoes('submit', {
  novo: async (f, ev) => {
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
  },
});

// Descrição já usada antes traz a categoria e o uso da última vez.
registrarAcoes('input', {
  'novo-desc': (el) => {
    const s = novoSug.get(el.value.trim());
    if (!s) return;
    const f = el.form;
    if ([...f.elements.categoria.options].some((o) => o.value === s.c)) f.elements.categoria.value = s.c;
    if (s.u && s.u !== novo.uso) {
      const b = f.querySelector(`[data-action="novo-uso"][data-value="${CSS.escape(s.u)}"]`);
      if (b) { novo.uso = s.u; b.parentElement.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-checked', String(on)); }); }
    }
  },
});
