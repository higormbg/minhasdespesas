// Porta de entrada da API (api/Main.gs): sem sessão válida, só auth.login responde.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { carregarGs } from './gas.mjs';

const arquivos = readdirSync(new URL('../../api/', import.meta.url)).filter((f) => f.endsWith('.gs'));
const props = { SESSION_SECRET: 'teste', SESSION_VERSION: '1', ALLOWED_EMAILS: 'a@exemplo.com', SPREADSHEET_ID: 'x', GOOGLE_CLIENT_ID: 'x' };
const saida = (t) => ({ setMimeType: () => t });
const g = carregarGs(arquivos, {
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }), getProperty: (k) => props[k] || null }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  ContentService: { createTextOutput: saida, MimeType: { JSON: 'json' } },
});
const post = (corpo) => JSON.parse(g.doPost({ postData: { contents: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) } }));

test('toda ação da lista, menos o login, recusa quem não tem sessão', () => {
  const acoes = Object.keys(g.handlers_()).filter((a) => a !== 'auth.login');
  assert.ok(acoes.length > 5);
  for (const action of acoes) for (const session of [undefined, '', 'a.b']) assert.equal(post({ action, session }).error, 'UNAUTHENTICATED', action);
});

test('nomes herdados do JavaScript não contam como ação', () => {
  for (const action of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', '__defineGetter__']) {
    assert.equal(post({ action, params: { a: 1 } }).error, 'NOT_FOUND', action);
  }
});

test('pedido enorme ou fora do formato é recusado', () => {
  assert.equal(post(JSON.stringify({ action: 'x'.repeat(65000) })).error, 'BAD_REQUEST');
  assert.equal(post('null').error, 'BAD_REQUEST');
});
