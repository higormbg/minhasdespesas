// Aba "Análise": saúde financeira da casa.
// Tudo é calculado no aparelho, a partir do mesmo snapshot das outras telas.
// Ideia central: como somos CLT, a pergunta é quanto do custo de vida o SALÁRIO cobre
// sozinho, e por quantos meses a reserva aguenta se uma das rendas parar.

import {
  esc, fmtMoney as fmtCent, fmtMoneyShort as fmtMoney, fmtPct, fmtPctRef, isHidden, maskDesc, fmtMonthShort, icon, badge,
} from './ui.js?v=1.30.1';
import { vBars, stacked } from './graficos.js?v=1.30.1';

// ---------- Parâmetros (referências de mercado; ajustáveis aqui) ----------

export const REFS = Object.freeze({
  META_POUPANCA: 0.20, // guardar ao menos 20% da renda do trabalho
  MESES_RESERVA_CLT: 6, // reserva de emergência usual para CLT
  MESES_RESERVA_FOLGA: 12, // folga para quando uma renda pesa muito mais que a outra
  SEGURO_TETO: 2518.65, // parcela máxima do seguro-desemprego em 2026 (MTE)
  SEGURO_FAIXA_MAX: 3703.99, // salário médio a partir do qual a parcela é o teto
  SEGURO_PARCELAS_SEM_DATA: 5, // sem data de admissão na planilha, supõe 24 meses ou mais
  JANELA: 6, // meses fechados usados para o "mês típico"
});

// Natureza padrão das categorias. A planilha (Categorias › Natureza) manda; isto é só o plano B.
const ESSENCIAIS = new Set(['Alimentação', 'Casa', 'Mercado', 'Saúde', 'Seguros', 'Transporte', 'Pets', 'Educação', 'Impostos e Taxas', 'Trabalho']);

// POF/IBGE 2017-2018, famílias com renda acima de 25 salários mínimos (% da despesa total).
const POF = [
  { label: 'Alimentação', cats: ['Alimentação', 'Mercado', 'Bares e restaurantes'], ref: 0.076 },
  { label: 'Moradia', cats: ['Casa'], ref: 0.226 },
];

// ---------- Utilitários ----------

const mediana = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const soma = (xs) => xs.reduce((s, x) => s + x, 0);

/** Dias até o dinheiro cair: 0 = hoje (diária), n = D+n, null = só no vencimento. */
export function prazoResgate(i) {
  const l = String(i.liquidez || '');
  if (/di[aá]ria|imediat|d\+0/i.test(l)) return 0;
  const m = /d\+(\d+)/i.exec(l);
  return m ? Number(m[1]) : null;
}

/** De quem é uma receita prevista: pelo nome na descrição; senão, pelo titular da conta. */
function pessoaDe(item, titular) {
  if (/higor/i.test(item.descricao || '')) return 'Higor';
  if (/[âa]ngela/i.test(item.descricao || '')) return 'Ângela';
  const t = titular[item.conta];
  return t === 'Higor' || t === 'Ângela' ? t : 'Comum';
}

/** Parcela do seguro-desemprego a partir da média salarial (tabela 2026). */
function parcelaSeguro(media) {
  if (media <= 0) return 0;
  if (media > REFS.SEGURO_FAIXA_MAX) return REFS.SEGURO_TETO;
  const v = media <= 2222.17 ? media * 0.8 : 1777.74 + (media - 2222.17) * 0.5;
  return Math.min(Math.max(v, 1621), REFS.SEGURO_TETO);
}

// ---------- Seguro-desemprego (Lei 7.998/90 e Res. CODEFAT) ----------

const DIA = 86400000;
const t = (iso) => Date.parse(`${iso}T12:00:00Z`);
const isoDe = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Soma k meses a uma data ISO (dia limitado ao fim do mês). */
// As simulações da aposentadoria pedem as mesmas datas milhares de vezes: guarda o resultado.
const cacheMeses = new Map();
function addMeses(iso, k) {
  const chave = `${iso}|${k}`;
  let r = cacheMeses.get(chave);
  if (r === undefined) {
    const [y, m, d] = iso.split('-').map(Number);
    const ult = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
    r = isoDe(Date.UTC(y, m - 1 + k, Math.min(d, ult), 12));
    if (cacheMeses.size > 20000) cacheMeses.clear();
    cacheMeses.set(chave, r);
  }
  return r;
}
/** Meses trabalhados dentro de [de, ate]: dias somados; sobra de 15 dias ou mais conta como mês. */
function mesesNoPeriodo(vinculos, de, ate) {
  const dias = soma(vinculos.map((v) => Math.max(0, (Math.min(t(v.fim), t(ate)) - Math.max(t(v.ini), t(de))) / DIA + 1)));
  return Math.floor(dias / 30) + (dias % 30 >= 15 ? 1 : 0);
}

/**
 * Parcelas do seguro se a pessoa fosse dispensada na data `dia`.
 * 1º pedido: 12 meses de salário nos últimos 18; 2º: 9 nos últimos 12; 3º em diante: os 6 meses
 * anteriores. Do 2º pedido em diante, só 16 meses depois da dispensa que gerou o seguro anterior.
 * Parcelas pelos meses trabalhados nos últimos 36: 3 (só do 2º pedido em diante), 4 (12 a 23), 5 (24+).
 */
function seguroNaData(p, dia) {
  const vinculos = [{ ini: p.admissao, fim: dia }];
  if (p.anteriorFim) vinculos.push({ ini: p.anteriorInicio || addMeses(dia, -40), fim: p.anteriorFim });
  const n = p.pedidos;
  const [janela, minimo] = n === 0 ? [18, 12] : n === 1 ? [12, 9] : [6, 6];
  const naJanela = mesesNoPeriodo(vinculos, addMeses(dia, -janela), dia);
  const carencia = n > 0 && p.ultimoSeguro && dia < addMeses(p.ultimoSeguro, 16);
  const em36 = mesesNoPeriodo(vinculos, addMeses(dia, -36), dia);
  const parcelas = carencia || naJanela < minimo ? 0 : em36 >= 24 ? 5 : em36 >= 12 ? 4 : n > 0 ? 3 : 0;
  return { parcelas, naJanela, minimo, janela, em36, carencia };
}

export function seguroDe(pessoa, perfil, today) {
  const p = {
    admissao: perfil?.admissao?.[pessoa], pedidos: perfil?.pedidosSeguro?.[pessoa] ?? 0,
    anteriorInicio: perfil?.anteriorInicio?.[pessoa], anteriorFim: perfil?.anteriorFim?.[pessoa], ultimoSeguro: perfil?.ultimoSeguro?.[pessoa],
  };
  if (!p.admissao) return { pessoa, semData: true, parcelas: REFS.SEGURO_PARCELAS_SEM_DATA };
  const hoje = seguroNaData(p, today);
  // Projeção: em que mês passa a ter direito e quando chega a 5 parcelas (continuando no emprego).
  let direitoEm = null;
  let cincoEm = null;
  for (let k = 1; k <= 36 && (!direitoEm || !cincoEm); k++) {
    const dia = addMeses(today, k);
    const s = seguroNaData(p, dia);
    if (!hoje.parcelas && !direitoEm && s.parcelas) direitoEm = { mes: dia.slice(0, 7), parcelas: s.parcelas };
    if (s.parcelas === 5 && !cincoEm) cincoEm = dia.slice(0, 7);
  }
  return { pessoa, ...hoje, pedidos: p.pedidos, direitoEm, cincoEm: hoje.parcelas === 5 ? null : cincoEm };
}

