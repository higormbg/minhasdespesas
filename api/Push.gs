/**
 * Notificações no celular (Web Push), para o termômetro do casal.
 *
 * O iPhone (iOS 16.4+) entrega notificações a apps web instalados na tela de início. O envio
 * segue o padrão Web Push com VAPID: cada notificação leva um token assinado em ES256 (curva
 * P-256). O Apps Script não tem ECDSA pronto, então a assinatura é feita aqui, com BigInt.
 *
 * Privacidade: a notificação vai SEM conteúdo (sem payload): o texto fixo fica no app
 * (service worker) e nenhum valor passa pelo serviço de push da Apple ou do Google.
 * As chaves VAPID nascem aqui na primeira vez e ficam só nas propriedades do script; os
 * endereços de entrega (endpoints) também, nunca na planilha nem no repositório.
 */

var PUSH_HOSTS_ = /^https:\/\/(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)\//;
var PUSH_MAX_ = 10;
var PUSH_SUB_ = 'https://higormbg.github.io/minhasdespesas/';

// ---------- P-256 (secp256r1) com BigInt ----------

var P256_ = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  a: BigInt('0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
};

function modP_(a, m) { var r = a % m; return r < BigInt(0) ? r + m : r; }

function invP_(a, m) {
  var t = BigInt(0), nt = BigInt(1), r = m, nr = modP_(a, m);
  while (nr !== BigInt(0)) {
    var q = r / nr, tmp;
    tmp = t - q * nt; t = nt; nt = tmp;
    tmp = r - q * nr; r = nr; nr = tmp;
  }
  return modP_(t, m);
}

/** Soma de pontos em coordenadas afins; null é o ponto no infinito. */
function somaP_(P, Q) {
  if (!P) return Q;
  if (!Q) return P;
  var p = P256_.p, l;
  if (P[0] === Q[0]) {
    if (modP_(P[1] + Q[1], p) === BigInt(0)) return null;
    l = modP_((BigInt(3) * P[0] * P[0] + P256_.a) * invP_(BigInt(2) * P[1], p), p);
  } else {
    l = modP_((Q[1] - P[1]) * invP_(Q[0] - P[0], p), p);
  }
  var x = modP_(l * l - P[0] - Q[0], p);
  return [x, modP_(l * (P[0] - x) - P[1], p)];
}

function multP_(k, P) {
  var R = null, A = P;
  while (k > BigInt(0)) {
    if (k & BigInt(1)) R = somaP_(R, A);
    A = somaP_(A, A);
    k >>= BigInt(1);
  }
  return R;
}

// ---------- Bytes ----------

function bytesU_(b) { return b.map(function (x) { return x & 255; }); }
function bytesS_(b) { return b.map(function (x) { return x > 127 ? x - 256 : x; }); }
function hexDe_(b) { return bytesU_(b).map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
function intDe_(b) { return BigInt('0x' + (hexDe_(b) || '0')); }
function bytes32_(n) {
  var h = n.toString(16);
  while (h.length < 64) h = '0' + h;
  var out = [];
  for (var i = 0; i < 64; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
}
function b64u_(bytesOuTexto) { return Utilities.base64EncodeWebSafe(typeof bytesOuTexto === 'string' ? bytesOuTexto : bytesS_(bytesOuTexto)).replace(/=+$/, ''); }
function sha256_(bytesOuTexto) { return bytesU_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, typeof bytesOuTexto === 'string' ? bytesOuTexto : bytesS_(bytesOuTexto))); }
function hmac_(chave, dado) { return bytesU_(Utilities.computeHmacSha256Signature(bytesS_(dado), bytesS_(chave))); }

/** Bytes aleatórios para a chave nova: UUIDs v4 do Google passados por SHA-256. */
function aleatorio32_() {
  var semente = '';
  for (var i = 0; i < 8; i++) semente += Utilities.getUuid();
  return sha256_(semente + Date.now());
}

// ---------- ES256 (ECDSA P-256 + SHA-256, nonce determinístico da RFC 6979) ----------

