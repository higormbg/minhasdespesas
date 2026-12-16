// Tela Início, do executivo para o detalhe: painel de hoje (saldo nas contas, gasto até hoje, sobra
// prevista do mês, patrimônio), o termômetro do casal (a frase do dia com carinha), o que pede atenção (a pagar, revisar, lembretes) e depois o mês
// (receitas e despesas, metas, objetivos), os saldos de cada conta e o dinheiro livre para investir.

import { api } from './api.js?v=1.27.0';
import {
  esc, fmtMoney, fmtMoneyShort, fmtPct, isHidden, maskDesc, fmtMonth, fmtMonthShort, fmtDate, icon, toast, shiftMonth, diasNoMes, centavos, spark,
} from './ui.js?v=1.27.0';
import { porque } from './porque.js?v=1.27.0';
import {
  prefGet, prefSet, state, renderTopbar, mount, card, lancHref, pqLinks, pqMes, WEEKDAYS, registrarAcoes, explicar,
} from './nucleo.js?v=1.27.0';
import {
  patrimonioTotal, lembretesById, lembreteLinha, GRUPOS_SALDO, grupoSaldos, linhaOpenFinance, metasCard, objetivosCard, termometroCard, setOF, txItem,
} from './blocos.js?v=1.27.0';

const billsByKey = new Map();

function quandoTxt(b) {
  if (b.dias < 0) return { txt: `atrasada ${-b.dias} ${b.dias === -1 ? 'dia' : 'dias'}`, cls: 'bad' };
  if (b.dias === 0) return { txt: 'vence hoje', cls: 'bad' };
  if (b.dias === 1) return { txt: 'vence amanhã', cls: 'warn' };
  return { txt: `em ${b.dias} dias`, cls: b.dias <= 3 ? 'warn' : '' };
}

/** Lembrete no Início: o que vence nos próximos 7 dias e o que atrasou, com "Já paguei". */
function aPagarCard(list) {
  billsByKey.clear();
  list.forEach((b) => { billsByKey.set(b.key, b); if (b.lembrete) lembretesById.set(b.lembrete.id, b.lembrete); });
  const abertas = list.filter((b) => !b.pago);
  const pagas = list.filter((b) => b.pago);
  if (!abertas.length && !pagas.length) return '';
  const linha = (b) => {
    const q = quandoTxt(b);
    const dia = b.data.slice(8, 10);
    const valor = b.valor != null ? porque(fmtMoney(b.valor), () => explicar('conta_a_pagar', b)) : '<span class="muted">ver fatura</span>';
    return `<li class="bill ${b.pago ? 'is-paid' : ''}">
      <span class="prev-dia ${q.cls && !b.pago ? `is-${q.cls}` : ''}"><strong>${dia}</strong><em>${WEEKDAYS[new Date(`${b.data}T12:00:00Z`).getUTCDay()]}</em></span>
      <div><strong>${esc(b.fatura ? b.descricao : maskDesc(b.descricao, b.categoria || 'Conta prevista'))}</strong><span class="sub">${esc(b.conta || '')}${b.pago ? ` · pago${b.pagoPor ? ` (${esc(b.pagoPor === 'extrato' || b.pagoPor === 'banco' ? b.pagoPor : b.pagoPor.split('@')[0])})` : ''}` : ` · <span class="bill-when ${q.cls}">${q.txt}</span>`}</span>${!b.pago && b.lembrete && b.lembrete.como && !isHidden() ? `<span class="fine lemb-como is-clamp">${esc(b.lembrete.como)}</span>` : ''}</div>
      <div class="bill-right"><span class="row-value">${valor}</span>
        ${b.realizado ? '' : b.pago
    ? `<button class="link-btn" data-action="despagar" data-key="${esc(b.key)}">Desfazer</button>`
    : `<button class="btn-pay" data-action="pagar" data-key="${esc(b.key)}">${icon('check', 'ico ico-sm')}Paguei</button>`}</div></li>`;
  };
  const atrasadas = abertas.filter((b) => b.dias < 0).length;
  const titulo = abertas.length ? `A pagar · ${abertas.length}${atrasadas ? ` · ${atrasadas} atrasada${atrasadas > 1 ? 's' : ''}` : ''}` : 'A pagar · tudo em dia';
  return `<section class="card bills ${atrasadas ? 'has-late' : ''}"><header class="card-head"><h2>${esc(titulo)}</h2><span class="fine">próximos 7 dias</span></header>
    ${abertas.length ? `<ul class="list">${abertas.map(linha).join('')}</ul>` : '<p class="muted">Nada vencendo nos próximos 7 dias.</p>'}
    ${pagas.length ? `<details class="more"><summary><span>Pagas · ${pagas.length}</span></summary><ul class="list">${pagas.map(linha).join('')}</ul></details>` : ''}
  </section>`;
}