/** Meses até a reserva acabar. Infinity quando a renda que sobra cobre o custo. */
function folego({ reserva, renda, custo, seguros = [] }) {
  let r = reserva;
  for (let m = 0; m < 600; m++) {
    const falta = custo - renda - soma(seguros.map((x) => (m < x.parcelas ? x.valor : 0)));
    if (falta > 0 && r < falta) return m + r / falta;
    r -= falta;
  }
  return Infinity;
}

// ---------- Cálculo ----------

export function analisar(d, today) {
  const atual = today.slice(0, 7);
  const titular = Object.fromEntries((d.accounts || []).map((a) => [a.nome, a.titular]));
  const natCfg = Object.fromEntries((d.categorias || []).filter((c) => c.natureza).map((c) => [c.nome, c.natureza]));
  const natureza = (cat) => natCfg[cat] || (ESSENCIAIS.has(cat) ? 'Essencial' : 'Opcional');

  // Meses fechados com dados (o mês corrente fica de fora: ainda está acontecendo).
  const meses = [...new Set(d.tx.map((t) => t.d.slice(0, 7)))].filter((m) => m < atual).sort();
  const janela = meses.slice(-REFS.JANELA);
  const ano = meses.slice(-12);
  const n = janela.length || 1;

  // Despesa por categoria e mês.
  const porCat = {};
  const totalMes = {};
  d.tx.forEach((t) => {
    // Extraordinários e anuais ficam fora do "mês típico".
    if (t.t !== 'Despesa' || t.x) return;
    const m = t.d.slice(0, 7);
    (porCat[t.c] = porCat[t.c] || {})[m] = (porCat[t.c][m] || 0) - t.v;
    totalMes[m] = (totalMes[m] || 0) - t.v;
  });

  // "Mês típico": mediana de cada categoria na janela. Compra única grande (carro, imposto
  // da venda do apartamento, viagem grande) não puxa a conta para cima.
  const cats = Object.keys(porCat).map((c) => {
    const vals = janela.map((m) => porCat[c][m] || 0);
    const ult3 = janela.slice(-3).map((m) => porCat[c][m] || 0);
    const ant3 = janela.slice(-6, -3).map((m) => porCat[c][m] || 0);
    return {
      categoria: c, natureza: natureza(c), tipico: mediana(vals), media: soma(vals) / n,
      ult3: soma(ult3) / (ult3.length || 1), ant3: ant3.length ? soma(ant3) / ant3.length : null,
    };
  }).filter((c) => c.tipico > 0 || c.media > 0).sort((a, b) => b.tipico - a.tipico);

  // Reembolsos e estornos sem categoria própria (categoria Reembolso) abatem o mês típico.
  const abatimento = mediana(janela.map((m) => Math.max(0, -((porCat.Reembolso || {})[m] || 0))));
  const custo = Math.max(0, soma(cats.map((c) => c.tipico)) - abatimento);
  const essencial = soma(cats.filter((c) => c.natureza === 'Essencial').map((c) => c.tipico));
  const opcional = Math.max(0, custo - essencial);
  const mediaReal = soma(janela.map((m) => totalMes[m] || 0)) / n;

  // Receitas reais da janela por tipo.
  const rec = (cat) => soma(d.tx.filter((t) => t.t === 'Receita' && t.c === cat && janela.includes(t.d.slice(0, 7))).map((t) => t.v)) / n;
  const salarioReal = rec('Salário');
  const rendimentos = rec('Rendimentos');
  const outras = rec('Outras receitas'); // reembolso não é renda: já abate as despesas

  // Renda do trabalho de hoje: receitas fixas do Previsto nos próximos meses cheios (mediana),
  // separada por pessoa. Sem Previsto, usa o salário médio real.
  const futuros = (d.forecast || []).filter((f) => f.mes > atual).slice(0, 6);
  const porPessoaMes = futuros.map((f) => {
    const p = { Higor: 0, 'Ângela': 0, Comum: 0 };
    f.itens.filter((i) => i.valor > 0).forEach((i) => { p[pessoaDe(i, titular)] += i.valor; });
    return p;
  });
  const renda = porPessoaMes.length ? {
    Higor: mediana(porPessoaMes.map((p) => p.Higor)),
    'Ângela': mediana(porPessoaMes.map((p) => p['Ângela'])),
    Comum: mediana(porPessoaMes.map((p) => p.Comum)),
  } : { Higor: 0, 'Ângela': 0, Comum: salarioReal };
  const rendaFixa = renda.Higor + renda['Ângela'] + renda.Comum;

  // Reserva que dá para usar em até 30 dias: contas + aplicações de resgate rápido − faturas.
  const inv = d.investments?.itens || [];
  const valorLiq = (i) => (i.liquidoHoje != null ? i.liquidoHoje : i.saldo || 0);
  const rapidos = inv.filter((i) => { const p = prazoResgate(i); return p != null && p <= 30; });
  const aplicRapida = soma(rapidos.map(valorLiq));
  const longo = soma(inv.filter((i) => !rapidos.includes(i)).map((i) => i.saldo || 0));
  const accs = (d.accounts || []).filter((a) => a.conferido && a.saldo != null);
  const emConta = soma(accs.filter((a) => ['Conta corrente', 'Dinheiro', 'Conta internacional'].includes(a.tipo)).map((a) => a.saldo));
  const faturas = soma(accs.filter((a) => a.tipo === 'Cartão de crédito').map((a) => a.saldo));
  const reserva = Math.max(0, aplicRapida + emConta + faturas);
  const fgts = { Higor: 0, 'Ângela': 0 };
  accs.filter((a) => a.tipo === 'FGTS').forEach((a) => { if (a.titular in fgts) fgts[a.titular] += a.saldo; });

  // Cenários de desemprego: a renda de quem fica, o seguro de quem sai e o FGTS liberado.
  const cenario = (quem) => {
    const saem = quem === 'os dois' ? ['Higor', 'Ângela'] : [quem];
    const ficam = ['Higor', 'Ângela'].filter((p) => !saem.includes(p));
    const rendaFica = soma(ficam.map((p) => renda[p])) + (ficam.length ? renda.Comum : 0);
    const seguros = saem.map((p) => ({ ...seguroDe(p, d.perfil, today), valor: parcelaSeguro(renda[p]) }));
    const res = reserva + soma(saem.map((p) => fgts[p]));
    const base = { reserva: res, renda: rendaFica, seguros };
    return { quem, saem, rendaFica, seguros, reservaTotal: res, padrao: folego({ ...base, custo }), enxuto: folego({ ...base, custo: essencial }) };
  };

  // Tendência: média dos 3 últimos meses fechados x os 3 anteriores.
  const tendencia = cats.filter((c) => c.ant3 != null)
    .map((c) => ({ ...c, diff: c.ult3 - c.ant3, rel: c.ant3 ? (c.ult3 - c.ant3) / c.ant3 : null }));
  const subindo = tendencia.filter((c) => c.diff >= 250 && (c.rel == null || c.rel >= 0.2)).sort((a, b) => b.diff - a.diff).slice(0, 4);
  const caindo = tendencia.filter((c) => c.diff <= -250 && c.rel <= -0.2).sort((a, b) => a.diff - b.diff).slice(0, 3);

  // Maiores gastos únicos da janela (o que fica fora do "mês típico").
  const grandes = d.tx.filter((t) => t.t === 'Despesa' && janela.includes(t.d.slice(0, 7)) && -t.v >= 1000)
    .sort((a, b) => a.v - b.v).slice(0, 5);

  // Independência financeira: quando o patrimônio paga o padrão de vida sozinho.
  const patrimonio = soma(inv.map((i) => i.saldo || 0))
    + soma(accs.filter((a) => !['Investimento', 'Conta de investimento'].includes(a.tipo)).map((a) => a.saldo));
  const decimo = soma((d.forecast || []).filter((f) => f.mes > atual).slice(0, 12)
    .flatMap((f) => f.itens.filter((i) => i.valor > 0 && /13º|d[ée]cimo/i.test(i.descricao || '')).map((i) => i.valor)));
  const ap = d.perfil?.aposentadoria || {};
  const pct = (v, padrao) => (v == null ? padrao : v > 1 ? v / 100 : v);
  const retorno = pct(ap.retornoReal, 0.04);
  const retirada = pct(ap.taxaRetirada, 0.04);
  const nasc = d.perfil?.nascimento || {};
  const inss = d.perfil?.inss || {};
  const rendaMes = rendaFixa + decimo / 12;
  const rm = (1 + retorno) ** (1 / 12) - 1;
  // Quanto precisa ter numa data: banca o gasto inteiro até cada um começar a receber o INSS
  // (65 anos Higor, 62 Ângela) e, depois, só a diferença, sacando a taxa de retirada.
  const metaEm = (dia, gastoMensal) => {
    const eventos = Object.entries({ Higor: 65, 'Ângela': 62 })
      .filter(([p]) => nasc[p] && inss[p])
      .map(([p, idade]) => ({ anos: Math.max(0, (t(addMeses(nasc[p], idade * 12)) - t(dia)) / (365.25 * DIA)), valor: inss[p] }))
      .sort((x, y) => x.anos - y.anos);
    let gasto = gastoMensal * 12;
    let meta = 0;
    let antes = 0;
    eventos.forEach((e) => {
      const n = e.anos - antes;
      if (n > 0) meta += gasto * (1 - (1 + retorno) ** -n) / retorno * (1 + retorno) ** -antes;
      gasto = Math.max(0, gasto - e.valor * 12);
      antes = e.anos;
    });
    return meta + gasto / retirada * (1 + retorno) ** -antes;
  };
  const idadeEm = (dia) => Object.fromEntries(Object.keys(nasc).map((p) => {
    const [y1, m1, d1] = nasc[p].split('-').map(Number);
    const [y2, m2, d2] = dia.split('-').map(Number);
    return [p, y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0)];
  }));
  const fi = (gastoHoje, gastoDepois) => {
    let pat = patrimonio;
    for (let m = 0; m <= 600; m++) {
      const dia = addMeses(today, m);
      const meta = metaEm(dia, gastoDepois);
      if (pat >= meta) return { meses: m, ano: Number(dia.slice(0, 4)), meta, idade: idadeEm(dia) };
      pat += pat * rm + (rendaMes - gastoHoje);
    }
    return { meses: Infinity, meta: gastoDepois * 12 / retirada };
  };
  // Meta de aporte: o padrão de vida (igual antes e depois) que permite parar numa idade do Higor.
  const planoPara = (idade) => {
    const dia = nasc.Higor ? addMeses(nasc.Higor, idade * 12) : addMeses(today, Math.max(1, idade - 35) * 12);
    const n = Math.max(1, Math.round((t(dia) - t(today)) / (30.4375 * DIA)));
    const fator = (1 + rm) ** n;
    let lo = 0;
    let hi = rendaMes * 1.5;
    for (let k = 0; k < 50; k++) {
      const g = (lo + hi) / 2;
      const fv = patrimonio * fator + (rendaMes - g) * (fator - 1) / rm;
      if (fv >= metaEm(dia, g)) lo = g; else hi = g;
    }
    return { idade, ano: Number(dia.slice(0, 4)), idades: idadeEm(dia), gasto: lo, aporte: rendaMes - lo, meta: metaEm(dia, lo) };
  };
  const idadeAlvo = ap.idadeAlvo || 50;
  // Aporte real dos últimos 3 meses fechados: renda do trabalho e reembolsos menos despesas (sem rendimentos).
  const ult3 = janela.slice(-3);
  const aporteReal = ult3.length ? soma(ult3.map((m) => soma(d.tx.filter((x) => x.d.startsWith(m) && x.c !== 'Rendimentos' && !(x.t === 'Receita' && (x.c === 'Venda de imóvel' || x.c === 'Doação recebida' || x.x))).map((x) => x.v)))) / ult3.length : null;
  const bens = d.perfil?.bens || {};
  const plano = {
    idadeAlvo, aporteReal, bens, mesesReal: ult3,
    opcoes: [idadeAlvo - 5, idadeAlvo, idadeAlvo + 5].map(planoPara),
  };

  // Fase de usufruir: em vez de viver só da renda e deixar o patrimônio inteiro, gastar parte
  // dele até a idade do horizonte, guardando uma reserva para saúde e cuidados.
  const usufruir = nasc.Higor ? (() => {
    const alvo = plano.opcoes[1];
    const inicio = addMeses(nasc.Higor, idadeAlvo * 12);
    const horizonte = ap.horizonte || 95;
    const fim = addMeses(nasc.Higor, horizonte * 12);
    const reservaCuidados = ap.reservaCuidados != null ? ap.reservaCuidados : essencial * 36;
    const idadesInss = { Higor: 65, 'Ângela': 62 };
    const inssEm = (dia) => soma(Object.keys(idadesInss).filter((p) => nasc[p] && inss[p] && dia >= addMeses(nasc[p], idadesInss[p] * 12)).map((p) => inss[p]));
    const lenta = addMeses(nasc.Higor, 75 * 12);
    const marcosIdade = [65, 80, horizonte];
    // Datas, INSS e fase de cada mês calculados uma vez; a simulação vira só conta.
    const dias = [];
    for (let m = 0; ; m++) { const dia = addMeses(inicio, m); if (dia >= fim) break; dias.push(dia); }
    const inssMes = dias.map(inssEm);
    const lentaMes = dias.map((dia) => dia >= lenta);
    const marcoEm = marcosIdade.map((i) => [i, dias.findIndex((dia) => dia >= addMeses(nasc.Higor, i * 12))]);
    // Gasto g por mês (g * fator depois dos 75); o patrimônio rende rm e paga o que o INSS não cobre.
    const simula = (g, fator = 1) => {
      let pat = alvo.meta;
      const marcos = {};
      for (let m = 0; m < dias.length; m++) {
        for (const [i, em] of marcoEm) if (em === m) marcos[i] = pat;
        pat = pat * (1 + rm) - Math.max(0, (lentaMes[m] ? g * fator : g) - inssMes[m]);
      }
      marcos[horizonte] = pat;
      return { fim: pat, marcos };
    };
    const busca = (fator) => {
      let lo = alvo.gasto;
      let hi = alvo.gasto * 4;
      for (let k = 0; k < 40; k++) {
        const g = (lo + hi) / 2;
        if (simula(g, fator).fim >= reservaCuidados) lo = g; else hi = g;
      }
      return { gasto: lo, depois: lo * fator, ...simula(lo, fator) };
    };
    return {
      alvo, horizonte, reservaCuidados, reservaPadrao: ap.reservaCuidados == null,
      renda: { gasto: alvo.gasto, ...simula(alvo.gasto) },
      igual: busca(1),
      fases: busca(0.8),
      idadeAngela: idadeEm(fim)['Ângela'],
    };
  })() : null;

  const gastoAposentado = ap.gastoMensal || null;
  const vinte = rendaMes * (1 - REFS.META_POUPANCA);
  const independencia = {
    patrimonio, decimo, retorno, retirada, rendaMes, gastoAposentado, plano, usufruir,
    temIdade: Boolean(nasc.Higor || nasc['Ângela']), temInss: Boolean(inss.Higor || inss['Ângela']),
    cenarios: [
      { nome: 'No ritmo de hoje', gasto: custo, depois: gastoAposentado || custo, ...fi(custo, gastoAposentado || custo) },
      { nome: `Guardando ${Math.round(REFS.META_POUPANCA * 100)}% da renda`, gasto: vinte, depois: gastoAposentado || vinte, ...fi(vinte, gastoAposentado || vinte) },
      { nome: 'Só com o essencial', gasto: essencial, depois: gastoAposentado || essencial, ...fi(essencial, gastoAposentado || essencial) },
    ],
  };

  // Alugar x comprar: custo anual de ter o imóvel (rendimento que deixa de ganhar, menos a
  // valorização, mais IPTU e manutenção) contra o aluguel pago hoje.
  const aluguelMes = mediana(janela.map((m) => -soma(d.tx.filter((x) => x.t === 'Despesa' && x.d.startsWith(m) && /aluguel/i.test(x.s)).map((x) => x.v))));
  const cdi = pct(ap.cdi, null);
  const imovel = ap.imovel || aluguelMes * 200;
  const valorizacao = pct(ap.valorizacao, 0.045);
  const IR_LONGO = 0.15;
  const CUSTO_DONO = 0.01; // IPTU e manutenção por ano, sobre o valor do imóvel
  const moradia = aluguelMes > 0 && cdi ? (() => {
    const aluguelAno = aluguelMes * 12;
    const liquido = cdi * (1 - IR_LONGO);
    const custoDono = imovel * (liquido - valorizacao + CUSTO_DONO);
    const cdiVirada = (aluguelAno / imovel + valorizacao - CUSTO_DONO) / (1 - IR_LONGO);
    return { aluguelMes, aluguelAno, imovel, imovelEstimado: !ap.imovel, cdi, liquido, valorizacao, custoDono, cdiVirada, folga: custoDono - aluguelAno };
  })() : null;

  return {
    janela, ano, cats, custo, essencial, opcional, mediaReal, salarioReal, rendimentos, outras,
    renda, rendaFixa, reserva, aplicRapida, emConta, faturas, longo, fgts,
    cenarios: [cenario('Higor'), cenario('Ângela'), cenario('os dois')],
    serie: ano.map((m) => ({ mes: m, total: totalMes[m] || 0 })),
    subindo, caindo, grandes, independencia, moradia,
  };
}

