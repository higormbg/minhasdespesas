// Sobe a versão do app em todos os lugares de uma vez: node tools/versao.mjs 1.9.21
// - web/js/config.js (VERSION) e web/sw.js (md-X.Y.Z)
// - o "?v=" dos arquivos locais em web/index.html e nos imports de web/js/*.js
// O "?v=" muda o endereço de cada arquivo a cada versão. Sem isso, o iPhone podia reaproveitar
// da memória o JavaScript da versão anterior ao recarregar, e a versão nova só aparecia depois
// de fechar e abrir o app.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v || '')) { console.error('Uso: node tools/versao.mjs X.Y.Z'); process.exit(1); }
const web = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'web');
const troca = (arq, fn) => { const p = path.join(web, arq); writeFileSync(p, fn(readFileSync(p, 'utf8'))); };

troca('js/config.js', (s) => s.replace(/VERSION: '[^']+'/, `VERSION: '${v}'`));
troca('sw.js', (s) => s.replace(/const VERSION = 'md-[^']+'/, `const VERSION = 'md-${v}'`));
// Arquivos locais no index.html: css/… e js/… (com ou sem ?v= anterior).
troca('index.html', (s) => s.replace(/(href|src)="((?:css|js)\/[\w-]+\.(?:css|js))(?:\?v=[\d.]+)?"/g, `$1="$2?v=${v}"`));
// Imports entre módulos: from './x.js' e import('./x.js').
for (const f of readdirSync(path.join(web, 'js')).filter((n) => n.endsWith('.js'))) {
  troca(`js/${f}`, (s) => s.replace(/(from\s+|import\()'(\.\/[\w-]+\.js)(?:\?v=[\d.]+)?'/g, `$1'$2?v=${v}'`));
}
console.log(`Versão ${v} aplicada.`);
