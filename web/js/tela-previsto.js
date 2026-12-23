// Tela Previsto: fechamento do mês, patrimônio projetado e os itens dos próximos 12 meses.

import { api } from './api.js?v=1.30.0';
import {
  esc, shiftMonth, fmtMoney, isHidden, maskDesc, fmtMonth, fmtMonthShort, fmtNum, fmtInt,
} from './ui.js?v=1.30.0';
import { vBars } from './graficos.js?v=1.30.0';
import { porque, pqAttrs } from './porque.js?v=1.30.0';
import {
  state, renderTopbar, mount, card, WEEKDAYS, TIPOS_SEG, registrarAcoes, redesenhar, explicar,
} from './nucleo.js?v=1.30.0';
import { patrimonioTotal } from './blocos.js?v=1.30.0';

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
    let soma; // o que entra no patrimônio neste mês
    let usouMedia = false;
    const ehAtual = Boolean(atual && d.mes === atual.mes);
    if (ehAtual) {
      soma = rec - desp; // só o que falta
      rec += real.receitas; desp += real.despesas;
    } else {
      if (modo === 'media') { if (media > desp) { desp = media; usouMedia = true; } rec += mediaRend; }
      soma = rec - desp;
    }
    const inicio = acc;
    acc += soma;
    return { mes: d.mes, rec, desp, saldo: rec - desp, soma, inicio, acc, ehAtual, usouMedia };
  });
  const cls = (v) => (v >= 0 ? 'in' : 'out');
  // Toque numa coluna do gráfico ou no patrimônio da tabela: a conta daquele mês.
  const conta = (l) => () => explicar('patrimonioMes', l, { modo, media, mediaRend, pat: pat.total });
  const tabela = `<div class="scroll-x"><table class="tbl"><thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Saldo</th><th>Patrimônio</th></tr></thead><tbody>
    <tr><td>hoje</td><td></td><td></td><td></td><td><strong>${fmtInt(pat.total)}</strong></td></tr>
    ${linhas.map((l) => `<tr class="${l.ehAtual ? 'is-current' : ''}"><td>${esc(fmtMonthShort(l.mes))}</td><td>${fmtInt(l.rec)}</td><td>${fmtInt(l.desp)}</td><td class="${cls(l.saldo)}">${fmtInt(l.saldo)}${l.ehAtual ? `<small class="tbl-sub">falta ${l.soma > 0 ? '+' : ''}${fmtInt(l.soma)}</small>` : ''}</td><td class="${cls(l.acc)}"><strong>${porque(fmtInt(l.acc), conta(l))}</strong></td></tr>`).join('')}
    </tbody></table></div>`;
  const toggle = media ? `<div class="seg seg-btn" role="radiogroup">
      <button type="button" class="${modo === 'media' ? 'is-active' : ''}" data-action="prev-modo" data-value="media" aria-checked="${modo === 'media'}">Com gasto médio</button>
      <button type="button" class="${modo === 'previsto' ? 'is-active' : ''}" data-action="prev-modo" data-value="previsto" aria-checked="${modo === 'previsto'}">Só o previsto</button></div>` : '';
  const ultimo = linhas[linhas.length - 1];
  const variacao = ultimo ? ultimo.acc - pat.total : 0;
  return card('Saldo do mês e patrimônio projetado', `${toggle}
    ${vBars(linhas.map((l) => ({ key: l.mes, label: fmtMonthShort(l.mes).slice(0, 3), valor: Math.max(l.acc, 0), l })), { highlight: ultimo?.mes, attrs: (p) => pqAttrs(conta(p.l)) })}
    <p class="fine">Em 12 meses: <b class="${variacao >= 0 ? 'pos' : 'neg'}">${variacao >= 0 ? '+' : ''}${fmtMoney(variacao)}</b> sobre o patrimônio de hoje.</p>
    ${tabela}
    <p class="fine">Em R$, sem centavos. Toque numa coluna ou no patrimônio para ver a conta do mês. Parte do patrimônio conferido hoje (investimentos + contas − faturas, dos dois) e soma o saldo de cada mês${atual ? `; de ${esc(fmtMonth(atual.mes).toLowerCase())} só entra o que ainda falta (o que já entrou e saiu já está no patrimônio de hoje)` : ''}.
    ${modo === 'media' ? `"Com gasto médio": despesas = contas fixas previstas ou a média real dos últimos 3 meses (${fmtMoney(media)}), o que for maior, porque o gasto do dia a dia não está no Previsto; receitas = previstas + rendimentos médios dos investimentos (${fmtMoney(mediaRend)}/mês).` : '"Só o previsto": só contas fixas, parcelas e salários cadastrados, sem gasto do dia a dia e sem rendimentos.'}</p>`,
    `<span class="fine">${ultimo ? `${esc(fmtMonthShort(ultimo.mes))}: <b class="${cls(ultimo.acc) === 'in' ? 'pos' : 'neg'}">${fmtMoney(ultimo.acc)}</b>` : ''}</span>`);
}

export async function viewPrevisto() {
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
      : `<span class="row-value ${d.saldo >= 0 ? 'pos' : 'neg'}">${porque(fmtMoney(d.saldo), () => explicar('previstoMes', d, { atual: d.mes === mesAtual, links: {} }))}</span>`);
  const campo = tipo === 'Receita' ? 'rec' : 'desp';
  const maior = Math.max(...cheios.map((d) => d[campo]));
  const grafico = card(tipo === 'Receita' ? 'Receitas previstas' : 'Despesas fixas previstas',
    vBars(cheios.map((d) => ({ key: d.mes, label: fmtMonthShort(d.mes).slice(0, 3), valor: d[campo], d })), {
      highlight: cheios.find((d) => d[campo] === maior)?.mes,
      attrs: (p) => pqAttrs(() => explicar('previstoMes', p.d, { atual: false, links: {}, so: tipo === 'Receita' ? 'Receita' : 'Despesa' })),
    })
    + `<p class="fine">Destaque no mês de ${tipo === 'Receita' ? 'maior receita prevista' : 'maior despesa fixa'}. Toque numa coluna para ver os itens do mês.</p>`);
  mount(`
    ${atual ? fechamentoCard(real, atual) : ''}
    ${saldoAcumuladoCard(dataProj, atual, real, media, mediaRend, pat)}
    <nav class="seg seg-btn seg-sub" role="radiogroup" aria-label="Filtrar o Previsto">${TIPOS_SEG.map(([v, l]) => `<button type="button" role="radio" aria-checked="${state.prevTipo === v}" class="${state.prevTipo === v ? 'is-active' : ''}" data-action="prev-tipo" data-value="${v}">${l}</button>`).join('')}</nav>
    ${grafico}
    ${data.map((d) => `<details class="card month-card"><summary><span><strong>${esc(fmtMonth(d.mes))}${d.mes === mesAtual ? ' · até o fim do mês' : ''}</strong><span class="sub">${d.mes === mesAtual ? 'Só o que ainda falta entrar ou sair; o resto já está nos lançamentos. ' : ''}${resumoMes(d)}</span></span>${valorMes(d)}</summary>
      <ul class="list">${previstoItens(d).join('') || '<li class="row muted">Nada com esse filtro neste mês.</li>'}</ul></details>`).join('')}
    <p class="fine">Contas variáveis usam a média dos últimos meses. Quando a conta real chega, o previsto do mês é trocado pelo valor real.</p>`);
}

registrarAcoes('click', {
  'prev-tipo': (el) => { state.prevTipo = el.dataset.value; redesenhar(); },
  'prev-modo': (el) => { state.prevModo = el.dataset.value; redesenhar(); },
});
