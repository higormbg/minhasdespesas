// Tela Relatórios: categorias, metas, balanço, por dia e o detalhe de uma categoria.

import { api } from './api.js?v=1.28.1';
import {
  esc, fmtMoney, fmtPct, maskDesc, fmtMonth, fmtMonthShort, fmtDate, icon, fmtNum, isHidden,
} from './ui.js?v=1.28.1';
import { vBars, dayBars, stacked, donut, gBars } from './graficos.js?v=1.28.1';
import { porque } from './porque.js?v=1.28.1';
import { state, renderTopbar, mount, card, lancHref, pqMes, fmtDay, explicar, pqLinks } from './nucleo.js?v=1.28.1';
import { metasCard, txItem } from './blocos.js?v=1.28.1';
import { periodoHtml, abatLinha, tipoCatSeg, ordemCatSel, ordenarCats } from './relatorio-ano.js?v=1.28.1';

const SEGS = [
  { id: 'categorias', label: 'Categorias' },
  { id: 'metas', label: 'Metas' },
  { id: 'balanco', label: 'Balanço' },
  { id: 'ano', label: 'Ano' },
  { id: 'diario', label: 'Por dia' },
];

const segBar = (cur) => `<nav class="seg" aria-label="Relatórios">${SEGS.map((x) => `<a href="#/relatorios/${x.id}" class="${x.id === cur ? 'is-active' : ''}" ${x.id === cur ? 'aria-current="page"' : ''}>${x.label}</a>`).join('')}</nav>`;

