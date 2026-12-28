// Open Finance (api/OpenFinance.gs): datas, faturas, encargos, pagamentos e privacidade das descrições.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarGs } from './gas.mjs';

const props = (p) => ({ getScriptProperties: () => ({ getProperty: (k) => (k in p ? p[k] : null) }) });
const g = carregarGs(['OpenFinance.gs'], { TZ: 'America/Sao_Paulo' });
const D = (s) => new Date(`${s}T12:00:00`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('data do banco (meia-noite UTC) fica no mesmo dia, sem voltar um dia', () => {
  assert.equal(iso(g.dataOuVazio_('2026-12-17T00:00:00.000Z')), '2026-12-17');
  assert.equal(g.dataOuVazio_('2026-12-17T00:00:00Z').getHours(), 12);
  assert.equal(g.dataOuVazio_(''), '');
  assert.equal(g.dataOuVazio_(null), '');
});

test('fatura: total positivo, encargos reais e multa informativa do Bradescard de fora', () => {
  const l = g.linhaFatura_({
    id: 'f1', dueDate: '2026-12-15T00:00:00Z', billClosingDate: '2026-12-01T00:00:00Z', totalAmount: 1500.97, minimumPaymentAmount: 225.15,
    financeCharges: [
      { type: 'OUTROS', additionalInfo: 'late_payment_fee', amount: 2.78 },
      { type: 'SEM_ENCARGO', amount: 0 },
      { type: 'IOF', amount: 0.004 },
      { type: 'IOF', amount: 1.23 },
      { type: 'JUROS_MORA_ATRASO_PAGAMENTO_FATURA', amount: -4.5 },
    ],
    payments: [{ amount: -139.12 }],
  }, 'Amazon Cartão', D('2026-12-06'));
  assert.equal(l[1], 'Amazon Cartão');
  assert.equal(iso(l[2]), '2026-12-15');
  assert.equal(iso(l[3]), '2026-12-01');
  assert.equal(l[4], 1500.97);
  assert.equal(l[6], 5.73, 'IOF 1,23 + juros 4,50; sem a multa informativa nem valores abaixo de 1 centavo');
  assert.equal(l[7], 'IOF, juros de mora');
  assert.equal(l[8], 139.12);
});

test('fatura negativa (crédito) vira zero e fatura muito antiga é ignorada', () => {
  assert.equal(g.linhaFatura_({ id: 'x', dueDate: '2026-12-01', totalAmount: -50 }, 'C', D('2026-12-06'))[4], 0);
  assert.equal(g.linhaFatura_({ id: 'x', dueDate: '2025-01-01', totalAmount: 10 }, 'C', D('2026-12-06')), null);
  assert.equal(g.linhaFatura_({ id: 'x' }, 'C', D('2026-12-06')), null);
});

const linhas = (dados, nome) => dados.map(([v, f, total, pago]) => [0, nome, D(v), D(f), total, 0, 0, '', pago, 'id']);

test('pagamento contado na fatura seguinte (Bradescard/Amazon) volta para a fatura certa', () => {
  const amz = linhas([['2026-08-15', '2026-08-01', 519.31, 556.03], ['2026-09-15', '2026-09-01', 452.84, 519.31],
    ['2026-10-15', '2026-10-01', 821.4, 452.84], ['2026-11-15', '2026-11-02', 139.12, 1130.8], ['2026-12-15', '2026-12-01', 1500.97, 139.12]], 'Amazon');
  g.atribuirPagamentos_(amz, []);
  assert.deepEqual(amz.map((l) => l[8]), [519.31, 452.84, 1130.8, 139.12, 0]);
});

test('pagamento na própria fatura (Itaú, XP, Nubank, Mercado Pago) fica como está', () => {
  const ita = linhas([['2026-10-01', '2026-09-23', 300, 300], ['2026-11-01', '2026-10-23', 167.02, 167.02], ['2026-12-01', '2026-11-24', 236.89, 236.89]], 'Itaú');
  g.atribuirPagamentos_(ita, []);
  assert.deepEqual(ita.map((l) => l[8]), [300, 167.02, 236.89]);
});

test('pagamento que só aparece nas transações do cartão conta na fatura aberta', () => {
  const nu = linhas([['2026-11-03', '2026-10-25', 0, 0], ['2026-12-01', '2026-11-24', 479.4, 0]], 'Nubank');
  g.atribuirPagamentos_(nu, [
    { description: 'Pagamento recebido', amount: 479.4, type: 'CREDIT', date: '2026-11-30T00:00:00Z' },
    { description: 'Estorno loja', amount: 50, type: 'CREDIT', date: '2026-11-30T00:00:00Z' },
    { description: 'Compra', amount: 10, type: 'DEBIT', date: '2026-11-30T00:00:00Z' },
  ]);
  assert.deepEqual(nu.map((l) => l[8]), [0, 479.4]);
});

test('sinal do valor: crédito positivo, débito negativo, sempre em centavos', () => {
  assert.equal(g.valorOpenFinance_({ type: 'CREDIT', amount: -10.005 }), 10.01);
  assert.equal(g.valorOpenFinance_({ type: 'DEBIT', amount: 33.3 }), -33.3);
  assert.equal(g.valorOpenFinance_({ type: 'DEBIT', amount: 'x' }) + 0, 0);
});

test('rendimento diário da conta é reconhecido; Pix e valores grandes não', () => {
  const conta = { type: 'BANK' };
  assert.equal(g.rendimentoDiario_({ type: 'CREDIT', amount: 3.2, description: 'Rendimentos' }, conta), true);
  assert.equal(g.rendimentoDiario_({ type: 'CREDIT', amount: 3.2, description: 'Pix recebido' }, conta), false);
  assert.equal(g.rendimentoDiario_({ type: 'CREDIT', amount: 150, description: 'Rendimento' }, conta), false);
  assert.equal(g.rendimentoDiario_({ type: 'CREDIT', amount: 3.2, description: 'Rendimento' }, { type: 'CREDIT' }), false);
});

test('descrição sem dados pessoais: nome do titular, CPF, CNPJ, agência e conta saem', () => {
  const s = g.descricaoSegura_('Pix recebido de Fulano de Tal Silva CPF 123.456.789-09 AG 1234 CC 98765-4', 'Fulano Silva');
  assert.equal(s, 'Pix recebido de titular CPF ••• AG ••• CC •••');
  assert.equal(g.descricaoSegura_('TED 12.345.678/0001-90 EMPRESA', ''), 'TED ••• EMPRESA');
  assert.equal(g.descricaoSegura_('Pedido 12345678901', ''), 'Pedido •••');
  assert.equal(g.descricaoSegura_('Zaffari Garibaldi', 'Fulano Silva'), 'Zaffari Garibaldi', 'descrição comum não muda');
  assert.ok(g.descricaoSegura_('x'.repeat(500), '').length <= 200);
});

test('credenciais: a segunda pessoa usa as da primeira; quem não tem banco fica de fora', () => {
  const h = carregarGs(['OpenFinance.gs'], { TZ: 'America/Sao_Paulo', PropertiesService: props({
    PLUGGY_PESSOAS: 'higor, angela, outro', PLUGGY_HIGOR_CLIENT_ID: 'id', PLUGGY_HIGOR_SECRET: 's',
    PLUGGY_HIGOR_ITEMS: 'a, b', PLUGGY_ANGELA_ITEMS: 'c',
  }) });
  const cfg = h.pluggyConfig_();
  assert.deepEqual(cfg.map((c) => [c.pessoa, c.principal, c.clientId, c.items.join('+')]), [['HIGOR', true, 'id', 'a+b'], ['ANGELA', false, 'id', 'c']]);
  assert.equal(h.nomePessoa_('ANGELA'), 'Ângela');
  assert.equal(h.nomePessoa_('MARIA'), 'Maria');
});

test('movimento de investimento: sentido, valores positivos, IR e IOF, sem dados pessoais', () => {
  const l = g.linhaMovimento_({
    id: 'm1', date: '2026-12-02T00:00:00Z', type: 'INTEREST', movementType: 'CREDIT', description: 'Cupom CPF 123.456.789-09',
    amount: -1927.05, netAmount: 1700.5, quantity: 1, expenses: { incomeTax: 226.55, iof: 0 },
  }, { id: 'inv1', name: 'COE Soberano' }, 'Itaú C/C', D('2026-12-28'));
  assert.equal(iso(l[1]), '2026-12-02');
  assert.deepEqual(l.slice(2, 8), ['Itaú C/C', 'COE Soberano', 'inv1', 'INTEREST', 'Entrada', 'Cupom CPF •••']);
  assert.deepEqual(l.slice(8, 13), [1927.05, 1700.5, 226.55, 0, 1]);
  assert.equal(g.linhaMovimento_({ id: 'm2', date: '2026-12-01', movementType: 'DEBIT', value: 500 }, { id: 'i' }, 'XP', D('2026-12-28'))[6], 'Saída');
});

test('movimentos: só os dos últimos dias, em todas as páginas', () => {
  const paginas = { 1: { totalPages: 2, results: [{ id: 'a', date: '2026-12-20' }, { id: 'b', date: '2024-01-01' }] }, 2: { totalPages: 2, results: [{ id: 'c', tradeDate: '2026-11-30' }] } };
  const h = carregarGs(['OpenFinance.gs'], { TZ: 'America/Sao_Paulo', UrlFetchApp: {
    fetch: (url) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(paginas[url.match(/page=(\d+)/)[1]]) }),
  } });
  assert.deepEqual(h.pluggyMovimentos_('inv', 'k', D('2026-12-28')).map((m) => m.id), ['a', 'c']);
});

