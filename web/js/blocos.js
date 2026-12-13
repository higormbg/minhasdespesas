// Peças usadas em mais de uma tela: patrimônio, saldos das contas, lembretes, metas, linha de
// lançamento e listas de categorias.

import { api } from './api.js?v=1.24.0';
import {
  esc, pad2, diasNoMes, shiftMonth, fmtMoney, isHidden, maskDesc, fmtMonth, fmtMonthShort, fmtDate, freshness, icon, toast, bankAvatar, fmtNum, maskText,
  donutSel, donutLimpa,
} from './ui.js?v=1.24.0';
import { porque } from './porque.js?v=1.24.0';
import {
  prefSet, state, card, lancHref, pqLinks, registrarAcoes, redesenhar, explicar,
} from './nucleo.js?v=1.24.0';

const TIPOS_INVEST = new Set(['Investimento', 'Conta de investimento']);

/** Soma o que é conferido: investimentos (posição atual) + saldo das contas − faturas abertas. */
export function patrimonioTotal(accounts, invest) {
  const investido = invest.itens.reduce((s, i) => s + (i.saldo || 0), 0);
  let emConta = 0;
  let faturas = 0;
  accounts.filter((a) => !TIPOS_INVEST.has(a.tipo) && a.conferido && a.saldo != null).forEach((a) => {
    if (a.tipo === 'Cartão de crédito') faturas += a.saldo; else emConta += a.saldo;
  });
  return { investido, emConta, faturas, total: investido + emConta + faturas };
}

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const repeteTxt = (n) => (!n ? 'uma vez' : n === 12 ? 'todo ano' : n === 1 ? 'todo mês' : `a cada ${n} meses`);

export const lembretesById = new Map();

function lembreteQuando(l) {
  if (l.dias < 0) return { txt: `venceu há ${-l.dias} ${l.dias === -1 ? 'dia' : 'dias'}`, cls: 'bad' };
  if (l.dias === 0) return { txt: 'vence hoje', cls: 'bad' };
  if (l.dias <= 7) return { txt: `vence em ${l.dias} ${l.dias === 1 ? 'dia' : 'dias'}`, cls: 'warn' };
  if (l.vence.slice(0, 7) === state.today.slice(0, 7)) return { txt: 'vence este mês', cls: 'warn' };
  return { txt: l.dias <= 62 ? `vence em ${l.dias} dias` : `vence ${fmtMonthShort(l.vence.slice(0, 7))}`, cls: '' };
}

export function lembreteLinha(l, { completo = false } = {}) {
  const feito = l.feitoRecente && !l.pendente;
  const data = feito && l.anterior ? l.anterior : l.vence;
  const q = lembreteQuando(l);
  const nome = maskDesc(l.item, l.tipo || 'Lembrete');
  const sub = feito
    ? `feito em ${fmtDate(l.feitoEm).slice(0, 5)}${l.feitoPor ? ` (${esc(l.feitoPor)})` : ''}${l.repete ? ` · próximo ${esc(fmtMonthShort(l.vence.slice(0, 7)))}` : ''}`
    : `${isHidden() ? '' : `${esc(l.tipo || 'Lembrete')} · `}<span class="bill-when ${l.pendente ? q.cls : ''}">${q.txt}</span>${completo ? ` · ${repeteTxt(l.repete)}` : ''}${completo && l.previsto ? ` · também no Previsto (${fmtDate(l.previsto.data).slice(0, 5)})` : ''}`;
  const como = l.como && !isHidden() && (completo || l.pendente) ? `<span class="fine lemb-como${completo ? '' : ' is-clamp'}">${esc(l.como)}</span>` : '';
  const botao = feito
    ? `<button class="link-btn" data-action="lemb-desfazer" data-id="${esc(l.id)}">Desfazer</button>`
    : (l.pendente || completo) && !(!l.repete && l.feitoEm)
      ? `<button class="btn-pay" data-action="lemb-feito" data-id="${esc(l.id)}" aria-label="Já fiz: ${esc(nome)}">${icon('check', 'ico ico-sm')}Já fiz</button>` : '';
  return `<li class="bill lemb${completo ? ' is-full' : ''} ${feito ? 'is-paid' : ''}">
    <span class="prev-dia ${l.pendente && q.cls ? `is-${q.cls}` : ''}"><strong>${data.slice(8, 10)}</strong><em>${MESES_ABREV[Number(data.slice(5, 7)) - 1]}</em></span>
    <div><strong>${esc(nome)}</strong><span class="sub">${sub}</span>${como}</div>
    <div class="bill-right">${l.valor != null ? `<span class="row-value">${porque(fmtMoney(l.valor), () => explicar('lembrete', l))}</span>` : ''}${botao}</div></li>`;
}

