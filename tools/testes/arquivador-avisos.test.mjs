// Avisos diários por e-mail (tools/arquivador/Avisos.gs): o que entra, quando e uma vez só.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarGs } from './gas.mjs';

const g = carregarGs(['../tools/arquivador/Arquivador.gs', '../tools/arquivador/Avisos.gs']);

const base = () => ({
  mes: '2026-12',
  contas: [
    { conta: 'Itaú C/C', tipo: 'Conta corrente', diaVencimento: null, saldo: 100, saldoEm: '2026-12-09' },
    { conta: 'Nubank Cartão', tipo: 'Cartão de crédito', diaVencimento: 15, saldo: -800, saldoEm: '2026-12-08' },
    { conta: 'XP Cartão', tipo: 'Cartão de crédito', diaVencimento: 10, saldo: -300, saldoEm: '2026-12-01' },
  ],
  previsto: [
    { id: 'P1', mes: '2026-12', dia: 11, descricao: 'Condomínio', tipo: 'Despesa', conta: 'Itaú C/C', valor: 700, status: 'Previsto' },
    { id: 'P2', mes: '2026-12', dia: 11, descricao: 'Streaming', tipo: 'Despesa', conta: 'Nubank Cartão', valor: 50, status: 'Previsto' },
    { id: 'P3', mes: '2026-12', dia: 10, descricao: 'Energia', tipo: 'Despesa', conta: 'Itaú C/C', valor: 200, status: 'Realizado' },
    { id: 'P4', mes: '2026-12', dia: 22, descricao: 'IPVA moto', tipo: 'Despesa', conta: 'Itaú C/C', valor: 1056.46, status: 'Previsto' },
  ],
  faturas: [{ conta: 'XP Cartão', vence: '2026-12-10', total: 320.5, pago: 0 }],
  pagos: [],
  lembretes: [
    { id: 'L01', item: 'IPVA e licenciamento da moto', vence: '2026-12-20', valor: 1056.46 },
    { id: 'L07', item: 'Carteirinhas de estudante', vence: '2026-12-11', valor: 177.78 },
  ],
  metas: [
    { nome: 'Mercado', valor: 1000, gasto: 920 },
    { nome: 'Restaurantes', valor: 500, gasto: 650 },
    { nome: 'Lazer', valor: 400, gasto: 100 },
  ],
});

const nomes = (r) => r.itens.map((a) => `${a.etapa}:${a.nome}`);

test('em até 2 dias, no dia e metas acima de 90% e 100%; cartão e realizado ficam de fora', () => {
  const r = g.avisosDoDia_(base(), '2026-12-09', {});
  assert.deepEqual(nomes(r), [
    'breve:Fatura XP', 'breve:Condomínio', 'breve:Carteirinhas de estudante',
    'meta90:Mercado', 'meta100:Restaurantes',
  ]);
  const xp = r.itens[0];
  assert.equal(xp.valor, 320.5, 'fatura fechada: valor exato do banco');
  assert.equal(xp.dias, 1);
});

test('cada etapa sai uma vez só; no dia do vencimento avisa de novo', () => {
  const r1 = g.avisosDoDia_(base(), '2026-12-09', {});
  const marcas = Object.fromEntries(r1.marcar.map((k) => [k, '2026-12-09']));
  const r2 = g.avisosDoDia_(base(), '2026-12-09', marcas);
  assert.equal(r2.itens.length, 0, 'nada novo no mesmo dia');
  const r3 = g.avisosDoDia_(base(), '2026-12-10', marcas);
  assert.deepEqual(nomes(r3), ['hoje:Fatura XP']);
  assert.ok(marcas['aviso|meta90|2026-12|Restaurantes'], 'passou direto de 100%: o 90% fica marcado também');
});

test('venceu ontem e não está pago: avisa; pago (app ou banco) não', () => {
  const d = base();
  d.pagos = ['2026-12|P1'];
  const r = g.avisosDoDia_(d, '2026-12-11', {});
  assert.ok(nomes(r).includes('atrasado:Fatura XP'));
  assert.ok(!nomes(r).some((n) => n.includes('Condomínio')), 'marcado como pago no app');
  d.faturas[0].pago = 320.5;
  assert.ok(!nomes(g.avisosDoDia_(d, '2026-12-11', {})).some((n) => n.includes('Fatura XP')), 'banco registrou o pagamento');
});

test('lembrete que também é conta do Previsto sai uma vez só; fatura sem valor fechado avisa sem valor', () => {
  const r = g.avisosDoDia_(base(), '2026-12-20', {});
  assert.deepEqual(nomes(r).filter((n) => !n.startsWith('meta')), ['breve:IPVA moto']);
  const d = base();
  d.faturas = [];
  d.contas[2].saldoEm = '2026-11-01';
  const fx = g.avisosDoDia_(d, '2026-12-08', {}).itens.find((a) => a.nome === 'Fatura XP');
  assert.equal(fx.valor, null);
  assert.match(g.linhaAviso_(fx)[1], /valor ainda não fechado/);
});

test('texto do e-mail', () => {
  const r = g.avisosDoDia_(base(), '2026-12-09', {});
  assert.equal(g.assuntoAvisos_(r.itens), 'Minhas Despesas: 5 avisos');
  assert.deepEqual(g.linhaAviso_(r.itens[0]), ['Fatura XP vence 10/12 (amanhã)', 'R$ 320,50.']);
  assert.deepEqual(g.linhaAviso_(r.itens[3]), ['Meta Mercado em 92%', 'R$ 920,00 de R$ 1.000,00; restam R$ 80,00 até o fim do mês']);
  assert.equal(g.assuntoAvisos_([r.itens[4]]), 'Minhas Despesas: Meta Restaurantes passou do limite');
  assert.doesNotThrow(() => g.htmlAvisos_(r.itens));
  assert.match(g.textoAvisos_(r.itens), /^- Fatura XP vence 10\/12/);
});

test('virada de ano: dezembro olha janeiro também', () => {
  const d = base();
  d.previsto = [{ id: 'J1', mes: '2027-01', dia: 1, descricao: 'Aluguel', tipo: 'Despesa', conta: 'Itaú C/C', valor: 2000, status: '' }];
  d.lembretes = []; d.metas = []; d.faturas = []; d.contas = d.contas.slice(0, 1);
  assert.deepEqual(nomes(g.avisosDoDia_(d, '2026-12-30', {})), ['breve:Aluguel']);
});