// ---------- Tela ----------

const card = (title, body, extra = '') => `<section class="card">${title ? `<header class="card-head"><h2>${esc(title)}</h2>${extra}</header>` : ''}${body}</section>`;
const meses = (x) => {
  if (x === Infinity) return 'sem prazo';
  const m = Math.floor(x);
  if (m >= 24) return `${(x / 12).toFixed(1).replace('.', ',')} anos`;
  return `${m} ${m === 1 ? 'mês' : 'meses'}`;
};

/** Medidor horizontal com marca de meta. */
function medidor(valor, max, { meta, cls = '', marcas = [] } = {}) {
  const w = Math.max(0, Math.min(100, (valor / max) * 100));
  return `<div class="meter ${cls}" role="img" aria-label="${isHidden() ? 'Valor oculto' : esc(`${Math.round(w)}%`)}">
    <div class="meter-fill" data-w="${w.toFixed(1)}"></div>
    ${[meta, ...marcas].filter((x) => x != null).map((x) => `<span class="meter-mark" data-l="${Math.min(100, (x / max) * 100).toFixed(1)}"></span>`).join('')}
  </div>`;
}

function termometroCard(a) {
  const sobraSal = a.rendaFixa - a.custo;
  const taxa = a.rendaFixa ? sobraSal / a.rendaFixa : null;
  const comRend = a.rendaFixa + a.rendimentos;
  const taxaRend = comRend ? (comRend - a.custo) / comRend : null;
  const meta = REFS.META_POUPANCA;
  const estado = taxa == null ? '' : taxa >= meta ? badge('Saudável', 'ok') : taxa >= 0.1 ? badge('Apertado', 'warn') : badge('Atenção', 'bad');
  const frase = taxa == null ? 'Sem renda prevista cadastrada.'
    : sobraSal < 0
      ? `O salário sozinho não paga o mês típico: faltam <b class="neg">${fmtMoney(-sobraSal)}</b> por mês, que hoje saem dos rendimentos dos investimentos.`
      : taxa < meta
        ? `O salário paga o mês e sobram <b class="pos">${fmtMoney(sobraSal)}</b>. Para chegar a ${fmtPctRef(meta)}, faltam <b>${fmtMoney(meta * a.rendaFixa - sobraSal)}</b> por mês.`
        : `O salário paga o mês e ainda sobram <b class="pos">${fmtMoney(sobraSal)}</b> (${fmtPct(taxa)}), acima da meta de ${fmtPctRef(meta)}.`;
  return card('Salário x gastos', `
    <div class="kpis">
      <div class="kpi"><span>Renda do trabalho</span><strong>${fmtMoney(a.rendaFixa)}</strong><em class="kpi-hint">salários e benefícios</em></div>
      <div class="kpi"><span>Mês típico</span><strong>${fmtMoney(a.custo)}</strong><em class="kpi-hint">${fmtMoney(a.essencial)} essencial</em></div>
    </div>
    <div class="gauge">
      <div class="gauge-top"><span>Quanto do salário sobra</span><strong class="${taxa >= 0 ? 'pos' : 'neg'}">${fmtPct(taxa)}</strong></div>
      ${medidor(Math.max(taxa || 0, 0), 0.4, { meta, cls: taxa >= meta ? 'is-ok' : taxa >= 0.1 ? 'is-warn' : 'is-bad' })}
      <div class="gauge-scale"><span>0%</span><span>meta ${fmtPctRef(meta)}</span><span>40%</span></div>
    </div>
    <p class="lead">${frase}</p>
    <p class="fine">Contando os rendimentos (${fmtMoney(a.rendimentos)}/mês em média), a taxa de poupança fica em <b>${fmtPct(taxaRend)}</b>. Rendimento ajuda, mas some se for preciso resgatar a reserva, por isso a régua aqui é o salário.</p>`,
  estado);
}