/** Início: o que vence neste mês, o que já venceu e o que está dentro do aviso, com "Já fiz". */
function lembretesCard(list) {
  list.forEach((l) => lembretesById.set(l.id, l));
  const abertos = list.filter((l) => l.pendente);
  const feitos = list.filter((l) => l.feitoRecente && !l.pendente);
  if (!abertos.length && !feitos.length) return '';
  const atrasados = abertos.filter((l) => l.dias < 0).length;
  const titulo = abertos.length ? `Lembretes · ${abertos.length}${atrasados ? ` · ${atrasados} vencido${atrasados > 1 ? 's' : ''}` : ''}` : 'Lembretes · em dia';
  return `<section class="card bills ${atrasados ? 'has-late' : ''}"><header class="card-head"><h2>${esc(titulo)}</h2><a class="link" href="#/mais/lembretes">Todos</a></header>
    ${abertos.length ? `<ul class="list">${abertos.map((l) => lembreteLinha(l)).join('')}</ul>` : '<p class="muted">Nada vencendo agora.</p>'}
    ${feitos.length ? `<details class="more"><summary><span>Feitos · ${feitos.length}</span></summary><ul class="list">${feitos.map((l) => lembreteLinha(l)).join('')}</ul></details>` : ''}
  </section>`;
}

function saldosCard(accounts) {
  const corpo = GRUPOS_SALDO.map((g) => grupoSaldos(g, accounts)).join('') + linhaOpenFinance(accounts);
  return corpo ? card('Saldos', corpo, '<a class="link" href="#/mais/contas">Detalhes</a>') : '';
}

/**
 * Painel do topo, o essencial de hoje: dinheiro nas contas correntes, gasto do mês até hoje (pela
 * data da compra, comparado com o mesmo período do mês passado), quanto deve sobrar no mês e o
 * patrimônio. Cada valor abre a explicação; cada bloco leva ao detalhe.
 */
const nomeMes = (m) => fmtMonth(m).split(' ')[0].toLowerCase();

// Variação contra o mês anterior: ▲/▼ e a cor de "bom" ou "ruim" (gasto que cai é bom).
function variacao(atual, antes, { bomQuandoCai = false } = {}) {
  if (!(antes > 0) || atual == null) return '';
  const r = atual / antes - 1;
  if (Math.abs(r) < 0.005) return '<span class="dl">= mês passado</span>';
  const bom = bomQuandoCai ? r < 0 : r > 0;
  return `<span class="dl ${bom ? 'pos' : 'neg'}">${r > 0 ? '▲' : '▼'} ${fmtPct(Math.abs(r))}</span>`;
}

