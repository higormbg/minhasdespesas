// Tela Início: a pagar, lembretes, resumo do mês, aporte, metas, dinheiro livre, patrimônio e saldos.

import { api } from './api.js?v=1.21.0';
import { esc, fmtMoney, fmtPct, isHidden, maskDesc, fmtMonth, fmtDate, icon, toast } from './ui.js?v=1.21.0';
import { porque } from './porque.js?v=1.21.0';
import {
  prefGet, prefSet, state, renderTopbar, mount, card, lancHref, pqLinks, pqMes, WEEKDAYS, registrarAcoes, explicar,
} from './nucleo.js?v=1.21.0';
import {
  patrimonioTotal, lembretesById, lembreteLinha, GRUPOS_SALDO, grupoSaldos, linhaOpenFinance, metasCard, objetivosCard, insightItem, setOF, txItem,
} from './blocos.js?v=1.21.0';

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

function patrimonioCard(p, accounts, invest) {
  const pq = (parte, html) => porque(html, () => explicar('patrimonio', parte, { accounts, invest, p, links: pqLinks() }));
  return `<a class="card networth" href="#/investimentos">
    <span class="networth-label">Patrimônio</span>
    <strong class="networth-total">${pq('total', fmtMoney(p.total))}</strong>
    <dl class="networth-grid">
      <div><dt>Investimentos</dt><dd>${pq('investido', fmtMoney(p.investido))}</dd></div>
      <div><dt>Em contas</dt><dd>${pq('contas', fmtMoney(p.emConta))}</dd></div>
      <div><dt>Faturas abertas</dt><dd class="${p.faturas < 0 ? 'neg' : ''}">${pq('faturas', fmtMoney(p.faturas))}</dd></div>
    </dl>
    <span class="fine">Só saldos conferidos nos extratos.</span>
  </a>`;
}

export async function viewHome() {
  renderTopbar({ monthPicker: true });
  const [sum, lembs, , insights, accounts, invest, contas, forecast, metas, aporte, livre, revisar, objetivos] = await Promise.all([
    api.summary(state.month, state.uso), api.lembretes(state.today), api.openFinance().then(setOF),
    api.insights(), api.accounts(), api.investments(), api.bills(state.today), api.forecast(),
    api.metas(state.month), api.aporte(state.month), api.dinheiroLivre(state.today), api.aRevisar(), api.objetivos(state.today),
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
  const pk = (tipo, html) => porque(html, async () => explicar('mes', tipo, await pqMes()));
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
  const ins = insights.slice(0, 2).map(insightItem).join('');
  mount(`
    ${aPagarCard(contas)}
    ${revisarCard(revisar)}
    ${lembretesCard(lembsSoltos)}
    ${kpis}
    ${aporteCard(aporte, state.month, falta && prevMes ? prevMes : null)}
    ${metasCard(metas, state.month, { compacto: true })}
    ${state.uso === 'Todos' ? objetivosCard(objetivos, { compacto: true }) : ''}
    ${state.uso === 'Todos' && state.month === state.today.slice(0, 7) ? livreCard(livre) : ''}
    ${state.uso === 'Todos' ? patrimonioCard(patrimonioTotal(accounts, invest), accounts, invest) : ''}
    ${saldosCard(accounts)}
    ${ins ? card('Insights', `<ul class="insights">${ins}</ul>`, `<a class="link" href="#/mais/insights">Ver todos</a>`) : ''}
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