function reservaCard(a) {
  const metaMin = REFS.MESES_RESERVA_CLT * a.essencial;
  const mesesEss = a.essencial ? a.reserva / a.essencial : 0;
  const mesesPad = a.custo ? a.reserva / a.custo : 0;
  const max = Math.max(24, Math.ceil(mesesEss / 6) * 6);
  const excedente = a.reserva - REFS.MESES_RESERVA_FOLGA * a.essencial;
  return card('Margem de segurança', `
    <div class="kpis">
      <div class="kpi"><span>Reserva em até 30 dias</span><strong class="pos">${fmtMoney(a.reserva)}</strong></div>
      <div class="kpi"><span>Aguenta, só no essencial</span><strong>${meses(mesesEss)}</strong><em class="kpi-hint">${meses(mesesPad)} no padrão de hoje</em></div>
    </div>
    <div class="gauge">
      <div class="gauge-top"><span>Meses de custo essencial guardados</span><strong>${isHidden() ? '••' : mesesEss.toFixed(1).replace('.', ',')}</strong></div>
      ${medidor(mesesEss, max, { meta: REFS.MESES_RESERVA_CLT, marcas: [REFS.MESES_RESERVA_FOLGA], cls: mesesEss >= REFS.MESES_RESERVA_CLT ? 'is-ok' : mesesEss >= 3 ? 'is-warn' : 'is-bad' })}
      <div class="gauge-scale"><span>0</span><span>marcas: 6 e 12 meses</span><span>${max}</span></div>
    </div>
    <p class="lead">${mesesEss >= REFS.MESES_RESERVA_FOLGA
    ? `Reserva cheia: cobre mais de ${REFS.MESES_RESERVA_FOLGA} meses do essencial. O que passa disso (${fmtMoney(excedente)}) pode ir para prazos mais longos e render mais.`
    : mesesEss >= REFS.MESES_RESERVA_CLT
      ? `Dentro da referência para CLT (${REFS.MESES_RESERVA_CLT} meses do essencial = ${fmtMoney(metaMin)}).`
      : `Abaixo da referência para CLT: faltam ${fmtMoney(metaMin - a.reserva)} para ${REFS.MESES_RESERVA_CLT} meses do essencial.`}</p>
    <details class="more"><summary><span>De onde vem a reserva</span></summary><ul class="list">
      <li class="row"><div><strong>Aplicações com resgate em até 30 dias</strong><span class="sub">valor líquido, já sem IR</span></div><span class="row-value">${fmtMoney(a.aplicRapida)}</span></li>
      <li class="row"><div><strong>Saldo em contas</strong><span class="sub">correntes, carteira e conta internacional</span></div><span class="row-value">${fmtMoney(a.emConta)}</span></li>
      <li class="row"><div><strong>Faturas abertas</strong></div><span class="row-value">${fmtMoney(a.faturas)}</span></li>
      <li class="row"><div><strong>Fora da reserva</strong><span class="sub">aplicações que só liberam no vencimento</span></div><span class="row-value">${fmtMoney(a.longo)}</span></li>
      <li class="row"><div><strong>FGTS</strong><span class="sub">só sai em demissão sem justa causa, compra de imóvel etc.</span></div><span class="row-value">${fmtMoney(a.fgts.Higor + a.fgts['Ângela'])}</span></li>
    </ul></details>`);
}

