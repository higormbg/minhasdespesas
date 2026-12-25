// Relatórios › Ano: o período inteiro (ano, semestre ou 12 meses), um mês compensando o outro.

import { txDoMes } from './api.js?v=1.31.0';
import {
  esc, diasNoMes, shiftMonth, fmtMoney, fmtPct, fmtPctRef, isHidden, fmtMonthShort, fmtDate, fmtInt, fmtCompact, fmtMoneyShort,
} from './ui.js?v=1.31.0';
import { porque } from './porque.js?v=1.31.0';
import { state, card, lancHref, pqLinks, explicar } from './nucleo.js?v=1.31.0';

// Listas de categorias (Relatórios e relatório do período).
/** Linha de fechamento das categorias: reembolsos recebidos abatem o gasto. */
export function abatLinha(abat, liquido) {
  return `<div class="abat"><span>Reembolsos recebidos</span><span class="pos">−${fmtMoney(abat)}</span></div>
    <div class="abat abat-total"><span>Gasto líquido</span><strong>${fmtMoney(liquido)}</strong></div>`;
}

/** Despesas | Receitas (links) e o seletor de ordem das listas de categorias. */
export function tipoCatSeg(tipo, href) {
  return `<nav class="seg seg-sub" aria-label="Despesas ou receitas">${[['Despesa', 'Despesas'], ['Receita', 'Receitas']].map(([v, l]) => `<a href="${href(v)}" class="${tipo === v ? 'is-active' : ''}" ${tipo === v ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
}

export function ordemCatSel(comVariacao) {
  const ops = [['valor', 'Maior valor'], ['nome', 'Nome (A–Z)'], ...(comVariacao ? [['variacao', 'Maior alta']] : [])];
  const cur = ops.some(([v]) => v === state.catOrdem) ? state.catOrdem : 'valor';
  return `<select class="sel sel-mini" data-action="cat-ordem" aria-label="Ordenar categorias">${ops.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
}

/** Ordena mantendo a cor de cada categoria (a cor segue a categoria, não a posição). */
export function ordenarCats(lista, valor, variacao) {
  const cor = new Map([...lista].sort((a, b) => valor(b) - valor(a)).map((c, i) => [c, i < 8 ? i : 9]));
  const ord = state.catOrdem;
  const out = [...lista];
  if (ord === 'nome') out.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  else if (ord === 'variacao' && variacao) out.sort((a, b) => (variacao(b) ?? -Infinity) - (variacao(a) ?? -Infinity) || valor(b) - valor(a));
  else out.sort((a, b) => valor(b) - valor(a));
  return out.map((c) => ({ ...c, cor: cor.get(c) }));
}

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

/**
 * Inflação (IPCA) entre dois períodos: preço médio dos meses de um contra o do outro. O IPCA dos
 * últimos meses pode não ter saído; até 2 sem dado, conta como preço parado. Faltando mais, null.
 */
export function inflacaoEntre(indices, mesesAntes, mesesAgora) {
  const ipca = Object.fromEntries((indices || []).map((x) => [x.mes, x.ipca]));
  const fim = mesesAgora[mesesAgora.length - 1];
  if (!mesesAntes.length || !fim) return null;
  const nivel = {};
  let preco = 1, faltando = 0;
  for (let m = mesesAntes[0]; m <= fim; m = shiftMonth(m, 1)) {
    if (ipca[m] == null) faltando += 1;
    else { if (faltando) return null; preco *= 1 + ipca[m]; } // buraco no meio da série
    nivel[m] = preco;
  }
  if (faltando > 2) return null;
  const media = (ms) => ms.reduce((s, m) => s + nivel[m], 0) / ms.length;
  return media(mesesAgora) / media(mesesAntes) - 1;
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
    anterior = { n: antMeses.length, meses: antMeses, saidas: soma(ts, (t) => t.saidas), resultado: soma(ts, (t) => t.entradas - t.saidas), cats: c, recs: r,
      nome: tam === 6 ? 'o semestre anterior' : tam === 12 ? 'os 12 meses anteriores' : 'o período anterior' };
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

export function periodoHtml(d, sel, tipoCat = 'Despesa') {
  const opcoes = periodos(d.months, state.today);
  const p = opcoes.find((o) => o.id === sel) || opcoes[0];
  const a = periodoDados(d, p, state.uso, state.today);
  const chips = `<div class="chips chips-periodo" role="group" aria-label="Período">${opcoes.map((o) => `<a class="chip ${o.id === p.id ? 'is-active' : ''}" href="#/relatorios/ano/${o.id}${tipoCat === 'Receita' ? '/receitas' : ''}" ${o.id === p.id ? 'aria-current="page"' : ''}>${esc(o.label)}</a>`).join('')}</div>`;
  if (!a.reais.length) return chips + card('Período', '<p class="muted">Ainda não há lançamentos neste período.</p>');

  const { tot, n } = a;
  const ate = a.parcial ? ` até ${fmtDate(state.today).slice(0, 5)}` : '';
  const pp = (tipo, html) => porque(html, () => explicar('periodo', tipo, a, { links: pqLinks() }));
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
    const inf = inflacaoEntre(d.investments?.indices, ant.meses, a.reais.map((l) => l.mes));
    const real = inf == null || !gAnt ? null : (1 + v) / (1 + inf) - 1;
    const semInf = real == null ? '' : ` A inflação nesse meio-tempo foi de ${fmtPctRef(inf)}: descontando, vocês gastaram ${Math.abs(real) < 0.01 ? 'praticamente o mesmo' : `${fmtPct(Math.abs(real))} a ${real > 0 ? 'mais' : 'menos'}`}.`;
    return `<p class="fine">Comparando com ${esc(ant.nome)}: gastos de ${fmtMoneyShort(gMes)} por mês (${v > 0 ? '+' : ''}${fmtPct(v)}) e sobra de ${fmtMoneyShort(sMes)} por mês (antes ${fmtMoneyShort(sAnt)}).${semInf}</p>`;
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
    ${ant ? `<p class="fine">A variação compara a média por mês com ${esc(ant.nome)}.</p>` : ''}`,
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
