// Carteira x CDI x inflação.
// Mês a mês: rendimento real quando há duas fotos seguidas da carteira (aba Historico Invest);
// antes disso, estimado pelas taxas contratadas da carteira de hoje (linha tracejada).
// Desde a aplicação: quanto cada investimento rendeu contra o CDI e o IPCA do mesmo período.

import { esc, fmtMoney, fmtMoneyShort, fmtCompact, fmtMonth, fmtMonthShort, diasNoMes, shiftMonth, isHidden } from './ui.js?v=1.23.1';
import { pqAttrs } from './porque.js?v=1.23.1';

const pct2 = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct0 = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
export const fmtP = (v) => (v == null || !isFinite(v) ? '—' : pct2.format(v));
const fmtP0 = (v) => (v == null || !isFinite(v) ? '—' : pct0.format(v));
// Rendimento da carteira de vocês: some no modo privado (CDI e IPCA continuam).
const fmtPC = (v) => (isHidden() ? '••%' : fmtP(v));
const fmtPC0 = (v) => (isHidden() ? '••%' : fmtP0(v));

const proxMes = (ym) => shiftMonth(ym, 1);

// Produtos que pagam juros ou amortizam no caminho: o saldo de hoje não mostra o que já caiu na conta.
const PAGA_NO_CAMINHO = /cupom|com juros|\bCRA\b|deb[êe]nture/i;

/** Rendimento de um mês para um investimento, pelas taxas contratadas. */
function taxaMes(i, idx) {
  const ind = (i.indexador || '').toLowerCase();
  const t = i.taxaNum;
  if (ind.startsWith('cdi')) return idx.cdi == null ? null : idx.cdi * ((t ?? 100) / 100);
  if (ind.startsWith('pre')) return t == null ? null : (1 + t / 100) ** (1 / 12) - 1;
  if (ind.startsWith('ipca')) return idx.ipca == null || t == null ? null : (1 + idx.ipca) * (1 + t / 100) ** (1 / 12) - 1;
  // Variável (fundo de crédito, FII de recebíveis, Investback): o CDI serve de referência.
  return idx.cdi;
}

/** Fator acumulado de um índice entre duas datas (meses parciais na proporção dos dias). */
function fatorPeriodo(porMes, campo, de, ate, mesAtual) {
  let m = de.slice(0, 7);
  const fim = ate.slice(0, 7);
  let f = 1;
  while (m <= fim) {
    const v = porMes[m]?.[campo];
    if (v == null) {
      // IPCA do mês corrente (e às vezes do anterior) ainda não saiu: fica de fora, sem travar a conta.
      if (campo === 'ipca' && m >= mesAtual.slice(0, 7)) { m = proxMes(m); continue; }
      if (campo === 'ipca' && m === fim) { m = proxMes(m); continue; }
      return null;
    }
    const dim = diasNoMes(m);
    let frac = 1;
    if (m === de.slice(0, 7)) frac = (dim - Number(de.slice(8, 10)) + 1) / dim;
    // O CDI do mês corrente já vem acumulado só até ontem: conta inteiro.
    if (m === fim && m !== mesAtual.slice(0, 7)) frac = Math.min(frac, Number(ate.slice(8, 10)) / dim);
    f *= (1 + v) ** frac;
    m = proxMes(m);
  }
  return f;
}