function nonce6979_(d, h1) {
  var x = bytes32_(d), hm = bytes32_(modP_(intDe_(h1), P256_.n));
  var v = [], k = [], i;
  for (i = 0; i < 32; i++) { v.push(1); k.push(0); }
  k = hmac_(k, v.concat([0], x, hm));
  v = hmac_(k, v);
  k = hmac_(k, v.concat([1], x, hm));
  v = hmac_(k, v);
  for (;;) {
    v = hmac_(k, v);
    var t = intDe_(v);
    if (t > BigInt(0) && t < P256_.n) return t;
    k = hmac_(k, v.concat([0]));
    v = hmac_(k, v);
  }
}

/** Assinatura ES256 no formato do JWS (r || s, 64 bytes). */
function assinarEs256_(dHex, texto) {
  var d = BigInt('0x' + dHex), n = P256_.n, h = sha256_(texto), e = intDe_(h);
  for (;;) {
    var k = nonce6979_(d, h);
    var r = modP_(multP_(k, [P256_.gx, P256_.gy])[0], n);
    var s = modP_(invP_(k, n) * (e + r * d), n);
    if (r !== BigInt(0) && s !== BigInt(0)) return bytes32_(r).concat(bytes32_(s));
  }
}

/** Par de chaves VAPID: cria na primeira vez e guarda nas propriedades do script. */
function chavesVapid_() {
  var props = PropertiesService.getScriptProperties();
  var d = props.getProperty('PUSH_VAPID_D'), pub = props.getProperty('PUSH_VAPID_PUB');
  if (d && pub) return { d: d, pub: pub };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    d = props.getProperty('PUSH_VAPID_D');
    pub = props.getProperty('PUSH_VAPID_PUB');
    if (d && pub) return { d: d, pub: pub };
    var dn = modP_(intDe_(aleatorio32_()), P256_.n - BigInt(1)) + BigInt(1);
    var Q = multP_(dn, [P256_.gx, P256_.gy]);
    d = dn.toString(16);
    pub = b64u_([4].concat(bytes32_(Q[0]), bytes32_(Q[1])));
    props.setProperties({ PUSH_VAPID_D: d, PUSH_VAPID_PUB: pub });
    return { d: d, pub: pub };
  } finally {
    lock.releaseLock();
  }
}

/** Cabeçalho Authorization do VAPID para um endpoint (vale 12 h). */
function autorizacaoVapid_(endpoint, chaves, agoraSeg) {
  var aud = endpoint.match(/^https:\/\/[^/]+/)[0];
  var corpo = b64u_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u_(JSON.stringify({ aud: aud, exp: agoraSeg + 12 * 3600, sub: PUSH_SUB_ }));
  return 'vapid t=' + corpo + '.' + b64u_(assinarEs256_(chaves.d, corpo)) + ', k=' + chaves.pub;
}

// ---------- Assinaturas (aparelhos) ----------

function lerAssinaturas_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('PUSH_SUBS') || '[]'); } catch (e) { return []; }
}
function gravarAssinaturas_(xs) { PropertiesService.getScriptProperties().setProperty('PUSH_SUBS', JSON.stringify(xs)); }

function handlePushChave_() { return { chave: chavesVapid_().pub }; }

function handlePushAssinar_(params, email) {
  var endpoint = str_(params.endpoint).trim();
  if (endpoint.length > 1000 || !PUSH_HOSTS_.test(endpoint)) throw apiError_('BAD_REQUEST', 'Endereço de notificação inválido.');
  var xs = lerAssinaturas_().filter(function (s) { return s.endpoint !== endpoint; });
  xs.push({ endpoint: endpoint, email: email, desde: iso_(new Date()) });
  if (xs.length > PUSH_MAX_) xs = xs.slice(-PUSH_MAX_);
  gravarAssinaturas_(xs);
  audit_(email, 'push.assinar', '', '', '', 'Avisos no celular ativados (' + endpoint.match(/^https:\/\/([^/]+)/)[1] + ')');
  return { ok: true, aparelhos: xs.filter(function (s) { return s.email === email; }).length };
}

function handlePushCancelar_(params, email) {
  var endpoint = str_(params.endpoint).trim();
  var antes = lerAssinaturas_();
  gravarAssinaturas_(antes.filter(function (s) { return s.endpoint !== endpoint; }));
  audit_(email, 'push.cancelar', '', '', '', 'Avisos no celular desativados');
  return { ok: true };
}

function handlePushTeste_(params, email) {
  var xs = lerAssinaturas_().filter(function (s) { return s.email === email; });
  return { enviados: enviarPush_(xs) };
}