function painelHoje({ livre, d, sum, falta, prevMes, accounts, invest, pk, pf, serie, recFim }) {
  // Gasto do mês até hoje, pela data da compra (o Open Finance traz as compras com atraso, então
  // "gasto de hoje" quase sempre ficava zerado). Compara com o mesmo pedaço do mês passado.
  const mes = state.today.slice(0, 7);
  const diaHoje = Number(state.today.slice(8, 10));
  const mesAnt = shiftMonth(mes, -1);
  const ateAnt = `${mesAnt}-${String(Math.min(diaHoje, diasNoMes(mesAnt))).padStart(2, '0')}`;
  const desp = (t) => t.t === 'Despesa';
  const txMes = d.tx.filter((t) => desp(t) && t.d.startsWith(mes) && t.d <= state.today);
  const gasto = -txMes.reduce((s, t) => s + t.v, 0);
  const gastoAnt = -d.tx.filter((t) => desp(t) && t.d.startsWith(mesAnt) && t.d <= ateAnt).reduce((s, t) => s + t.v, 0);
  const porCat = {};
  txMes.forEach((t) => { porCat[t.c || 'Sem categoria'] = (porCat[t.c || 'Sem categoria'] || 0) - t.v; });
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const passosCat = [...cats.slice(0, 8).map(([c, v]) => ({ rot: c, v })),
    ...(cats.length > 8 ? [{ rot: `Outras (${cats.length - 8})`, v: cats.slice(8).reduce((s, [, v]) => s + v, 0) }] : [])];
  const pat = patrimonioTotal(accounts, invest);
  const caixa = livre ? livre.caixa : null;
  const fim = sum.saldo + falta;
  const ant = serie[serie.length - 2];
  // Destaque: quanto deve sobrar no mês, comparado com o que sobrou no mês passado.
  const difAnt = ant ? fim - ant.saldo : null;
  const chip = difAnt != null && Math.abs(difAnt) >= 1
    ? `<span class="hero-chip ${difAnt >= 0 ? 'pos' : 'neg'}">${difAnt >= 0 ? '▲' : '▼'} ${fmtMoneyShort(Math.abs(difAnt))} vs ${esc(fmtMonthShort(mesAnt).split('/')[0])}</span>` : '';
  const valFim = falta ? pf('saldo', centavos(fmtMoney(fim))) : pk('saldo', centavos(fmtMoney(sum.saldo)));
  const hero = `<a class="hero" href="${falta ? '#/previsto' : lancHref({})}"><span class="hero-rot">${falta ? `Deve sobrar em ${esc(nomeMes(mes))}` : 'Sobra do mês'}</span>
    <span class="hero-linha"><strong class="hero-val ${(falta ? fim : sum.saldo) >= 0 ? 'pos' : 'neg'}">${valFim}</strong>${chip}</span>
    <em class="hero-sub">${falta && prevMes ? `até hoje ${fmtMoney(sum.saldo)} · previsto até o fim ${fmtMoney(falta)}` : 'receitas − despesas do mês'}</em></a>`;
  const kpi = (href, rot, valor, rodape, linha = '', cls = '') => `<a class="kx" href="${href}"><span class="kx-rot">${rot}</span><strong class="kx-val ${cls}">${valor}</strong><span class="kx-pe">${rodape}${linha}</span></a>`;
  const despSerie = serie.map((x) => x.despesas);
  const recSerie = serie.map((x, i) => (i === serie.length - 1 ? recFim : x.receitas));
  return `<section class="card painel">${hero}<div class="kx-grid">
    ${caixa != null ? kpi('#/mais/contas', 'Nas contas agora', porque(centavos(fmtMoney(caixa)), () => explicar('lista', 'Nas contas agora',
    'Saldo das contas correntes e da carteira, pelo último saldo que chegou de cada banco. Ficam de fora Wise e Avenue, vales e aplicações.',
    livre.contas.map((c) => ({ rot: c.nome, v: c.saldo })), caixa, 'Aba Contas (saldo conferido pelo Open Finance ou pelos extratos).')), '<span class="dl">contas correntes</span>', '', caixa < 0 ? 'neg' : '') : ''}
    ${kpi(lancHref({ mes, tipo: 'Despesa' }), 'Gasto até hoje', porque(centavos(fmtMoney(gasto)), () => explicar('lista', `Gasto até hoje (${fmtDate(state.today).slice(0, 5)})`,
    `Despesas de ${fmtMonth(mes)} com data de compra até hoje, por categoria. É o que já foi gasto, mesmo que a fatura do cartão vença depois. Compras dos últimos dias podem levar até 2 dias para chegar pelo Open Finance. No mesmo período do mês passado (até ${fmtDate(ateAnt).slice(0, 5)}): ${fmtMoney(gastoAnt)}.`,
    passosCat, gasto, 'Aba Lancamentos (despesas pela data da compra).')), variacao(gasto, gastoAnt, { bomQuandoCai: true }), spark(despSerie))}
    ${kpi(lancHref({ tipo: 'Receita' }), 'Receitas do mês', pk('receitas', centavos(fmtMoney(sum.receitas))), recFim > sum.receitas + 0.004 ? `<span class="dl">previsto ${fmtMoneyShort(recFim)}</span>` : variacao(sum.receitas, ant && ant.receitas), spark(recSerie))}
    ${kpi('#/investimentos', 'Patrimônio', porque(centavos(fmtMoney(pat.total)), () => explicar('patrimonio', 'total', { accounts, invest, p: pat, links: pqLinks() })), `<span class="dl">investido ${fmtMoneyShort(pat.investido)}</span>`, '', Math.abs(pat.total) >= 1e6 ? 'kx-longo' : '')}
  </div><p class="fine kx-nota">▲▼ contra ${esc(nomeMes(mesAnt))} · linha: últimos 6 meses</p></section>`;
}