export function calcularRentabilidade(inv, today) {
  const itens = (inv?.itens || []).filter((i) => (i.saldo || 0) > 0);
  const indices = inv?.indices || [];
  const real = Object.fromEntries((inv?.rentabilidade || []).map((r) => [r.mes, r]));
  const porMes = Object.fromEntries(indices.map((x) => [x.mes, x]));
  const total = itens.reduce((s, i) => s + i.saldo, 0);
  const mesAtual = today.slice(0, 7);

  // Mês a mês: últimos 12 meses com CDI publicado.
  const meses = indices.filter((x) => x.cdi != null).map((x) => x.mes).slice(-12);
  const linhas = meses.map((m) => {
    const idx = porMes[m];
    let soma = 0;
    let peso = 0;
    itens.forEach((i) => { const r = taxaMes(i, idx); if (r != null) { soma += r * i.saldo; peso += i.saldo; } });
    const est = peso ? soma / peso : null;
    const r = real[m];
    return { mes: m, cdi: idx.cdi, ipca: idx.ipca, carteira: r ? r.ret : est, real: Boolean(r), est, parcial: m === mesAtual, ate: r?.ate };
  });
  const acum = (campo) => {
    let f = 1;
    return linhas.map((l) => { if (l[campo] != null) f *= 1 + l[campo]; return f - 1; });
  };

  // Desde a aplicação.
  const ate = (i) => i.dataSaldo || today;
  const produtos = itens.filter((i) => i.dataAplicacao && i.aplicado > 0).map((i) => {
    const ret = i.saldo / i.aplicado - 1;
    const fCdi = fatorPeriodo(porMes, 'cdi', i.dataAplicacao, ate(i), today);
    const fIpca = fatorPeriodo(porMes, 'ipca', i.dataAplicacao, ate(i), today);
    const cdi = fCdi == null ? null : fCdi - 1;
    return { ...i, ret, cdi, ipca: fIpca == null ? null : fIpca - 1, doCdi: cdi > 0 ? ret / cdi : null, pagaNoCaminho: PAGA_NO_CAMINHO.test(i.produto || '') };
  });
  const comparaveis = produtos.filter((p) => !p.pagaNoCaminho && p.cdi != null);
  const soma = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
  const aplicado = soma(comparaveis, (p) => p.aplicado);
  const ganho = soma(comparaveis, (p) => p.saldo - p.aplicado);
  const ganhoCdi = soma(comparaveis, (p) => p.aplicado * p.cdi);
  const ganhoIpca = soma(comparaveis.filter((p) => p.ipca != null), (p) => p.aplicado * p.ipca);
  return {
    total, linhas, acumCarteira: acum('carteira'), acumCdi: acum('cdi'), acumIpca: acum('ipca'),
    produtos, comparaveis, aplicado, ganho, ganhoCdi, ganhoIpca,
    doCdi: ganhoCdi > 0 ? ganho / ganhoCdi : null,
    temIndices: indices.length > 0,
    erro: inv?.indicesErro || null,
  };
}

/** Linhas de % por mês (ou acumulado), um eixo só. Carteira: cheia quando real, tracejada quando estimada. */
function grafico(a, modo) {
  const W = 340, H = 200, esq = 44, dir = 8, topo = 12, base = 24;
  const L = a.linhas;
  if (!L.length) return '';
  const serie = (campo) => (modo === 'acum' ? (campo === 'carteira' ? a.acumCarteira : campo === 'cdi' ? a.acumCdi : a.acumIpca) : L.map((l) => l[campo]));
  const sCart = serie('carteira'), sCdi = serie('cdi'), sIpca = serie('ipca');
  const todos = [...sCart, ...sCdi, ...sIpca].filter((v) => v != null);
  const max = Math.max(0.001, ...todos);
  const min = Math.min(0, ...todos);
  const x = (k) => esq + (L.length === 1 ? (W - esq - dir) / 2 : (k * (W - esq - dir)) / (L.length - 1));
  const y = (v) => topo + ((max - v) / (max - min || 1)) * (H - topo - base);
  const caminho = (vals, filtro = () => true) => {
    let d = '';
    let aberto = false;
    vals.forEach((v, k) => {
      if (v == null || !filtro(k)) { aberto = false; return; }
      d += `${aberto ? 'L' : 'M'}${x(k).toFixed(1)},${y(v).toFixed(1)} `;
      aberto = true;
    });
    return d;
  };
  // Trecho estimado (tracejado) vai até o primeiro ponto real, para a linha não ter buraco.
  const primeiroReal = L.findIndex((l) => l.real);
  const estFiltro = (k) => !L[k].real || k === primeiroReal;
  const realFiltro = (k) => L[k].real;
  const ticks = [min, (min + max) / 2, max].filter((v, k, xs) => xs.indexOf(v) === k);
  const pontos = (vals, cls, nome) => vals.map((v, k) => (v == null ? '' : `<circle class="${cls}" cx="${x(k).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${esc(nome)} · ${esc(fmtMonthShort(L[k].mes))}: ${nome === 'Carteira' ? fmtPC(v) : fmtP(v)}${nome === 'Carteira' && !L[k].real ? ' (estimado)' : ''}</title></circle>`)).join('');
  const rot = L.map((l, k) => (L.length > 8 && k % 2 ? '' : `<text class="rc-lab" x="${x(k).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(fmtMonthShort(l.mes).slice(0, 3))}</text>`)).join('');
  return `<svg class="rentchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rendimento da carteira, CDI e IPCA ${modo === 'acum' ? 'acumulados' : 'por mês'}">
    ${ticks.map((t) => `<line class="rc-grid" x1="${esq}" x2="${W - dir}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"></line><text class="rc-tick" x="${esq - 4}" y="${(y(t) + 3).toFixed(1)}" text-anchor="end">${fmtP(t).replace(/\s/g, '')}</text>`).join('')}
    ${min < 0 ? `<line class="rc-zero" x1="${esq}" x2="${W - dir}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"></line>` : ''}
    <path class="rc-line rc-ipca" d="${caminho(sIpca)}"></path>
    <path class="rc-line rc-cdi" d="${caminho(sCdi)}"></path>
    <path class="rc-line rc-cart rc-est" d="${caminho(sCart, estFiltro)}"></path>
    <path class="rc-line rc-cart" d="${caminho(sCart, realFiltro)}"></path>
    ${pontos(sIpca, 'rc-dot rc-ipca', 'IPCA')}${pontos(sCdi, 'rc-dot rc-cdi', 'CDI')}${pontos(sCart, 'rc-dot rc-cart', 'Carteira')}
    ${rot}</svg>`;
}

