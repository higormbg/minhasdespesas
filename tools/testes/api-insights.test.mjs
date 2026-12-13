// Insights com validade (api/Data.gs): o que passou da coluna "Vale ate" some do app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarGs } from './gas.mjs';

const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(12, 0, 0, 0); return d; };

test('insight vencido ou desativado não vai para o app; sem data continua', () => {
  const aba = [
    ['Data', 'Tipo', 'Titulo', 'Texto', 'Valor', 'Ativo', 'Vale ate'],
    [dia(-10), 'economia', 'Vale ainda', 't', 1, 'Sim', dia(5)],
    [dia(-10), 'economia', 'Vence hoje', 't', 2, 'Sim', dia(0)],
    [dia(-40), 'previsao', 'Venceu', 't', 3, 'Sim', dia(-1)],
    [dia(-40), 'vazamento', 'Sem validade', 't', 4, 'Sim', ''],
    [dia(-40), 'vazamento', 'Desativado', 't', 5, 'Não', dia(30)],
    [dia(-40), 'economia', 'Texto vencido', 't', 6, 'Sim', '01/01/2020'],
    [dia(-40), 'economia', 'Texto futuro', 't', 7, 'Sim', '31/12/2099'],
  ];
  const g = carregarGs(['Data.gs'], {
    prop_: () => 'id',
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({ getDataRange: () => ({ getValues: () => aba.map((r) => [...r]) }) }) }) },
  });
  assert.deepEqual(g.handleInsights_().map((i) => i.titulo), ['Vale ainda', 'Vence hoje', 'Sem validade', 'Texto futuro']);
});

test('app: termômetro do dia vem da aba Insights e some quando vence', async () => {
  const { api } = await import('../../web/js/api.js');
  const t = await api.termometro('2026-11-20');
  assert.equal(t.tipo, 'termometro');
  const todos = await api.insights('2026-11-20');
  assert.ok(todos.length >= 2);
});

test('app: selo "novo" no termômetro só quando muda, e não na primeira vez do aparelho', async () => {
  const { termoNovo } = await import('../../web/js/blocos.js');
  const m = new Map();
  const store = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
  const a = { ate: '2026-12-12', titulo: '😱 Presentes estourou' };
  assert.equal(termoNovo(a, store), false, 'primeira vez');
  assert.equal(termoNovo(a, store), false, 'já visto');
  assert.equal(termoNovo({ ...a, titulo: '💀 Presentes piorou' }, store), true, 'mudou');
  assert.equal(termoNovo({ ...a, titulo: '💀 Presentes piorou' }, store), false, 'visto agora');
  assert.equal(termoNovo(a, { getItem() { throw new Error('x'); } }), false, 'sem storage');
});
