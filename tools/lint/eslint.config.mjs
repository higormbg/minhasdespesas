// Checagem de código (ESLint), rodada no GitHub a cada push. Pega erros que passam despercebidos:
// variável não declarada, nome repetido, código que nunca roda, chave duplicada.
// Uso local: npm ci --prefix tools/lint && npx --prefix tools/lint eslint -c tools/lint/eslint.config.mjs .
import globals from 'globals';

const erros = {
  'no-dupe-keys': 'error', 'no-dupe-args': 'error', 'no-duplicate-case': 'error', 'no-unreachable': 'error',
  'no-self-assign': 'error', 'no-unsafe-finally': 'error', 'no-cond-assign': 'error', 'use-isnan': 'error',
  'valid-typeof': 'error', 'no-sparse-arrays': 'error', 'no-unsafe-negation': 'error', 'no-constant-binary-expression': 'error',
};

export default [
  { ignores: ['**/node_modules/**'] },
  {
    // App (navegador) e service worker.
    files: ['web/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser, ...globals.serviceworker } },
    rules: { ...erros, 'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }], 'no-redeclare': 'error' },
  },
  {
    files: ['web/sw.js'],
    languageOptions: { sourceType: 'script' },
  },
  {
    // Ferramentas e testes (Node).
    files: ['tools/**/*.mjs'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } },
    rules: { ...erros, 'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] },
  },
  {
    // Apps Script: os arquivos .gs dividem um escopo global só, então "não declarado" e
    // "não usado" não se aplicam arquivo a arquivo.
    files: ['api/**/*.gs', 'tools/arquivador/**/*.gs'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script' },
    rules: { ...erros, 'no-redeclare': 'error' },
  },
];