function seguroTxt(x) {
  const quem = esc(x.pessoa);
  if (x.semData) return `Seguro de ${quem}: ${x.parcelas}× ${fmtMoney(x.valor)} (sem data de admissão na planilha).`;
  if (!x.parcelas) {
    const motivo = x.carencia ? 'está na carência de 16 meses do seguro anterior'
      : `tem ${x.naJanela} dos ${x.minimo} meses de carteira exigidos nos últimos ${x.janela}`;
    const quando = x.direitoEm ? ` Passa a ter direito em ${esc(fmtMonthShort(x.direitoEm.mes))}, com ${x.direitoEm.parcelas} parcelas.` : '';
    return `${quem} ainda não teria seguro: ${motivo}.${quando}`;
  }
  return `Seguro de ${quem}: ${x.parcelas}× ${fmtMoney(x.valor)}${x.cincoEm ? ` (5 parcelas a partir de ${esc(fmtMonthShort(x.cincoEm))})` : ''}.`;
}

function cenariosCard(a) {
  const nome = (c) => (c.quem === 'os dois' ? 'Os dois sem emprego' : `${c.quem} sem emprego`);
  const linha = (c) => {
    const cobre = c.rendaFica >= a.custo;
    const cobreEss = c.rendaFica >= a.essencial;
    return `<li class="scn">
      <div class="scn-head"><strong>${esc(nome(c))}</strong>${cobre ? badge('salário cobre', 'ok') : c.padrao >= 12 ? badge('tranquilo', 'ok') : c.padrao >= 6 ? badge('atenção', 'warn') : badge('curto', 'bad')}</div>
      <dl class="scn-grid">
        <div><dt>No padrão de hoje</dt><dd>${cobre ? 'sem prazo' : meses(c.padrao)}</dd></div>
        <div><dt>Só no essencial</dt><dd>${cobreEss ? 'sem prazo' : meses(c.enxuto)}</dd></div>
      </dl>
      <span class="sub">Entra por mês: ${fmtMoney(c.rendaFica)}${c.rendaFica ? ` (${esc(['Higor', 'Ângela'].filter((p) => !c.saem.includes(p)).join(' e '))})` : ''}. ${c.seguros.map(seguroTxt).join(' ')} Reserva com FGTS: ${fmtMoney(c.reservaTotal)}.</span>
    </li>`;
  };
  return card('E se perder o emprego?', `<ul class="scn-list">${a.cenarios.map(linha).join('')}</ul>
    <p class="fine">Quanto tempo a reserva de 30 dias + o FGTS de quem saiu aguentam pagando o mês típico (ou só o essencial), somando a renda de quem continua trabalhando e o seguro-desemprego. Não conta rescisão, multa de 40% do FGTS nem rendimentos da reserva, então a conta é conservadora. Seguro: parcela de ${fmtCent(REFS.SEGURO_TETO)} para salário médio acima de ${fmtCent(REFS.SEGURO_FAIXA_MAX)} (tabela 2026). Direito e parcelas pelo histórico de carteira e de pedidos anteriores (aba Parametros): 1º pedido exige 12 meses de carteira nos últimos 18; 2º, 9 nos últimos 12 e 16 meses desde a dispensa do seguro anterior; 4 parcelas com 12 a 23 meses trabalhados nos últimos 36 e 5 com 24 ou mais.</p>`);
}

function ondeVaiCard(a) {
  const tot = a.custo || 1;
  const top = a.cats.filter((c) => c.tipico > 0);
  const linhas = (xs) => xs.map((c) => `<li class="row"><div><strong>${esc(c.categoria)}</strong><span class="sub">${esc(c.natureza)}</span></div>
    <span class="row-value">${fmtMoney(c.tipico)}<em class="row-pct">${fmtPct(c.tipico / tot)}</em></span></li>`).join('');
  const pof = POF.map((p) => {
    const v = soma(a.cats.filter((c) => p.cats.includes(c.categoria)).map((c) => c.tipico));
    const share = v / tot;
    return `<li class="cmp"><div class="cmp-top"><span>${esc(p.label)}</span><span><b>${fmtPct(share)}</b> vocês · ${fmtPctRef(p.ref)} IBGE</span></div>
      <div class="cmp-bars"><div class="cmp-bar is-you" data-w="${Math.min(100, share * 250).toFixed(1)}"></div><div class="cmp-bar is-ref" data-w="${Math.min(100, p.ref * 250).toFixed(1)}"></div></div></li>`;
  }).join('');
  return card('Pra onde vai o dinheiro', `
    ${stacked([{ label: 'Essencial', valor: a.essencial }, { label: 'Opcional', valor: a.opcional }])}
    <h3 class="sub-h">Por categoria</h3>
    <ul class="list">${linhas(top.slice(0, 6))}</ul>
    ${top.length > 6 ? `<details class="more"><summary><span>Outras ${top.length - 6} categorias</span></summary><ul class="list">${linhas(top.slice(6))}</ul></details>` : ''}
    <h3 class="sub-h">Comparado com o Brasil</h3>
    <ul class="cmp-list">${pof}</ul>
    <div class="legend-inline"><span><i class="li-you"></i>Vocês</span><span><i class="li-ref"></i>Famílias de renda mais alta (IBGE)</span></div>
    <p class="fine">Mês típico = mediana de cada categoria nos últimos ${a.janela.length} meses fechados (${esc(fmtMonthShort(a.janela[0] || ''))} a ${esc(fmtMonthShort(a.janela[a.janela.length - 1] || ''))}), para uma compra grande isolada não distorcer. IBGE: POF 2017-2018, famílias com mais de 25 salários mínimos, em % da despesa total (que inclui impostos e investimentos), então a comparação é aproximada. A POF 2024-2025 ainda não foi publicada.</p>`,
  `<span class="fine">${fmtMoney(a.custo)}/mês</span>`);
}

