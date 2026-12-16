// Tela Investir: carteira, alertas, vencimentos, rendimentos por mês, rentabilidade e liquidez.

import { api } from './api.js?v=1.27.0';
import {
  esc, fmtMoney, fmtPct, fmtMonthShort, fmtDate, daysBetween, badge, bankAvatar,
} from './ui.js?v=1.27.0';
import { vBars, stacked } from './graficos.js?v=1.27.0';
import { prazoResgate } from './analise.js?v=1.27.0';
import { calcularRentabilidade, rentabilidadeCard, rendimentosCard, estimativaRendimentoMes } from './rentabilidade.js?v=1.27.0';
import { porque } from './porque.js?v=1.27.0';
import { objetivosCard } from './blocos.js?v=1.27.0';
import { state, renderTopbar, mount, card, registrarAcoes, redesenhar, explicar } from './nucleo.js?v=1.27.0';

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
      <div class="kpi"><span>Pode tirar hoje</span><strong class="pos">${porque(fmtMoney(tHoje), () => explicar('liquidez', 'Pode tirar hoje', 'Aplicações com resgate no mesmo dia, pelo valor líquido estimado (já sem IR e IOF).', Object.entries(porBanco).map(([n, xs]) => ({ rot: n, sub: `${xs.length} ${xs.length === 1 ? 'aplicação' : 'aplicações'}`, v: soma(xs) })), tHoje))}</strong></div>
      <div class="kpi"><span>Em até ${Math.max(0, ...dias.map(prazoResgate)) || 30} dias</span><strong>${porque(fmtMoney(tDias), () => explicar('liquidez', 'Em poucos dias', 'Aplicações que caem na conta alguns dias depois do pedido de resgate, pelo valor líquido estimado.', dias.map((i) => ({ rot: i.produto, sub: `${banco(i)} · ${prazoResgate(i)} ${prazoResgate(i) === 1 ? 'dia útil' : 'dias'}`, v: valor(i) })), tDias))}</strong></div>
    </div>
    ${card('Quando o dinheiro fica livre', `${stacked([{ label: 'Hoje', valor: tHoje }, { label: 'Em dias', valor: tDias }, { label: 'No vencimento', valor: tPresos }])}`, `<span class="fine">${fmtPct(tHoje / total)} livre hoje</span>`)}
    ${card(`Pode tirar hoje · ${fmtMoney(tHoje)}`, blocoHoje || '<p class="muted">Nenhuma aplicação com resgate diário.</p>')}
    ${dias.length ? card(`Em poucos dias · ${fmtMoney(tDias)}`, `<ul class="list">${blocoDias}</ul>`) : ''}
    ${card(`Só no vencimento · ${fmtMoney(tPresos)}`, blocoPresos || '<p class="muted">Nada preso até o vencimento.</p>')}
    <p class="fine">"Hoje" e "em dias" mostram o valor líquido estimado (já sem IR e IOF). "No vencimento" mostra o saldo bruto. Alguns desses (CDBs do Nubank, debêntures, CRI) podem ser vendidos antes no mercado, mas pelo preço do dia, que pode ser menor.</p>`;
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

export async function viewInvestimentos(param) {
  renderTopbar({ title: 'Investimentos' });
  if (param === 'liquidez') {
    const { itens } = await api.investments();
    return mount(investSeg('liquidez') + liquidezHtml(itens));
  }
  const [inv, objetivos, rendMes] = await Promise.all([api.investments(), api.objetivos(state.today), api.rendimentos(state.today)]);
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
      <div class="kpi"><span>Patrimônio investido</span><strong>${porque(fmtMoney(total), () => explicar('carteira', 'total', itens, { links: { liquidez: '#/investimentos/liquidez' } }))}</strong></div>
      <div class="kpi"><span>Rendimento acumulado</span><strong class="${rendimento >= 0 ? 'pos' : 'neg'}">${porque(fmtMoney(rendimento), () => explicar('carteira', 'rendimento', itens, {}))}</strong></div>
    </div>
    ${alertas.length ? card(`Atenção · ${alertas.length}`, `<ul class="list">${alertas.map((a) => `<li class="row alert-row"><div><strong>${esc(a.i.produto)}</strong><span class="sub">${esc(a.i.instituicao)} · ${fmtMoney(a.i.saldo)}</span><span class="alert-txt ${a.cls}">${esc(a.txt)}</span></div></li>`).join('')}</ul>`) : ''}
    ${card('Agenda de vencimentos · 90 dias', agenda.length
      ? `<ul class="list">${agenda.map((i) => { const d = daysBetween(state.today, i.vencimento); return `<li class="row"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(i.instituicao)} · ${fmtDate(i.vencimento)} · ${fmtMoney(i.saldo)}</span></div>${badge(d < 0 ? 'Vencido' : d === 0 ? 'Hoje' : `${d} dias`, d <= 30 ? 'bad' : 'warn')}</li>`; }).join('')}</ul>`
      : '<p class="muted">Nada vence nos próximos 90 dias.</p>')}
    ${objetivosCard(objetivos)}
    ${evolucaoCard(patrimonio, itens.length)}
    ${rendimentosCard(rendMes, estimativaRendimentoMes(inv, state.today), { card, explicar })}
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
    <div class="invest-top">${i.plataforma ? bankAvatar(i.plataforma, i.plataforma) : ''}<div><strong>${esc(i.produto)}</strong><span class="sub">${i.plataforma ? `<b class="plat">${esc(i.plataforma)}</b> · ` : ''}${i.instituicao && i.instituicao !== i.plataforma ? `emissor ${esc(i.instituicao)} · ` : ''}${esc(i.titular)} · ${esc(i.taxa)}</span></div><span class="row-value">${porque(fmtMoney(i.saldo), () => explicar('aplicacao', i))}</span></div>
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

registrarAcoes('click', {
  'rent-modo': (el) => { state.rentModo = el.dataset.value; redesenhar(); },
  'inv-plat': (el) => { state.invPlat = state.invPlat === el.dataset.value || !el.dataset.value ? null : el.dataset.value; redesenhar(); },
});
