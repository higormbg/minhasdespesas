// Checagem automática de performance e segurança, rodada a cada push (.github/workflows/checks.yml).
// Não usa dados reais: gera um histórico fictício grande para medir o app no pior caso.
// Uso local: node tools/checks/verificar.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const falhas = [];
const avisos = [];
const linha = (ok, txt) => console.log(`${ok ? '✓' : '✗'} ${txt}`);

// ---------- 1. Tamanho do app (o que o celular baixa) ----------
// Abertura: o que o celular precisa para mostrar o Início (index, CSS e os módulos importados
// direto a partir do app.js). As outras telas, a análise e as explicações dos números são
// carregadas depois, sob demanda, e ficam só no total.
const ORCAMENTO_ARQUIVO_KB = 30; // gzip, por arquivo JS/CSS
const ORCAMENTO_ABERTURA_KB = 70; // gzip, para abrir o Início
const ORCAMENTO_TOTAL_KB = 150; // gzip, app inteiro (sem ícones)
const arquivos = execSync('git ls-files web', { cwd: raiz }).toString().trim().split('\n')
  .filter((f) => /\.(js|css|html|webmanifest)$/.test(f) && !f.endsWith('mock-data.js'));
const kbDe = (f) => gzipSync(readFileSync(path.join(raiz, f)), { level: 9 }).length / 1024;
let total = 0;
arquivos.forEach((f) => {
  const kb = kbDe(f);
  total += kb;
  if (kb > ORCAMENTO_ARQUIVO_KB) falhas.push(`${f}: ${kb.toFixed(1)} KB gzip (limite ${ORCAMENTO_ARQUIVO_KB})`);
});
const abertura = new Set(['web/index.html', 'web/css/app.css', 'web/manifest.webmanifest']);
{
  const fila = ['web/js/app.js', 'web/js/tela-inicio.js'];
  while (fila.length) {
    const f = fila.shift();
    if (abertura.has(f)) continue;
    abertura.add(f);
    // Só import estático (from '...'); import('...') é carregado depois.
    for (const m of readFileSync(path.join(raiz, f), 'utf8').matchAll(/^import\s[^;]*?from\s+'\.\/([\w-]+\.js)/gm)) fila.push(`web/js/${m[1]}`);
  }
}
const kbAbertura = [...abertura].reduce((s, f) => s + kbDe(f), 0);
linha(kbAbertura <= ORCAMENTO_ABERTURA_KB, `Abertura do Início: ${kbAbertura.toFixed(1)} KB gzip em ${abertura.size} arquivos (limite ${ORCAMENTO_ABERTURA_KB})`);
if (kbAbertura > ORCAMENTO_ABERTURA_KB) falhas.push(`Abertura com ${kbAbertura.toFixed(1)} KB gzip`);
// Sintaxe de cada módulo do app (pega, por exemplo, uma constante declarada duas vezes).
{
  const ruins = readdirSync(path.join(raiz, 'web/js')).filter((n) => n.endsWith('.js')).filter((n) => {
    try { execSync('node --input-type=module --check', { input: readFileSync(path.join(raiz, 'web/js', n)), stdio: ['pipe', 'pipe', 'pipe'] }); return false; } catch { return true; }
  });
  linha(!ruins.length, ruins.length ? `Erro de sintaxe em: ${ruins.join(', ')}` : 'Sintaxe dos módulos do app ok');
}
linha(total <= ORCAMENTO_TOTAL_KB, `App: ${total.toFixed(1)} KB gzip (limite ${ORCAMENTO_TOTAL_KB})`);
if (total > ORCAMENTO_TOTAL_KB) falhas.push(`App com ${total.toFixed(1)} KB gzip`);

// ---------- 2. Tempo de cálculo com histórico grande ----------
// 5 anos com 400 lançamentos por mês (24 mil), bem acima do uso de hoje.
const { analisar } = await import(pathToFileURL(path.join(raiz, 'web/js/analise.js')).href);
const cats = ['Mercado', 'Casa', 'Transporte', 'Saúde', 'Viagem', 'Pets', 'Compras', 'Bares e restaurantes', 'Salário', 'Rendimentos'];
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const meses = [];
for (let k = 59; k >= 0; k--) { const dt = new Date(Date.UTC(2026, 10 - k, 1)); meses.push(dt.toISOString().slice(0, 7)); }
const tx = [];
meses.forEach((m) => {
  for (let i = 0; i < 400; i++) {
    const rec = rnd() < 0.08;
    tx.push({ d: `${m}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`, s: `Item ${i}`, v: rec ? 3000 * rnd() : -500 * rnd(),
      t: rec ? 'Receita' : 'Despesa', c: rec ? cats[8 + Math.floor(rnd() * 2)] : cats[Math.floor(rnd() * 8)], a: `Conta ${i % 15}`, u: ['Comum', 'Higor', 'Ângela'][i % 3] });
  }
});
const dados = {
  months: meses, current: meses[meses.length - 1], tx,
  accounts: [{ nome: 'Conta 0', tipo: 'Conta corrente', titular: 'Higor', saldo: 10000 }],
  investments: { itens: [{ saldo: 500000, liquidez: 'Diária' }], patrimonio: [] },
  forecast: [], categorias: [], insights: [], reimbursements: [],
  perfil: { nascimento: { Higor: '1993-02-02', 'Ângela': '1984-09-01' }, inss: { Higor: 5500, 'Ângela': 4500 }, aposentadoria: { idadeAlvo: 50 }, admissao: {}, bens: {} },
};
const LIMITE_ANALISE_MS = 250; // primeira vez, num servidor do GitHub (celular é ~3 a 4x mais lento)
const t0 = performance.now();
analisar(dados, '2026-11-28');
const ms = performance.now() - t0;
linha(ms <= LIMITE_ANALISE_MS, `Análise com ${tx.length} lançamentos: ${ms.toFixed(0)} ms (limite ${LIMITE_ANALISE_MS})`);
if (ms > LIMITE_ANALISE_MS) falhas.push(`Análise lenta: ${ms.toFixed(0)} ms`);

// ---------- 3. Segurança: nada sensível no repositório público ----------
const rastreados = execSync('git ls-files', { cwd: raiz }).toString().trim().split('\n').filter((f) => !/\.(png|ico|jpg|jpeg|gif|webp|pdf)$/i.test(f));
const proibidos = [
  [/\.env$|\.clasprc|credentials\.json|client_secret/i, 'arquivo de credenciais', true],
];
const conteudo = [
  [/\b1[A-Za-z0-9_-]{43}\b/, 'ID de planilha do Google'],
  [/[A-Za-z0-9._%+-]+@(?!anthropic\.com|exemplo\.com|example\.com)[A-Za-z0-9.-]+\.[a-z]{2,}/, 'endereço de e-mail'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'chave privada'],
  [/(SESSION_SECRET|CLIENT_SECRET|api[_-]?key)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}/i, 'segredo no código'],
  [/gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AIza[0-9A-Za-z_\-]{35}|ya29\.[0-9A-Za-z_\-]+|1\/\/0[0-9A-Za-z_\-]{30,}|GOCSPX-[A-Za-z0-9_\-]{20,}/, 'token de acesso'],
  // Padrões genéricos (o plano gratuito do GitHub só reconhece tokens de serviços conhecidos).
  [/\b(PLUGGY_[A-Z]+_SECRET|[A-Za-z]*(?:secret|senha|password|passwd|token))\b['"]?\s*[:=]\s*['"][^'"\s]{12,}['"]/i, 'segredo no código'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, 'identificador (UUID) de conta ou credencial'],
  // CPF e CNPJ (os exemplos clássicos de teste, 123.456.789-09 e 12.345.678/0001-90, são permitidos).
  [/\b(?!123\.456\.789-09)\d{3}\.\d{3}\.\d{3}-\d{2}\b/, 'CPF'],
  [/\b(?!12\.345\.678\/0001-90)\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/, 'CNPJ'],
];
let achados = 0;
rastreados.forEach((f) => {
  proibidos.forEach(([re, nome]) => { if (re.test(f)) { falhas.push(`${f}: ${nome} no repositório`); achados++; } });
  if (f.startsWith('tools/checks/')) return; // este arquivo contém os próprios padrões
  let txt = readFileSync(path.join(raiz, f), 'utf8');
  // Único e-mail liberado: contato público do autor de uma biblioteca do npm, na lista de dependências.
  if (f === 'tools/clasp/package-lock.json') txt = txt.replaceAll('i@izs.me', '');
  conteudo.forEach(([re, nome]) => { const m = txt.match(re); if (m) { falhas.push(`${f}: ${nome} (${m[0].slice(0, 12)}…)`); achados++; } });
});
linha(!achados, `Repositório público: ${achados ? `${achados} achado(s)` : 'sem e-mails, IDs, segredos ou tokens'}`);

// ---------- 4. Segurança do app no navegador ----------
const html = readFileSync(path.join(raiz, 'web/index.html'), 'utf8');
const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
const cspOk = csp && !/unsafe-inline|unsafe-eval/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp);
linha(Boolean(cspOk), `Política de conteúdo (CSP): ${cspOk ? "sem 'unsafe-inline'/'unsafe-eval'" : 'ausente ou fraca'}`);
if (!cspOk) falhas.push('CSP ausente ou com unsafe-inline/unsafe-eval');
const js = ['app.js', 'ui.js', 'analise.js', 'api.js', 'lock.js'].map((f) => readFileSync(path.join(raiz, 'web/js', f), 'utf8')).join('\n');
const perigosos = js.match(/\beval\s*\(|new Function\s*\(|document\.write\s*\(|insertAdjacentHTML\s*\(/g);
linha(!perigosos, `Código do app: ${perigosos ? perigosos.join(', ') : 'sem eval, new Function ou document.write'}`);
if (perigosos) falhas.push(`Uso perigoso no app: ${perigosos.join(', ')}`);
const versoes = [readFileSync(path.join(raiz, 'web/js/config.js'), 'utf8').match(/VERSION: '([^']+)'/)?.[1], readFileSync(path.join(raiz, 'web/sw.js'), 'utf8').match(/md-([\d.]+)/)?.[1]];
linha(versoes[0] === versoes[1], `Versão igual no app e no service worker: ${versoes.join(' / ')}`);
// Todo arquivo local do app é pedido com "?v=<versão>" (tools/versao.mjs): endereço novo a cada
// versão, para o iPhone não reaproveitar da memória o JavaScript da versão anterior.
{
  const webDir = path.join(raiz, 'web');
  const fontes = ['index.html', ...readdirSync(path.join(webDir, 'js')).filter((n) => n.endsWith('.js')).map((n) => `js/${n}`)];
  const erradas = [];
  for (const f of fontes) {
    const s = readFileSync(path.join(webDir, f), 'utf8');
    const refs = [...s.matchAll(/(?:from\s+|import\(|(?:href|src)=)["']((?:\.\/|css\/|js\/)[\w-]+\.(?:js|css))(\?v=[\d.]+)?["']/g)];
    refs.filter((m) => m[2] !== `?v=${versoes[0]}`).forEach((m) => erradas.push(`${f}: ${m[1]}${m[2] || ''}`));
  }
  linha(!erradas.length, erradas.length ? `Arquivos sem ?v=${versoes[0]} (rode node tools/versao.mjs ${versoes[0]}): ${erradas.join(', ')}` : `Arquivos do app pedidos com ?v=${versoes[0]}`);
}
if (versoes[0] !== versoes[1]) falhas.push(`Versões diferentes: config.js ${versoes[0]}, sw.js ${versoes[1]}`);

avisos.forEach((a) => console.log(`! ${a}`));
if (falhas.length) {
  console.log(`\n${falhas.length} problema(s):`);
  falhas.forEach((f) => console.log(`  - ${f}`));
  process.exit(1);
}
console.log('\nTudo dentro do esperado.');
