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
  // Leitura: tudo vem no snapshot (o app calcula resumos e relatórios no aparelho).
  'data.snapshot': handleSnapshot_,
  'tx.create': handleTxCreate_,
  'tx.edit': handleTxEdit_,
  'tx.split': handleTxSplit_,
  'pay.mark': handlePayMark_,
  'lembrete.feito': handleLembreteMark_,
  // Notificações no celular (Push.gs): chave pública, ligar e desligar neste aparelho, teste.
  'push.chave': handlePushChave_,
  'push.assinar': handlePushAssinar_,
  'push.cancelar': handlePushCancelar_,
  'push.teste': handlePushTeste_,
  };
}

function doPost(e) {
  try {
    var bruto = (e && e.postData && e.postData.contents) || '{}';
    if (bruto.length > 64000) throw apiError_('BAD_REQUEST', 'Requisição grande demais.');
    var body = JSON.parse(bruto);
    if (!body || typeof body !== 'object') throw apiError_('BAD_REQUEST', 'Requisição inválida.');
    var action = String(body.action || '');
    var params = body.params && typeof body.params === 'object' ? body.params : {};
    // Só nomes da lista: "constructor" e outros herdados do objeto não contam como ação.
    var lista = handlers_();
    var handler = temChave_(lista, action) ? lista[action] : null;
    if (!handler) throw apiError_('NOT_FOUND', 'Ação desconhecida.');

    var email = null, session = null;
    if (temChave_(PUBLIC_ACTIONS, action)) {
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

function temChave_(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}
