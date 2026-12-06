// Carrega arquivos .gs da API num sandbox do Node com os serviços do Apps Script simulados.
// `extra` substitui funções de outros arquivos (planilha, cache, auditoria) por versões de teste.
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const Utilities = {
  base64EncodeWebSafe: (x) => Buffer.from(typeof x === 'string' ? x : Uint8Array.from(x, (b) => b & 255))
    .toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
  base64DecodeWebSafe: (s) => Array.from(Buffer.from(s, 'base64url')),
  newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(Uint8Array.from(bytes, (b) => b & 255)).toString('utf8') }),
  computeHmacSha256Signature: (v, k) => Array.from(createHmac('sha256', k).update(v).digest()),
  formatDate: (d, tz, f) => {
    const p = (n) => String(n).padStart(2, '0');
    const y = d.getFullYear(), m = p(d.getMonth() + 1), dd = p(d.getDate());
    return f === 'yyyy-MM-dd' ? `${y}-${m}-${dd}` : f === 'dd/MM/yyyy' ? `${dd}/${m}/${y}` : d.toISOString();
  },
};

export const erro = (code, msg) => { const e = new Error(msg); e.code = code; return e; };

export function carregarGs(arquivos, extra = {}) {
  const src = arquivos.map((f) => readFileSync(path.join(raiz, 'api', f), 'utf8')).join('\n;\n');
  const nomes = [...src.matchAll(/^(?:function\s+([A-Za-z_$][\w$]*)|var\s+([A-Za-z_$][\w$]*)\s*=)/gm)].map((m) => m[1] || m[2]);
  const base = {
    Utilities, apiError_: erro,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, getProperties: () => ({}) }) },
    UrlFetchApp: {}, SpreadsheetApp: {}, MailApp: {}, Session: {}, ScriptApp: {}, Logger: { log() {} },
  };
  const g = { ...base, ...extra };
  // Os nomes de `extra` ficam de fora do retorno se o arquivo também os define (o do arquivo vence).
  const params = Object.keys(g).filter((k) => !nomes.includes(k));
  const corpo = `${src}\n;return {${[...new Set(nomes)].join(',')}};`;
  return new Function(...params, corpo)(...params.map((k) => g[k]));
}