export function rentabilidadeCard(a, { card, modo = 'mes' }) {
  if (!a.temIndices) {
    return card('Carteira x CDI x inflação', a.erro
      ? `<p class="muted">Não consegui buscar o CDI e o IPCA no Banco Central agora. Tento de novo na próxima atualização dos dados.</p><p class="fine">Detalhe: ${esc(a.erro)}</p>`
      : '<p class="muted">Os índices do Banco Central ainda não chegaram. Toque em Mais › Atualizar dados para buscar agora.</p>');
  }
  const L = a.linhas;
  const ult = L.length - 1;
  const temEst = L.some((l) => !l.real);
  const seg = `<div class="seg seg-btn" role="radiogroup" aria-label="Ver">
    <button type="button" class="${modo === 'mes' ? 'is-active' : ''}" aria-checked="${modo === 'mes'}" data-action="rent-modo" data-value="mes">Por mês</button>
    <button type="button" class="${modo === 'acum' ? 'is-active' : ''}" aria-checked="${modo === 'acum'}" data-action="rent-modo" data-value="acum">Acumulado 12 meses</button></div>`;
  const legenda = `<div class="legend-inline rc-legend"><span><i class="rc-sw rc-cart"></i>Carteira</span>${temEst ? '<span><i class="rc-sw rc-cart rc-est"></i>Estimado</span>' : ''}<span><i class="rc-sw rc-cdi"></i>CDI</span><span><i class="rc-sw rc-ipca"></i>IPCA</span></div>`;
  const resumo = modo === 'acum'
    ? `<p class="lead-txt">Em ${L.length} meses: carteira <strong>${fmtPC(a.acumCarteira[ult])}</strong>, CDI ${fmtP(a.acumCdi[ult])}, inflação ${fmtP(a.acumIpca[ult])}.</p>`
    : '';
  const tabela = `<div class="scroll-x"><table class="tbl"><thead><tr><th>Mês</th><th>Carteira</th><th>CDI</th><th>IPCA</th></tr></thead><tbody>
    ${[...L].reverse().map((l) => `<tr class="${l.real ? 'is-current' : ''}"><td>${esc(fmtMonthShort(l.mes))}${l.parcial ? '*' : ''}</td>
      <td>${l.real ? '' : '≈ '}${fmtPC(l.carteira)}</td><td>${fmtP(l.cdi)}</td><td>${fmtP(l.ipca)}</td></tr>`).join('')}
    </tbody></table></div>`;
  const reais = L.filter((l) => l.real);
  const nota = [
    reais.length ? `Real (negrito): ${reais.map((l) => `${fmtMonthShort(l.mes)} até ${l.ate ? l.ate.slice(8, 10) + '/' + l.ate.slice(5, 7) : ''}`).join(', ')}, com os investimentos que aparecem nas duas fotos da carteira.` : '',
    temEst ? '≈ Estimado pelas taxas contratadas da carteira de hoje (pós no CDI, pré pela taxa, IPCA+ pela taxa mais a inflação; fundos e FII pelo CDI). Não inclui a marcação a mercado.' : '',
    L.some((l) => l.parcial) ? '* Mês em andamento.' : '',
    'Índices: Banco Central (CDI acumulado no mês e IPCA). O IPCA sai por volta do dia 10 do mês seguinte.',
  ].filter(Boolean).join(' ');

  const desde = a.comparaveis.length ? `
    <div class="kpis kpis-2 rc-kpis">
      <div class="kpi"><span>Rendeu desde a aplicação</span><strong class="${a.ganho >= 0 ? 'pos' : 'neg'}">${fmtMoneyShort(a.ganho)}</strong></div>
      <div class="kpi"><span>Comparado ao CDI</span><strong>${a.doCdi == null ? '—' : `${fmtPC0(a.doCdi)} do CDI`}</strong></div>
    </div>
    <p class="lead-txt">No CDI, o mesmo dinheiro teria rendido ${fmtMoneyShort(a.ganhoCdi)}. A inflação do período comeu ${fmtMoneyShort(a.ganhoIpca)}, então o ganho real foi de <strong class="${a.ganho - a.ganhoIpca >= 0 ? 'pos' : 'neg'}">${fmtMoneyShort(a.ganho - a.ganhoIpca)}</strong>.</p>` : '';
  const linhaProd = (p) => `<li class="row"><div><strong>${esc(p.produto)}</strong><span class="sub">desde ${esc(p.dataAplicacao.split('-').reverse().join('/'))} · CDI ${fmtP(p.cdi)} · IPCA ${fmtP(p.ipca)}</span></div>
    <span class="row-value"><span class="${p.ret >= 0 ? 'pos' : 'neg'}">${fmtPC(p.ret)}</span><em class="rc-doc">${p.doCdi == null ? '' : `${fmtPC0(p.doCdi)} do CDI`}</em></span></li>`;
  const ordenados = [...a.comparaveis].sort((x, y) => (y.doCdi ?? -9) - (x.doCdi ?? -9));
  const fora = a.produtos.filter((p) => p.pagaNoCaminho);
  const listaProd = ordenados.length ? `<details class="more"><summary><span><strong>Cada investimento desde a aplicação</strong><span class="sub">${ordenados.length} com data de aplicação</span></span></summary>
    <ul class="list">${ordenados.map(linhaProd).join('')}</ul>
    ${fora.length ? `<p class="fine">Fora da conta (pagam juros ou amortizam, então o saldo de hoje não mostra tudo o que já rendeu): ${fora.map((p) => esc(p.produto)).join(', ')}.</p>` : ''}</details>` : '';

  return card('Carteira x CDI x inflação', `${desde}${seg}${grafico(a, modo)}${legenda}${resumo}${tabela}${listaProd}<p class="fine">${nota}</p>`);
}