export async function viewRelatorios(param) {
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
    const [metas, aporte, forecast] = await Promise.all([api.metas(state.month), api.aporte(state.month), api.forecast()]);
    const html = metasCard(metas, state.month);
    const prev = pendentesDoMes(forecast, state.month);
    return mount(segBar(cur) + aporteCard(aporte, state.month, prev && prev.itens.length ? prev : null)
      + (html || card('Metas', '<p class="muted">Nenhuma meta cadastrada. Crie na aba Metas da planilha (ou me peça).</p>')));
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

/** Variação contra a média, legível: média quase zero vira "novo"; de 3× para cima, "4,2× a média". */
export function vsMedia(c) {
  if (c.media < 10) return c.total > c.media ? 'novo no mês' : `${fmtPct(c.variacao)} vs média`;
  if (c.variacao >= 2) return `${(c.total / c.media).toFixed(1).replace('.', ',')}× a média`;
  return `${c.variacao > 0 ? '+' : ''}${fmtPct(c.variacao)} vs média`;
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
  // "Maior alta" em reais: categoria quase zerada antes (IPVA, anual) não salta para o topo com +6.000.000%.
  const lista = ordenarCats(cats.map((c) => ({ ...c, nome: c.categoria })), (c) => c.total, (c) => (c.variacao == null ? null : c.total - c.media));
  const href = (c) => (rec ? lancHref({ tipo: 'Receita', cat: c.categoria }) : `#/gastos/${encodeURIComponent(c.categoria)}`);
  // "Outras" junta as categorias menores: abre os lançamentos só delas.
  const outrasHref = resto.length ? lancHref({ tipo, cats: resto.map((c) => c.categoria).join(';'), grupo: `Outras ${rec ? 'receitas' : 'categorias'} (${resto.length})` }) : null;
  const linha = (c) => {
    const alta = rec ? c.variacao < -0.1 : c.variacao > 0.1;
    const baixa = rec ? c.variacao > 0.1 : c.variacao < -0.1;
    const delta = c.variacao == null ? '' : ` · <span class="delta ${alta ? 'up' : baixa ? 'down' : ''}">${vsMedia(c)}</span>`;
    return `<li><a class="cat-row" href="${href(c)}"><span class="dot c${c.cor}"></span>
      <span class="cat-name">${esc(c.categoria)}</span>
      <span class="cat-val"><span>${porque(fmtMoney(c.total), async () => explicar('categoria', c, { d: await api.dataset(), month: state.month, uso: state.uso, tipo, total, links: { cat: href(c) } }))}</span><em>${fmtPct(c.total / total)}${delta}</em></span>${icon('right')}</a></li>`;
  };
  return `${seg}${card(`${nomeTipo} · ${fmtMonth(state.month)}`,
    donut(partes.map((p) => ({ valor: p.total, cor: p.cor, nome: p.outras ? `Outras (${resto.length})` : p.categoria, href: p.outras ? outrasHref : href(p) })), { total, label: nomeTipo })
    + `<div class="list-tools">${ordemCatSel(true)}</div><ul class="cat-list">${lista.map(linha).join('')}</ul>`
    + (abat >= 0.5 ? abatLinha(abat, total - abat) : ''),
    `<a class="link" href="${lancHref({ tipo })}">Lançamentos</a>`)}
    <p class="fine">Percentual sobre o total de ${nomeTipo.toLowerCase()} do mês. A variação compara com a média dos 3 meses anteriores.${rec && cats.some((c) => c.categoria === 'Venda de imóvel') ? ' Inclui a venda de imóvel, que fica fora das entradas no resto do app.' : ''}${state.uso !== 'Todos' ? ` Filtro: uso ${esc(state.uso)}.` : ''}</p>`;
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
      <a class="kpi kpi-link" href="${lancHref({ tipo: 'Receita' })}"><span>Entradas · ${esc(fmtMonthShort(state.month))}</span><strong class="pos">${porque(fmtMoney(cur?.entradas), async () => explicar('mes', 'receitas', await pqMes()))}</strong>${cur?.prevEntradas !== undefined && cur.prevEntradas !== cur.entradas ? hint(cur.prevEntradas, 'pos') : ''}</a>
      <a class="kpi kpi-link" href="${lancHref({ tipo: 'Despesa' })}"><span>Saídas · ${esc(fmtMonthShort(state.month))}</span><strong class="neg">${porque(fmtMoney(cur?.saidas), async () => explicar('mes', 'despesas', await pqMes()))}</strong>${cur?.prevSaidas !== undefined && Math.abs(cur.prevSaidas - cur.saidas) > 0.004 ? hint(cur.prevSaidas, 'neg') : ''}</a>
    </div>
    ${card('Entradas x Saídas', `${gBars(linhas, { highlight: state.month, href: (p) => lancHref({ mes: p.key }) })}
      <div class="legend-inline"><span><i class="li-in"></i>Entradas</span><span><i class="li-out"></i>Saídas</span>${algumPrev ? '<span><i class="li-prev"></i>Previsto</span>' : ''}</div>`,
      `<span class="fine">${linhas.length} ${linhas.length === 1 ? 'mês' : 'meses'}</span>`)}
    ${card('Mês a mês', tabela, '<span class="fine">em R$</span>')}
    <p class="fine">Entradas sem venda de imóvel; reembolsos abatem as saídas; transferências entre contas e pagamento de fatura não entram.${algumPrev ? ' "prev." e a parte clara das barras somam o que ainda está no Previsto (salários, contas fixas, parcelas), sem o gasto do dia a dia.' : ''} A média usa só os meses fechados e deixa de fora os gastos extraordinários e anuais. Toque num mês para ver os lançamentos.</p>`;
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

export async function viewCategoria(cat) {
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

// ---------- Aporte do mês ----------

/**
 * Aporte do mês (Relatórios › Metas): sobra da renda do trabalho contra a meta de aporte. No mês
 * atual ou futuro, soma o que ainda está previsto (prevMes: itens do Previsto que faltam).
 */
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
      <div class="meta-top"><strong>Sobra para investir</strong><span class="meta-val">${porque(`${fmtMoney(base)} <em>de ${fmtMoney(a.meta)}</em>`, () => explicar('aporte', a, { month, pend: atualOuFuturo && prevMes ? prevMes.itens : null, links: pqLinks() }))}</span></div>
      <div class="meta-bar" role="img" aria-label="${isHidden() ? 'Meta de aporte, valor oculto' : `${Math.round(pct)}% da meta de aporte`}"><i data-w="${pct.toFixed(1)}"></i></div>
      <span class="meta-sub"><span class="meta-st">${esc(rot)}</span></span></div></li></ul>
    <p class="fine">${linhas.join('<br>')}</p>
    <p class="fine">Sobra = salários e outras receitas (sem rendimentos dos investimentos) menos as despesas do mês. Meta em Parametros › Meta de aporte mensal.</p>`);
}

/** Itens do Previsto que ainda faltam no mês (sem faturas, só o que não saiu no extrato). */
function pendentesDoMes(forecast, month) {
  if (state.uso !== 'Todos' || month < state.today.slice(0, 7)) return null;
  const f = forecast.find((x) => x.mes === month);
  return f ? { ...f, itens: f.itens.filter((i) => !i.fatura && (!i.status || i.status === 'Previsto')) } : null;
}
