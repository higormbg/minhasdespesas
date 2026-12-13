// Cálculos do app (web/js) com os dados fictícios do modo demonstração, conferidos contra uma
// conta feita aqui do zero, e o caminho planilha → API → app dos lançamentos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarGs } from './gas.mjs';

const api = (await import('../../web/js/api.js')).api;
const { expand, vencimentoDaCompra, naoRenda } = await import('../../web/js/api.js');
const { patrimonioTotal } = await import('../../web/js/blocos.js');
const { analisar, analiseHtml } = await import('../../web/js/analise.js');
const { parseValor, shiftMonth, diasNoMes } = await import('../../web/js/ui.js');
const mock = await import('../../web/js/mock-data.js');

api.setVisao('compra');
await api.loginDemo();
const d = await api.dataset();
const centavos = (v) => Math.round(v * 100);
const igual = (a, b, msg) => assert.equal(centavos(a), centavos(b), msg);

test('dados de teste: o modo demonstração carregou lançamentos', () => {
  assert.ok(d.tx.length > 100);
  assert.ok(d.months.length >= 3);
});

test('resumo do mês bate com a soma feita do zero, para cada mês e cada uso', async () => {
  for (const m of d.months) {
    for (const uso of ['Todos', 'Comum', 'Higor', 'Ângela']) {
      const tx = d.tx.filter((t) => t.d.startsWith(m) && (uso === 'Todos' || t.u === uso));
      const receitas = tx.filter((t) => t.t === 'Receita' && !naoRenda(t)).reduce((s, t) => s + t.v, 0);
      const despesas = -tx.filter((t) => t.t === 'Despesa').reduce((s, t) => s + t.v, 0);
      const r = await api.summary(m, uso);
      igual(r.receitas, receitas, `receitas ${m} ${uso}`);
      igual(r.despesas, despesas, `despesas ${m} ${uso}`);
      igual(r.saldo, receitas - despesas, `saldo ${m} ${uso}`);
    }
  }
});

test('os usos (Comum, Higor, Ângela) somam o total do casal', async () => {
  for (const m of d.months) {
    const total = await api.summary(m, 'Todos');
    const partes = await Promise.all(['Comum', 'Higor', 'Ângela'].map((u) => api.summary(m, u)));
    igual(partes.reduce((s, p) => s + p.despesas, 0), total.despesas, `despesas ${m}`);
    igual(partes.reduce((s, p) => s + p.receitas, 0), total.receitas, `receitas ${m}`);
  }
});

test('gastos por categoria somam as despesas do mês', async () => {
  for (const m of d.months) {
    const cats = await api.categories(m, 'Todos', 'Despesa');
    const s = await api.summary(m, 'Todos');
    igual(cats.reduce((x, c) => x + c.total, 0), s.despesas, m);
  }
});

test('reembolso abate o gasto em vez de virar renda', () => {
  const mockReemb = mock.TRANSACTIONS.filter((t) => t.tipo === 'Receita' && t.categoria === 'Reembolso');
  const noApp = d.tx.filter((t) => t.c === 'Reembolso');
  assert.equal(noApp.length, mockReemb.length);
  assert.ok(noApp.every((t) => t.t === 'Despesa' && t.v > 0));
});

test('visão por vencimento da fatura só muda a data, nunca o valor total', async () => {
  const soma = (x) => x.reduce((s, t) => s + t.v, 0);
  api.setVisao('pagamento');
  const porPagamento = await api.dataset();
  api.setVisao('compra');
  assert.equal(porPagamento.tx.length, d.tx.length);
  igual(soma(porPagamento.tx), soma(d.tx));
});

test('Início força o vencimento: mesmo com "Compra" escolhido, resumo e metas saem por pagamento', async () => {
  api.setVisao('pagamento');
  const porPagamento = await api.dataset();
  const m = porPagamento.months.find((x) => porPagamento.tx.some((t) => t.dc && t.d.startsWith(x)));
  const pag = await api.summary(m, 'Todos');
  const metasPag = await api.metas(m);
  api.setVisao('compra');
  assert.ok(m, 'há compras de cartão que mudam de mês');
  assert.equal(api.visao(), 'compra');
  igual((await api.summary(m, 'Todos', 'pagamento')).despesas, pag.despesas);
  const metasForcadas = await api.metas(m, 'pagamento');
  assert.equal(metasForcadas.visao, 'pagamento');
  assert.deepEqual(metasForcadas.itens.map((i) => centavos(i.gasto)), metasPag.itens.map((i) => centavos(i.gasto)));
  assert.notEqual(centavos((await api.summary(m, 'Todos')).despesas), centavos(pag.despesas), 'a chave Compra continua valendo fora do Início');
});

