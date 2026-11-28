// Configuração pública do app.
// Tudo aqui é visível para qualquer pessoa: NUNCA coloque segredos, tokens,
// e-mails autorizados ou o ID da planilha neste arquivo. Veja SECURITY.md.

export const CONFIG = Object.freeze({
  APP_NAME: 'Minhas Despesas',

  // 'demo' usa dados fictícios (js/mock-data.js).
  // 'live' usa a API do Apps Script e exige GOOGLE_CLIENT_ID e API_URL.
  MODE: 'demo',

  // Client ID do OAuth (público por natureza). Preencher na fase de instalação.
  GOOGLE_CLIENT_ID: '',

  // URL /exec da implantação do Apps Script. Preencher na fase de instalação.
  API_URL: '',

  LOCALE: 'pt-BR',
  CURRENCY: 'BRL',
});
