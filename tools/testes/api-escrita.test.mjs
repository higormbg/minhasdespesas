// Edição e rateio de lançamentos pelo app (api/Write.gs), numa planilha em memória.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarGs } from './gas.mjs';

const CATS = [{ nome: 'Compras', tipo: 'Despesa' }, { nome: 'Presentes e doações', tipo: 'Despesa' }, { nome: 'Mercado', tipo: 'Despesa' },
  { nome: 'Categoria a revisar', tipo: 'Despesa' }, { nome: 'Salário', tipo: 'Receita' }];

function planilha(linhas) {
  const rows = linhas.map((r) => [...r, ...Array(17 - r.length).fill('')]);
  const par = { E10: 5 };
  const audits = [];
  const lanc = {
    getLastRow: () => rows.length + 1,
    getLastColumn: () => 17,
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => [rows[r - 2].slice(c - 1, c - 1 + nc)],
      setValue: (v) => { rows[r - 2][c - 1] = v; },
      copyTo: (dst) => dst.colar(rows[r - 2].slice()),
      colar: (vals) => { rows[r - 2] = vals; },
    }),
  };
  // Linha nova (cópia) aparece ao colar além do fim.
  const getRange = lanc.getRange;
  lanc.getRange = (r, c, nr, nc) => {
    if (r - 2 >= rows.length) { while (rows.length < r - 1) rows.push(Array(17).fill('')); }
    return getRange(r, c, nr, nc);
  };
  const g = carregarGs(['Write.gs'], {
    sheet_: (n) => (n === 'Lancamentos' ? lanc : { getRange: (a) => ({ getValue: () => par[a], setValue: (v) => { par[a] = v; } }) }),
    rows_: () => CATS.map((c) => ({ Categoria: c.nome, Tipo: c.tipo })),
    handleCategoriesList_: () => CATS,
    str_: (v) => (v == null ? '' : String(v)), rateLimit_() {}, audit_: (...a) => audits.push(a),
    TZ: 'America/Sao_Paulo', VERSION_CACHE_KEY: 'k',
  });
  return { g, rows, par, audits };
}

const compra = () => [new Date(2026, 10, 29, 12), 'Amazon', -58.82, 'Despesa', 'Categoria a revisar', '', 'Amazon Cartão', 'Comum', '2026-11', '', '', '', -58.82, 'Open Finance', 'obs'];
const antes = { data: '2026-11-29', valor: -58.82, descricao: 'Amazon' };

test('edita categoria, uso e descrição e registra na auditoria', () => {
  const { g, rows, par, audits } = planilha([compra()]);
  g.handleTxEdit_({ linha: 2, antes, categoria: 'Compras', uso: 'Ângela', descricao: 'Amazon - fone' }, 'higor@exemplo.com');
  assert.equal(rows[0][4], 'Compras');
  assert.equal(rows[0][7], 'Ângela');
  assert.equal(rows[0][1], 'Amazon - fone');
  assert.equal(rows[0][2], -58.82, 'o valor não muda');
  assert.equal(par.E10, 6, 'a versão sobe para o app recarregar');
  assert.ok(audits.length >= 1);
});

test('edição recusa conflito, categoria de outro tipo, uso inválido e linha estranha', () => {
  const { g, rows } = planilha([compra()]);
  const erro = (p, code) => assert.throws(() => g.handleTxEdit_(p, 'h@exemplo.com'), (e) => e.code === code, JSON.stringify(p));
  erro({ linha: 2, antes: { ...antes, valor: -1 }, categoria: 'Compras' }, 'CONFLICT');
  erro({ linha: 2, antes, categoria: 'Salário' }, 'INVALID');
  erro({ linha: 2, antes, categoria: 'Inventada' }, 'INVALID');
  erro({ linha: 2, antes, uso: 'Vizinho' }, 'INVALID');
  erro({ linha: '2; DROP', antes, categoria: 'Compras' }, 'INVALID');
  erro({ linha: 1, antes, categoria: 'Compras' }, 'INVALID');
  erro({ linha: 2.5, antes, categoria: 'Compras' }, 'INVALID');
  erro({ linha: 99, antes, categoria: 'Compras' }, 'CONFLICT');
  assert.equal(rows[0][4], 'Categoria a revisar', 'nada foi gravado');
});

test('descrição com fórmula vira texto (sem injeção na planilha)', () => {
  const { g, rows } = planilha([compra()]);
  g.handleTxEdit_({ linha: 2, antes, descricao: '=HYPERLINK("http://x","y")' }, 'h@exemplo.com');
  assert.ok(rows[0][1].startsWith("'="));
  assert.equal(g.cleanText_('+5', 10), "'+5");
  assert.equal(g.cleanText_('a\u0000\nb   c', 120), 'a b c');
  assert.equal(g.cleanText_('x'.repeat(200), 120).length, 120);
});

test('rateio divide em partes que somam o total, com o sinal certo', () => {
  const { g, rows } = planilha([compra()]);
  g.handleTxSplit_({ linha: 2, antes, partes: [
    { valor: 49.9, categoria: 'Compras', uso: 'Ângela' },
    { valor: 8.92, categoria: 'Presentes e doações', descricao: 'Amazon - presente', uso: 'Comum' },
  ] }, 'angela@exemplo.com');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r[2]), [-49.9, -8.92]);
  assert.deepEqual(rows.map((r) => r[4]), ['Compras', 'Presentes e doações']);
  assert.equal(Math.round((rows[0][2] + rows[1][2]) * 100) / 100, -58.82);
  assert.match(rows[0][14], /^obs · Rateio da linha 2 .* parte 1\/2$/);
  assert.match(rows[1][14], /parte 2\/2$/);
  assert.equal(rows[1][15], '', 'a cópia não herda a recorrência');
});

test('rateio recusa soma errada, 1 ou 7 partes, valor zero e categoria inválida', () => {
  const { g, rows } = planilha([compra()]);
  const erro = (partes, re) => assert.throws(() => g.handleTxSplit_({ linha: 2, antes, partes }, 'h@exemplo.com'), re);
  erro([{ valor: 49.9, categoria: 'Compras' }, { valor: 8.5, categoria: 'Compras' }], /precisam somar R\$ 58,82/);
  erro([{ valor: 58.82, categoria: 'Compras' }], /2 a 6/);
  erro(Array(7).fill({ valor: 8.4, categoria: 'Compras' }), /2 a 6/);
  erro([{ valor: 0, categoria: 'Compras' }, { valor: 58.82, categoria: 'Compras' }], /maior que zero/);
  erro([{ valor: 50, categoria: 'Salário' }, { valor: 8.82, categoria: 'Compras' }], /Categoria/);
  assert.equal(rows.length, 1);
});

test('rateio não mexe em lançamento com reembolso a receber', () => {
  const r = compra(); r[10] = 20;
  const { g } = planilha([r]);
  assert.throws(() => g.handleTxSplit_({ linha: 2, antes: { ...antes }, partes: [{ valor: 29.41, categoria: 'Compras' }, { valor: 29.41, categoria: 'Compras' }] }, 'h@exemplo.com'), /reembolso/);
});

test('valor em reais no formato brasileiro', () => {
  const { g } = planilha([compra()]);
  assert.equal(g.brl_(1234567.5), 'R$ 1.234.567,50');
  assert.equal(g.brl_(58.82), 'R$ 58,82');
});