export const GRUPOS_SALDO = [
  { titulo: 'Contas', tipos: ['Conta corrente', 'Conta internacional', 'Dinheiro'], visiveis: 4 },
  { titulo: 'Cartões de crédito', tipos: ['Cartão de crédito'], visiveis: 3, rotuloTotal: 'faturas abertas (como o banco mostra, com as parcelas)' },
  { titulo: 'Benefícios', tipos: ['Benefício'], visiveis: 2 },
];

export const GRUPO_INVEST = { titulo: 'Investimentos e FGTS', tipos: ['Investimento', 'Conta de investimento', 'FGTS'], visiveis: 99 };

/**
 * Um grupo de saldos: as mais movimentadas primeiro (a lista já vem nessa ordem) e o resto
 * escondido em "Mais N". Com tudo = true (página Contas), mostra todas.
 */
export function grupoSaldos(g, accounts, { tudo = false } = {}) {
  const xs = accounts.filter((a) => g.tipos.includes(a.tipo));
  if (!xs.length) return '';
  const total = xs.reduce((s, a) => s + (a.saldo || 0), 0);
  const n = tudo ? xs.length : g.visiveis;
  const item = (a) => accountItem(a, { compact: true });
  const resto = xs.slice(n);
  return `<section class="saldo-grupo"><header class="saldo-grupo-head"><h3>${esc(g.titulo)}</h3>
      <span class="row-value ${total < 0 ? 'neg' : ''}" title="${esc(g.rotuloTotal || 'total')}">${porque(fmtMoney(total), () => explicar('grupoContas', g, xs, { links: pqLinks() }))}</span></header>
    <ul class="list">${xs.slice(0, n).map(item).join('')}</ul>
    ${resto.length ? `<details class="more"><summary><span>Mais ${resto.length} ${resto.length > 1 ? 'contas' : 'conta'}</span></summary><ul class="list">${resto.map(item).join('')}</ul></details>` : ''}
  </section>`;
}

/** Início: saldo de cada conta, cartão e benefício, sem precisar ir em Mais. */
export function linhaOpenFinance(accounts) {
  const n = accounts.filter((a) => a.openFinance).length;
  if (!n || !OF_INFO || !OF_INFO.sinc) return '';
  const bancos = Object.entries(OF_INFO.bancos || {}).map(([b, t]) => `${esc(b)} ${quandoSinc(t)}`).join(' · ');
  const banco = bancos ? ` · dados do banco: ${bancos}` : OF_INFO.banco ? ` · dados do banco de ${quandoSinc(OF_INFO.banco)}` : '';
  return `<p class="fine of-linha"><span class="tag-of">sinc</span> Open Finance em ${n} ${n > 1 ? 'contas' : 'conta'} · última importação ${quandoSinc(OF_INFO.sinc)}${banco}</p>`;
}

/** Fração do mês já passada: 1 para meses fechados, 0 para futuros. */
function ritmoDoMes(month) {
  const atual = state.today.slice(0, 7);
  if (month < atual) return 1;
  if (month > atual) return 0;
  return Number(state.today.slice(8, 10)) / diasNoMes(month);
}

/**
 * dentro | atencao | acima (passou da meta). Pela data da compra, "atenção" é gastar mais rápido
 * que o mês anda. Pelo pagamento as faturas caem de uma vez no vencimento, então o ritmo não
 * serve: "atenção" é chegar a 90% da meta.
 */