function tendenciaCard(a) {
  const serie = a.serie.map((s) => ({ key: s.mes, label: fmtMonthShort(s.mes).slice(0, 3), valor: s.total }));
  const item = (c, up) => `<li class="row"><div><strong>${esc(c.categoria)}</strong><span class="sub">${fmtMoney(c.ant3)} → ${fmtMoney(c.ult3)} por mês</span></div>
    <span class="row-value ${up ? 'neg' : 'pos'}">${up ? '+' : '−'}${fmtMoney(Math.abs(c.diff))}</span></li>`;
  return card('Tendências', `
    ${vBars(serie, { href: (p) => `#/lancamentos/${encodeURIComponent(`mes=${p.key}&tipo=Despesa`)}` })}
    <p class="fine">Despesas dos últimos ${a.serie.length} meses fechados. Média simples: ${fmtMoney(a.serie.length ? soma(a.serie.map((s) => s.total)) / a.serie.length : 0)}; mês típico: ${fmtMoney(a.custo)}.</p>
    ${a.subindo.length ? `<h3 class="sub-h">Subindo</h3><ul class="list">${a.subindo.map((c) => item(c, true)).join('')}</ul>` : ''}
    ${a.caindo.length ? `<h3 class="sub-h">Caindo</h3><ul class="list">${a.caindo.map((c) => item(c, false)).join('')}</ul>` : ''}
    ${!a.subindo.length && !a.caindo.length ? '<p class="muted">Nenhuma categoria mudou muito nos últimos meses.</p>' : ''}
    <p class="fine">Compara a média dos 3 últimos meses fechados com os 3 anteriores. Só aparece variação acima de ${fmtMoney(250)} e 20%.</p>`);
}

function oportunidadesCard(a) {
  const opc = a.cats.filter((c) => c.natureza === 'Opcional' && c.tipico > 0).slice(0, 3);
  const linhas = opc.map((c) => `<li class="row"><div><strong>${esc(c.categoria)}</strong><span class="sub">${fmtMoney(c.tipico)}/mês · ${fmtMoney(c.tipico * 12)}/ano</span></div>
    <span class="row-value pos">${fmtMoney(c.tipico * 1.2)}<em class="row-pct">10% no ano</em></span></li>`).join('');
  const grandes = a.grandes.map((t) => `<li class="row"><div><strong>${esc(maskDesc(t.s, t.c))}</strong><span class="sub">${esc(t.d.split('-').reverse().join('/'))} · ${esc(t.c)}</span></div><span class="row-value">${fmtMoney(-t.v)}</span></li>`).join('');
  return card('Onde dá para economizar', `
    <p class="lead">Os opcionais somam <b>${fmtMoney(a.opcional)}</b> por mês, ${fmtPct(a.custo ? a.opcional / a.custo : 0)} do mês típico. Cortar 10% deles libera <b class="pos">${fmtMoney(a.opcional * 1.2)}</b> por ano.</p>
    <ul class="list">${linhas}</ul>
    ${grandes ? `<details class="more"><summary><span>Maiores gastos únicos (${a.grandes.length})</span></summary><ul class="list">${grandes}</ul></details>` : ''}
    <p class="fine">O corte de 10% é só uma régua para comparar categorias; o que vale cortar vocês decidem. Para mudar o que é essencial ou opcional, edite a coluna Natureza na aba Categorias da planilha.</p>`);
}

function independenciaCard(a) {
  const x = a.independencia;
  const passiva = x.patrimonio * x.retirada / 12;
  const quando = (c) => {
    if (c.meses === Infinity) return { v: 'mais de 50 anos', sub: '' };
    if (c.meses === 0) return { v: 'já', sub: '' };
    const anos = c.meses / 12;
    const idades = Object.entries(c.idade || {}).map(([p, i]) => `${esc(p)} com ${i}`).join(', ');
    return { v: anos < 1 ? `${c.meses} meses` : `${anos.toFixed(anos < 10 ? 1 : 0).replace('.', ',')} anos`, sub: `em ${c.ano}${idades ? ` · ${idades}` : ''}` };
  };
  const linha = (c) => {
    const q = quando(c);
    const guarda = x.rendaMes - c.gasto;
    return `<li class="row"><div><strong>${esc(c.nome)}</strong><span class="sub">gasta ${fmtMoney(c.gasto)}/mês · ${guarda >= 0 ? `guarda ${fmtMoney(guarda)}` : `tira ${fmtMoney(-guarda)} dos investimentos`}/mês · meta ${fmtMoney(c.meta)}</span></div>
      <span class="row-value">${q.v}<em class="row-pct">${q.sub}</em></span></li>`;
  };
  const faltam = [];
  if (!x.temIdade) faltam.push('datas de nascimento');
  if (!x.temInss) faltam.push('aposentadoria estimada do INSS (app Meu INSS)');
  return card('Quando dá para parar de trabalhar', `
    <div class="kpis">
      <div class="kpi"><span>Patrimônio hoje</span><strong class="kpi-long">${fmtMoney(x.patrimonio)}</strong><em class="kpi-hint">investimentos, contas e FGTS</em></div>
      <div class="kpi"><span>Já sustenta por mês</span><strong class="pos">${fmtMoney(passiva)}</strong><em class="kpi-hint">${fmtPct(a.custo ? passiva / a.custo : 0)} do mês típico, sem acabar</em></div>
    </div>
    <h3 class="sub-h">Em quanto tempo o patrimônio paga tudo</h3>
    <ul class="list">${x.cenarios.map(linha).join('')}</ul>
    ${faltam.length ? `<p class="lead">Para contar o INSS a partir dos 65 (Higor) e 62 (Ângela), preencha na aba Parametros: ${esc(faltam.join(' e '))}.</p>` : ''}
    <p class="fine">Independência financeira: quando o patrimônio, sacando ${fmtPctRef(x.retirada)} ao ano (meta = ${Math.round(12 / x.retirada)} vezes o gasto mensal; com 4%, é a regra dos 300), paga o padrão de vida sem acabar. Projeção em valores de hoje, com retorno de ${fmtPctRef(x.retorno)} ao ano acima da inflação, aportando a cada mês a renda do trabalho com 13º (${fmtMoney(x.rendaMes)}) menos o gasto do cenário. PLR, férias e aumentos ficam de fora. Com o INSS preenchido, o patrimônio só precisa bancar tudo até a idade do INSS (65 homem, 62 mulher) e, depois, a diferença.${x.gastoAposentado ? ` Gasto na aposentadoria: ${fmtMoney(x.gastoAposentado)}/mês (Parametros).` : ''}</p>`);
}

function planoCard(a) {
  const x = a.independencia;
  const p = x.plano;
  const alvo = p.opcoes[1];
  const idades = (o) => Object.entries(o.idades || {}).map(([n, i]) => `${esc(n)} com ${i}`).join(', ');
  const real = p.aporteReal;
  const pctMeta = real != null && alvo.aporte > 0 ? Math.max(0, real) / alvo.aporte : null;
  const bens = Object.entries(p.bens);
  const linha = (o) => `<li class="row ${o === alvo ? 'is-current' : ''}"><div><strong>Parar aos ${o.idade} (${o.ano})</strong><span class="sub">${idades(o)} · meta ${fmtMoney(o.meta)}</span></div>
    <span class="row-value">${fmtMoney(o.aporte)}<em class="row-pct">gastando ${fmtMoney(o.gasto)}</em></span></li>`;
  return card('Meta de aporte', `
    <p class="lead">Para parar quando o Higor tiver <b>${alvo.idade} anos (${alvo.ano})</b>, com o mesmo padrão de vida antes e depois: investir <b class="pos">${fmtMoney(alvo.aporte)} por mês</b> e viver com até <b>${fmtMoney(alvo.gasto)}</b> por mês (valores de hoje, corrigidos pela inflação).</p>
    <div class="gauge">
      <div class="gauge-top"><span>Aporte médio dos últimos 3 meses</span><strong class="${real >= 0 ? 'pos' : 'neg'}">${fmtMoney(real)}</strong></div>
      ${medidor(Math.max(real || 0, 0), Math.max(alvo.aporte, 1) * 1.5, { meta: alvo.aporte, cls: pctMeta >= 1 ? 'is-ok' : pctMeta >= 0.5 ? 'is-warn' : 'is-bad' })}
      <div class="gauge-scale"><span>0</span><span>meta ${fmtMoney(alvo.aporte)}</span><span>${fmtMoney(alvo.aporte * 1.5)}</span></div>
    </div>
    <p class="fine">Aporte real = salários, benefícios, 13º e reembolsos menos as despesas do mês (sem rendimentos dos investimentos). Meses: ${p.mesesReal.map((m) => esc(fmtMonthShort(m))).join(', ')}.</p>
    <h3 class="sub-h">Outras idades</h3>
    <ul class="list">${p.opcoes.map(linha).join('')}</ul>
    <ul class="tips">
      <li>${icon('check', 'ico ico-sm')}<div><strong>Extras direto para o investimento</strong><span>PLR, 1/3 de férias e aumentos não entram na conta: investidos, adiantam a data ou permitem um padrão maior.</span></div></li>
      <li>${icon('check', 'ico ico-sm')}<div><strong>Aluguel já está na conta</strong><span>Vocês escolheram alugar perto do trabalho enquanto o juro rende mais que o aluguel. O aluguel segue no gasto depois de parar (cada R$ 1 mil por mês pede R$ ${Math.round(12 / x.retirada)} mil de patrimônio). Vale reavaliar se os juros caírem muito ou na hora de parar, quando morar perto do trabalho deixa de pesar.</span></div></li>
      <li>${icon('check', 'ico ico-sm')}<div><strong>Troca de carro no orçamento</strong><span>Na aposentadoria, reserve no gasto mensal a troca dos veículos de tempos em tempos.</span></div></li>
    </ul>
    ${bens.length ? `<p class="fine">Bens fora da conta (perdem valor e um dia precisam ser trocados): ${bens.map(([n, v]) => `${esc(n)} ${fmtMoney(v)}`).join(' · ')}.</p>` : ''}
    <p class="fine">Idade-alvo na aba Parametros ("Parar de trabalhar"). Mesmo modelo do card acima: retorno de ${fmtPctRef(x.retorno)} acima da inflação, saque de ${fmtPctRef(x.retirada)} ao ano e INSS como ponte.</p>`,
  `<span class="fine">alvo: ${alvo.idade} anos</span>`);
}

function usufruirCard(a) {
  const u = a.independencia.usufruir;
  if (!u) return '';
  const x = a.independencia;
  const linha = (nome, s, sub) => `<li class="row"><div><strong>${esc(nome)}</strong><span class="sub">${sub}</span></div>
    <span class="row-value">${fmtMoney(s.gasto)}<em class="row-pct">por mês</em></span></li>`;
  const curto = (v) => (isHidden() ? 'R$ •••••' : v >= 1e6 ? `R$ ${(v / 1e6).toFixed(1).replace('.', ',')} mi` : `R$ ${Math.round(v / 1e3)} mil`);
  const marcos = (s) => [65, 80, u.horizonte].map((i) => `${i}: ${curto(s.marcos[i] || 0)}`).join(' · ');
  return card('Fase de usufruir', `
    <p class="lead">Parando com o Higor aos <b>${u.alvo.idade} (${u.alvo.ano})</b> com a meta de <b>${fmtMoney(u.alvo.meta)}</b>: viver só da renda dá ${fmtMoney(u.renda.gasto)} por mês e deixa uns <b>${fmtMoney(u.renda.fim)}</b> aos ${u.horizonte}. Usando o patrimônio aos poucos até lá, e guardando ${fmtMoney(u.reservaCuidados)} para saúde e cuidados, dá para gastar <b class="pos">${fmtMoney(u.igual.gasto)} por mês</b>.</p>
    <div class="kpis">
      <div class="kpi"><span>Viver de renda</span><strong>${fmtMoney(u.renda.gasto)}</strong><em class="kpi-hint">deixa ${fmtMoney(u.renda.fim)}</em></div>
      <div class="kpi"><span>Usufruir</span><strong class="pos">${fmtMoney(u.igual.gasto)}</strong><em class="kpi-hint">+${fmtMoney(u.igual.gasto - u.renda.gasto)} por mês</em></div>
    </div>
    <h3 class="sub-h">Três jeitos de usar</h3>
    <ul class="list">
      ${linha('Viver de renda', u.renda, `patrimônio do Higor aos ${marcos(u.renda)}`)}
      ${linha('Usufruir, gasto igual', u.igual, `sobra a reserva de cuidados · patrimônio aos ${marcos(u.igual)}`)}
      ${linha('Usufruir mais nos anos ativos', u.fases, `até os 75 do Higor; depois ${fmtMoney(u.fases.depois)} (−20%) · patrimônio aos ${marcos(u.fases)}`)}
    </ul>
    <ul class="tips">
      <li>${icon('check', 'ico ico-sm')}<div><strong>A diferença é pequena num horizonte longo</strong><span>Com ${u.horizonte - u.alvo.idade} anos pela frente, gastar o patrimônio rende só ${fmtMoney(u.igual.gasto - u.renda.gasto)} a mais por mês. O que mais muda o padrão é chegar com uma meta maior ou concentrar o gasto nos anos ativos.</span></div></li>
      <li>${icon('check', 'ico ico-sm')}<div><strong>Primeiro a meta, depois usufruir</strong><span>Até parar, o plano é o da Meta de aporte. O que passar da meta já pode virar padrão de vida.</span></div></li>
      <li>${icon('check', 'ico ico-sm')}<div><strong>Revisar a cada 5 anos</strong><span>Retorno, saúde e INSS mudam; o gasto possível sobe ou desce junto. A reserva de cuidados é a última a ser usada.</span></div></li>
      <li>${icon('check', 'ico ico-sm')}<div><strong>Quem fica com o que sobrar</strong><span>Sem testamento, a herança vai também para os pais de quem morrer. Testamento e previdência privada com o outro como beneficiário (fora do inventário e sem imposto de herança) garantem o destino.</span></div></li>
    </ul>
    <p class="fine">Valores de hoje, retorno de ${fmtPctRef(x.retorno)} ao ano acima da inflação e INSS dos dois a partir dos 65 (Higor) e 62 (Ângela). Horizonte: Higor com ${u.horizonte}${u.idadeAngela ? ` (Ângela com ${u.idadeAngela})` : ''}, em Parametros › "Planejar até". Reserva de cuidados ${u.reservaPadrao ? '= 36 meses do essencial (ajuste em Parametros › Reserva para cuidados)' : 'da aba Parametros'}. Patrimônio por idade do Higor. Viver mais que o horizonte: sobram o INSS e a reserva.</p>`,
  `<span class="fine">até os ${u.horizonte}</span>`);
}

function moradiaCard(a) {
  const m = a.moradia;
  if (!m) return '';
  const alerta = m.custoDono <= m.aluguelAno * 1.1;
  return card('Alugar ou comprar', `
    <div class="kpis">
      <div class="kpi"><span>Aluguel por ano</span><strong>${fmtMoney(m.aluguelAno)}</strong><em class="kpi-hint">${fmtMoney(m.aluguelMes)}/mês (mediana)</em></div>
      <div class="kpi"><span>Ter o imóvel custaria</span><strong class="${alerta ? 'neg' : ''}">${fmtMoney(m.custoDono)}</strong><em class="kpi-hint">por ano</em></div>
    </div>
    <p class="lead">${alerta
    ? `<b class="neg">Hora de refazer a conta:</b> com o CDI em ${fmtPctRef(m.cdi)}, comprar já custa quase o mesmo que alugar.`
    : `Alugar segue valendo: o dinheiro investido rende ${fmtMoney(m.folga)} por ano a mais do que o aluguel custa. O aviso acende se o CDI cair para perto de <b>${fmtPctRef(m.cdiVirada)}</b> (hoje ${fmtPctRef(m.cdi)}).`}</p>
    <p class="fine">Ter o imóvel = rendimento líquido que o valor do imóvel deixaria de dar (${fmtPctRef(m.liquido)} ao ano, CDI menos IR) − valorização (${fmtPctRef(m.valorizacao)}) + 1% de IPTU e manutenção. Imóvel de ${fmtMoney(m.imovel)}${m.imovelEstimado ? ', estimado em 200 aluguéis (ajuste em Parametros › Imóvel equivalente)' : ''}. CDI da aba Parametros. Condomínio fica de fora porque existe nos dois casos.</p>`,
  badge(alerta ? 'Revisar' : 'Alugar', alerta ? 'warn' : 'ok'));
}

function livreCard(a) {
  const guardar = REFS.META_POUPANCA * a.rendaFixa;
  const teto = a.rendaFixa - a.essencial - guardar;
  const folga = teto - a.opcional;
  return card('Livre para aproveitar', `
    ${stacked([{ label: 'Essencial', valor: Math.max(a.essencial, 0) }, { label: 'Guardar', valor: Math.max(guardar, 0) }, { label: 'Aproveitar', valor: Math.max(teto, 0) }])}
    <p class="lead">${teto <= 0
    ? `Com o salário de hoje, o essencial (${fmtMoney(a.essencial)}) mais ${fmtPctRef(REFS.META_POUPANCA)} guardados já usam toda a renda do trabalho.`
    : folga >= 0
      ? `Dá para gastar até <b>${fmtMoney(teto)}</b> por mês com opcionais sem culpa. Hoje os opcionais somam ${fmtMoney(a.opcional)}: sobra folga de <b class="pos">${fmtMoney(folga)}</b>.`
      : `Dá para gastar até <b>${fmtMoney(teto)}</b> por mês com opcionais e ainda guardar ${fmtPctRef(REFS.META_POUPANCA)}. Hoje os opcionais somam ${fmtMoney(a.opcional)}: <b class="neg">${fmtMoney(-folga)}</b> acima desse limite.`}</p>
    <p class="fine">Conta: renda do trabalho (${fmtMoney(a.rendaFixa)}) − essencial (${fmtMoney(a.essencial)}) − ${fmtPctRef(REFS.META_POUPANCA)} para guardar (${fmtMoney(guardar)}). Rendimentos dos investimentos ficam fora de propósito: eles reforçam o patrimônio em vez de pagar o dia a dia. Com a reserva cheia, gastar o "aproveitar" é dinheiro bem usado.</p>`);
}

function praticasCard() {
  const itens = [
    ['Reserva antes de tudo', `${REFS.MESES_RESERVA_CLT} meses do custo essencial é a referência para CLT; até ${REFS.MESES_RESERVA_FOLGA} quando a casa depende mais de uma renda do que da outra. Liquidez diária e baixo risco.`],
    ['Régua pelo salário', 'O padrão de vida deve caber na renda do trabalho. Rendimento, 13º, férias e bônus vão para objetivos (viagem, troca de carro) ou para o patrimônio.'],
    ['Guardar primeiro', `Separe os ${fmtPctRef(REFS.META_POUPANCA)} logo que o salário entra; o que sobra é para viver.`],
    ['Gastar sem culpa', 'Com reserva cheia e meta cumprida, o "livre para aproveitar" existe para ser usado.'],
    ['Revisar a cada 6 meses', 'Aumento de salário: suba primeiro a poupança, depois o padrão de vida.'],
  ];
  return card('Boas práticas', `<ul class="tips">${itens.map(([t, x]) => `<li>${icon('check', 'ico ico-sm')}<div><strong>${esc(t)}</strong><span>${esc(x)}</span></div></li>`).join('')}</ul>
    <p class="fine">Referências gerais de educação financeira, não recomendação de investimento.</p>`);
}

/**
 * Cartões de leitura (planejamento e referência): podem ser marcados como lidos.
 * conclusao e valor dizem quando o cartão deve voltar (ver lidos.js).
 */
export function leiturasDe(a) {
  const x = a.independencia;
  const alvo = x.plano.opcoes[1];
  const guardar = REFS.META_POUPANCA * a.rendaFixa;
  const teto = a.rendaFixa - a.essencial - guardar;
  const real = x.plano.aporteReal;
  const ritmo = real == null || !(alvo.aporte > 0) ? '' : real >= alvo.aporte ? 'na meta' : real >= alvo.aporte / 2 ? 'perto' : 'longe';
  const m = a.moradia;
  return [
    { id: 'parar', html: independenciaCard(a), valor: x.patrimonio * x.retirada / 12 },
    { id: 'aporte', html: planoCard(a), conclusao: ritmo, valor: alvo.aporte },
    { id: 'usufruir', html: usufruirCard(a), valor: x.usufruir ? x.usufruir.igual.gasto : null },
    { id: 'moradia', html: moradiaCard(a), conclusao: m ? (m.custoDono <= m.aluguelAno * 1.1 ? 'revisar' : 'alugar') : '', valor: m ? m.custoDono : null },
    { id: 'livre', html: livreCard(a), conclusao: teto <= 0 ? 'sem teto' : teto >= a.opcional ? 'folga' : 'acima', valor: teto },
    // Texto fixo: se o texto mudar, troque o número para o cartão voltar para quem já leu.
    { id: 'praticas', html: praticasCard(), conclusao: '1' },
  ].filter((c) => c.html);
}

/** Rodapé com o botão "Lido" (ou "Mostrar de novo", na lista dos lidos) e o aviso de que mudou. */
function comLeitura(c, situacao) {
  const lido = situacao === 'lido';
  const pe = `<div class="lido-pe">${situacao === 'mudou' ? '<span>Mudou desde que você leu</span>' : ''}<button type="button" class="link-btn" data-action="${lido ? 'lido-desfaz' : 'lido-marca'}" data-id="${c.id}">${lido ? 'Mostrar de novo' : 'Lido'}</button></div>`;
  return c.html.replace(/<\/section>$/, `${pe}</section>`);
}

/** situacaoDe(cartao) diz se este aparelho já leu o cartão: 'novo', 'lido' ou 'mudou'. */
export function analiseHtml(a, situacaoDe = () => 'novo') {
  if (!a.janela.length) return card('Análise', '<p class="muted">A análise aparece depois do primeiro mês fechado.</p>');
  const ls = leiturasDe(a).map((c) => ({ ...c, situacao: situacaoDe(c) }));
  const visivel = (...ids) => ls.filter((c) => ids.includes(c.id) && c.situacao !== 'lido').map((c) => comLeitura(c, c.situacao)).join('');
  const lidos = ls.filter((c) => c.situacao === 'lido');
  return [termometroCard(a), reservaCard(a), cenariosCard(a), visivel('parar', 'aporte', 'usufruir', 'moradia'),
    ondeVaiCard(a), tendenciaCard(a), oportunidadesCard(a), visivel('livre', 'praticas'),
    lidos.length ? `<details class="more lidos"><summary><span>Ver lidos (${lidos.length})</span></summary>${lidos.map((c) => comLeitura(c, 'lido')).join('')}</details>` : '',
  ].join('');
}