// ---------- Rendimentos por mês, em R$ ----------
// Dois jeitos de render: o que paga no caminho (cupom de COE e CRA, juros de debênture, FII,
// rendimento da conta) cai na conta corrente; o resto (CDB, LCI, Tesouro sem juros, fundos)
// fica rendendo dentro da aplicação e entra na planilha no dia 1 do mês seguinte.

const PAGA_EM_CONTA = /cupom|com juros|^(CRA|CRI|Deb[êe]nture|FII)\b|LCP Renda|Soberano Renda/i;

/**
 * Quanto as aplicações que rendem no patrimônio devem render no mês atual, pelas taxas
 * contratadas e pelo último CDI e IPCA mensais publicados. Fica de fora o que paga no caminho
 * (isso aparece quando cai na conta) e cripto.
 */
export function estimativaRendimentoMes(inv, today) {
  const indices = [...(inv?.indices || [])].reverse();
  const idx = indices.find((x) => x.cdi != null && x.ipca != null) || indices.find((x) => x.cdi != null);
  if (!idx) return null;
  const itens = [];
  (inv.itens || []).forEach((i) => {
    if (!((i.saldo || 0) > 0) || i.classe === 'Cripto' || PAGA_EM_CONTA.test(i.produto || '')) return;
    const r = taxaMes(i, idx);
    if (r != null) itens.push({ rot: i.produto, sub: i.plataforma || i.instituicao || '', v: i.saldo * r });
  });
  const mes = itens.reduce((t, i) => t + i.v, 0);
  const dia = Number(today.slice(8, 10));
  return { mes, ateHoje: (mes * dia) / diasNoMes(today.slice(0, 7)), itens: itens.sort((a, b) => b.v - a.v), base: idx.mes };
}