function statusMeta(m, ritmo, modo) {
  if (!m.valor) return m.gasto > 0.004 ? 'acima' : 'dentro';
  const pct = m.gasto / m.valor;
  if (pct > 1.0001) return 'acima';
  if (modo === 'pagamento') return pct >= 0.9 ? 'atencao' : 'dentro';
  if (ritmo < 1 && pct > 0.3 && pct > ritmo + 0.15) return 'atencao';
  return 'dentro';
}

const rotMeta = (st, modo) => ({ dentro: 'Dentro', atencao: modo === 'pagamento' ? 'Perto do limite' : 'Acima do ritmo', acima: 'Passou' }[st]);

/** Lançamentos da meta: as categorias dela e, se a meta for de uma pessoa ou do casal, esse uso. */
function metaHref(m) {
  return lancHref({ tipo: 'Despesa', cats: m.categorias.join(';'), meta: m.nome, uso: m.uso === 'Todos' ? 'Todos' : m.uso });
}

function metaRow(m, ritmo, month, modo, prox) {
  const st = statusMeta(m, ritmo, modo);
  const pct = m.valor ? Math.min(m.gasto / m.valor, 1) * 100 : (m.gasto > 0 ? 100 : 0);
  const resta = m.valor - m.gasto;
  const diasRest = month === state.today.slice(0, 7) ? diasNoMes(month) - Number(state.today.slice(8, 10)) + 1 : 0;
  let sub;
  let rot = rotMeta(st, modo);
  if (!m.valor) { rot = 'Falta marcar'; sub = m.gasto > 0.004 ? 'de quem foi cada gasto' : ''; }
  else if (resta < -0.004) { rot = `Passou ${fmtMoney(-resta)}`; sub = ''; }
  else sub = `Restam ${fmtMoney(resta)}${modo !== 'pagamento' && diasRest > 1 && resta > 0 ? ` · ${fmtMoney(resta / diasRest)} por dia` : ''}`;
  if (m.proximo > 0.004 && prox) sub = `${sub ? `${sub} · ` : ''}${fmtMoney(m.proximo)} já no cartão para ${fmtMonthShort(prox).slice(0, 3)}`;
  return `<li><a class="meta-row st-${st}" href="${metaHref(m)}">
    <div class="meta-top"><strong>${esc(m.nome)}</strong><span class="meta-val">${porque(`${fmtMoney(m.gasto)}${m.valor ? ` <em>de ${fmtMoney(m.valor)}</em>` : ''}`, async () => explicar('meta', m, { d: await api.dataset(), month, ritmo, modo, links: { meta: metaHref(m) } }))}</span></div>
    <div class="meta-bar" role="img" aria-label="${esc(m.nome)}: ${isHidden() ? 'valor oculto' : `${Math.round(m.valor ? (m.gasto / m.valor) * 100 : 0)}% da meta`}"><i data-w="${pct.toFixed(1)}"></i>${modo !== 'pagamento' && ritmo > 0 && ritmo < 1 ? `<b data-l="${(ritmo * 100).toFixed(1)}"></b>` : ''}</div>
    <span class="meta-sub"><span class="meta-st">${esc(rot)}</span>${sub ? ` · ${esc(sub)}` : ''}</span></a></li>`;
}

/**
 * Gastos anuais (aba Anuais): quanto guardar por mês para não estourar o mês do vencimento,
 * o próximo a vencer e o que caiu neste mês fora da rotina (anuais e extraordinários).
 */
