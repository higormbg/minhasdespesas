// Configuração pública do app.
// Tudo aqui é visível para qualquer pessoa: NUNCA coloque segredos, tokens,
// e-mails autorizados ou o ID da planilha neste arquivo. Veja SECURITY.md.

export const CONFIG = Object.freeze({
  APP_NAME: 'Minhas Despesas',
  // A cada publicação: suba VERSION aqui e em sw.js, e registre no CHANGELOG.md.
  VERSION: '1.20.1',
  RELEASE_DATE: '2026-12-03',
  // Data e hora da publicação (horário de Brasília). O deploy preenche sozinho a partir do commit.
  BUILD: '',
  // Número do ajuste (contagem de mudanças no repositório), carimbado na publicação.
  AJUSTE: '',
  AUTHOR: 'Higor Gomes',

  // 'demo' usa dados fictícios (js/mock-data.js).
  // 'live' usa a API do Apps Script e exige GOOGLE_CLIENT_ID e API_URL.
  MODE: 'live',

  // Client ID do OAuth (público por natureza). Preencher na fase de instalação.
  GOOGLE_CLIENT_ID: '408089292111-hr51798btbhq1uh8p3h8s43smfoe5jnt.apps.googleusercontent.com',

  // URL /exec da implantação do Apps Script. Preencher na fase de instalação.
  API_URL: 'https://script.google.com/macros/s/AKfycby58-OU6CRjOzZY3l-Sg2iIZCyUv6znMB4ff6-wSSqZU4yhizWpX2PhK58yUqOo977G/exec',

  LOCALE: 'pt-BR',
  CURRENCY: 'BRL',
});