test('compra no cartão cai na fatura certa (fechamento e vencimento)', () => {
  const xp = { diaFechamento: 23, diaVencimento: 1 };
  assert.equal(vencimentoDaCompra('2026-12-22', xp), '2027-01-01');
  assert.equal(vencimentoDaCompra('2026-12-23', xp), '2027-02-01', 'no dia do fechamento já vai para a seguinte');
  const amazon = { diaFechamento: 1, diaVencimento: 15 };
  assert.equal(vencimentoDaCompra('2026-11-30', amazon), '2026-12-15');
  assert.equal(vencimentoDaCompra('2026-12-01', amazon), '2027-01-15');
  assert.equal(vencimentoDaCompra('2027-01-20', { diaFechamento: 25, diaVencimento: 30 }), '2027-01-30');
  assert.equal(vencimentoDaCompra('2027-01-26', { diaFechamento: 25, diaVencimento: 30 }), '2027-02-28', 'fevereiro sem dia 30');
  assert.equal(vencimentoDaCompra('2026-12-05', { diaVencimento: 10 }), '2027-01-10', 'sem fechamento: 8 dias antes');
  assert.equal(vencimentoDaCompra('2026-12-05', {}), '2026-12-05', 'conta comum não muda');
});

test('patrimônio: investimentos + contas − faturas, sem contar a conta de investimento duas vezes', () => {
  const p = patrimonioTotal([
    { tipo: 'Conta corrente', conferido: true, saldo: 1000 },
    { tipo: 'Cartão de crédito', conferido: true, saldo: -300.5 },
    { tipo: 'Cartão de crédito', conferido: true, saldo: 0 },
    { tipo: 'Investimento', conferido: true, saldo: 99999 },
    { tipo: 'Conta de investimento', conferido: true, saldo: 99999 },
    { tipo: 'FGTS', conferido: true, saldo: 500 },
    { tipo: 'Conta corrente', conferido: false, saldo: 777 },
    { tipo: 'Conta corrente', conferido: true, saldo: null },
  ], { itens: [{ saldo: 10000 }, { saldo: 2500.25 }, {}] });
  igual(p.investido, 12500.25);
  igual(p.emConta, 1500);
  igual(p.faturas, -300.5);
  igual(p.total, 12500.25 + 1500 - 300.5);
});

test('análise completa sem NaN, e a tela nunca mostra "NaN", "Infinity" ou "undefined"', () => {
  const r = analisar(d, `${d.current}-28`);
  const ruins = [];
  // Infinity é de propósito (reserva que não acaba = "sem prazo"); NaN é sempre erro de conta.
  const varre = (x, caminho) => {
    if (typeof x === 'number' && Number.isNaN(x)) ruins.push(caminho);
    else if (x && typeof x === 'object') Object.entries(x).forEach(([k, v]) => varre(v, `${caminho}.${k}`));
  };
  varre(r, 'analise');
  assert.deepEqual(ruins, []);
  const html = analiseHtml(r);
  assert.ok(html.length > 1000);
  assert.doesNotMatch(html, /NaN|Infinity|undefined|\[object Object\]/);
});

test('lançamentos: planilha → API compactada → app, sem perder nada', () => {
  const data = carregarGs(['Data.gs'], {});
  const lista = [
    { d: '2026-12-01', s: 'Zaffari', v: -218.74, t: 'Despesa', c: 'Mercado', a: 'Raiô Alimentação', u: 'Comum', l: 2 },
    { d: '2026-12-02', s: 'Salário', v: 9000, t: 'Receita', c: 'Salário', a: 'Itaú C/C', u: 'Higor', l: 3 },
    { d: '2026-12-02', s: 'IPVA', v: -1056.46, t: 'Despesa', c: 'Impostos', a: 'Itaú C/C', u: 'Comum', l: 7, x: 2, sb: 'Moto' },
    { d: '2026-12-03', s: 'Estorno', v: 59.66, t: 'Receita', c: 'Reembolso', a: 'Mercado Pago C/C', u: 'Higor', l: 8, x: 1 },
  ];
  const compacto = JSON.parse(JSON.stringify(data.compactTx_(lista)));
  const app = expand({ tx: compacto }).tx;
  assert.equal(app.length, lista.length);
  app.forEach((t, i) => {
    const o = lista[i];
    assert.deepEqual([t.d, t.s, t.v, t.c, t.a, t.u, t.l], [o.d, o.s, o.v, o.c, o.a, o.u, o.l], `linha ${i}`);
    assert.equal(t.sb, o.sb || '');
    assert.equal(t.x, o.x === 1 ? 'E' : o.x === 2 ? 'A' : '');
  });
  assert.equal(app[3].t, 'Despesa', 'reembolso vira abatimento');
  assert.equal(app[1].t, 'Receita');
});

test('valores digitados no formato brasileiro', () => {
  assert.equal(parseValor('1.234,56'), 1234.56);
  assert.equal(parseValor('58,82'), 58.82);
  assert.equal(parseValor('R$ 10'), 10);
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(diasNoMes('2028-02'), 29);
});