function anuaisCard(r, month) {
  const lista = r.anuais || [];
  const fr = r.foraRotina || { E: 0, A: 0 };
  if (!lista.length && !fr.E && !fr.A) return '';
  const total = lista.reduce((s, a) => s + a.valor, 0);
  const mesAtual = Number(month.slice(5, 7));
  const distancia = (m) => (m == null ? 99 : (m - mesAtual + 12) % 12);
  const ordenada = [...lista].sort((a, b) => distancia(a.mes) - distancia(b.mes));
  const nomeMes = (m) => (m ? fmtMonthShort(`2000-${String(m).padStart(2, '0')}`).slice(0, 3) : '—');
  const itens = ordenada.map((a) => `<li class="row"><div><strong>${esc(a.item)}</strong><span class="sub">${esc(nomeMes(a.mes))}${a.como ? ` · ${esc(a.como)}` : ''}${distancia(a.mes) === 0 ? ' · vence este mês' : ''}</span></div><span class="row-value">${fmtMoney(a.valor)}</span></li>`).join('');
  const caiu = [fr.A ? `anuais ${fmtMoney(fr.A)}` : null, fr.E ? `extraordinários ${fmtMoney(fr.E)}` : null].filter(Boolean).join(' · ');
  return card('Gastos anuais', `${total ? `<p class="lead-txt">Guardar <b>${fmtMoney(total / 12)}</b> por mês (${fmtMoney(total)} por ano).</p>` : ''}
    ${itens ? `<ul class="list">${itens}</ul>` : ''}
    ${caiu ? `<p class="fine">Neste mês, fora das metas: ${caiu}. Esses gastos ficam no total do mês, mas não contam nas metas nem nas médias.</p>` : '<p class="fine">IPVA, licenciamento e seguros não contam nas metas do mês: são pagos com o que foi guardado. Para incluir um item, edite a aba Anuais da planilha (ou me peça).</p>'}`);
}

/** Card de metas: compacto no Início, completo em Relatórios › Metas. */
export function metasCard(r, month, { compacto = false } = {}) {
  const modo = r.visao;
  const ritmo = ritmoDoMes(month);
  const sim = r.simulacao;
  const row = (m) => metaRow(m, ritmo, month, modo, r.prox);
  const visiveis = r.itens.filter((m) => m.valor > 0 || m.gasto > 0.004);
  if (!visiveis.length) return '';
  const casal = visiveis.filter((m) => !m.pessoal && m.valor > 0);
  const pessoais = visiveis.filter((m) => m.pessoal);
  // Antes das metas quase tudo estava como Comum: "sem dono" na simulação não diz nada.
  const semDono = sim ? [] : visiveis.filter((m) => !m.valor);
  const ordem = { acima: 0, atencao: 1, dentro: 2 };
  const totalMeta = casal.reduce((s, m) => s + m.valor, 0);
  const totalGasto = casal.reduce((s, m) => s + m.gasto, 0);
  const totalProx = casal.reduce((s, m) => s + (m.proximo || 0), 0);
  const dentro = casal.filter((m) => statusMeta(m, ritmo, modo) === 'dentro').length;
  const titulo = sim ? `Como teria sido · ${fmtMonth(month)}` : `${compacto ? 'Metas' : 'Orçamento do casal'} · ${fmtMonth(month)}`;
  const avisoSim = sim ? `<p class="fine">Simulação: as metas começam em ${esc(fmtMonth(r.inicio).toLowerCase())}. Mostra como este mês teria ficado com as metas de hoje. O valor livre fica incompleto, porque antes quase tudo estava marcado como Comum.</p>` : '';
  const resumo = `<p class="lead-txt">Casal: ${porque(`<b>${fmtMoney(totalGasto)}</b> de ${fmtMoney(totalMeta)}`, () => explicar('metasCasal', casal, { month, links: pqLinks() }))} · ${dentro} de ${casal.length} metas dentro${modo !== 'pagamento' && ritmo > 0 && ritmo < 1 ? ` · ${Math.round(ritmo * 100)}% do mês passou` : ''}${totalProx > 0.004 ? ` · ${fmtMoney(totalProx)} já no cartão para ${esc(fmtMonthShort(r.prox).slice(0, 3))}` : ''}</p>`;
  const comoConta = modo === 'pagamento'
    ? 'Pela data de pagamento: compra no cartão conta no mês em que a fatura vence. O que você compra agora no cartão já aparece como "já no cartão" para o mês seguinte.'
    : 'Pela data da compra: cada compra conta no mês em que foi feita. A linha fina na barra é o ritmo do mês: se a barra passa dela, o gasto está andando mais rápido que o mês.';
  if (compacto) {
    const destaque = [...casal].sort((a, b) => ordem[statusMeta(a, ritmo, modo)] - ordem[statusMeta(b, ritmo, modo)] || (b.valor ? b.gasto / b.valor : 0) - (a.valor ? a.gasto / a.valor : 0)).slice(0, 4);
    return card(titulo, `${resumo}${avisoSim}
      <ul class="meta-list">${pessoais.map(row).join('')}${destaque.map(row).join('')}${semDono.map(row).join('')}</ul>`,
    '<a class="link" href="#/relatorios/metas">Todas</a>');
  }
  const foraCats = Object.entries(r.foraCats).filter(([, v]) => Math.abs(v) > 0.004).sort((a, b) => b[1] - a[1]);
  return `${card(titulo, `${resumo}${avisoSim}<ul class="meta-list">${casal.map(row).join('')}</ul>`)}
    ${pessoais.length ? card('Valor livre de cada um', `<ul class="meta-list">${pessoais.map(row).join('')}</ul>
      <p class="fine">Roupas, cuidados pessoais, apostas, compras e lazer de cada um. O que sobrar é de quem economizou.</p>`) : ''}
    ${semDono.length ? card('Falta marcar de quem foi', `<ul class="meta-list">${semDono.map(row).join('')}</ul>`) : ''}
    ${anuaisCard(r, month)}
    ${foraCats.length ? card(`Fora das metas · ${fmtMoney(r.fora)}`, `<ul class="list">${foraCats.map(([c, v]) => `<li><a class="row row-link" href="${lancHref({ cat: c, tipo: 'Despesa' })}"><span>${esc(c)}</span><span class="row-value">${fmtMoney(v)}</span></a></li>`).join('')}</ul>`) : ''}
    <p class="fine">${comoConta} A chave "Cartão pela data de", no topo de Relatórios, troca entre os dois jeitos. Reembolsos do mês: ${fmtMoney(r.reembolsos)}. Para mudar um valor, edite a aba Metas da planilha (ou me peça).</p>`;
}