export async function viewHome() {
  // O Início mostra o mês como sai do caixa: compra no cartão conta no vencimento da fatura,
  // não importa o dia em que a fatura foi paga (pagar antes é transferência, não despesa).
  // A chave Pagamento/Compra de Relatórios não muda o Início. Só o "Gasto até hoje" é pela compra.
  renderTopbar({ monthPicker: true, visao: false });
  const V = 'pagamento';
  const [sum, lembs, , accounts, invest, contas, forecast, metas, livre, revisar, objetivos, d, termo] = await Promise.all([
    api.summary(state.month, state.uso, V), api.lembretes(state.today), api.openFinance().then(setOF),
    api.accounts(), api.investments(), api.bills(state.today), api.forecast(V),
    api.metas(state.month, V), api.dinheiroLivre(state.today), api.aRevisar(), api.objetivos(state.today), api.datasetCompra(),
    api.termometro(state.today),
  ]);
  // Mês corrente ou futuro com entradas/saídas ainda previstas: mostra como o mês deve fechar.
  // (Em meses futuros, na visão por pagamento, já há faturas de cartão; o salário só vem no Previsto.)
  const prevBruto = state.uso === 'Todos' && state.month >= state.today.slice(0, 7) ? forecast.find((f) => f.mes === state.month) : null;
  // Só o que ainda falta: itens já realizados já estão nos lançamentos, e o item "Fatura" de
  // compras já feitas também (são os próprios lançamentos do mês).
  const prevMes = prevBruto ? { ...prevBruto, itens: prevBruto.itens.filter((i) => !i.fatura && (!i.status || i.status === 'Previsto')) } : null;
  const falta = prevMes ? prevMes.itens.reduce((s, i) => s + i.valor, 0) : 0;
  // Taxa de poupança projetada: receitas e despesas que ainda faltam no mês entram na conta.
  const recFim = sum.receitas + (prevMes ? prevMes.itens.reduce((s, i) => s + Math.max(i.valor, 0), 0) : 0);
  const despFim = sum.despesas - (prevMes ? prevMes.itens.reduce((s, i) => s + Math.min(i.valor, 0), 0) : 0);
  const taxaFim = falta && recFim > 0 ? (recFim - despFim) / recFim : null;
  // Mês futuro: o Previsto tem contas fixas, parcelas e salários, mas não o gasto do dia a dia.
  const rotFim = state.month > state.today.slice(0, 7) ? 'com o previsto' : 'fim do mês';
  const pk = (tipo, html) => porque(html, async () => explicar('mes', tipo, await pqMes(state.month, V)));
  const pf = (tipo, html) => porque(html, () => explicar('mesFim', tipo, { sum, pend: prevMes.itens, month: state.month, futuro: state.month > state.today.slice(0, 7), links: pqLinks() }));
  const kpis = `<div class="kpis">
    <a class="kpi kpi-link" href="${lancHref({ tipo: 'Receita' })}"><span>Receitas</span><strong class="pos">${pk('receitas', fmtMoney(sum.receitas))}</strong>${falta && recFim !== sum.receitas ? `<em class="kpi-hint">${rotFim}: <b class="pos">${pf('receitas', fmtMoney(recFim))}</b></em>` : ''}</a>
    <a class="kpi kpi-link" href="${lancHref({ tipo: 'Despesa' })}"><span>Despesas</span><strong>${pk('despesas', fmtMoney(sum.despesas))}</strong>${falta && Math.abs(despFim - sum.despesas) > 0.004 ? `<em class="kpi-hint">${rotFim}: <b>${pf('despesas', fmtMoney(despFim))}</b></em>` : ''}</a>
    <a class="kpi kpi-link" href="${falta ? '#/previsto' : lancHref({})}"><span>Saldo do mês</span><strong class="${sum.saldo >= 0 ? 'pos' : 'neg'}">${pk('saldo', fmtMoney(sum.saldo))}</strong>${falta ? `<em class="kpi-hint">${rotFim}: <b class="${sum.saldo + falta >= 0 ? 'pos' : 'neg'}">${pf('saldo', fmtMoney(sum.saldo + falta))}</b></em>` : ''}</a>
    <a class="kpi kpi-link" href="${lancHref({})}"><span>Taxa de poupança</span><strong>${pk('poupanca', fmtPct(sum.poupanca))}</strong>${taxaFim !== null ? `<em class="kpi-hint">${rotFim}: <b class="${taxaFim >= 0 ? 'pos' : 'neg'}">${pf('poupanca', fmtPct(taxaFim))}</b></em>` : ''}</a>
  </div>`;
  // Lembrete que também é conta do Previsto (IPVA, por exemplo): quando a conta entra em A pagar,
  // aparece só lá, com a instrução do lembrete; "Paguei" marca os dois.
  const emAPagar = new Map(contas.map((b) => [b.key, b]));
  const lembsSoltos = lembs.filter((l) => {
    const b = emAPagar.get(l.previsto?.key) || emAPagar.get(l.previstoAnterior?.key);
    if (b) b.lembrete = l;
    return !b;
  });
  const hoje = state.uso === 'Todos' && state.month === state.today.slice(0, 7);
  const serie = hoje ? await Promise.all([-5, -4, -3, -2, -1, 0].map((k) => api.summary(shiftMonth(state.month, k), 'Todos', V))) : [];
  mount(`
    ${hoje ? painelHoje({ livre, d, sum, falta, prevMes, accounts, invest, pk, pf, serie, recFim }) : ''}
    ${hoje ? termometroCard(termo) : ''}
    ${aPagarCard(contas)}
    ${revisarCard(revisar)}
    ${lembretesCard(lembsSoltos)}
    <h2 class="sec-title">${esc(fmtMonth(state.month))}</h2>
    <p class="fine sec-nota">Cartão pelo vencimento da fatura, mesmo se paga antes.</p>
    ${kpis}
    ${metasCard(metas, state.month, { compacto: true })}
    ${state.uso === 'Todos' ? objetivosCard(objetivos, { compacto: true }) : ''}
    ${saldosCard(accounts)}
    ${hoje ? livreCard(livre) : ''}
  `);
  if (prefGet('md_dica_porque') !== '1') { prefSet('md_dica_porque', '1'); toast('Novo: toque em qualquer valor para ver o que é e de onde vem.'); }
}