function explicaMes(l, est, explicar) {
  const passos = l.contas.map((c) => ({ rot: c.nome, sub: c.naConta ? 'caiu na conta' : 'rendeu na aplicação', v: c.v }));
  let oque = `Rendimentos lançados em ${fmtMonth(l.mes)}: ${fmtMoney(l.conta)} caíram na conta (cupons, FII, juros, rendimento da conta) e ${fmtMoney(l.aplic)} renderam dentro das aplicações.`;
  let total = l.total;
  if (l.atual && est) {
    passos.push({ rot: 'Aplicações (estimado, mês todo)', sub: `pelas taxas contratadas; entra no dia 1`, v: est.mes });
    total += est.mes;
    oque = `Em ${fmtMonth(l.mes)}, até agora, ${fmtMoney(l.conta)} caíram na conta. O que rende dentro das aplicações só entra no dia 1 do mês que vem: pelas taxas contratadas e pelo CDI e IPCA de ${fmtMonthShort(est.base)}, devem ser uns ${fmtMoney(est.mes)} no mês (${fmtMoney(est.ateHoje)} até hoje). Maiores: ${est.itens.slice(0, 3).map((i) => `${i.rot} ${fmtMoney(i.v)}`).join(', ')}.`;
  }
  if (l.parcial) oque += ' Mês parcial: parte do que rendeu nas aplicações entrou como ajuste de saldo na ligação de um banco ao Open Finance.';
  return explicar('lista', `Rendimentos · ${fmtMonth(l.mes)}`, oque, passos, total, 'Aba Lancamentos (categoria Rendimentos) e, no mês atual, aba Investimentos (taxas) com o CDI e o IPCA do Banco Central.');
}