export function insightItem(i) {
  const tag = { economia: 'Economia', 'dinheiro-parado': 'Dinheiro parado', vencimento: 'Vencimento', reembolso: 'Reembolso', vazamento: 'Vazamento', previsao: 'Previsão', termometro: 'Termômetro do dia' }[i.tipo] || 'Insight';
  return `<li class="insight insight-${esc(i.tipo)}">${icon('bulb', 'ico ico-sm')}<div><span class="insight-tag">${esc(tag)}</span><strong>${esc(maskText(i.titulo))}</strong><p>${isHidden() ? 'Detalhes ocultos no modo privado.' : esc(maskText(i.texto))}</p></div></li>`;
}

/** "hoje 12:25", "ontem 18:25" ou "30/11 18:25", no fuso do aparelho. */
function quandoSinc(isoTs) {
  if (!isoTs) return '';
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return '';
  const dia = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const hora = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const dif = Math.round((Date.parse(state.today) - Date.parse(dia)) / 86400000);
  return `${dif === 0 ? 'hoje' : dif === 1 ? 'ontem' : fmtDate(dia).slice(0, 5)} ${hora}`;
}

let OF_INFO = null; // preenchido ao montar Início e Contas

function accountItem(a, { compact = false } = {}) {
  const f = freshness(a.saldoEm, state.today);
  const valor = porque(fmtMoney(a.saldo), async () => explicar('conta', a, { d: await api.dataset(), today: state.today, of: OF_INFO, sinc: quandoSinc, links: { conta: lancHref({ conta: a.nome }) } }));
  const moeda = a.moeda && a.saldoMoeda != null ? ` <span class="muted">(${esc(a.moeda)} ${fmtNum(a.saldoMoeda)})</span>` : '';
  // Hora em que o Meu Pluggy buscou os dados deste banco (se houver); senão, a da última importação.
  const doBanco = OF_INFO && OF_INFO.bancos ? OF_INFO.bancos[`${a.banco} · ${a.titular}`] || OF_INFO.bancos[a.banco] : null;
  const sinc = a.openFinance && OF_INFO && (doBanco || OF_INFO.sinc) ? quandoSinc(doBanco || OF_INFO.sinc) : '';
  const tagOf = a.openFinance ? '<span class="tag-of" title="Atualizada sozinha pelo Open Finance">sinc</span>' : '';
  if (compact) {
    const quando = sinc ? ` · banco ${sinc}` : a.saldoEm ? ` · extrato até ${fmtDate(a.saldoEm).slice(0, 5)}` : '';
    const selo = a.faturaPaga
      ? `<span class="stamp warn">Fatura paga em ${fmtDate(a.faturaPaga).slice(0, 5)} · falta a próxima</span>`
      : `<span class="stamp ${f.cls}">${esc(f.label)}${quando}</span>`;
    return `<li><a class="row row-link" href="${lancHref({ conta: a.nome })}">${bankAvatar(a.banco, a.nome)}<div><strong>${esc(a.nome)}${tagOf}</strong>${selo}</div>
      <div class="row-value ${a.saldo < 0 ? 'neg' : ''}">${valor}${moeda}</div></a></li>`;
  }
  const dm = (iso) => fmtDate(iso).slice(0, 5);
  const stamp = a.faturaPaga ? `Fatura paga em ${dm(a.faturaPaga)} · falta conferir a próxima`
    : a.saldoEm ? `${esc(f.label)} · extrato ${dm(a.saldoEm)} · carga ${dm(a.ultimaCarga)}` : `${esc(f.label)} · carga ${dm(a.ultimaCarga)}`;
  return `<li><a class="row row-link" href="${lancHref({ conta: a.nome })}">${bankAvatar(a.banco, a.nome)}
    <div><strong>${esc(a.nome)}${tagOf}</strong><span class="sub">${esc(a.tipo)} · ${esc(a.titular)}${a.conferido === false ? ' · saldo calculado' : ''}${sinc ? ` · Open Finance, dados do banco ${sinc}` : ''}</span>
      <span class="stamp ${a.faturaPaga ? 'warn' : f.cls}">${stamp}</span></div>
    <div class="row-value ${a.saldo < 0 ? 'neg' : ''}">${valor}${moeda}</div></a></li>`;
}

