// Objetivos: guardado pelos investimentos com o mesmo nome, quanto guardar por mês e o que fica
// preso até depois da data (web/js/api.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { objetivosDe, mesesAte } = await import('../../web/js/api.js');

test('meses até a data contam o mês de hoje só se ainda dá tempo', () => {
  assert.equal(mesesAte('2026-12-09', '2027-06-30'), 7);
  assert.equal(mesesAte('2026-12-09', '2027-06-01'), 6);
  assert.equal(mesesAte('2026-12-09', '2026-12-20'), 1);
  assert.equal(mesesAte('2026-12-09', '2026-12-05'), 0);
  assert.equal(mesesAte('2026-12-09', '2025-01-01'), 0);
});

const d = {
  investments: {
    itens: [
      { produto: 'CDB A', instituicao: 'Banco A', objetivo: 'Viagem Itália', saldo: 10000, liquidez: 'Diária' },
      { produto: 'CDB B', instituicao: 'Banco B', objetivo: ' viagem itália ', saldo: 5000, liquidez: 'No vencimento', vencimento: '2028-01-10' },
      { produto: 'Zerado', objetivo: 'Viagem Itália', saldo: 0 },
      { produto: 'Outro', objetivo: 'Aposentadoria', saldo: 99999 },
    ],
  },
  objetivos: [
    { nome: 'Viagem Itália', alvo: 30000, data: '2027-06-30', aParte: 1000 },
    { nome: 'Reserva', alvo: 20000, data: null, aParte: 0 },
    { nome: 'Carro', alvo: 50000, data: '2026-11-30', aParte: 0 },
    { nome: 'Feito', alvo: 500, data: '2027-01-31', aParte: 800 },
    { nome: 'Livre', alvo: 0, data: null, aParte: 300 },
  ],
};

test('guardado soma investimentos do objetivo (sem diferença de maiúsculas) e o guardado à parte', () => {
  const [v] = objetivosDe(d, '2026-12-09');
  assert.equal(v.investido, 15000);
  assert.equal(v.guardado, 16000);
  assert.equal(v.falta, 14000);
  assert.equal(v.investimentos.length, 2, 'aplicação zerada fica de fora');
  assert.equal(v.status, 'andamento');
  assert.equal(v.meses, 7);
  assert.equal(v.porMes, 2000);
  assert.equal(v.preso, 5000, 'CDB que vence depois da data alvo');
  assert.ok(Math.abs(v.pct - 16000 / 30000) < 1e-9);
});

test('sem data, prazo vencido, atingido e sem valor alvo', () => {
  const [, reserva, carro, feito, livre] = objetivosDe(d, '2026-12-09');
  assert.equal(reserva.status, 'sem-prazo');
  assert.equal(reserva.porMes, null);
  assert.equal(carro.status, 'vencido');
  assert.equal(carro.falta, 50000);
  assert.equal(feito.status, 'atingido');
  assert.equal(feito.falta, 0);
  assert.equal(livre.status, 'sem-alvo');
  assert.equal(livre.pct, null);
});

test('sem a aba Objetivos, lista vazia', () => {
  assert.deepEqual(objetivosDe({ investments: { itens: [] } }, '2026-12-09'), []);
});