/** Manda uma notificação (sem conteúdo) a cada aparelho. Endereço que expirou sai da lista. */
function enviarPush_(alvos) {
  if (!alvos.length) return 0;
  var chaves = chavesVapid_(), agora = Math.floor(Date.now() / 1000), ok = 0, mortos = {};
  alvos.forEach(function (s) {
    try {
      var res = UrlFetchApp.fetch(s.endpoint, {
        method: 'post', payload: '', muteHttpExceptions: true, followRedirects: false,
        headers: { TTL: '43200', Urgency: 'normal', Topic: 'termometro', Authorization: autorizacaoVapid_(s.endpoint, chaves, agora) },
      });
      var c = res.getResponseCode();
      if (c >= 200 && c < 300) ok += 1;
      else if (c === 404 || c === 410) mortos[s.endpoint] = true;
      else console.warn('Push ' + c + ': ' + String(res.getContentText()).slice(0, 200));
    } catch (e) {
      console.warn('Push falhou: ' + e);
    }
  });
  if (Object.keys(mortos).length) gravarAssinaturas_(lerAssinaturas_().filter(function (s) { return !mortos[s.endpoint]; }));
  return ok;
}

// ---------- Termômetro: quando avisar ----------

var CARINHA_ = /^(\p{Extended_Pictographic}️?)/u;

function recomendacao_(texto) {
  var t = String(texto || '');
  if (t.indexOf('🛑') >= 0) return 'segura';
  if (t.indexOf('💳') >= 0) return 'cartao';
  if (t.indexOf('⚡') >= 0) return 'pix';
  return /tanto faz/i.test(t) ? 'tanto-faz' : '';
}

function estadoTermo_(t) {
  var m = CARINHA_.exec(t.titulo || '');
  return (m ? m[1] : '') + '|' + recomendacao_(t.texto);
}

/**
 * Decide se o termômetro merece notificação. `termos` vem do mais novo para o mais velho;
 * `ult` é o último estado já tratado ({ data, estado }), para a rotina poder reescrever a frase
 * ao longo do dia sem repetir aviso. Avisa quando a carinha ou a recomendação (Pix, cartão,
 * tanto faz, segura) mudam, e no primeiro termômetro do dia 1.
 */
function deveAvisarTermometro_(termos, hojeIso, ult) {
  var hoje = termos[0];
  if (!hoje || hoje.data !== hojeIso) return { avisar: false };
  var estado = estadoTermo_(hoje);
  if (ult && ult.data === hojeIso && ult.estado === estado) return { avisar: false };
  var anterior = ult ? ult.estado : termos[1] ? estadoTermo_(termos[1]) : null;
  var primeiroDoMes = hojeIso.slice(8, 10) === '01' && !(ult && ult.data === hojeIso);
  return { avisar: primeiroDoMes || anterior !== estado, estado: estado };
}

function dataIsoDe_(v) {
  if (v instanceof Date) return iso_(v);
  var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str_(v).trim());
  return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
}

/**
 * Roda junto com o warmCache (a cada 30 min): depois que a rotina escreve ou reescreve o
 * termômetro do dia, manda a notificação se for o caso. Só entre 7h e 22h.
 */
function avisarTermometro_() {
  var props = PropertiesService.getScriptProperties();
  var agora = new Date();
  var hojeIso = iso_(agora);
  var hora = Number(Utilities.formatDate(agora, TZ, 'H'));
  if (hora < 7 || hora >= 22 || !lerAssinaturas_().length || !temAba_('Insights')) return;
  var termos = rows_('Insights').filter(function (r) { return str_(r['Tipo']) === 'termometro' && dataIsoDe_(r['Data']); })
    .map(function (r) { return { data: dataIsoDe_(r['Data']), titulo: str_(r['Titulo']), texto: str_(r['Texto']) }; })
    .sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
  var ult = null;
  try { ult = JSON.parse(props.getProperty('PUSH_TERMO_ULT') || 'null'); } catch (e) { ult = null; }
  var d = deveAvisarTermometro_(termos, hojeIso, ult);
  if (!d.estado) return; // a rotina ainda não escreveu o de hoje, ou nada mudou
  props.setProperty('PUSH_TERMO_ULT', JSON.stringify({ data: hojeIso, estado: d.estado }));
  if (d.avisar) enviarPush_(lerAssinaturas_());
}