/** Barras empilhadas: nas aplicações (embaixo), na conta (em cima) e o estimado do mês atual (hachurado). */
function barrasRendimento(L, est, media, explicar) {
  const W = 340, H = 190, esq = 40, dir = 6, topo = 10, base = 22;
  const alt = (l) => Math.max(0, l.aplic) + Math.max(0, l.conta) + (l.atual && est ? est.mes : 0);
  const max = Math.max(1, ...L.map(alt), media || 0) * 1.08;
  const y = (v) => topo + (1 - v / max) * (H - topo - base);
  const passo = (W - esq - dir) / L.length;
  const larg = Math.min(18, passo * 0.62);
  const ticks = [0, max / 2, max * (1 / 1.08)].map((v) => Math.round(v / 100) * 100);
  const grade = ticks.map((t) => `<line class="rc-grid" x1="${esq}" x2="${W - dir}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"></line>${isHidden() ? '' : `<text class="rc-tick" x="${esq - 4}" y="${(y(t) + 3).toFixed(1)}" text-anchor="end">${esc(fmtCompact(t))}</text>`}`).join('');
  const barras = L.map((l, k) => {
    const x = esq + k * passo + (passo - larg) / 2;
    const seg = [];
    let acc = 0;
    const bloco = (v, cls) => {
      if (!(v > 0)) return;
      const y1 = y(acc + v), y0 = y(acc);
      // 2px de folga entre os pedaços da mesma barra.
      const h = Math.max(1, y0 - y1 - (acc > 0 ? 2 : 0));
      seg.push(`<rect class="${cls}" x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${larg.toFixed(1)}" height="${h.toFixed(1)}" rx="3"></rect>`);
      acc += v;
    };
    bloco(l.aplic, 'rd-aplic');
    bloco(l.conta, 'rd-conta');
    if (l.atual && est) bloco(est.mes, 'rd-est');
    const rot = L.length > 8 && (L.length - 1 - k) % 2 ? '' : `<text class="rc-lab" x="${(x + larg / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(fmtMonthShort(l.mes).slice(0, 3))}${l.parcial ? '*' : ''}</text>`;
    const valor = l.total + (l.atual && est ? est.mes : 0);
    // Área de toque da coluna inteira, maior que a barra.
    return `<g class="rd-col${l.atual ? ' is-atual' : ''}" ${pqAttrs(() => explicaMes(l, est, explicar))} aria-label="${esc(fmtMonth(l.mes))}: ${esc(fmtMoney(valor))}">
      <rect class="rd-hit" x="${(esq + k * passo).toFixed(1)}" y="${topo}" width="${passo.toFixed(1)}" height="${H - topo - base}"></rect>${seg.join('')}${rot}</g>`;
  }).join('');
  const linhaMedia = media > 0 ? `<line class="rd-media" x1="${esq}" x2="${W - dir}" y1="${y(media).toFixed(1)}" y2="${y(media).toFixed(1)}"></line>` : '';
  return `<svg class="rentchart rdchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rendimentos por mês em reais, nas aplicações e na conta">
    <defs><pattern id="rd-hachura" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="rd-hach-fundo" width="6" height="6"></rect><line class="rd-hach" x1="0" y1="0" x2="0" y2="6"></line></pattern></defs>
    ${grade}${barras}${linhaMedia}</svg>`;
}

/**
 * Card "Rendimentos por mês": quanto o dinheiro rendeu em R$, sem contar aportes e resgates,
 * separado entre o que caiu na conta e o que rendeu dentro das aplicações.
 */
export function rendimentosCard(L, est, { card, explicar }) {
  if (!L.some((l) => l.total) && !est) return '';
  const completos = L.filter((l) => !l.atual && !l.parcial && l.total > 0);
  const media = completos.length ? completos.reduce((t, l) => t + l.total, 0) / completos.length : 0;
  const atual = L[L.length - 1];
  const lead = media
    ? `<p class="lead-txt">Média de <strong>${fmtMoney(media)}</strong> por mês nos últimos ${completos.length} meses, uns ${fmtMoney(media / 30)} por dia.</p>`
    : '';
  const agora = atual && atual.atual
    ? `<p class="fine rd-agora">Em ${esc(fmtMonth(atual.mes))}: ${fmtMoney(atual.conta)} já caíram na conta${est ? `; nas aplicações, devem render uns ${fmtMoney(est.mes)} no mês (entram na planilha no dia 1)` : ''}.</p>`
    : '';
  const legenda = `<div class="legend-inline rc-legend rd-legend"><span><i class="rd-sw rd-aplic"></i>Rendeu na aplicação</span><span><i class="rd-sw rd-conta"></i>Caiu na conta</span>${est ? '<span><i class="rd-sw rd-est"></i>Estimado</span>' : ''}${media ? '<span><i class="rd-sw rd-media"></i>Média</span>' : ''}</div>`;
  const parcial = L.some((l) => l.parcial) ? '* Mês parcial: parte do rendimento das aplicações entrou como ajuste de saldo na ligação de um banco ao Open Finance. ' : '';
  return card('Rendimentos por mês', `${lead}${barrasRendimento(L, est, media, explicar)}${legenda}${agora}
    <p class="fine">Caiu na conta: cupons de COE, CRA e debêntures, FII, juros do fundo e o rendimento das contas. Rendeu na aplicação: CDB, LCI, Tesouro, fundos e cofrinhos, que só aumentam o saldo. Não conta aportes nem resgates. ${parcial}Toque numa barra para ver de onde veio.</p>`);
}
