// Envio de lançamento novo com rede ruim: tempo-limite, resposta que não é da API e reenvio
// sem gravar duas vezes (app em web/js/api.js e API em api/Write.gs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarGs } from './gas.mjs';

const { lerResposta, nonceDoEnvio } = await import('../../web/js/api.js');

test('resposta da API em JSON passa direto', () => {
  assert.deepEqual(lerResposta(200, '{"ok":true,"result":1}'), { ok: true, result: 1 });
});

test('página de erro do Google vira mensagem clara, não erro de JSON', () => {
  assert.throws(() => lerResposta(200, '<!DOCTYPE html><html>Erro</html>'),
    (e) => e.code === 'BAD_RESPONSE' && /Resposta inesperada/.test(e.message));
  assert.throws(() => lerResposta(503, '<html>Service Unavailable</html>'),
    (e) => e.code === 'BAD_RESPONSE' && /ocupado/.test(e.message));
  assert.throws(() => lerResposta(429, ''), (e) => /ocupado/.test(e.message));
});

test('tocar em Salvar de novo com os mesmos dados reusa o código do envio', () => {
  const t0 = 1_000_000;
  const a = { tipo: 'Despesa', valor: 10, descricao: 'Água', data: '2026-12-09' };
  const n1 = nonceDoEnvio(a, t0);
  assert.match(n1, /^[0-9a-f]{36}$/);
  assert.equal(nonceDoEnvio({ ...a }, t0 + 30_000), n1, 'mesmo lançamento, mesmo código');
  const n2 = nonceDoEnvio({ ...a, valor: 11 }, t0 + 31_000);
  assert.notEqual(n2, n1, 'dados diferentes, código novo');
  assert.notEqual(nonceDoEnvio({ ...a, valor: 11 }, t0 + 31_000 + 10 * 60_000), n2, 'depois de 10 min, código novo');
});

function api(cacheInicial, aoTravar) {
  const cache = new Map(cacheInicial);
  const gravadas = [];
  const g = carregarGs(['Write.gs'], {
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => aoTravar && aoTravar(cache), releaseLock() {} }) },
    sheet_: () => { gravadas.push('planilha aberta'); throw new Error('não devia gravar'); },
    rows_: (aba) => (aba === 'Categorias' ? [{ Categoria: 'Alimentação', Tipo: 'Despesa' }] : [{ Conta: 'XP Cartão', Ativa: 'Sim' }]),
    str_: (v) => (v == null ? '' : String(v)), rateLimit_() {}, audit_() {},
    TZ: 'America/Sao_Paulo', VERSION_CACHE_KEY: 'k',
  });
  return { g, gravadas, cache };
}

const hoje = new Date();
const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
const envio = { nonce: 'abcdefabcdefabcdef12', data: iso, tipo: 'Despesa', valor: 5, descricao: 'Água', categoria: 'Alimentação', conta: 'XP Cartão', uso: 'Comum' };

test('API: envio já gravado não grava de novo', () => {
  const { g, gravadas } = api([['nonce:' + envio.nonce, '1']]);
  assert.deepEqual(g.handleTxCreate_(envio, 'teste@exemplo.com'), { ok: true, duplicado: true });
  assert.equal(gravadas.length, 0);
});

test('API: reenvio que chega enquanto o primeiro grava espera a trava e não duplica', () => {
  // A primeira tentativa termina (e marca o código) enquanto a segunda espera a trava.
  const { g, gravadas } = api([], (cache) => cache.set('nonce:' + envio.nonce, '1'));
  assert.deepEqual(g.handleTxCreate_(envio, 'teste@exemplo.com'), { ok: true, duplicado: true });
  assert.equal(gravadas.length, 0);
});
