// Notificações no celular (api/Push.gs): a assinatura ES256 feita no Apps Script (BigInt, sem
// biblioteca) tem que ser aceita por uma implementação de referência (crypto do Node), e o
// termômetro só avisa quando a carinha ou a recomendação de pagamento mudam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify, randomUUID } from 'node:crypto';
import { carregarGs, Utilities } from './gas.mjs';

const props = new Map();
const audits = [];
const fetches = [];
const g = carregarGs(['Push.gs'], {
  Utilities: {
    ...Utilities,
    DigestAlgorithm: { SHA_256: 'sha256' },
    computeDigest: (_alg, v) => Array.from(createHash('sha256').update(typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(Uint8Array.from(v, (b) => b & 255))).digest()).map((b) => (b > 127 ? b - 256 : b)),
    computeHmacSha256Signature: (v, k) => Utilities.computeHmacSha256Signature(Buffer.from(Uint8Array.from(v, (b) => b & 255)), Buffer.from(Uint8Array.from(k, (b) => b & 255))).map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => randomUUID(),
  },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: (k) => props.get(k) ?? null,
    setProperty: (k, v) => props.set(k, v),
    setProperties: (o) => Object.entries(o).forEach(([k, v]) => props.set(k, v)),
  }) },
  UrlFetchApp: { fetch: (url, opt) => { fetches.push({ url, opt }); return { getResponseCode: () => (url.includes('morto') ? 410 : 201), getContentText: () => '' }; } },
  str_: (v) => (v == null ? '' : String(v)), iso_: (d) => d.toISOString().slice(0, 10),
  audit_: (...a) => audits.push(a), TZ: 'America/Sao_Paulo',
});

const chavePublica = (pub) => {
  const raw = Buffer.from(pub, 'base64url');
  assert.equal(raw.length, 65);
  assert.equal(raw[0], 4);
  return createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
};

test('chave VAPID nasce uma vez e fica nas propriedades', () => {
  const a = g.handlePushChave_();
  const b = g.handlePushChave_();
  assert.equal(a.chave, b.chave);
  assert.ok(props.get('PUSH_VAPID_D'));
  chavePublica(a.chave); // é um ponto válido da curva, senão o Node recusa
});

test('assinatura ES256 é aceita pela implementação de referência', () => {
  const { d, pub } = g.chavesVapid_();
  const key = chavePublica(pub);
  for (const msg of ['a', 'eyJ0eXAiOiJKV1QifQ.eyJhdWQiOiJodHRwczovL3dlYi5wdXNoLmFwcGxlLmNvbSJ9', 'Termômetro 😱']) {
    const sig = Buffer.from(Uint8Array.from(g.assinarEs256_(d, msg)));
    assert.equal(sig.length, 64);
    assert.ok(verify('sha256', Buffer.from(msg, 'utf8'), { key, dsaEncoding: 'ieee-p1363' }, sig), msg);
  }
});

test('cabeçalho VAPID: JWT para o servidor de push, válido e assinado', () => {
  const chaves = g.chavesVapid_();
  const h = g.autorizacaoVapid_('https://web.push.apple.com/QGuQyavXutnMH', chaves, 1800000000);
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h);
  assert.equal(k, chaves.pub);
  const [cab, corpo, sig] = jwt.split('.');
  const payload = JSON.parse(Buffer.from(corpo, 'base64url').toString());
  assert.equal(payload.aud, 'https://web.push.apple.com');
  assert.equal(payload.exp, 1800000000 + 43200);
  assert.match(payload.sub, /^https:\/\//);
  assert.ok(verify('sha256', Buffer.from(`${cab}.${corpo}`), { key: chavePublica(k), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
});

test('só aceita endereços dos serviços de push conhecidos; teste envia e limpa os que expiraram', () => {
  assert.throws(() => g.handlePushAssinar_({ endpoint: 'https://evil.example.com/x' }, 'a@x'), /inválido/);
  assert.throws(() => g.handlePushAssinar_({ endpoint: 'http://web.push.apple.com/x' }, 'a@x'), /inválido/);
  g.handlePushAssinar_({ endpoint: 'https://web.push.apple.com/vivo' }, 'a@x');
  g.handlePushAssinar_({ endpoint: 'https://web.push.apple.com/morto' }, 'a@x');
  g.handlePushAssinar_({ endpoint: 'https://fcm.googleapis.com/fcm/send/outro' }, 'b@x');
  assert.equal(g.handlePushTeste_({}, 'a@x').enviados, 1);
  assert.equal(fetches.at(-1).opt.payload, '', 'sem conteúdo: nada passa pelo serviço de push');
  assert.deepEqual(g.lerAssinaturas_().map((s) => s.endpoint), ['https://web.push.apple.com/vivo', 'https://fcm.googleapis.com/fcm/send/outro']);
  g.handlePushCancelar_({ endpoint: 'https://web.push.apple.com/vivo' }, 'a@x');
  assert.equal(g.lerAssinaturas_().length, 1);
});

test('termômetro: avisa quando muda a carinha ou a recomendação, ou no dia 1; sem repetir', () => {
  const t = (data, titulo, texto = '') => ({ data, titulo, texto });
  const ontem = t('2026-12-11', '😱 Lazer estourou', '... 💳 Cartão: dezembro sobra pouco.');
  const av = (termos, hoje, ult) => g.deveAvisarTermometro_(termos, hoje, ult).avisar;
  assert.equal(av([t('2026-12-12', '😱 Presentes estourou', 'x 💳 Cartão: ...'), ontem], '2026-12-12', null), false, 'mesma carinha e recomendação');
  assert.equal(av([t('2026-12-12', '💀 Presentes piorou', 'x 💳 Cartão'), ontem], '2026-12-12', null), true, 'carinha mudou');
  assert.equal(av([t('2026-12-12', '😱 Presentes', 'x 🛑 Segura: nem Pix nem cartão'), ontem], '2026-12-12', null), true, 'recomendação mudou');
  assert.equal(av([t('2027-01-01', '😎 Mês redondo', '⚡ Pix'), t('2026-12-31', '😎 ok', '⚡ Pix')], '2027-01-01', null), true, 'dia 1');
  assert.equal(av([ontem], '2026-12-12', null), false, 'o de hoje ainda não foi escrito');
  // Reescrita no mesmo dia: só avisa de novo se o estado mudar em relação ao último tratado.
  const hoje = t('2026-12-12', '💀 Presentes piorou', 'x 💳 Cartão');
  const d = g.deveAvisarTermometro_([hoje, ontem], '2026-12-12', null);
  const ult = { data: '2026-12-12', estado: d.estado };
  assert.equal(av([hoje, ontem], '2026-12-12', ult), false, 'já avisado');
  assert.equal(av([t('2026-12-12', '💀 Presentes', 'x 🛑 Segura'), ontem], '2026-12-12', ult), true, 'mudou à tarde');
  assert.equal(av([t('2027-01-01', '😎 a', '⚡ Pix'), hoje], '2027-01-01', { data: '2027-01-01', estado: '😎|pix' }), false, 'dia 1 só uma vez');
});
