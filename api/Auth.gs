/**
 * Autenticação e sessão.
 * Segredos e configuração ficam em Script Properties (nunca no código):
 *   GOOGLE_CLIENT_ID, ALLOWED_EMAILS, SPREADSHEET_ID, SESSION_SECRET, SESSION_VERSION
 */

var SESSION_TTL_SECONDS = 14 * 24 * 60 * 60; // 14 dias
var VALID_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

function prop_(key) {
  var value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) throw apiError_('MISCONFIGURED', 'Propriedade ausente: ' + key);
  return value;
}

function allowedEmails_() {
  return prop_('ALLOWED_EMAILS').split(',').map(function (e) { return e.trim().toLowerCase(); }).filter(String);
}

function isAllowed_(email) {
  return allowedEmails_().indexOf(String(email || '').toLowerCase()) !== -1;
}

/**
 * Valida o ID token do Google no endpoint oficial tokeninfo e aplica todas as checagens.
 * Retorna o e-mail verificado ou lança erro.
 */
function verifyGoogleIdToken_(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096) {
    throw apiError_('UNAUTHENTICATED', 'Token ausente ou inválido.');
  }
  var res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true }
  );
  if (res.getResponseCode() !== 200) throw apiError_('UNAUTHENTICATED', 'Token recusado pelo Google.');
  var info = JSON.parse(res.getContentText());
  var now = Math.floor(Date.now() / 1000);

  if (info.aud !== prop_('GOOGLE_CLIENT_ID')) throw apiError_('UNAUTHENTICATED', 'Audiência inválida.');
  if (VALID_ISSUERS.indexOf(info.iss) === -1) throw apiError_('UNAUTHENTICATED', 'Emissor inválido.');
  if (!info.exp || Number(info.exp) <= now) throw apiError_('UNAUTHENTICATED', 'Token expirado.');
  if (String(info.email_verified) !== 'true') throw apiError_('UNAUTHENTICATED', 'E-mail não verificado.');
  if (!isAllowed_(info.email)) throw apiError_('FORBIDDEN', 'E-mail sem acesso.');

  return String(info.email).toLowerCase();
}

// ---------- Sessão própria assinada (HMAC-SHA256) ----------

function b64url_(bytesOrString) {
  return Utilities.base64EncodeWebSafe(bytesOrString).replace(/=+$/, '');
}

function b64urlDecodeToString_(s) {
  var pad = s.length % 4 === 0 ? '' : '===='.slice(s.length % 4);
  return Utilities.newBlob(Utilities.base64DecodeWebSafe(s + pad)).getDataAsString();
}

function sign_(payloadB64) {
  return b64url_(Utilities.computeHmacSha256Signature(payloadB64, prop_('SESSION_SECRET')));
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function issueSession_(email) {
  var payload = {
    email: email,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    v: Number(prop_('SESSION_VERSION')),
  };
  var payloadB64 = b64url_(JSON.stringify(payload));
  return payloadB64 + '.' + sign_(payloadB64);
}

/** Valida a sessão e devolve o e-mail. Revalida a lista de acesso a cada chamada. */
function verifySession_(token) {
  if (!token || typeof token !== 'string' || token.length > 2048) throw apiError_('UNAUTHENTICATED', 'Sessão ausente.');
  var parts = token.split('.');
  if (parts.length !== 2) throw apiError_('UNAUTHENTICATED', 'Sessão malformada.');
  if (!constantTimeEquals_(sign_(parts[0]), parts[1])) throw apiError_('UNAUTHENTICATED', 'Assinatura inválida.');

  var payload = JSON.parse(b64urlDecodeToString_(parts[0]));
  if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw apiError_('UNAUTHENTICATED', 'Sessão expirada.');
  if (payload.v !== Number(prop_('SESSION_VERSION'))) throw apiError_('UNAUTHENTICATED', 'Sessão revogada.');
  if (!isAllowed_(payload.email)) throw apiError_('FORBIDDEN', 'E-mail sem acesso.');
  return payload.email;
}

/** Limite simples: N requisições por minuto por usuário (ou por "anon" antes do login). */
function rateLimit_(key, maxPerMinute) {
  var cache = CacheService.getScriptCache();
  var bucket = 'rl:' + key + ':' + Math.floor(Date.now() / 60000);
  var count = Number(cache.get(bucket) || 0) + 1;
  cache.put(bucket, String(count), 70);
  if (count > maxPerMinute) throw apiError_('RATE_LIMITED', 'Muitas requisições. Tente em instantes.');
}

/** Utilitário para o mantenedor: gera um segredo aleatório para SESSION_SECRET. Rodar no editor. */
function generateSessionSecret() {
  var bytes = [];
  for (var i = 0; i < 4; i++) bytes = bytes.concat(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now() + Math.random()));
  Logger.log(b64url_(bytes));
}