test('reservas da conta (cofrinhos) e aplicação automática viram linhas da posição', () => {
  const ls = g.linhasReservas_({ id: 'c1', type: 'BANK', subtype: 'CHECKING_ACCOUNT', bankData: {
    reservedBalances: [{ name: 'Emergências', amount: 11590.5 }, { description: 'Virada', balance: 5041.09 }, { name: 'sem valor' }, null],
    automaticallyInvestedBalance: 12.3,
  } }, 'Mercado Pago C/C', D('2026-12-28'));
  assert.deepEqual(ls.map((l) => [l[1], l[2], l[3], l[9], l[12]]), [
    ['Reserva', 'Mercado Pago C/C', 'Emergências', 11590.5, 'c1'],
    ['Reserva', 'Mercado Pago C/C', 'Virada', 5041.09, 'c1'],
    ['Aplicação automática', 'Mercado Pago C/C', 'Saldo aplicado automaticamente', 12.3, 'c1'],
  ]);
  assert.ok(ls.every((l) => l.length === 22), 'mesmas 22 colunas da posição');
  assert.deepEqual(g.linhasReservas_({ id: 'c', bankData: { automaticallyInvestedBalance: 0 } }, 'X', D('2026-12-28')), []);
});

test('empréstimo: saldo devedor negativo na posição', () => {
  const l = g.linhaEmprestimo_({ id: 'e1', productName: 'Financiamento', contractAmount: 50000, outstandingBalance: 32000, CET: 1.9 }, 'Itaú C/C', D('2026-12-28'));
  assert.deepEqual([l[1], l[3], l[6], l[8], l[9], l[12], l.length], ['Empréstimo', 'Financiamento', 'CET 1.9%', 50000, -32000, 'e1', 22]);
});