/**
 * Linha de lançamento. Despesa aparece positiva; receita com + e em verde.
 * Reembolso ou estorno (despesa positiva) aparece em verde com "−": abate o gasto.
 */
// Lançamentos desenhados na tela, pela linha da planilha: o lápis acha o lançamento por aqui.
const txPorLinha = new Map();
const CAT_REVISAR = 'Categoria a revisar';

/** Lápis para corrigir categoria, descrição ou uso (some no modo privado). */
function lapis(t) {
  if (!t.l || isHidden()) return '';
  txPorLinha.set(t.l, t);
  return `<button type="button" class="tx-edit" data-action="tx-editar" data-l="${t.l}" aria-label="Editar ${esc(maskDesc(t.s, t.c || 'lançamento'))}">${icon('pencil')}</button>`;
}

export function txItem(t, { showDate = false } = {}) {
  const rec = t.t === 'Receita';
  const revisar = t.c === CAT_REVISAR;
  const pqt = (html) => porque(html, () => explicar('lancamento', t, { links: { conta: lancHref({ conta: t.a, mes: t.d.slice(0, 7) }) } }));
  const meta = [showDate ? fmtDate(t.d) : null, t.dc ? `compra ${fmtDate(t.dc).slice(0, 5)}` : null, revisar ? null : t.c, t.a, t.u,
    t.x === 'E' ? 'extraordinário' : t.x === 'A' ? 'anual' : null].filter(Boolean).map(esc).join(' · ')
    + (revisar ? ' · <span class="tag-revisar">categoria a revisar</span>' : '');
  if (!rec && t.v > 0) {
    return `<li class="row"><div><strong>${esc(maskDesc(t.s, 'Reembolso'))}</strong><span class="sub">${meta} · abate o gasto</span></div>
      <span class="row-end"><span class="row-value pos">${pqt(`−${fmtMoney(t.v)}`)}</span>${lapis(t)}</span></li>`;
  }
  // Receita negativa (ex.: variação cambial para baixo) aparece com "−", sem o "+".
  const pos = rec && t.v >= 0;
  return `<li class="row${revisar ? ' is-revisar' : ''}"><div><strong>${esc(maskDesc(t.s, t.c || 'Lançamento'))}</strong><span class="sub">${meta}</span></div>
    <span class="row-end"><span class="row-value ${pos ? 'pos' : ''}">${pqt(`${pos ? '+' : ''}${fmtMoney(rec ? t.v : -t.v)}`)}</span>${lapis(t)}</span></li>`;
}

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

