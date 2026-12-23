// "Lido" nos cartões da Análise e backup semanal: quando somem, quando voltam, quando copiam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ambiente.mjs';
import { carregarGs } from './gas.mjs';

const { marca, situacaoLeitura } = await import('../../web/js/lidos.js');

test('lido some; volta com outra conclusão ou número mais de 10% diferente', () => {
  for (const v of [37, 999, 5163, 12000, 1036363]) {
    const m = marca({ conclusao: 'alugar', valor: v });
    const ve = (conclusao, valor) => situacaoLeitura(m, { conclusao, valor });
    assert.equal(ve('alugar', v), 'lido');
    assert.equal(ve('alugar', v * 1.08), 'lido', `${v} +8%`);
    assert.equal(ve('alugar', v * 0.93), 'lido', `${v} -7%`);
    assert.equal(ve('alugar', v * 1.12), 'mudou', `${v} +12%`);
    assert.equal(ve('alugar', v * 0.88), 'mudou', `${v} -12%`);
    assert.equal(ve('revisar', v), 'mudou');
    assert.equal(ve('alugar', -5), 'mudou', 'ficou negativo');
    assert.ok(m.p >= 0 && m.p < 10, 'guarda a posição na régua, não o valor');
  }
});

test('nunca lido é novo; texto fixo só volta se a versão do texto mudar', () => {
  assert.equal(situacaoLeitura(undefined, { valor: 10 }), 'novo');
  const m = JSON.parse(JSON.stringify(marca({ conclusao: '1' })));
  assert.equal(situacaoLeitura(m, { conclusao: '1' }), 'lido');
  assert.equal(situacaoLeitura(m, { conclusao: '2' }), 'mudou');
});

test('backup semanal: copia na primeira vez e depois a cada 7 dias', () => {
  const g = carregarGs(['../tools/arquivador/Arquivador.gs']);
  assert.equal(g.backupVencido_(null, '2026-12-24'), true);
  assert.equal(g.backupVencido_('2026-12-24', '2026-12-30'), false);
  assert.equal(g.backupVencido_('2026-12-24', '2026-12-31'), true);
  assert.equal(g.backupVencido_('2026-12-28', '2027-01-04'), true);
});
