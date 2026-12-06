// Sessão do app (api/Auth.gs): assinatura HMAC, validade, revogação e lista de acesso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarGs } from './gas.mjs';

const props = { SESSION_SECRET: 'teste', SESSION_VERSION: '3', ALLOWED_EMAILS: 'a@exemplo.com, B@exemplo.com' };
const novo = (p = props) => carregarGs(['Auth.gs'], {
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...p }) }) },
  rateLimit_() {}, audit_() {},
});

test('sessão emitida é aceita e devolve o e-mail', () => {
  const g = novo();
  const s = g.verifySession_(g.issueSession_('a@exemplo.com'));
  assert.equal(s.email, 'a@exemplo.com');
  assert.ok(s.exp > Date.now() / 1000);
});

test('lista de acesso não diferencia maiúsculas', () => {
  const g = novo();
  assert.equal(g.isAllowed_('b@exemplo.com'), true);
  assert.equal(g.isAllowed_('A@exemplo.com'), true);
  assert.equal(g.isAllowed_('c@exemplo.com'), false);
  assert.equal(g.isAllowed_(''), false);
});

test('sessão adulterada, malformada ou enorme é recusada', () => {
  const g = novo();
  const [payload, assinatura] = g.issueSession_('a@exemplo.com').split('.');
  const outro = Buffer.from(JSON.stringify({ email: 'b@exemplo.com', exp: 9e9, v: 3 })).toString('base64url');
  for (const ruim of [`${outro}.${assinatura}`, `${payload}.${assinatura.slice(0, -2)}xx`, payload, '', 'a.b.c', 'x'.repeat(3000), null, 42]) {
    assert.throws(() => g.verifySession_(ruim), (e) => e.code === 'UNAUTHENTICATED', String(ruim).slice(0, 30));
  }
});

test('sessão com outro segredo é recusada (troca da chave derruba todo mundo)', () => {
  const token = novo().issueSession_('a@exemplo.com');
  assert.throws(() => novo({ ...props, SESSION_SECRET: 'outra-chave' }).verifySession_(token), (e) => e.code === 'UNAUTHENTICATED');
});

test('sessão de versão antiga é revogada', () => {
  const token = novo().issueSession_('a@exemplo.com');
  assert.throws(() => novo({ ...props, SESSION_VERSION: '4' }).verifySession_(token), /revogada/);
});

test('e-mail tirado da lista perde o acesso mesmo com sessão válida', () => {
  const token = novo().issueSession_('b@exemplo.com');
  assert.throws(() => novo({ ...props, ALLOWED_EMAILS: 'a@exemplo.com' }).verifySession_(token), (e) => e.code === 'FORBIDDEN');
});

test('sessão vencida é recusada', () => {
  const g = novo();
  const real = Date.now;
  try {
    const token = g.issueSession_('a@exemplo.com');
    Date.now = () => real() + (g.SESSION_TTL_SECONDS + 5) * 1000;
    assert.throws(() => g.verifySession_(token), /expirada/);
  } finally { Date.now = real; }
});

test('renovação só perto de vencer', () => {
  const g = novo();
  const agora = Math.floor(Date.now() / 1000);
  assert.equal(g.renewedSession_({ email: 'a@exemplo.com', exp: agora + g.SESSION_TTL_SECONDS }), null);
  assert.equal(typeof g.renewedSession_({ email: 'a@exemplo.com', exp: agora + 60 }), 'string');
});

test('comparação em tempo constante', () => {
  const g = novo();
  assert.equal(g.constantTimeEquals_('abc', 'abc'), true);
  assert.equal(g.constantTimeEquals_('abc', 'abd'), false);
  assert.equal(g.constantTimeEquals_('abc', 'ab'), false);
  assert.equal(g.constantTimeEquals_(null, null), false);
});

test('falta de configuração vira erro claro, não acesso liberado', () => {
  const g = novo({});
  assert.throws(() => g.issueSession_('a@exemplo.com'), (e) => e.code === 'MISCONFIGURED');
});