export const setOF = (x) => { OF_INFO = x; };

registrarAcoes('click', {
  // O formulário de edição só é baixado no primeiro toque no lápis.
  'tx-editar': (el) => {
    const t = txPorLinha.get(Number(el.dataset.l));
    if (t) import('./edita.js?v=1.24.0').then((m) => m.abrirEdicao(t, el));
  },
  'lemb-feito': (el) => marcarLembrete(el, true),
  'lemb-desfazer': (el) => marcarLembrete(el, false),
  'donut-sel': (el) => donutSel(el),
  'donut-limpa': (el) => donutLimpa(el.closest('.donut-wrap')),
});
registrarAcoes('change', {
  'cat-ordem': (el) => { state.catOrdem = el.value; prefSet('md_ordem_cat', el.value); redesenhar(); },
});

async function marcarLembrete(el, feito) {
  const l = lembretesById.get(el.dataset.id);
  if (!l) return;
  el.disabled = true;
  try {
    await api.markLembrete(l, feito, state.today);
    toast(feito ? `${maskDesc(l.item, l.tipo || 'Lembrete')}: feito.${l.repete ? ` Próximo em ${fmtMonthShort(shiftMonth(l.vence.slice(0, 7), l.repete))}.` : ''}` : 'Desfeito.');
  } catch (e) {
    toast(e.message || 'Não foi possível salvar.');
    api.reload().catch(() => {});
  }
}

// ---------- Objetivos ----------

const STATUS_OBJ = {
  atingido: ['st-dentro', 'Atingido'], andamento: ['st-obj', ''], vencido: ['st-acima', 'Prazo passou'],
  'sem-prazo': ['st-obj', 'Sem data'], 'sem-alvo': ['st-obj', 'Sem valor alvo'],
};

function objetivoRow(o, { compacto }) {
  const [cls, rot] = STATUS_OBJ[o.status] || STATUS_OBJ['sem-prazo'];
  const pct = o.pct != null ? Math.min(o.pct, 1) * 100 : 0;
  const ate = o.data ? fmtMonthShort(o.data.slice(0, 7)) : '';
  const partes = [];
  if (o.status === 'andamento') partes.push(`Faltam ${fmtMoney(o.falta)} · guardar ${fmtMoney(o.porMes)} por mês até ${ate}`);
  else if (o.status === 'vencido') partes.push(`faltam ${fmtMoney(o.falta)} (era para ${ate})`);
  else if (o.status === 'sem-prazo') partes.push(`faltam ${fmtMoney(o.falta)}`);
  else if (o.status === 'atingido' && ate) partes.push(`meta para ${ate}`);
  if (o.preso > 0.004) partes.push(`${fmtMoney(o.preso)} só libera depois de ${ate}`);
  const sub = `${rot ? `<span class="meta-st">${esc(rot)}</span>${partes.length ? ' · ' : ''}` : ''}${esc(partes.join(' · '))}`;
  const valor = porque(`${fmtMoney(o.guardado)}${o.alvo ? ` <em>de ${fmtMoney(o.alvo)}</em>` : ''}`, () => explicar('objetivo', o));
  const detalhe = !compacto && o.investimentos.length
    ? `<details class="more obj-inv"><summary><span class="sub">${o.investimentos.length} ${o.investimentos.length === 1 ? 'aplicação' : 'aplicações'}${o.aParte ? ` + ${fmtMoney(o.aParte)} à parte` : ''}</span></summary>
      <ul class="list">${o.investimentos.map((i) => `<li class="row"><div><strong>${esc(i.produto)}</strong><span class="sub">${esc(i.instituicao || '')}${i.vencimento ? ` · vence ${fmtDate(i.vencimento)}` : i.liquidez ? ` · ${esc(i.liquidez)}` : ''}</span></div><span class="row-value">${fmtMoney(i.saldo)}</span></li>`).join('')}</ul></details>`
    : '';
  const tag = compacto ? 'a' : 'div';
  return `<li><${tag} class="meta-row ${cls}"${compacto ? ' href="#/investimentos"' : ''}>
    <div class="meta-top"><strong>${esc(o.nome)}</strong><span class="meta-val">${valor}</span></div>
    ${o.alvo ? `<div class="meta-bar" role="img" aria-label="${esc(o.nome)}: ${isHidden() ? 'valor oculto' : `${Math.round((o.pct || 0) * 100)}% do objetivo`}"><i data-w="${pct.toFixed(1)}"></i></div>` : ''}
    <span class="meta-sub">${sub}</span></${tag}>${detalhe}</li>`;
}

