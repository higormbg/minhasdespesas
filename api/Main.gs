/**
 * Ponto de entrada da API (Web App).
 * Implantação: Executar como "Eu" e acesso "Qualquer pessoa". A proteção NÃO depende
 * disso: toda ação, exceto auth.login, exige sessão válida e e-mail na lista de acesso.
 */

var PUBLIC_ACTIONS = { 'auth.login': true };

// Montado sob demanda: os handlers vivem em outros arquivos, carregados depois deste.
function handlers_() {
  return {
  'auth.login': function (params) {
    var email;
    try {
      email = verifyGoogleIdToken_(params.idToken);
    } catch (e) {
      if (e && e.code === 'FORBIDDEN') alertDeniedLogin_(e.email);
      throw e;
    }
    audit_(email, 'auth.login', '', '', '', 'Login');
    return { session: issueSession_(email), user: email };
  },
  'auth.logout': function (params, email) {
    audit_(email, 'auth.logout', '', '', '', 'Logout');
    return { ok: true };
  },
  'data.snapshot': handleSnapshot_,
  'meta.months': handleMonths_,
  'dash.summary': handleSummary_,
  'dash.categories': handleCategories_,
  'dash.usoSplit': handleUsoSplit_,
  'dash.category': handleCategory_,
  'accounts.list': handleAccounts_,
  'investments.list': handleInvestments_,
  'forecast.list': handleForecast_,
  'reimbursements.list': handleReimbursements_,
  'insights.list': handleInsights_,
  'meta.categories': handleCategoriesList_,
  'tx.create': handleTxCreate_,
  'pay.mark': handlePayMark_,
  };
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(body.action || '');
    var params = body.params || {};
    var handler = handlers_()[action];
    if (!handler) throw apiError_('NOT_FOUND', 'Ação desconhecida.');

    var email = null, session = null;
    if (PUBLIC_ACTIONS[action]) {
      rateLimit_('anon', 30);
    } else {
      session = verifySession_(body.session);
      email = session.email;
      rateLimit_(email, 120);
    }
    var out = { ok: true, result: handler(params, email) };
    // Renovação: o app troca a sessão guardada quando recebe uma nova.
    var renovada = session && action !== 'auth.logout' ? renewedSession_(session) : null;
    if (renovada) out.session = renovada;
    return json_(out);
  } catch (err) {
    var code = err && err.code ? err.code : 'INTERNAL';
    // Mensagem genérica para erros internos: não vazar detalhes.
    var message = err && err.code ? err.message : 'Erro interno.';
    if (!err || !err.code) console.error(err);
    return json_({ ok: false, error: code, message: message });
  }
}

function doGet() {
  return json_({ ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}
