// Explicações dos números ("Por que esse número?"). Cada função recebe os dados que a tela já
// tem e devolve o conteúdo da folha (ver porque.js). Só são chamadas quando o número é tocado.

import { txDoMes, naoRenda, rendimentoDaConta, ultimosDaConta } from './api.js?v=1.30.0';
import { fmtMoney, fmtPct, fmtPct2, fmtPctRef, fmtDate, fmtMonth, fmtMonthShort, maskDesc, daysBetween } from './ui.js?v=1.30.0';

const doUso = (uso) => (t) => !uso || uso === 'Todos' || t.u === uso;
const dm = (iso) => (iso ? fmtDate(iso).slice(0, 5) : '—');
const mesTxt = (m) => fmtMonth(m).toLowerCase();
const usoTxt = (uso) => (uso && uso !== 'Todos' ? ` (só uso ${uso})` : '');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const soma = (xs, f) => xs.reduce((s, x) => s + f(x), 0);

/** Agrupa e devolve [{rot, v}] do maior para o menor, juntando a cauda em "Outras". */
function grupos(xs, chave, valor, { max = 6, outras = 'Outras' } = {}) {
  const m = new Map();
  xs.forEach((x) => { const k = chave(x) || '—'; m.set(k, (m.get(k) || 0) + valor(x)); });
  const lista = [...m].map(([rot, v]) => ({ rot, v })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  if (lista.length <= max + 1) return lista;
  const resto = lista.slice(max);
  return [...lista.slice(0, max), { rot: `${outras} (${resto.length})`, v: soma(resto, (x) => x.v) }];
}

function maiores(xs, n, sinal, rotulo) {
  return [...xs].sort((a, b) => sinal * b.v - sinal * a.v).slice(0, n)
    .map((t) => ({ rot: maskDesc(t.s, t.c || rotulo), sub: `${dm(t.dc || t.d)} · ${t.c || '—'} · ${t.a}`, v: sinal * t.v }));
}

const fonteLanc = (n, m, extra = '') => `Aba Lancamentos da planilha: ${plural(n, 'lançamento', 'lançamentos')} de ${mesTxt(m)}${extra}. Chegam pelo Open Finance (XP e Mercado Pago, 6h, 12h e 18h) e pelos extratos e prints que o Claude processa.`;

const notaVisao = (visao) => (visao === 'compra'
  ? 'Compras no cartão contam no dia da compra (chave "Cartão pela data de" no topo de Relatórios).'
  : 'Compras no cartão contam no mês em que a fatura vence (chave "Cartão pela data de" no topo de Relatórios).');

// ---------- Mês: receitas, despesas, saldo, poupança ----------

export function mes(tipo, c) {
  const { d, month, uso, visao, links } = c;
  const tx = txDoMes(d, month).filter(doUso(uso));
  const rec = tx.filter((t) => t.t === 'Receita' && !naoRenda(t));
  const fora = tx.filter((t) => t.t === 'Receita' && naoRenda(t));
  const desp = tx.filter((t) => t.t === 'Despesa');
  const R = soma(rec, (t) => t.v);
  const D = -soma(desp, (t) => t.v);
  const titulo = { receitas: 'Receitas', despesas: 'Despesas', saldo: 'Saldo do mês', poupanca: 'Taxa de poupança' }[tipo];
  const base = { titulo: `${titulo} · ${fmtMonthShort(month)}` };

  if (tipo === 'receitas') {
    return {
      ...base, valor: fmtMoney(R),
      oque: `Tudo o que entrou como renda em ${mesTxt(month)}${usoTxt(uso)}: salários, rendimentos e outras receitas.`,
      passosTitulo: 'Por categoria',
      passos: [...grupos(rec, (t) => t.c, (t) => t.v), { rot: 'Receitas do mês', v: R, total: true }],
      lista: { titulo: 'Maiores entradas', itens: maiores(rec, 5, 1, 'Receita') },
      fonte: fonteLanc(rec.length, month, ' do tipo Receita'),
      notas: [
        fora.length ? `Ficaram de fora ${fmtMoney(soma(fora, (t) => t.v))} de venda de imóvel, doações ou receitas extraordinárias: não são renda do mês.` : '',
        'Transferências entre contas e resgates de aplicação não são receita.',
      ],
      link: { href: links.receitas, rotulo: `Ver as ${plural(rec.length, 'receita', 'receitas')}` },
    };
  }
  if (tipo === 'despesas') {
    const reemb = desp.filter((t) => t.v > 0);
    const gastos = desp.filter((t) => t.v <= 0);
    const foraRotina = -soma(desp.filter((t) => t.x), (t) => t.v);
    const passos = grupos(gastos, (t) => t.c, (t) => -t.v, { max: 8 });
    if (reemb.length) passos.push({ rot: 'Reembolsos e estornos', sub: 'abatem o gasto', v: -soma(reemb, (t) => t.v), cls: 'pos' });
    return {
      ...base, valor: fmtMoney(D),
      oque: `Tudo o que foi gasto em ${mesTxt(month)}${usoTxt(uso)}, já descontando reembolsos e estornos.`,
      passosTitulo: 'Por categoria',
      passos: [...passos, { rot: 'Despesas do mês', v: D, total: true }],
      lista: { titulo: 'Maiores gastos', itens: maiores(gastos, 5, -1, 'Despesa') },
      fonte: fonteLanc(desp.length, month, ' do tipo Despesa'),
      notas: [
        notaVisao(visao),
        foraRotina > 0.004 ? `Inclui ${fmtMoney(foraRotina)} fora da rotina (anuais e extraordinários): ficam no total, mas não contam nas metas nem nas médias.` : '',
        'Pagamento de fatura, transferências entre contas e aplicações não entram, senão o mesmo gasto contaria duas vezes.',
      ],
      link: { href: links.despesas, rotulo: `Ver as ${plural(desp.length, 'despesa', 'despesas')}` },
    };
  }
  if (tipo === 'saldo') {
    return {
      ...base, valor: fmtMoney(R - D),
      oque: `O que sobrou (ou faltou) em ${mesTxt(month)}${usoTxt(uso)}: receitas menos despesas. Não é o saldo dos bancos; esse fica em Saldos.`,
      passos: [
        { rot: 'Receitas', v: R, cls: 'pos' },
        { rot: 'Despesas', v: -D },
        { rot: R - D >= 0 ? 'Sobrou' : 'Faltou', v: R - D, total: true },
      ],
      fonte: fonteLanc(tx.length, month),
      notas: [notaVisao(visao)],
      link: { href: links.todos, rotulo: 'Ver os lançamentos do mês' },
    };
  }
  // poupança
  return {
    ...base, valor: R ? fmtPct((R - D) / R) : '—',
    oque: 'Quanto da renda do mês sobrou: (receitas − despesas) ÷ receitas.',
    passos: [
      { rot: 'Receitas', v: R, cls: 'pos' },
      { rot: 'Despesas', v: -D },
      { rot: 'Sobra', v: R - D },
      { rot: 'Sobra ÷ receitas', txt: R ? fmtPct((R - D) / R) : '—', total: true },
    ],
    fonte: fonteLanc(tx.length, month),
    notas: ['Uma referência comum é guardar pelo menos 20% da renda. É uma conta sobre os dados da planilha, não recomendação financeira.'],
    link: { href: links.todos, rotulo: 'Ver os lançamentos do mês' },
  };
}

/** Projeção "fim do mês": o que já aconteceu + o que ainda está no Previsto. */
export function mesFim(tipo, c) {
  const { sum, pend, month, futuro, links } = c;
  const recP = pend.filter((i) => i.valor > 0);
  const despP = pend.filter((i) => i.valor < 0);
  const item = (i) => ({ rot: maskDesc(i.descricao, i.categoria || (i.valor > 0 ? 'Receita prevista' : 'Despesa prevista')), sub: [i.dia ? `dia ${i.dia}` : '', i.conta].filter(Boolean).join(' · '), v: i.valor });
  const recFim = sum.receitas + soma(recP, (i) => i.valor);
  const despFim = sum.despesas - soma(despP, (i) => i.valor);
  const rot = futuro ? 'Com o previsto' : 'Fim do mês';
  const ja = futuro ? 'Já lançado' : 'Já aconteceu';
  let passos;
  let valor;
  if (tipo === 'receitas') { passos = [{ rot: ja, v: sum.receitas }, ...recP.map(item), { rot, v: recFim, total: true }]; valor = recFim; }
  else if (tipo === 'despesas') { passos = [{ rot: ja, v: -sum.despesas }, ...despP.map(item), { rot, v: -despFim, total: true }]; valor = despFim; }
  else if (tipo === 'saldo') { passos = [{ rot: ja, v: sum.saldo }, ...pend.map(item), { rot, v: sum.saldo + soma(pend, (i) => i.valor), total: true }]; valor = sum.saldo + soma(pend, (i) => i.valor); }
  else {
    passos = [{ rot: `Receitas · ${rot.toLowerCase()}`, v: recFim, cls: 'pos' }, { rot: `Despesas · ${rot.toLowerCase()}`, v: -despFim },
      { rot: 'Sobra ÷ receitas', txt: recFim > 0 ? fmtPct((recFim - despFim) / recFim) : '—', total: true }];
  }
  return {
    titulo: `${{ receitas: 'Receitas', despesas: 'Despesas', saldo: 'Saldo', poupanca: 'Poupança' }[tipo]} · ${rot.toLowerCase()} · ${fmtMonthShort(month)}`,
    valor: tipo === 'poupanca' ? (recFim > 0 ? fmtPct((recFim - despFim) / recFim) : '—') : fmtMoney(valor),
    oque: 'Projeção: o que já entrou e saiu no mês mais o que ainda está no Previsto (salários, contas fixas, parcelas, faturas). O gasto do dia a dia que ainda vai acontecer não entra.',
    passos,
    fonte: 'Aba Previsto da planilha (itens ainda com status Previsto) e aba Lancamentos.',
    notas: ['Quando o lançamento real chega, o item sai do Previsto e o número se ajusta sozinho.'],
    link: { href: links.previsto, rotulo: 'Abrir o Previsto' },
  };
}

// ---------- Patrimônio ----------

const TIPOS_INVEST = new Set(['Investimento', 'Conta de investimento']);

export function patrimonio(parte, { accounts, invest, p, links }) {
  const contas = accounts.filter((a) => !TIPOS_INVEST.has(a.tipo) && a.saldo != null);
  const conf = contas.filter((a) => a.conferido);
  const semConf = contas.filter((a) => !a.conferido && Math.abs(a.saldo) > 0.004);
  const correntes = conf.filter((a) => a.tipo !== 'Cartão de crédito');
  const cartoes = conf.filter((a) => a.tipo === 'Cartão de crédito');
  const porPlat = grupos(invest.itens, (i) => i.plataforma || i.instituicao, (i) => i.saldo || 0, { max: 8 });
  const conta = (a) => ({ rot: a.nome, sub: a.saldoEm ? `conferido em ${dm(a.saldoEm)}` : '', v: a.saldo });
  const notaSem = semConf.length ? `Ficaram de fora (saldo ainda não conferido com o banco): ${semConf.map((a) => a.nome).join(', ')}.` : '';
  if (parte === 'investido') {
    return {
      titulo: 'Patrimônio · investimentos', valor: fmtMoney(p.investido),
      oque: 'Soma do saldo bruto de todas as aplicações (antes de IR e IOF), na última posição carregada de cada uma.',
      passosTitulo: 'Por banco ou corretora', passos: [...porPlat, { rot: 'Investimentos', v: p.investido, total: true }],
      fonte: `Aba Investimentos: ${plural(invest.itens.length, 'aplicação', 'aplicações')} com saldo. XP e Mercado Pago chegam pelo Open Finance; Tesouro, COE e cofrinhos, pelos prints mensais.`,
      link: { href: links.investimentos, rotulo: 'Abrir a carteira' },
    };
  }
  if (parte === 'contas') {
    return {
      titulo: 'Patrimônio · em contas', valor: fmtMoney(p.emConta),
      oque: 'Saldo de contas correntes, carteiras, vales e contas no exterior, só quando conferido com o banco.',
      passos: [...correntes.sort((a, b) => b.saldo - a.saldo).map(conta), { rot: 'Em contas', v: p.emConta, total: true }],
      fonte: 'Aba Contas, coluna Saldo conferido (extrato, print ou Open Finance).',
      notas: [notaSem], link: { href: links.contas, rotulo: 'Ver contas e saldos' },
    };
  }
  if (parte === 'faturas') {
    return {
      titulo: 'Patrimônio · faturas abertas', valor: fmtMoney(p.faturas),
      oque: 'O que já foi gasto nos cartões e ainda não foi pago, como o banco mostra (compras do ciclo e parcelas desta fatura). Entra negativo porque é dívida.',
      passos: [...cartoes.sort((a, b) => a.saldo - b.saldo).map(conta), { rot: 'Faturas abertas', v: p.faturas, total: true }],
      fonte: 'Aba Contas, coluna Saldo conferido dos cartões.',
      notas: ['Parcelas de meses seguintes ainda não estão aqui: aparecem no Previsto.', notaSem],
      link: { href: links.contas, rotulo: 'Ver contas e saldos' },
    };
  }
  return {
    titulo: 'Patrimônio', valor: fmtMoney(p.total),
    oque: 'Quanto vocês têm hoje: investimentos + dinheiro em conta − faturas de cartão abertas. Só entra saldo conferido com o banco.',
    passos: [
      { rot: 'Investimentos', v: p.investido },
      { rot: 'Em contas', v: p.emConta },
      { rot: 'Faturas abertas', v: p.faturas },
      { rot: 'Patrimônio', v: p.total, total: true },
    ],
    fonte: 'Abas Investimentos e Contas da planilha.',
    notas: ['Não entram imóveis, carros, FGTS nem dívidas de longo prazo.', notaSem],
    link: { href: links.investimentos, rotulo: 'Abrir a carteira' },
  };
}

// ---------- Uma conta, cartão ou benefício ----------

export function conta(a, { d, today, of, sinc, links }) {
  const cartao = a.tipo === 'Cartão de crédito';
  const doBanco = of && of.bancos ? of.bancos[`${a.banco} · ${a.titular}`] || of.bancos[a.banco] : null;
  const fonte = a.openFinance
    ? `Open Finance: dados do banco de ${sinc(doBanco || of?.sinc) || 'na última sincronização'}${of?.sinc ? `; a planilha importou ${sinc(of.sinc)}` : ''}. Atualiza sozinho às 6h, 12h e 18h; o banco às vezes manda com algumas horas de atraso.`
    : a.conferido
      ? `Conferido no extrato ou print de ${fmtDate(a.saldoEm)}${a.saldoEm ? ` (há ${plural(daysBetween(a.saldoEm, today), 'dia', 'dias')})` : ''}. Atualiza quando chega um extrato novo na pasta.`
      : 'Ainda não conferido com o banco: é a soma dos lançamentos desta conta na planilha. Pode estar diferente do app do banco.';
  const venc = cartao && a.diaVencimento ? `Vence todo dia ${a.diaVencimento}${a.diaFechamento ? `, fecha no dia ${a.diaFechamento}` : ''}.` : '';
  const oque = cartao
    ? (a.faturaPaga
      ? `A fatura conferida já foi paga em ${dm(a.faturaPaga)}. O valor fica vazio até chegar a próxima, para não mostrar uma dívida que já não existe.`
      : 'Fatura aberta, como o banco mostra: compras do ciclo atual e as parcelas que caem nesta fatura. Negativo é o que falta pagar.')
    : a.tipo === 'Benefício' ? 'Saldo do cartão benefício (vale).'
      : TIPOS_INVEST.has(a.tipo) ? 'Saldo da conta de investimento.'
        : `Saldo da conta ${a.tipo === 'Conta internacional' ? 'no exterior' : 'corrente'} no banco.`;
  // Últimos movimentos pela data real (na visão por pagamento, a compra no cartão tem dc), com
  // transferências e ajustes de saldo: sem eles a lista parecia parada nas contas de investimento.
  const TIPO_MOV = { 'Transferência': 'transferência', 'Saldo inicial': 'ajuste de saldo', Investimento: 'aplicação', Resgate: 'resgate', Reembolso: 'reembolso' };
  const ult = (d ? ultimosDaConta(d, a.nome) : [])
    .map((t) => ({ rot: maskDesc(t.s, TIPO_MOV[t.t] || t.c || 'Lançamento'), sub: `${dm(t.dc || t.d)} · ${TIPO_MOV[t.t] || t.c || '—'}`, v: t.v, cls: t.v > 0 ? 'pos' : '' }));
  // Rendimento de cada mês fechado x CDI (só quando a conta tem lançamento de rendimento).
  // Na conta corrente só quando ela mesma rende (ex.: Mercado Pago): proventos e juros que caem
  // nela (KNCR11, debêntures) não são rendimento do saldo e distorceriam o % do CDI.
  const rendDaConta = (d ? d.tx : []).filter((t) => t.a === a.nome && t.t === 'Receita' && t.c === 'Rendimentos');
  const rendeSaldo = TIPOS_INVEST.has(a.tipo) || (rendDaConta.length > 0 && rendDaConta.every((t) => /^rendimento/i.test(t.s || '')));
  const rend = d && !cartao && rendeSaldo ? rendimentoDaConta(d, a.nome, a.saldo, today) : [];
  const rendItens = rend.map((r) => ({
    rot: fmtMonthShort(r.mes),
    sub: r.pct == null ? 'sem saldo de referência' : `${fmtPct2(r.pct)} no mês${r.doCdi != null ? ` · ${Math.round(r.doCdi * 100)}% do CDI (${fmtPct2(r.cdi)})` : ''}`,
    v: r.v, cls: r.v > 0 ? 'pos' : '',
  }));
  return {
    titulo: a.nome, valor: a.saldo == null ? '—' : fmtMoney(a.saldo),
    oque: [oque, venc].filter(Boolean).join(' '),
    passos: [
      { rot: 'Banco', txt: a.banco || '—' },
      { rot: 'Tipo', txt: a.tipo },
      { rot: 'Titular', txt: a.titular || '—' },
      { rot: 'Saldo', sub: a.conferido ? `conferido ${dm(a.saldoEm)}` : 'calculado pela planilha', v: a.saldo, total: true },
    ],
    passosTitulo: 'Resumo',
    listas: [rendItens.length ? { titulo: 'Rendimento por mês', itens: rendItens } : null, { titulo: 'Últimos movimentos', itens: ult }],
    fonte,
    notas: [rendItens.length ? 'Rendimento x CDI: o rendimento lançado no mês dividido pelo saldo no começo dele (saldo de hoje menos o que entrou e saiu desde então). Até novembro de 2026 parte dos rendimentos entrou como ajuste de saldo; desde dezembro entra um lançamento por mês, no dia 1º. Juros, cupons e proventos pagos na conta corrente não entram aqui.' : '',
      a.moeda && a.saldoMoeda != null ? `Em ${a.moeda}: ${a.saldoMoeda}. O valor em reais usa a cotação da última carga.` : '',
      a.movimentos ? `${plural(a.movimentos, 'movimento', 'movimentos')} nos últimos 90 dias (define a ordem da lista).` : ''],
    link: { href: links.conta, rotulo: 'Ver os lançamentos desta conta' },
  };
}

export function grupoContas(g, xs, { links }) {
  const total = soma(xs, (a) => a.saldo || 0);
  return {
    titulo: g.titulo, valor: fmtMoney(total),
    oque: g.tipos.includes('Cartão de crédito')
      ? 'Soma das faturas abertas de todos os cartões, como cada banco mostra (com as parcelas que caem nelas).'
      : `Soma dos saldos de ${g.titulo.toLowerCase()}.`,
    passos: [...xs.map((a) => ({ rot: a.nome, sub: a.saldo == null ? 'sem valor (fatura já paga)' : a.conferido ? `conferido ${dm(a.saldoEm)}` : 'calculado', v: a.saldo })), { rot: 'Total', v: total, total: true }],
    fonte: 'Aba Contas da planilha.',
    link: { href: links.contas, rotulo: 'Ver contas e saldos' },
  };
}

// ---------- Contas a pagar e lembretes ----------

export function conta_a_pagar(b) {
  const f = b.exata;
  const fonte = f
    ? 'Fatura fechada que o banco mandou pelo Open Finance (aba Faturas OF). Valor e vencimento exatos.'
    : b.fatura
    ? `Fatura do cartão conferida em ${dm(b.saldoEm)} (aba Contas). Vence no dia cadastrado no cartão.`
    : 'Aba Previsto da planilha. Contas variáveis (luz, água, gás) usam a média dos últimos meses até a conta real chegar.';
  return {
    titulo: b.fatura ? b.descricao : maskDesc(b.descricao, b.categoria || 'Conta prevista'),
    valor: b.valor == null ? '—' : fmtMoney(b.valor),
    oque: f ? 'Fatura já fechada: é exatamente o que o banco vai cobrar neste vencimento.'
      : b.fatura ? 'Valor da fatura aberta que vence nesta data, como o banco mostra.' : 'Conta prevista para esta data.',
    passos: [
      { rot: 'Vencimento', txt: fmtDate(b.data) },
      { rot: 'Conta', txt: b.conta || '—' },
      b.categoria ? { rot: 'Categoria', txt: b.categoria } : null,
      f?.fecha ? { rot: 'Fechou em', txt: fmtDate(f.fecha) } : null,
      f?.minimo ? { rot: 'Pagamento mínimo', txt: fmtMoney(f.minimo) } : null,
      f?.encargos ? { rot: 'Encargos', txt: `${fmtMoney(f.encargos)}${f.tiposEncargo ? ` (${f.tiposEncargo})` : ''}` } : null,
      f?.pago && f.pago < f.total - 0.01 ? { rot: 'Já pago', txt: fmtMoney(f.pago) } : null,
      { rot: 'Situação', txt: b.pago ? `paga${b.pagoPor ? ` (${b.pagoPor === 'extrato' ? 'veio no extrato' : b.pagoPor === 'banco' ? 'o banco registrou o pagamento' : b.pagoPor.split('@')[0]})` : ''}` : b.dias < 0 ? `atrasada ${plural(-b.dias, 'dia', 'dias')}` : b.dias === 0 ? 'vence hoje' : `vence em ${plural(b.dias, 'dia', 'dias')}` },
    ],
    passosTitulo: 'Detalhes',
    fonte,
    notas: [f?.encargos ? 'Encargos são juros, IOF, multa ou tarifas cobrados nesta fatura: vale conferir.' : null,
      '"Paguei" marca como paga para os dois; o extrato confirma depois.'].filter(Boolean),
  };
}

export function lembrete(l) {
  return {
    titulo: maskDesc(l.item, l.tipo || 'Lembrete'), valor: l.valor == null ? '—' : fmtMoney(l.valor),
    oque: 'Valor de referência do lembrete (o da última vez ou o estimado).',
    passos: [
      { rot: 'Vence', txt: fmtDate(l.vence) },
      { rot: 'Repete', txt: !l.repete ? 'uma vez' : l.repete === 12 ? 'todo ano' : l.repete === 1 ? 'todo mês' : `a cada ${l.repete} meses` },
      l.feitoEm ? { rot: 'Último feito', txt: fmtDate(l.feitoEm) } : null,
    ],
    passosTitulo: 'Detalhes',
    fonte: 'Aba Lembretes da planilha.',
    notas: [l.como ? `Como fazer: ${maskDesc(l.como, '')}` : ''],
  };
}

// ---------- Metas e aporte ----------

export function meta(m, { d, month, ritmo, modo, links }) {
  const cats = new Set(m.categorias);
  const tx = txDoMes(d, month).filter((t) => t.t === 'Despesa' && !t.x && cats.has(t.c) && (m.uso === 'Todos' || t.u === m.uso));
  const resta = (m.valor || 0) - m.gasto;
  return {
    titulo: `Meta · ${m.nome}`, valor: `${fmtMoney(m.gasto)}${m.valor ? ` de ${fmtMoney(m.valor)}` : ''}`,
    oque: `Soma das despesas de ${[...cats].join(', ')}${m.uso !== 'Todos' ? ` com uso ${m.uso}` : ''} em ${mesTxt(month)}, comparada com a meta.`,
    passosTitulo: 'Por categoria',
    passos: [
      ...grupos(tx, (t) => t.c, (t) => -t.v),
      { rot: 'Gasto', v: m.gasto, total: true },
      m.valor ? { rot: 'Meta', v: m.valor } : null,
      m.valor ? { rot: resta >= 0 ? 'Resta' : 'Passou', v: resta, cls: resta >= 0 ? 'pos' : 'neg' } : null,
      m.valor && modo !== 'pagamento' && ritmo > 0 && ritmo < 1 ? { rot: 'Ritmo do mês', sub: 'quanto do mês já passou', txt: fmtPctRef(ritmo) } : null,
      m.proximo > 0.004 ? { rot: 'Já no cartão para o mês seguinte', v: m.proximo } : null,
    ],
    lista: { titulo: 'Maiores gastos', itens: maiores(tx, 5, -1, 'Despesa') },
    fonte: 'Meta na aba Metas; gastos na aba Lancamentos.',
    notas: [modo === 'pagamento' ? 'Pela data de pagamento: compra no cartão conta no mês em que a fatura vence. "Perto do limite" é chegar a 90% da meta.'
      : 'Pela data da compra. "Acima do ritmo" é gastar mais rápido que o mês anda.', 'Anuais e extraordinários (IPVA, seguro) não contam nas metas.'],
    link: { href: links.meta, rotulo: `Ver os ${plural(tx.length, 'lançamento', 'lançamentos')}` },
  };
}

export function metasCasal(casal, { month, links }) {
  const g = soma(casal, (m) => m.gasto);
  const v = soma(casal, (m) => m.valor);
  return {
    titulo: `Metas do casal · ${fmtMonthShort(month)}`, valor: `${fmtMoney(g)} de ${fmtMoney(v)}`,
    oque: 'Soma do que já foi gasto em cada meta do casal, comparada com a soma das metas.',
    passos: [...casal.map((m) => ({ rot: m.nome, sub: `meta ${fmtMoney(m.valor)}`, v: m.gasto })), { rot: 'Gasto', v: g, total: true }, { rot: 'Metas somadas', v }],
    fonte: 'Abas Metas e Lancamentos.',
    link: { href: links.metas, rotulo: 'Ver todas as metas' },
  };
}

export function aporte(a, { month, pend, links }) {
  const falta = soma(pend || [], (i) => i.valor);
  return {
    titulo: `Aporte · ${fmtMonthShort(month)}`, valor: fmtMoney(pend ? a.sobra + falta : a.sobra),
    oque: 'Quanto da renda sobra para investir: salários e outras receitas (sem rendimentos dos investimentos) menos as despesas do mês.',
    passos: [
      { rot: 'Renda', sub: 'sem rendimentos e sem venda de imóvel', v: a.renda, cls: 'pos' },
      { rot: 'Despesas', v: -a.despesas },
      { rot: 'Sobra até agora', v: a.sobra, total: !pend },
      pend ? { rot: 'Ainda previsto no mês', sub: plural(pend.length, 'item do Previsto', 'itens do Previsto'), v: falta } : null,
      pend ? { rot: 'Sobra no fim do mês', v: a.sobra + falta, total: true } : null,
      { rot: 'Meta de aporte', v: a.meta },
      a.aplicado != null ? { rot: 'Aplicado de fato no mês', sub: 'transferências para investimentos', v: a.aplicado } : null,
    ],
    fonte: 'Lançamentos do mês; meta em Parametros › Meta de aporte mensal.',
    notas: ['É uma conta sobre os dados da planilha, não recomendação de investimento.'],
    link: { href: links.todos, rotulo: 'Ver os lançamentos do mês' },
  };
}

export function livre(L) {
  const totalFat = soma(L.faturas, (f) => f.valor);
  return {
    titulo: 'Dinheiro livre para investir', valor: fmtMoney(L.livre),
    oque: `Quanto do dinheiro nas contas correntes pode ir para investimento hoje sem o saldo ficar abaixo do colchão até ${dm(L.horizonte)}, quando entram salário e aluguel.`,
    passos: [
      { rot: 'Hoje nas contas correntes', sub: L.contas.map((c) => c.nome).join(' · '), v: L.caixa },
      { rot: `Entradas previstas até ${dm(L.horizonte)}`, v: L.entradas, cls: 'pos' },
      { rot: 'Saídas previstas fora do cartão', v: L.saidas },
      ...L.faturas.map((f) => ({ rot: `Fatura ${f.conta.replace(/ Cart[aã]o$/i, '')}`, sub: `vence ${dm(f.venc)}${f.estimada ? ' · inclui estimativa' : ''}`, v: -f.valor })),
      { rot: 'Gastos do dia a dia', sub: 'média dos últimos 90 dias', v: -L.diaADia },
      { rot: `Ponto mais baixo (${dm(L.dataMinimo)})`, v: L.minimo, total: true },
      { rot: 'Colchão', v: -L.colchao },
      { rot: 'Livre (arredondado para baixo, de R$ 100 em R$ 100)', v: L.livre, total: true },
    ],
    fonte: 'Saldos conferidos (aba Contas), aba Previsto e a média de gastos dos lançamentos.',
    notas: [totalFat ? 'Fatura com estimativa: a conferida no banco mais as compras à vista que ainda devem entrar até o fechamento (pela média).' : '',
      'Ficam de fora Wise e Avenue, vales e aplicações. O colchão muda em Parametros › Colchão nas contas. Não é recomendação de investimento.'],
  };
}

// ---------- Relatórios ----------

export function categoria(cat, { d, month, uso, tipo, total, links }) {
  const rec = tipo === 'Receita';
  const sinal = rec ? 1 : -1;
  const tx = txDoMes(d, month).filter((t) => t.t === tipo && t.c === cat.categoria && doUso(uso)(t));
  const subs = grupos(tx, (t) => t.sb || 'Sem subcategoria', (t) => sinal * t.v);
  return {
    titulo: `${cat.categoria} · ${fmtMonthShort(month)}`, valor: fmtMoney(cat.total),
    oque: `Soma ${rec ? 'das receitas' : 'das despesas'} da categoria ${cat.categoria} em ${mesTxt(month)}${usoTxt(uso)}.`,
    passosTitulo: subs.length > 1 ? 'Por subcategoria' : 'Resumo',
    passos: [
      ...(subs.length > 1 ? subs : []),
      { rot: 'Total da categoria', v: cat.total, total: true },
      { rot: `Parte do total de ${rec ? 'receitas' : 'despesas'}`, txt: fmtPct(total ? cat.total / total : 0) },
      cat.media ? { rot: 'Média dos 3 meses anteriores', sub: 'sem anuais e extraordinários', v: cat.media } : null,
      cat.variacao != null ? { rot: 'Variação contra a média', txt: `${cat.variacao > 0 ? '+' : ''}${fmtPct(cat.variacao)}` } : null,
    ],
    lista: { titulo: rec ? 'Maiores entradas' : 'Maiores gastos', itens: maiores(tx, 5, sinal, cat.categoria) },
    fonte: fonteLanc(tx.length, month, ` em ${cat.categoria}`),
    link: { href: links.cat, rotulo: rec ? 'Ver os lançamentos' : 'Abrir a categoria' },
  };
}

export function periodo(tipo, a, { links }) {
  const { tot, reais } = a;
  const nomes = { entradas: 'Entradas', saidas: 'Saídas', resultado: tot.resultado >= 0 ? 'Sobrou' : 'Faltou', taxa: 'Taxa de poupança' };
  const valorDe = (l) => (tipo === 'entradas' ? l.entradas : tipo === 'saidas' ? -l.saidas : l.resultado);
  const passos = tipo === 'taxa'
    ? [{ rot: 'Entradas', v: tot.entradas, cls: 'pos' }, { rot: 'Saídas', v: -tot.saidas }, { rot: 'Resultado', v: tot.resultado }, { rot: 'Resultado ÷ entradas', txt: fmtPct(tot.taxa), total: true }]
    : [...reais.map((l) => ({ rot: fmtMonthShort(l.mes), sub: l.estado === 'parcial' ? 'em andamento' : '', v: valorDe(l) })),
      { rot: nomes[tipo], v: tipo === 'saidas' ? -tot.saidas : tipo === 'resultado' ? tot.resultado : tot.entradas, total: true }];
  return {
    titulo: `${nomes[tipo]} · ${a.p.label}`,
    valor: tipo === 'taxa' ? fmtPct(tot.taxa) : fmtMoney(tipo === 'entradas' ? tot.entradas : tipo === 'saidas' ? tot.saidas : Math.abs(tot.resultado)),
    oque: `${nomes[tipo]} em ${a.p.nome}, somando mês a mês.`,
    passosTitulo: tipo === 'taxa' ? 'Conta' : 'Mês a mês',
    passos,
    fonte: 'Aba Lancamentos da planilha.',
    notas: ['Entradas sem venda de imóvel; reembolsos abatem as saídas; transferências, aplicações e pagamento de fatura não entram.',
      tot.rendimentos ? `Rendimentos dos investimentos nas entradas: ${fmtMoney(tot.rendimentos)}.` : ''],
    link: { href: links.todos, rotulo: 'Ver os lançamentos' },
  };
}

export function previstoMes(m, { atual, links, so }) {
  const item = (i) => ({ rot: maskDesc(i.descricao, i.categoria || (i.valor > 0 ? 'Receita prevista' : 'Despesa prevista')), sub: [i.dia ? `dia ${i.dia}` : '', i.conta].filter(Boolean).join(' · '), v: i.valor });
  // Coluna do gráfico de receitas ou de despesas: só os itens daquele lado.
  if (so) {
    const rec = so === 'Receita';
    const itens = m.pendentes.filter((i) => (rec ? i.valor > 0 : i.valor < 0)).sort((a, b) => (rec ? b.valor - a.valor : a.valor - b.valor));
    return {
      titulo: `${rec ? 'Receitas previstas' : 'Despesas fixas previstas'} · ${fmtMonth(m.mes)}`, valor: fmtMoney(rec ? m.rec : m.desp),
      oque: rec ? 'Salários, 13º e outras entradas cadastradas para o mês.' : 'Contas fixas, parcelas, anuais e faturas de compras já feitas que vencem no mês. Não inclui o gasto do dia a dia.',
      lista: { titulo: `Itens (${itens.length})`, itens: itens.slice(0, 20).map(item) },
      fonte: 'Aba Previsto da planilha (e, na visão por pagamento, as compras de cartão já feitas que vencem nesse mês).',
      notas: [itens.length > 20 ? `Mostrando os 20 maiores de ${itens.length}.` : '', rec ? '' : 'Contas variáveis usam a média dos últimos meses.'],
    };
  }
  const itens = [...m.pendentes].sort((a, b) => b.valor - a.valor);
  return {
    titulo: `Previsto · ${fmtMonth(m.mes)}`, valor: fmtMoney(m.saldo),
    oque: `${atual ? 'O que ainda falta entrar e sair até o fim do mês' : 'O que está previsto para o mês'}: salários, contas fixas, parcelas e faturas já feitas. Não inclui o gasto do dia a dia.`,
    passos: [{ rot: 'Receitas previstas', v: m.rec, cls: 'pos' }, { rot: 'Despesas previstas', v: -m.desp }, { rot: 'Saldo previsto', v: m.saldo, total: true }],
    passosTitulo: 'Conta',
    lista: { titulo: `Itens (${itens.length})`, itens: itens.slice(0, 15).map(item) },
    fonte: 'Aba Previsto da planilha (e, na visão por pagamento, as compras de cartão já feitas que vencem nesse mês).',
    notas: [itens.length > 15 ? `Mostrando os 15 maiores de ${itens.length}.` : '', 'Contas variáveis usam a média dos últimos meses.'],
    link: links.previsto ? { href: links.previsto, rotulo: 'Abrir o Previsto' } : null,
  };
}

/** Coluna do patrimônio projetado: como o mês sai do anterior. */
export function patrimonioMes(l, { modo, media, mediaRend }) {
  const passos = l.ehAtual
    ? [{ rot: 'Patrimônio hoje', sub: 'investimentos + contas − faturas', v: l.inicio },
      { rot: 'O que ainda falta no mês', sub: 'receitas − despesas previstas até o fim do mês', v: l.soma, cls: l.soma >= 0 ? 'pos' : '' }]
    : [{ rot: 'Patrimônio no início do mês', sub: 'fim do mês anterior', v: l.inicio },
      { rot: 'Receitas', sub: modo === 'media' ? `previstas + rendimentos médios (${fmtMoney(mediaRend)})` : 'previstas', v: l.rec, cls: 'pos' },
      { rot: 'Despesas', sub: l.usouMedia ? `gasto médio real dos últimos 3 meses (${fmtMoney(media)}), maior que as contas fixas` : 'contas fixas previstas', v: -l.desp }];
  return {
    titulo: `Patrimônio projetado · ${fmtMonth(l.mes)}`, valor: fmtMoney(l.acc),
    oque: l.ehAtual ? 'Patrimônio conferido hoje mais o que ainda falta entrar e sair até o fim deste mês.'
      : 'Patrimônio do fim do mês anterior mais o saldo do mês (receitas menos despesas).',
    passos: [...passos, { rot: 'Patrimônio no fim do mês', v: l.acc, total: true }],
    passosTitulo: 'Conta',
    fonte: 'Patrimônio de hoje: aba Contas e Investimentos. Meses seguintes: aba Previsto'
      + (modo === 'media' ? ', média real dos últimos 3 meses (sem extraordinários e anuais) e rendimentos médios dos investimentos.' : '.'),
    notas: ['É uma projeção: os investimentos podem render mais ou menos, e gastos fora do previsto mudam a conta.',
      modo === 'media' ? '"Com gasto médio" usa o maior entre as contas fixas e a média real, porque o gasto do dia a dia não está no Previsto.' : '"Só o previsto" não inclui o gasto do dia a dia nem os rendimentos.'],
  };
}

// ---------- Investimentos ----------

export function carteira(tipo, itens, { links }) {
  const total = soma(itens, (i) => i.saldo || 0);
  const rend = soma(itens, (i) => (i.saldo || 0) - (i.aplicado || 0));
  if (tipo === 'rendimento') {
    const top = [...itens].map((i) => ({ rot: i.produto, sub: i.plataforma || i.instituicao, v: (i.saldo || 0) - (i.aplicado || 0) }))
      .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    return {
      titulo: 'Rendimento acumulado', valor: fmtMoney(rend),
      oque: 'Saldo bruto de hoje menos o valor aplicado, somando todas as aplicações. É o que a carteira já rendeu desde cada aplicação, antes de IR.',
      passos: [{ rot: 'Saldo bruto', v: total }, { rot: 'Valor aplicado', v: -soma(itens, (i) => i.aplicado || 0) }, { rot: 'Rendimento', v: rend, total: true }],
      passosTitulo: 'Conta',
      lista: { titulo: 'Quem mais rendeu', itens: top.slice(0, 8) },
      fonte: 'Aba Investimentos: colunas Valor aplicado e Saldo bruto.',
      notas: ['Aplicações com reaplicações ou resgates parciais podem distorcer o "aplicado". A rentabilidade mês a mês fica no card Rentabilidade.'],
    };
  }
  return {
    titulo: 'Patrimônio investido', valor: fmtMoney(total),
    oque: 'Soma do saldo bruto de todas as aplicações, na última posição de cada uma.',
    passosTitulo: 'Por banco ou corretora',
    passos: [...grupos(itens, (i) => i.plataforma || i.instituicao, (i) => i.saldo || 0, { max: 8 }), { rot: 'Total', v: total, total: true }],
    fonte: 'Aba Investimentos. XP e Mercado Pago chegam pelo Open Finance; Tesouro, COE e cofrinhos, pelos prints mensais.',
    link: links && links.liquidez ? { href: links.liquidez, rotulo: 'Ver quando dá para resgatar' } : null,
  };
}

export function aplicacao(i) {
  const rend = i.aplicado == null ? null : (i.saldo || 0) - i.aplicado;
  return {
    titulo: i.produto, valor: fmtMoney(i.saldo),
    oque: 'Saldo bruto da aplicação (antes de IR e IOF) na data da última posição.',
    passos: [
      { rot: 'Onde', txt: [i.plataforma, i.instituicao && i.instituicao !== i.plataforma ? `emissor ${i.instituicao}` : ''].filter(Boolean).join(' · ') || '—' },
      { rot: 'Titular', txt: i.titular || '—' },
      { rot: 'Taxa', txt: i.taxa || '—' },
      i.dataAplicacao ? { rot: 'Aplicado em', txt: fmtDate(i.dataAplicacao) } : null,
      { rot: 'Valor aplicado', v: i.aplicado },
      rend != null ? { rot: 'Rendimento', v: rend, cls: rend >= 0 ? 'pos' : 'neg' } : null,
      { rot: 'Saldo bruto', sub: i.dataSaldo ? `posição de ${fmtDate(i.dataSaldo)}` : '', v: i.saldo, total: true },
      { rot: 'Se resgatar hoje', sub: i.isento ? 'isento de IR' : 'já sem IR e IOF (estimado)', ...(i.liquidoHoje == null ? { txt: 'só no vencimento' } : { v: i.liquidoHoje }) },
      { rot: 'Liquidez', txt: `${i.liquidez || '—'}${i.vencimento ? ` · vence ${fmtDate(i.vencimento)}` : ''}` },
      { rot: 'Garantia do FGC', txt: i.fgc ? 'sim' : 'não' },
    ],
    passosTitulo: 'Detalhes',
    fonte: 'Aba Investimentos da planilha (posição do extrato, print ou Open Finance).',
    notas: [i.veredito ? `Análise: ${i.veredito}.` : '', 'Não é recomendação de investimento; a decisão é de vocês.'],
  };
}

export function liquidez(rot, oque, grupos_, total) {
  return {
    titulo: rot, valor: fmtMoney(total), oque,
    passos: [...grupos_, { rot: 'Total', v: total, total: true }],
    fonte: 'Aba Investimentos: liquidez, vencimento e valor líquido estimado de cada aplicação.',
  };
}

// ---------- Um lançamento ----------

export function lancamento(t, { links }) {
  const rec = t.t === 'Receita';
  const reemb = !rec && t.v > 0;
  return {
    titulo: maskDesc(t.s, t.c || 'Lançamento'),
    valor: fmtMoney(rec ? t.v : -t.v),
    oque: reemb ? 'Reembolso ou estorno: entra como despesa positiva e abate o gasto do mês.'
      : rec ? (naoRenda(t) ? 'Receita que não conta como renda do mês (venda de imóvel, doação ou extraordinária).' : 'Receita do mês.')
        : t.x ? `Despesa ${t.x === 'A' ? 'anual' : 'extraordinária'}: conta no total do mês, mas fica fora das metas e das médias.` : 'Despesa do mês.',
    passos: [
      { rot: 'Data', txt: fmtDate(t.dc || t.d) },
      t.dc ? { rot: 'Conta no mês de', sub: 'vencimento da fatura', txt: fmtDate(t.d) } : null,
      { rot: 'Conta ou cartão', txt: t.a || '—' },
      { rot: 'Categoria', txt: [t.c, t.sb].filter(Boolean).join(' › ') || '—' },
      { rot: 'Uso', txt: t.u || '—' },
      { rot: 'Valor na planilha', v: t.v },
    ],
    passosTitulo: 'Detalhes',
    fonte: 'Aba Lancamentos da planilha (Open Finance, extrato, print ou lançamento manual).',
    notas: ['Categoria, descrição ou uso errado? Toque no lápis ao lado do valor para corrigir.'],
    link: links && links.conta ? { href: links.conta, rotulo: 'Ver os lançamentos desta conta' } : null,
  };
}

// ---------- Objetivos ----------

export function objetivo(o) {
  const ate = o.data ? fmtDate(o.data) : null;
  return {
    titulo: o.nome, valor: fmtMoney(o.guardado),
    oque: o.alvo
      ? `Quanto já está guardado para este objetivo${ate ? `, que vai até ${ate}` : ''}: ${Math.round((o.pct || 0) * 100)}% de ${fmtMoney(o.alvo)}.`
      : 'Quanto já está guardado para este objetivo (ainda sem valor alvo).',
    passos: [
      ...o.investimentos.map((i) => ({ rot: i.produto, sub: i.instituicao || '', v: i.saldo })),
      ...(o.aParte ? [{ rot: 'Guardado à parte', sub: 'fora da carteira', v: o.aParte }] : []),
      { rot: 'Guardado', v: o.guardado, total: true },
      ...(o.alvo ? [{ rot: 'Falta', v: o.falta }] : []),
    ],
    fonte: 'Aba Objetivos (valor alvo, data e guardado à parte) e aba Investimentos (saldo das aplicações com este nome na coluna Objetivo).',
    notas: [
      o.porMes ? `${fmtMoney(o.falta)} em ${o.meses} ${o.meses === 1 ? 'mês' : 'meses'} (contando este) = ${fmtMoney(o.porMes)} por mês, sem contar o rendimento, que ajuda.` : '',
      o.preso > 0.004 ? `${fmtMoney(o.preso)} estão em aplicações que só vencem depois da data alvo: ou espera, ou vende antes pelo preço do dia.` : '',
    ].filter(Boolean),
  };
}

export function objetivosMes(lista) {
  const xs = lista.filter((o) => o.porMes);
  const total = xs.reduce((s, o) => s + o.porMes, 0);
  return {
    titulo: 'Objetivos', valor: fmtMoney(total),
    oque: 'Quanto guardar por mês para chegar a todos os objetivos com data no prazo.',
    passos: [...xs.map((o) => ({ rot: o.nome, sub: `faltam ${fmtMoney(o.falta)} em ${o.meses} ${o.meses === 1 ? 'mês' : 'meses'}`, v: o.porMes })), { rot: 'Por mês', v: total, total: true }],
    fonte: 'Aba Objetivos e aba Investimentos.',
    notas: ['Conta sem rendimento: com o dinheiro aplicado, o valor necessário fica um pouco menor.'],
  };
}

// ---------- Lista simples (painel do Início) ----------

export function lista(titulo, oque, passos, total, fonte) {
  return {
    titulo, valor: fmtMoney(total), oque,
    passos: passos.length ? [...passos, { rot: 'Total', v: total, total: true }] : [{ rot: 'Nada até agora', v: 0 }],
    fonte,
  };
}