/**
 * Aporte do mês: quanto sobrou da renda depois das despesas, comparado com a meta de aporte,
 * e quanto de fato foi para os investimentos (transferências para as contas de investimento).
 */
/**
 * Início: compras que o Claude não soube classificar. O lápis abre a lista de categorias
 * cadastradas; ao salvar, o item sai daqui (some quando não houver nada a revisar).
 */
const REVISAR_MAX = 8;
function revisarCard(lista) {
  if (!lista.length || isHidden()) return '';
  const resto = lista.length - REVISAR_MAX;
  return card(`A revisar · ${lista.length}`, `<p class="fine">Toque no lápis e escolha a categoria.</p>
    <ul class="list">${lista.slice(0, REVISAR_MAX).map((t) => txItem(t, { showDate: true })).join('')}</ul>
    ${resto > 0 ? `<p class="fine">E mais ${resto}. Revise estas que as próximas aparecem aqui.</p>` : ''}`);
}

/** Início: quanto do dinheiro parado nas contas pode ir para investimento sem faltar até o dia 5. */
function livreCard(L) {
  if (!L || !L.contas.length) return '';
  const dm = (iso) => fmtDate(iso).slice(0, 5);
  const linha = (rot, v, extra = '') => `<li class="row"><div><span>${rot}</span>${extra ? `<span class="sub">${extra}</span>` : ''}</div><div class="row-value ${v < 0 ? 'neg' : ''}">${fmtMoney(v)}</div></li>`;
  const totalFat = L.faturas.reduce((s, f) => s + f.valor, 0);
  const estimadas = L.faturas.filter((f) => f.estimada).length;
  const fat = L.faturas.map((f) => `${esc(f.conta.replace(/ Cart[aã]o$/i, ''))} ${dm(f.venc)}${f.estimada ? ' ≈' : ''}`).join(' · ');
  const topo = L.livre > 0
    ? `<p class="hero-num">${porque(fmtMoney(L.livre), () => explicar('livre', L))}</p><p class="muted">pode ir para investimento hoje, deixando ${fmtMoney(L.colchao)} de colchão nas contas até ${dm(L.horizonte)}.</p>`
    : `<p class="hero-num">${porque(fmtMoney(0), () => explicar('livre', L))}</p><p class="muted">Agora não sobra: até ${dm(L.horizonte)} o saldo das contas fica abaixo do colchão de ${fmtMoney(L.colchao)}. Espere a próxima entrada.</p>`;
  return card('Dinheiro livre para investir', `${topo}
    <details class="more"><summary><span>Como chegou nesse valor</span></summary><ul class="list">
      ${linha('Hoje nas contas correntes', L.caixa, L.contas.map((c) => esc(c.nome)).join(' · '))}
      ${linha(`Entradas previstas até ${dm(L.horizonte)}`, L.entradas, 'salários e outras receitas do Previsto')}
      ${linha('Saídas previstas fora do cartão', L.saidas, 'aluguel, contas, impostos do Previsto')}
      ${linha(`Faturas até ${dm(L.horizonte)}`, -totalFat, `${fat}${estimadas ? ' (≈ estimada pela média de 90 dias)' : ''}`)}
      ${linha('Gastos do dia a dia fora do cartão', -L.diaADia, 'média dos últimos 90 dias')}
      ${linha(`Ponto mais baixo (${dm(L.dataMinimo)})`, L.minimo)}
      ${linha(`Previsto em ${dm(L.horizonte)}`, L.final)}
    </ul></details>
    <p class="fine">Conta só conta corrente e carteira; ficam de fora Wise e Avenue, vales e aplicações. O colchão muda em Parametros › Colchão nas contas. É uma conta sobre os dados da planilha, não recomendação de investimento.</p>`);
}

registrarAcoes('click', { pagar: (el) => marcarPago(el, true), despagar: (el) => marcarPago(el, false) });

async function marcarPago(el, pago) {
  const b = billsByKey.get(el.dataset.key);
  if (!b) return;
  el.disabled = true;
  try {
    await api.markPaid(b, pago);
    // A conta é também um lembrete (ex.: IPVA): pagar conta como "Já fiz"; desfazer volta os dois.
    const l = b.lembrete;
    if (l && pago && !l.feitoEm) await api.markLembrete(l, true, state.today);
    else if (l && !pago && l.feitoEm && l.previstoAnterior && l.previstoAnterior.key === b.key) await api.markLembrete(l, false, state.today);
    toast(pago ? `${b.fatura ? b.descricao : maskDesc(b.descricao, 'Conta')}: marcado como pago.` : 'Desfeito.');
  } catch (e) {
    toast(e.message || 'Não foi possível salvar.');
    api.reload().catch(() => {});
  }
}
