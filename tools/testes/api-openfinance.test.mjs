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