/**
 * Objetivos com barra de progresso. No Início, versão curta (toque abre Investimentos); em
 * Investimentos, com as aplicações de cada objetivo e, sem objetivos, como cadastrar.
 */
export function objetivosCard(lista, { compacto = false } = {}) {
  if (!lista.length) {
    return compacto ? '' : card('Objetivos', '<p class="muted">Cadastre na aba Objetivos da planilha: nome, valor alvo e data (opcional). Depois marque as aplicações de cada um na coluna Objetivo da aba Investimentos, com o mesmo nome. Ou peça ao Claude.</p>');
  }
  const ordem = { vencido: 0, andamento: 1, 'sem-prazo': 2, 'sem-alvo': 3, atingido: 4 };
  const xs = [...lista].sort((a, b) => ordem[a.status] - ordem[b.status] || (a.data || '9999').localeCompare(b.data || '9999'));
  const porMes = xs.reduce((s, o) => s + (o.porMes || 0), 0);
  const resumo = porMes > 0.004 ? `<p class="lead-txt">Para chegar em todos no prazo: ${porque(`<b>${fmtMoney(porMes)}</b> por mês`, () => explicar('objetivosMes', xs))}</p>` : '';
  return card('Objetivos', `${resumo}<ul class="meta-list">${xs.map((o) => objetivoRow(o, { compacto })).join('')}</ul>`,
    compacto ? '<a class="link" href="#/investimentos">Ver aplicações</a>' : '');
}

// ---------- Aporte do mês ----------

/**
 * Aporte do mês (Relatórios › Metas): sobra da renda do trabalho contra a meta de aporte. No mês
 * atual ou futuro, soma o que ainda está previsto (prevMes: itens do Previsto que faltam).
 */
export function aporteCard(a, month, prevMes) {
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
export function pendentesDoMes(forecast, month) {
  if (state.uso !== 'Todos' || month < state.today.slice(0, 7)) return null;
  const f = forecast.find((x) => x.mes === month);
  return f ? { ...f, itens: f.itens.filter((i) => !i.fatura && (!i.status || i.status === 'Previsto')) } : null;
}

// ---------- Termômetro do casal ----------

/**
 * A frase do dia sobre o ritmo das metas, com a carinha (😎 🙂 😬 😟 😱 💀). A rotina escreve uma
 * por dia na aba Insights; o toque leva às metas do mês.
 */
export function termometroCard(t) {
  if (!t) return '';
  const m = /^(\p{Extended_Pictographic}\uFE0F?)\s*/u.exec(t.titulo || '');
  const face = m ? m[1] : '🌡️';
  const titulo = m ? t.titulo.slice(m[0].length) : t.titulo;
  return `<section class="card termo"><a class="termo-in" href="#/relatorios/metas" aria-label="Termômetro do dia: ${esc(titulo)}">
    <span class="termo-face" aria-hidden="true">${esc(face)}</span>
    <div class="termo-txt"><span class="insight-tag">Termômetro do dia</span><strong>${esc(maskText(titulo))}</strong>
    <p>${isHidden() ? 'Detalhes ocultos no modo privado.' : esc(maskText(t.texto))}</p></div></a></section>`;
}
