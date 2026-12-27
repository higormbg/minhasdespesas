// Service worker (web/sw.js): ao atualizar, só apaga as cópias antigas deste app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('atualizar não apaga o que é dos outros apps', async () => {
  const codigo = readFileSync(new URL('../../web/sw.js', import.meta.url), 'utf8');
  const atual = /const VERSION = '([^']+)'/.exec(codigo)[1];
  const fica = [atual, 'mp-1.0.0', 'mp-sessao', 'mv-1.0.0', 'mv-sessao', 'mv-pesados', 'mi-0.1.0'];
  let guardados = ['md-0.0.1', 'md-1.30.0', ...fica];
  const ouvintes = {};
  vm.runInNewContext(codigo, {
    self: { addEventListener: (n, f) => { ouvintes[n] = f; }, clients: { claim: async () => {} } },
    caches: { keys: async () => guardados, delete: async (k) => { guardados = guardados.filter((x) => x !== k); } },
    URL, Promise,
  });
  let fim;
  ouvintes.activate({ waitUntil: (p) => { fim = p; } });
  await fim;
  assert.deepEqual([...guardados], fica);
});
