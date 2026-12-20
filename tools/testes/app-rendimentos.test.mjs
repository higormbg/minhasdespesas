// Rendimentos por mês em R$ (web/js/api.js e web/js/rentabilidade.js): na conta x nas
// aplicações, mês parcial e estimativa do mês atual sem contar o que paga no caminho.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { rendimentosMensais } = await import('../../web/js/api.js');
const { estimativaRendimentoMes } = await import('../../web/js/rentabilidade.js');

const d = {
  accounts: [
    { nome: 'Itaú C/C', tipo: 'Conta corrente' },
    { nome: 'Itaú Aplicação', tipo: 'Investimento' },
    { nome: 'XP Higor', tipo: 'Conta de investimento' },
  ],
  tx: [
    { d: '2026-10-01', t: 'Receita', c: 'Rendimentos', a: 'Itaú Aplicação', v: 2700, s: 'Rendimento' },
    { d: '2026-10-15', t: 'Receita', c: 'Rendimentos', a: 'Itaú C/C', v: 300, s: 'KNCR11' },
    { d: '2026-10-20', t: 'Receita', c: 'Rendimentos', a: 'XP Higor', v: -50, s: 'Marcação' },
    { d: '2026-11-28', t: 'Saldo inicial', c: 'Saldo inicial', a: 'XP Higor', v: 494, s: 'Ajuste de saldo (rendimentos acumulados)' },
    { d: '2026-11-15', t: 'Receita', c: 'Rendimentos', a: 'Itaú C/C', v: 280, s: 'KNCR11' },
    { d: '2026-12-02', t: 'Receita', c: 'Rendimentos', a: 'Itaú C/C', v: 1927.05, s: 'Cupom COE' },
    { d: '2026-12-03', t: 'Receita', c: 'Salário', a: 'Itaú C/C', v: 9000, s: 'Salário' },
    { d: '2025-11-30', t: 'Receita', c: 'Rendimentos', a: 'Itaú C/C', v: 999, s: 'fora da janela' },
  ],
};

test('separa o que caiu na conta do que rendeu na aplicação, mês a mês', () => {
  const L = rendimentosMensais(d, '2026-12-10');
  assert.equal(L.length, 12);
  assert.equal(L[0].mes, '2026-01');
  const out = L.find((l) => l.mes === '2026-10');
  assert.equal(out.conta, 300);
  assert.equal(out.aplic, 2650, 'marcação negativa abate');
  assert.equal(out.total, 2950);
  assert.equal(out.contas[0].nome, 'Itaú Aplicação');
  assert.equal(L.find((l) => l.mes === '2026-11').parcial, true, 'ajuste de rendimentos acumulados');
  const dez = L[L.length - 1];
  assert.equal(dez.atual, true);
  assert.equal(dez.conta, 1927.05, 'salário não entra');
  assert.equal(dez.aplic, 0);
});

test('estimativa do mês: só o que rende no patrimônio, pelas taxas contratadas', () => {
  const inv = {
    indices: [{ mes: '2026-10', cdi: 0.01, ipca: 0.004 }, { mes: '2026-11', cdi: 0.0105, ipca: null }],
    itens: [
      { produto: 'CDB Factacfi 108% CDI', indexador: 'CDI', taxaNum: 108, saldo: 100000, classe: 'Renda fixa' },
      { produto: 'CDB BMG pré 14,82%', indexador: 'Prefixado', taxaNum: 14.82, saldo: 50000, classe: 'Renda fixa' },
      { produto: 'FII KNCR11', indexador: 'Variável', saldo: 29000, classe: 'FIIs' },
      { produto: 'COE XP Movida 2029 RF Pré (cupom semestral)', indexador: 'Prefixado', taxaNum: 15, saldo: 6000, classe: 'Renda fixa' },
      { produto: 'Debênture Vero pré 15,78%', indexador: 'Prefixado', taxaNum: 15.78, saldo: 16000, classe: 'Renda fixa' },
      { produto: 'XP Debêntures Incentivadas CDI CP (fundo infra)', indexador: 'Variável', saldo: 52000, classe: 'Fundos' },
      { produto: 'Criptomoedas', indexador: 'Variável', saldo: 31, classe: 'Cripto' },
    ],
  };
  const e = estimativaRendimentoMes(inv, '2026-12-10');
  assert.equal(e.base, '2026-10', 'último mês com CDI e IPCA');
  const nomes = e.itens.map((i) => i.rot);
  assert.ok(nomes.includes('XP Debêntures Incentivadas CDI CP (fundo infra)'), 'fundo de debêntures rende no patrimônio');
  assert.ok(!nomes.some((n) => /KNCR11|cupom|Vero|Cripto/.test(n)), 'FII, cupom, debênture e cripto ficam de fora');
  const esperado = 100000 * 0.0108 + 50000 * ((1.1482 ** (1 / 12)) - 1) + 52000 * 0.01;
  assert.ok(Math.abs(e.mes - esperado) < 0.01);
  assert.ok(Math.abs(e.ateHoje - (esperado * 10) / 31) < 0.01);
  assert.equal(estimativaRendimentoMes({ indices: [], itens: inv.itens }, '2026-12-10'), null);
});

test('folha da conta: rendimento do mês sobre o saldo do começo do mês, comparado com o CDI', async () => {
  const { rendimentoDaConta, ultimosDaConta, expand } = await import('../../web/js/api.js');
  const raw = {
    tx: [
      { d: '2026-10-31', t: 'Receita', c: 'Rendimentos', a: 'Itaú Aplicação', v: 1000, s: 'Rendimento' },
      { d: '2026-11-30', t: 'Receita', c: 'Rendimentos', a: 'Itaú Aplicação', v: 1100, s: 'Rendimento' },
      { d: '2026-12-31', t: 'Receita', c: 'Rendimentos', a: 'Itaú Aplicação', v: 1200, s: 'mês atual: fica de fora' },
    ],
    mov: { t: ['Transferência', 'Saldo inicial'], a: ['Itaú Aplicação', 'XP Higor'],
      rows: [['2026-11-10', 'Aplicação', 10000, 0, 0], ['2026-11-28', 'Ajuste de saldo', 500, 1, 1]] },
    investments: { indices: [{ mes: '2026-10', cdi: 0.01 }, { mes: '2026-11', cdi: 0.0105 }] },
  };
  const d = expand(raw);
  assert.equal(d.mov.length, 2);
  assert.equal(d.mov[1].t, 'Saldo inicial');
  assert.equal(d.mov[1].a, 'XP Higor');
  const r = rendimentoDaConta(d, 'Itaú Aplicação', 112300, '2026-12-20');
  assert.deepEqual(r.map((x) => x.mes), ['2026-10', '2026-11'], 'só meses fechados com rendimento');
  // Começo de novembro: 112.300 − (1.100 + 10.000 + 1.200) = 100.000.
  assert.equal(r[1].ini, 100000);
  assert.equal(r[1].pct, 0.011);
  assert.ok(Math.abs(r[1].doCdi - 0.011 / 0.0105) < 1e-9);
  // Começo de outubro: 100.000 − 1.000 = 99.000.
  assert.equal(r[0].ini, 99000);
  assert.deepEqual(rendimentoDaConta(d, 'Itaú Aplicação', null, '2026-12-20').map((x) => x.pct), [null, null], 'sem saldo: sem %');
  const ult = ultimosDaConta(d, 'Itaú Aplicação');
  assert.equal(ult.length, 4, 'transferência entra na lista da conta');
  assert.equal(ult[0].d, '2026-12-31');
  assert.deepEqual(expand({ tx: [] }).mov, [], 'API antiga, sem mov: lista vazia');
});
