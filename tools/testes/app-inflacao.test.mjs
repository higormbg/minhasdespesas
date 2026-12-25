// Gastos x inflação em Relatórios › Ano (web/js/relatorio-ano.js), com dados fictícios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { inflacaoEntre, periodoHtml } = await import('../../web/js/relatorio-ano.js');
// Mesmo endereço (?v=) que o app usa, para ser a mesma cópia do estado.
const v = /VERSION: '([^']+)'/.exec(readFileSync(new URL('../../web/js/config.js', import.meta.url), 'utf8'))[1];
const { state } = await import(`../../web/js/nucleo.js?v=${v}`);
const { shiftMonth } = await import('../../web/js/ui.js');

const meses = (de, n) => Array.from({ length: n }, (_, k) => shiftMonth(de, k));
const serie = (de, n, v) => meses(de, n).map((mes) => ({ mes, cdi: 0.01, ipca: v }));

test('inflação entre períodos: preço médio de um contra o do outro', () => {
  const a = meses('2025-01', 12), b = meses('2026-01', 12);
  assert.ok(Math.abs(inflacaoEntre(serie('2024-06', 31, 0.004), a, b) - (1.004 ** 12 - 1)) < 1e-9);
  assert.equal(inflacaoEntre(serie('2025-01', 24, 0), a, b), 0);
});

test('IPCA ainda não publicado: até 2 meses segue; mais que isso ou buraco no meio, não mostra', () => {
  const a = meses('2025-01', 12), b = meses('2026-01', 12), s = serie('2025-01', 24, 0.004);
  const sem = (...ms) => s.map((x) => (ms.includes(x.mes) ? { ...x, ipca: null } : x));
  assert.ok(inflacaoEntre(sem('2026-11', '2026-12'), a, b) > 0.045);
  assert.equal(inflacaoEntre(sem('2026-10', '2026-11', '2026-12'), a, b), null);
  assert.equal(inflacaoEntre(sem('2025-06'), a, b), null);
  assert.equal(inflacaoEntre([], a, b), null);
});

test('tela do ano: mostra o gasto descontada a inflação', () => {
  state.today = '2027-01-10'; state.uso = 'Todos';
  const tx = (ano, v) => meses(`${ano}-01`, 12).flatMap((m) => [{ d: `${m}-05`, t: 'Despesa', c: 'Mercado', v: -v, u: 'Comum' }, { d: `${m}-06`, t: 'Receita', c: 'Salário', v: 5000, u: 'Comum' }]);
  const d = { months: meses('2025-01', 24), tx: [...tx(2025, 1000), ...tx(2026, 1100)], forecast: [], investments: { indices: serie('2025-01', 24, 0.004) } };
  const html = periodoHtml(d, '2026');
  assert.match(html, /Comparando com os 12 meses anteriores: gastos de R\$\s1\.100 por mês/);
  assert.match(html, /A inflação nesse meio-tempo foi de 5%: descontando, vocês gastaram 5% a mais\./);
  assert.ok(!/A inflação/.test(periodoHtml({ ...d, investments: null }, '2026')));
  assert.ok(!/A inflação/.test(periodoHtml(d, '2025')), 'sem período anterior completo');
});
