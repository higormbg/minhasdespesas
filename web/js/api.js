// Camada de dados. As telas só falam com este módulo.
// Performance: o app abre com o último snapshot guardado no aparelho (IndexedDB) e, em
// segundo plano, pergunta à API se a versão mudou; só baixa tudo de novo quando mudou.
// Todos os cálculos de mês, filtro e categoria acontecem localmente, em memória.
// Cache local: só é usado com sessão válida e é apagado no logout, quando a sessão expira
// ou é revogada. Fica no armazenamento do próprio site (isolado por origem) e protegido
// pela criptografia do aparelho. O front-end nunca decide acesso: quem autoriza é a API.

import { CONFIG } from './config.js?v=1.30.1';
import { pad2, diasNoMes, shiftMonth } from './ui.js?v=1.30.1';

const SESSION_KEY = 'md_session';
const CACHE_KEY = 'snapshot';
const DEMO = CONFIG.MODE === 'demo';
let demoLogged = false;
let dataset = null;
let loading = null;
let refreshing = null;
const meta = { savedAt: null, checkedAt: null, version: null, syncing: false };
const listeners = new Set();
const emit = (type) => listeners.forEach((fn) => { try { fn(type); } catch { /* tela trata */ } });

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* sem storage */ }
}

// ---------- IndexedDB mínimo (chave/valor) ----------

const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('minhas-despesas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('kv', mode);
      const req = fn(t.objectStore('kv'));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  return {
    get: (k) => run('readonly', (st) => st.get(k)).catch(() => null),
    set: (k, v) => run('readwrite', (st) => st.put(v, k)).catch(() => null),
    del: (k) => run('readwrite', (st) => st.delete(k)).catch(() => null),
  };
})();

// ---------- Sessão ----------

/** Validade da sessão lida do próprio token (só para não usar cache vencido; quem valida é a API). */
function sessionExpMs() {
  const tok = storageGet(SESSION_KEY);
  if (!tok) return 0;
  try {
    const payload = JSON.parse(atob(tok.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    return Number(payload.exp) * 1000 || 0;
  } catch { return 0; }
}
const sessionValid = () => sessionExpMs() > Date.now();

/** Apaga tudo que é do usuário no aparelho: sessão e dados guardados. */
function clearLocal() {
  storageSet(SESSION_KEY, null);
  dataset = null;
  return idb.del(CACHE_KEY);
}
if (!DEMO && storageGet(SESSION_KEY) && !sessionValid()) clearLocal();

// Tempo-limite das chamadas: o Apps Script "frio" leva alguns segundos para acordar, e montar o
// snapshot do zero leva mais. Sem limite, sinal ruim deixava o "Salvando…" girando para sempre.
const TEMPO_LIMITE_MS = { 'data.snapshot': 45000 };
const TEMPO_LIMITE_PADRAO_MS = 25000;

function erroRede(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/** Lê a resposta da API. Erro do Google (página HTML, cota, servidor fora) vira mensagem clara. */
export function lerResposta(status, texto) {
  try {
    const data = JSON.parse(texto);
    if (data && typeof data === 'object') return data;
  } catch { /* não era JSON */ }
  throw erroRede('BAD_RESPONSE', status >= 500 || status === 429
    ? 'O servidor do Google está ocupado. Tente de novo em instantes.'
    : 'Resposta inesperada do servidor. Tente de novo em instantes.');
}

// Código do envio de um lançamento novo. Se o envio falhou (tempo esgotado, sem rede) e a pessoa
// toca em Salvar de novo com os mesmos dados, vai o mesmo código: se a primeira tentativa chegou
// a gravar, a API reconhece e não grava duas vezes. Dados diferentes geram código novo.
let envioPendente = null;
export function nonceDoEnvio(input, agora = Date.now()) {
  const chave = JSON.stringify(input);
  if (envioPendente && envioPendente.chave === chave && agora - envioPendente.em < 9 * 60 * 1000) return envioPendente.nonce;
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');
  envioPendente = { chave, nonce, em: agora };
  return nonce;
}

async function request(action, params = {}) {
  if (!CONFIG.API_URL) throw new Error('API_URL não configurada.');
  const body = JSON.stringify({ action, params, session: storageGet(SESSION_KEY) });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TEMPO_LIMITE_MS[action] || TEMPO_LIMITE_PADRAO_MS);
  let data;
  try {
    // text/plain evita o preflight de CORS, que o Apps Script não trata.
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
      signal: ctrl.signal,
    });
    data = lerResposta(res.status, await res.text());
  } catch (e) {
    if (e.code === 'BAD_RESPONSE') throw e;
    if (e.name === 'AbortError') throw erroRede('TIMEOUT', 'O servidor não respondeu a tempo. Confira a conexão e tente de novo.');
    throw erroRede('OFFLINE', 'Sem conexão com o servidor. Confira a internet e tente de novo.');
  } finally {
    clearTimeout(timer);
  }
  // Sessão renovada pela API (faltando poucos dias para vencer): guarda a nova.
  if (data.ok && typeof data.session === 'string' && data.session.length < 2048) storageSet(SESSION_KEY, data.session);
  if (!data.ok) {
    if (data.error === 'UNAUTHENTICATED' || data.error === 'FORBIDDEN') clearLocal();
    const err = new Error(data.message || data.error || 'Erro na API');
    err.code = data.error;
    throw err;
  }
  return data.result;
}

// ---------- Dataset ----------

function demoDataset(mock) {
  const nome = (id) => mock.ACCOUNTS.find((a) => a.id === id)?.nome || id;
  return {
    months: mock.MONTHS,
    current: mock.CURRENT_MONTH,
    tx: mock.TRANSACTIONS.map((t) => normalizaTx({ d: t.data, s: t.descricao, v: t.valor, t: t.tipo, c: t.categoria, a: nome(t.conta), u: t.uso })),
    accounts: mock.ACCOUNTS,
    investments: { itens: mock.INVESTMENTS, patrimonio: mock.PATRIMONIO },
    forecast: mock.FORECAST,
    reimbursements: mock.REIMBURSEMENTS,
    insights: mock.INSIGHTS,
    lembretes: mock.LEMBRETES || [],
    objetivos: mock.OBJETIVOS || [],
  };
}

/**
 * Reembolso (dinheiro que volta de quem usou o cartão ou pegou emprestado) não é renda:
 * abate o gasto. Na planilha ele fica como Receita / categoria Reembolso; no app vira uma
 * despesa positiva (como um estorno), então sai das entradas e diminui as saídas.
 */
/** Categoria das compras que o Claude não soube classificar: aparecem para revisar no app. */
export const CAT_REVISAR = 'Categoria a revisar';

export function normalizaTx(t) {
  return t.t === 'Receita' && t.c === 'Reembolso' ? { ...t, t: 'Despesa' } : t;
}

/** A API manda os lançamentos compactados (dicionários + listas); aqui viram objetos. */
export function expand(raw) {
  const d = { ...raw };
  if (raw.tx && !Array.isArray(raw.tx) && raw.tx.rows) {
    const { dict, rows, ld } = raw.tx;
    // ld: linha de cada lançamento na planilha, como diferença para o anterior (para editar pelo app).
    let linha = 0;
    const linhas = Array.isArray(ld) ? ld.map((x) => (linha += x)) : null;
    // r[7] = subcategoria (índice; -1 = sem), r[8] = fora da rotina (1 extraordinário, 2 anual).
    d.tx = rows.map((r, i) => normalizaTx({ d: r[0], s: r[1], v: r[2], t: dict.t[r[3]], c: dict.c[r[4]], a: dict.a[r[5]], u: dict.u[r[6]],
      sb: r[7] != null && r[7] >= 0 && dict.sb ? dict.sb[r[7]] : '', x: r[8] === 1 ? 'E' : r[8] === 2 ? 'A' : '', l: linhas ? linhas[i] : 0 }));
  } else if (Array.isArray(raw.tx)) {
    d.tx = raw.tx.map((t) => normalizaTx({ ...t, x: t.x === 1 ? 'E' : t.x === 2 ? 'A' : '' }));
  }
  // Transferências e ajustes (API 1.15.0): só para a folha de cada conta. API antiga: lista vazia.
  const mv = raw.mov;
  d.mov = mv && Array.isArray(mv.rows) ? mv.rows.map((r) => ({ d: r[0], s: r[1], v: r[2], t: mv.t[r[3]], a: mv.a[r[4]] })) : [];
  return d;
}

async function saveRaw(raw) {
  meta.savedAt = meta.checkedAt = Date.now();
  meta.version = raw.version || null;
  if (!DEMO) await idb.set(CACHE_KEY, { raw, savedAt: meta.savedAt, checkedAt: meta.checkedAt });
}

// Formato que este app entende. A API só manda o formato compacto para quem pede,
// então versões antigas do app em cache no celular continuam funcionando.
const FMT = 2;

async function fetchFull() {
  const raw = await request('data.snapshot', { fmt: FMT });
  await saveRaw(raw);
  return expand(raw);
}

/** Confere a versão na API em segundo plano. Emite 'data' quando chegou algo novo. */
// Gravação que termina enquanto um download está a caminho pede outro depois dele: o que está a
// caminho pode ter saído da planilha antes da gravação (ex.: "Paguei" seguido do lembrete).
let refreshDeNovo = false;
function refresh(since) {
  if (refreshing) { if (!since) refreshDeNovo = true; return refreshing; }
  meta.syncing = true;
  emit('sync');
  refreshing = request('data.snapshot', since ? { since, fmt: FMT } : { fmt: FMT })
    .then(async (res) => {
      if (res && res.unchanged) {
        meta.checkedAt = Date.now();
        const cached = await idb.get(CACHE_KEY);
        if (cached) idb.set(CACHE_KEY, { ...cached, checkedAt: meta.checkedAt });
        return 'fresh';
      }
      await saveRaw(res);
      dataset = expand(res);
      return 'data';
    })
    .catch((e) => (e.code === 'UNAUTHENTICATED' || e.code === 'FORBIDDEN' ? 'auth' : 'offline'))
    .then((type) => { meta.syncing = false; emit(type); return type; })
    .finally(() => {
      refreshing = null;
      if (refreshDeNovo) { refreshDeNovo = false; refresh(null); }
    });
  return refreshing;
}

// Correções seguidas pelo lápis (ex.: revisar várias compras): cada uma já aparece na hora no
// aparelho; a confirmação com a planilha baixa os dados uma vez só, logo depois da última.
let confirmarTimer = null;
function confirmarDepois(ms = 2500) {
  clearTimeout(confirmarTimer);
  confirmarTimer = setTimeout(() => { refresh(null); }, ms);
}

// Opções do formulário (categorias por uso, descrições já usadas): calculadas uma vez por carga.
const formCache = new WeakMap();

async function load() {
  if (dataset) return dataset;
  if (!loading) {
    loading = (async () => {
      // Os dados fictícios só são baixados no modo demonstração.
      if (DEMO) return demoDataset(await import('./mock-data.js?v=1.30.1'));
      const cached = sessionValid() ? await idb.get(CACHE_KEY) : null;
      if (cached && cached.raw) {
        Object.assign(meta, { savedAt: cached.savedAt, checkedAt: cached.checkedAt || cached.savedAt, version: cached.raw.version || null });
        setTimeout(() => refresh(meta.version), 0);
        return expand(cached.raw);
      }
      return fetchFull();
    })()
      .then((d) => { dataset = d; return d; })
      .finally(() => { loading = null; });
  }
  return loading;
}

// ---------- Visão das datas do cartão ----------
// "pagamento" (padrão): compra no cartão conta no dia do vencimento da fatura, como sai do caixa.
// "compra": conta no dia em que a compra foi feita. A escolha fica guardada no aparelho.
const VISAO_KEY = 'md_visao_datas';
let visao = (() => { try { return localStorage.getItem(VISAO_KEY) === 'compra' ? 'compra' : 'pagamento'; } catch { return 'pagamento'; } })();
const derivados = new WeakMap();

/**
 * Vencimento da fatura em que cai uma compra feita em `iso`.
 * Compra a partir do dia de fechamento vai para a fatura seguinte. Sem dia de fechamento
 * cadastrado, usa 8 dias antes do vencimento (o comum nos bancos).
 */
export function vencimentoDaCompra(iso, cartao) {
  const V = cartao && cartao.diaVencimento;
  if (!V) return iso;
  const F = cartao.diaFechamento || ((V - 8 + 30) % 30 || 30);
  let [y, m, d] = iso.split('-').map(Number);
  if (d >= F) { m += 1; if (m > 12) { m = 1; y += 1; } }
  if (V <= F) { m += 1; if (m > 12) { m = 1; y += 1; } }
  return `${y}-${pad2(m)}-${pad2(Math.min(V, diasNoMes(`${y}-${pad2(m)}`)))}`;
}

/** Os mesmos dados, com as compras de cartão (e as parcelas previstas) no mês do vencimento. */
function naVisao(d, v = visao) {
  if (v === 'compra' || !d) return d;
  let x = derivados.get(d);
  if (x) return x;
  const cartoes = Object.fromEntries((d.accounts || []).filter((a) => a.tipo === 'Cartão de crédito' && a.diaVencimento).map((a) => [a.nome, a]));
  const tx = d.tx.map((t) => {
    const c = cartoes[t.a];
    if (!c) return t;
    const dp = vencimentoDaCompra(t.d, c);
    return dp === t.d ? t : { ...t, d: dp, dc: t.d };
  });
  const porMes = {};
  (d.forecast || []).forEach((f) => f.itens.forEach((i) => {
    const c = cartoes[i.conta];
    let mes = f.mes;
    let item = i;
    if (c) {
      const dp = vencimentoDaCompra(`${f.mes}-${pad2(Math.min(i.dia || 1, diasNoMes(f.mes)))}`, c);
      mes = dp.slice(0, 7);
      item = { ...i, dia: Number(dp.slice(8, 10)), compraEm: `${f.mes}-${pad2(i.dia || 1)}` };
    }
    (porMes[mes] = porMes[mes] || []).push(item);
  }));
  // Compras já feitas que vencem num mês futuro viram um item "fatura" no Previsto daquele mês,
  // para o gasto de ontem no cartão aparecer onde vai ser pago.
  const hoje = new Date();
  const mesHoje = `${hoje.getFullYear()}-${pad2(hoje.getMonth() + 1)}`;
  const faturas = {};
  tx.forEach((t) => {
    if (!t.dc || t.d.slice(0, 7) <= mesHoje) return;
    const k = `${t.d.slice(0, 7)}|${t.a}`;
    const f = faturas[k] || (faturas[k] = { mes: t.d.slice(0, 7), conta: t.a, dia: Number(t.d.slice(8, 10)), valor: 0, n: 0 });
    f.valor += t.t === 'Despesa' || t.t === 'Receita' ? t.v : 0;
    f.n += 1;
  });
  Object.values(faturas).forEach((f) => {
    const valor = Math.round(f.valor * 100) / 100;
    if (!valor) return;
    (porMes[f.mes] = porMes[f.mes] || []).push({
      id: `FAT:${f.mes}:${f.conta}`, descricao: `Fatura ${f.conta} · ${f.n} ${f.n === 1 ? 'compra já feita' : 'compras já feitas'}`,
      valor, tipo: valor > 0 ? 'Receita' : 'Despesa', status: 'Previsto', dia: f.dia, conta: f.conta, fatura: true,
    });
  });
  const forecast = Object.keys(porMes).sort().map((mes) => ({ mes, itens: porMes[mes] }));
  const months = [...new Set([...(d.months || []), ...tx.map((t) => t.d.slice(0, 7))])].sort();
  x = { ...d, tx, forecast, months };
  derivados.set(d, x);
  return x;
}
async function atual(v = visao) { return naVisao(await load(), v); }

// ---------- Cálculos locais ----------

const byUso = (uso) => (t) => !uso || uso === 'Todos' || t.u === uso;
const inMonth = (m) => (t) => t.d.startsWith(m);

// Índice dos lançamentos por mês (AAAA-MM), feito uma vez por carga de dados.
// As telas pedem um mês por vez; sem o índice, cada pedido varreria o histórico inteiro.
const indices = new WeakMap();
export function txDoMes(d, m) {
  let i = indices.get(d);
  if (!i) {
    i = new Map();
    d.tx.forEach((t) => { const k = t.d.slice(0, 7); let l = i.get(k); if (!l) i.set(k, (l = [])); l.push(t); });
    indices.set(d, i);
  }
  return i.get(m) || [];
}

export { shiftMonth };

function sumCategories(tx, sinal = -1) {
  const out = {};
  tx.forEach((t) => { out[t.c] = (out[t.c] || 0) + sinal * t.v; });
  return out;
}

/** Receita que não é renda do mês: venda de imóvel, doação recebida ou marcada como extraordinária. */
export const naoRenda = (t) => t.c === 'Venda de imóvel' || t.c === 'Doação recebida' || Boolean(t.x);

function summary(d, month, uso) {
  const tx = txDoMes(d, month).filter(byUso(uso));
  // Venda de imóvel, doações e outras receitas extraordinárias (e o que se abate delas) não são renda do mês.
  const receitas = tx.filter((t) => t.t === 'Receita' && !naoRenda(t)).reduce((s, t) => s + t.v, 0);
  const despesas = -tx.filter((t) => t.t === 'Despesa').reduce((s, t) => s + t.v, 0);
  // Fora da rotina (extraordinários e anuais): ficam no total, mas saem das médias e das metas.
  const foraRotina = -tx.filter((t) => t.t === 'Despesa' && t.x).reduce((s, t) => s + t.v, 0);
  const rendimentos = tx.filter((t) => t.t === 'Receita' && t.c === 'Rendimentos').reduce((s, t) => s + t.v, 0);
  return { month, receitas, despesas, saldo: receitas - despesas, poupanca: receitas ? (receitas - despesas) / receitas : null,
    foraRotina, despesasRotina: despesas - foraRotina, rendimentos };
}

/** Total por categoria no mês (despesas ou receitas), com a média dos 3 meses anteriores. */
function categories(d, month, uso, tipo = 'Despesa') {
  const sinal = tipo === 'Receita' ? 1 : -1;
  const doMes = (m) => txDoMes(d, m).filter((t) => t.t === tipo && byUso(uso)(t));
  const cur = sumCategories(doMes(month), sinal);
  // A média ignora gastos fora da rotina, para um IPVA ou uma compra única não distorcer a comparação.
  const prev = [1, 2, 3].map((k) => sumCategories(doMes(shiftMonth(month, -k)).filter((t) => !t.x), sinal));
  return Object.entries(cur)
    .map(([categoria, total]) => {
      const media = prev.reduce((s, p) => s + (p[categoria] || 0), 0) / prev.length || null;
      return { categoria, total, media, variacao: media ? (total - media) / media : null };
    })
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
}

// Ordem das contas: as de uso diário primeiro, as paradas no fim.
// "Movimento" = receitas e despesas (sem rendimentos) nos últimos 90 dias de dados.
// Investimentos, FGTS e afins vão sempre para o grupo de baixo.
const TIPOS_DIA_A_DIA = new Set(['Conta corrente', 'Cartão de crédito', 'Benefício', 'Dinheiro', 'Conta internacional']);
const JANELA_DIAS = 90;
const MIN_MOVIMENTOS = 3;

function isoMinusDays(iso, days) {
  const dt = new Date(`${iso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

function rankAccounts(d) {
  const ref = d.tx.reduce((max, t) => (t.d > max ? t.d : max), '');
  const desde = ref ? isoMinusDays(ref, JANELA_DIAS) : '';
  const mov = {};
  d.tx.forEach((t) => { if (t.d > desde && t.c !== 'Rendimentos') mov[t.a] = (mov[t.a] || 0) + 1; });
  // Cartão: o saldo é a fatura aberta conferida no banco. Se essa fatura já foi marcada como paga
  // depois da conferência, o número é de uma fatura velha: fica sem valor até chegar a próxima.
  const pagoFat = {};
  (d.pagamentos || []).forEach((p) => {
    const m = /\|FAT\|(.+)$/.exec(p.chave || '');
    const dia = String(p.pagoEm || '').slice(0, 10);
    if (m && dia && (!pagoFat[m[1]] || dia > pagoFat[m[1]])) pagoFat[m[1]] = dia;
  });
  return d.accounts
    .map((a) => {
      const movimentos = mov[a.nome] || 0;
      const x = { ...a, movimentos, diaADia: TIPOS_DIA_A_DIA.has(a.tipo) && movimentos >= MIN_MOVIMENTOS };
      if (a.tipo === 'Cartão de crédito' && pagoFat[a.nome] && a.saldoEm && pagoFat[a.nome] > a.saldoEm) {
        x.faturaPaga = pagoFat[a.nome];
        x.saldo = null;
      }
      return x;
    })
    .sort((x, y) => (y.diaADia - x.diaADia)
      || (y.movimentos - x.movimentos)
      || (Math.abs(y.saldo || 0) - Math.abs(x.saldo || 0))
      || x.nome.localeCompare(y.nome, 'pt-BR'));
}

// ---------- Lançamentos com filtros (drill-down dos números) ----------

const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Filtros: month, uso, tipo, cat, conta, dia, q (texto). Retorna do mais recente para o mais antigo. */
function transactions(d, f = {}) {
  const q = norm(f.q);
  return (f.month ? txDoMes(d, f.month) : d.tx)
    .filter((t) => (!f.month || t.d.startsWith(f.month))
      && (!f.dia || t.d === f.dia)
      && (!f.tipo || t.t === f.tipo)
      && (!f.cat || t.c === f.cat)
      && (!f.cats || f.cats.includes(t.c))
      && (!f.conta || t.a === f.conta)
      && byUso(f.uso)(t)
      && (!q || norm(`${t.s} ${t.c} ${t.a}`).includes(q)))
    .sort(ORDEM[f.ordem] || ORDEM.recentes);
}

// Ordenação da lista de lançamentos. Valor = tamanho da quantia, receita ou despesa.
const ORDEM = {
  recentes: (a, b) => b.d.localeCompare(a.d) || a.v - b.v,
  antigos: (a, b) => a.d.localeCompare(b.d) || a.v - b.v,
  maior: (a, b) => Math.abs(b.v) - Math.abs(a.v) || b.d.localeCompare(a.d),
  menor: (a, b) => Math.abs(a.v) - Math.abs(b.v) || b.d.localeCompare(a.d),
  az: (a, b) => a.s.localeCompare(b.s, 'pt-BR') || b.d.localeCompare(a.d),
};


/** Despesas do mês dia a dia, com acumulado corrido. */
function daily(d, month, uso, today) {
  const n = diasNoMes(month);
  const days = Array.from({ length: n }, (_, i) => {
    const dia = `${month}-${String(i + 1).padStart(2, '0')}`;
    return { dia, total: 0, itens: [] };
  });
  txDoMes(d, month).filter((t) => t.t === 'Despesa').filter(byUso(uso)).forEach((t) => {
    const day = days[Number(t.d.slice(8, 10)) - 1];
    if (day) { day.total -= t.v; day.itens.push(t); }
  });
  let acc = 0;
  days.forEach((day) => { acc += day.total; day.acumulado = acc; day.itens.sort((a, b) => a.v - b.v); });
  const total = acc;
  // Dias corridos: mês atual conta até hoje; meses passados contam inteiros.
  const ym = (today || '').slice(0, 7);
  const corridos = month === ym ? Number(today.slice(8, 10)) : month < ym ? n : 0;
  const maior = days.reduce((m, x) => (x.total > (m?.total || 0) ? x : m), null);
  return { days, total, corridos, media: corridos ? total / corridos : null, maior };
}

function usoSplit(d, month) {
  const out = { Comum: 0, Higor: 0, 'Ângela': 0 };
  txDoMes(d, month).filter((t) => t.t === 'Despesa').forEach((t) => { out[t.u] = (out[t.u] || 0) - t.v; });
  return out;
}

function categoryDetail(d, categoria, month, uso) {
  const all = d.tx.filter((t) => t.t === 'Despesa' && t.c === categoria).filter(byUso(uso));
  const trend = [5, 4, 3, 2, 1, 0].map((k) => {
    const m = shiftMonth(month, -k);
    return { mes: m, total: -all.filter(inMonth(m)).reduce((s, t) => s + t.v, 0) };
  });
  const tx = all.filter(inMonth(month)).sort((a, b) => b.d.localeCompare(a.d));
  const porConta = {};
  const porUso = {};
  tx.forEach((t) => {
    porConta[t.a] = (porConta[t.a] || 0) - t.v;
    porUso[t.u] = (porUso[t.u] || 0) - t.v;
  });
  // Por subcategoria (para Viagem: por viagem), no histórico inteiro, com o que ainda falta no Previsto.
  const subs = {};
  const sub = (nome) => (subs[nome] = subs[nome] || { nome, pago: 0, falta: 0, de: null, ate: null, itens: [], pendentes: [] });
  all.filter((t) => t.sb).forEach((t) => {
    const g = sub(t.sb);
    const dt = t.dc || t.d; // numa viagem interessa o dia da compra, mesmo na visão por pagamento
    g.pago -= t.v;
    g.itens.push({ data: dt, descricao: t.s, valor: t.v, contaNome: t.a });
    if (!g.de || dt < g.de) g.de = dt;
    if (!g.ate || dt > g.ate) g.ate = dt;
  });
  if (!uso || uso === 'Todos') {
    (d.forecast || []).forEach((f) => f.itens.forEach((i) => {
      if (!i.sub || i.fatura || (i.categoria && i.categoria !== categoria) || (i.status && i.status !== 'Previsto') || !(i.valor < 0)) return;
      const g = sub(i.sub);
      g.falta -= i.valor;
      g.pendentes.push({ mes: f.mes, descricao: i.descricao, valor: i.valor, contaNome: i.conta });
      const fim = `${f.mes}-28`;
      if (!g.ate || fim > g.ate) g.ate = fim;
      if (!g.de || `${f.mes}-01` < g.de) g.de = `${f.mes}-01`;
    }));
  }
  const porSub = Object.values(subs).map((g) => ({ ...g, itens: g.itens.sort((a, b) => a.data.localeCompare(b.data)) }))
    .sort((a, b) => (b.ate || '').localeCompare(a.ate || ''));
  return { categoria, trend, porConta, porUso, porSub, lancamentos: tx.map((t) => ({ data: t.d, descricao: t.s, valor: t.v, contaNome: t.a, uso: t.u })) };
}

// ---------- Metas do mês (orçamento) ----------

/**
 * Quanto já foi gasto em cada meta no mês, sempre pela data da compra (é o que se controla no
 * dia a dia, independente da chave Pagamento/Compra). Uma meta soma as despesas das suas
 * categorias; o uso filtra por pessoa (Comum, Higor, Ângela) ou junta todos.
 * "Fora das metas" = despesa que nenhuma meta cobre (reembolsos à parte).
 */
function metasDoMes(d, month) {
  // Cada meta vale a partir do mês "desde" (quando foi criada). Para meses anteriores ao início
  // das metas, o app mostra uma simulação: como teria sido com as metas de hoje.
  const todas = d.metas || [];
  const inicio = todas.map((m) => m.desde).filter(Boolean).sort()[0] || null;
  const simulacao = Boolean(inicio && month < inicio);
  const lista = simulacao ? todas : todas.filter((m) => !m.desde || m.desde <= month);
  // Gastos anuais e extraordinários não entram nas metas do mês (têm provisão própria).
  const todosMes = txDoMes(d, month).filter((t) => t.t === 'Despesa');
  const tx = todosMes.filter((t) => !t.x);
  const foraRotina = { E: 0, A: 0 };
  todosMes.forEach((t) => { if (t.x) foraRotina[t.x] -= t.v; });
  // Na visão por pagamento: compras de cartão já feitas que vencem no mês seguinte.
  const prox = shiftMonth(month, 1);
  const txProx = txDoMes(d, prox).filter((t) => t.t === 'Despesa' && !t.x && t.dc && t.dc.slice(0, 7) <= month);
  const usado = new Set();
  const itens = lista.map((m) => {
    const cats = new Set(m.categorias);
    const entra = (t) => cats.has(t.c) && (m.uso === 'Todos' || t.u === m.uso);
    let gasto = 0;
    tx.forEach((t, i) => {
      if (!entra(t)) return;
      gasto -= t.v;
      usado.add(i);
    });
    const proximo = -txProx.filter(entra).reduce((a, t) => a + t.v, 0);
    const pessoal = m.uso !== 'Todos' && m.uso !== 'Comum';
    return { ...m, gasto, proximo, pessoal };
  });
  let fora = 0;
  let reembolsos = 0;
  const foraCats = {};
  tx.forEach((t, i) => {
    if (usado.has(i)) return;
    if (t.c === 'Reembolso') { reembolsos += t.v; return; }
    fora -= t.v;
    foraCats[t.c] = (foraCats[t.c] || 0) - t.v;
  });
  return { itens, fora, foraCats, reembolsos, inicio, simulacao, prox, foraRotina, anuais: d.anuais || [] };
}

// ---------- Contas a pagar ----------

const isoAdd = (iso, n) => { const t = new Date(`${iso}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dateIn = (ym, dia) => `${ym}-${pad2(Math.min(dia, diasNoMes(ym)))}`;

/**
 * Fatura fechada que o banco mandou pelo Open Finance (aba "Faturas OF") para o vencimento
 * `venc` do cartão: mesmo cartão, vencimento até 6 dias de diferença (fim de semana, feriado).
 */
function faturaExata(d, conta, venc) {
  const t = Date.parse(venc);
  return (d.faturas || []).find((f) => f.conta === conta && f.total != null && Math.abs(Date.parse(f.vence) - t) <= 6 * 86400000) || null;
}

function bills(d, today, dias) {
  const ini = isoAdd(today, -15);
  const fim = isoAdd(today, dias);
  const tipoConta = Object.fromEntries((d.accounts || []).map((a) => [a.nome, a.tipo]));
  const pagos = new Map((d.pagamentos || []).map((p) => [p.chave, p]));
  const meses = [shiftMonth(today.slice(0, 7), -1), today.slice(0, 7), shiftMonth(today.slice(0, 7), 1)];
  const out = [];
  // Despesas previstas fora do cartão (aluguel, energia, boletos…). As do cartão saem na fatura.
  (d.forecast || []).filter((f) => meses.includes(f.mes)).forEach((f) => f.itens.forEach((i) => {
    if (i.tipo !== 'Despesa' || !i.dia || !i.id || tipoConta[i.conta] === 'Cartão de crédito') return;
    out.push({ key: `${f.mes}|${i.id}`, data: dateIn(f.mes, i.dia), descricao: i.descricao, categoria: i.categoria, conta: i.conta, valor: -i.valor, realizado: i.status && i.status !== 'Previsto' });
  }));
  // Faturas de cartão, pelo dia de vencimento cadastrado na conta.
  (d.accounts || []).filter((a) => a.tipo === 'Cartão de crédito' && a.diaVencimento).forEach((a) => {
    meses.forEach((m) => {
      const data = dateIn(m, a.diaVencimento);
      // A fatura conferida é a do primeiro vencimento depois da conferência (a anterior já venceu).
      const anterior = dateIn(shiftMonth(m, -1), a.diaVencimento);
      const descricao = `Fatura ${a.nome.replace(/ Cart[aã]o$/i, '')}`;
      const exata = faturaExata(d, a.nome, data);
      if (exata) {
        if (exata.total < 0.01) return; // fechou zerada: nada a pagar
        // Fatura fechada: valor e vencimento exatos do banco; paga quando o banco registra o pagamento.
        const quitada = exata.pago >= exata.total - 0.01;
        out.push({ key: `${m}|FAT|${a.nome}`, data: exata.vence, descricao, conta: a.nome, valor: exata.total, fatura: true, exata,
          realizado: quitada, pagoPorBanco: quitada });
        return;
      }
      const recente = a.conferido && a.saldo < 0 && a.saldoEm && a.saldoEm > anterior && a.saldoEm <= data;
      out.push({ key: `${m}|FAT|${a.nome}`, data, descricao, conta: a.nome, valor: recente ? -a.saldo : null, fatura: true, saldoEm: recente ? a.saldoEm : null });
    });
  });
  return out
    .filter((b) => b.data >= ini && b.data <= fim)
    .map((b) => {
      const p = pagos.get(b.key);
      const dias = Math.round((Date.parse(b.data) - Date.parse(today)) / 86400000);
      return { ...b, pago: Boolean(p) || Boolean(b.realizado), pagoPor: p?.por || (b.pagoPorBanco ? 'banco' : b.realizado ? 'extrato' : null), dias };
    })
    .filter((b) => !(b.realizado && b.dias < 0) && !(b.fatura && !pagos.has(b.key) && b.dias < -5 && b.valor == null))
    .sort((a, b) => a.data.localeCompare(b.data) || (b.valor || 0) - (a.valor || 0));
}

// ---------- Rendimentos por mês (R$) ----------

// Rendimento lançado numa conta do dia a dia "caiu na conta" (cupom, FII, rendimento da conta);
// nas contas de investimento e FGTS, é o que ficou rendendo nas aplicações.
const TIPOS_NA_CONTA = ['Conta corrente', 'Conta internacional', 'Dinheiro', 'Benefício'];

/**
 * Rendimentos lançados (categoria Rendimentos) por mês, separados em "na conta" e "nas
 * aplicações", com o detalhe por conta. Os das aplicações entram no dia 1 do mês seguinte, então
 * o mês atual ainda não os tem (a tela completa com uma estimativa). Mês com ajuste de saldo de
 * rendimentos acumulados (carga inicial de um banco) fica marcado como parcial.
 */
export function rendimentosMensais(d, today, n = 12) {
  const tipo = Object.fromEntries((d.accounts || []).map((a) => [a.nome, a.tipo]));
  const mesAtual = today.slice(0, 7);
  const meses = Array.from({ length: n }, (_, k) => shiftMonth(mesAtual, k - n + 1));
  const porMes = Object.fromEntries(meses.map((m) => [m, { mes: m, conta: 0, aplic: 0, contas: {}, parcial: false }]));
  d.tx.forEach((t) => {
    const l = porMes[t.d.slice(0, 7)];
    if (!l) return;
    if (t.c === 'Rendimentos' && t.t === 'Receita') {
      const naConta = TIPOS_NA_CONTA.includes(tipo[t.a]);
      if (naConta) l.conta += t.v; else l.aplic += t.v;
      const k = t.a || '—';
      l.contas[k] = l.contas[k] || { nome: k, v: 0, naConta };
      l.contas[k].v += t.v;
    } else if (t.c === 'Saldo inicial' && /rendimento/i.test(t.s || '')) {
      l.parcial = true;
    }
  });
  return meses.map((m) => {
    const l = porMes[m];
    return { ...l, total: l.conta + l.aplic, atual: m === mesAtual, contas: Object.values(l.contas).sort((a, b) => b.v - a.v) };
  });
}

/**
 * Folha de uma conta: rendimento de cada mês fechado (últimos n) e quanto ele foi do saldo no
 * começo do mês, comparado com o CDI. Saldo no começo = saldo de hoje menos tudo o que entrou e
 * saiu da conta desde o dia 1º daquele mês (receitas, despesas, transferências e ajustes).
 * Só entram meses com lançamento de rendimento na conta.
 */
export function rendimentoDaConta(d, conta, saldoHoje, today, n = 6) {
  const mesAtual = today.slice(0, 7);
  const movs = [...(d.tx || []), ...(d.mov || [])].filter((t) => t.a === conta);
  const cdi = Object.fromEntries(((d.investments && d.investments.indices) || []).map((x) => [x.mes, x.cdi]));
  const out = [];
  for (let k = n; k >= 1; k -= 1) {
    const m = shiftMonth(mesAtual, -k);
    const doMes = movs.filter((t) => t.d.slice(0, 7) === m && t.t === 'Receita' && t.c === 'Rendimentos');
    if (!doMes.length) continue;
    const v = doMes.reduce((s, t) => s + t.v, 0);
    const ini = saldoHoje == null ? null : saldoHoje - movs.filter((t) => t.d >= `${m}-01`).reduce((s, t) => s + t.v, 0);
    const pct = ini != null && ini > 1 ? v / ini : null;
    const c = cdi[m] ?? null;
    out.push({ mes: m, v, ini, pct, cdi: c, doCdi: pct != null && c ? pct / c : null });
  }
  return out;
}

/** Últimos movimentos de uma conta, com transferências e ajustes (a lista de lançamentos só tem receitas e despesas). */
export function ultimosDaConta(d, conta, n = 8) {
  return [...(d.tx || []), ...(d.mov || [])].filter((t) => t.a === conta)
    .sort((x, y) => (y.dc || y.d).localeCompare(x.dc || x.d)).slice(0, n);
}

// ---------- Objetivos (viagem, reserva, troca de carro) ----------

/**
 * Meses de depósito até a data alvo, contando o mês de hoje: de 09/12 até 30/06 são 7
 * (dezembro a junho); até 01/06 são 6, porque junho já não dá tempo. Data que passou: 0.
 */
export function mesesAte(today, data) {
  const [y, m, d] = today.split('-').map(Number);
  const [ty, tm, td] = data.split('-').map(Number);
  return Math.max(0, (ty - y) * 12 + (tm - m) + (td >= d ? 1 : 0));
}

/**
 * Cada objetivo com o que já foi guardado: saldo dos investimentos marcados com o mesmo nome na
 * coluna Objetivo (sem diferença de maiúsculas) + "Guardado à parte". Com data, quanto guardar
 * por mês até lá; e quanto está em aplicação que só libera depois da data alvo.
 */
export function objetivosDe(d, today) {
  const norm = (s) => String(s || '').trim().toLowerCase();
  const itens = d.investments?.itens || [];
  return (d.objetivos || []).map((o) => {
    const ligados = itens.filter((i) => norm(i.objetivo) === norm(o.nome) && (i.saldo || 0) > 0)
      .sort((a, b) => (b.saldo || 0) - (a.saldo || 0));
    const investido = ligados.reduce((s, i) => s + (i.saldo || 0), 0);
    const guardado = investido + (o.aParte || 0);
    const falta = o.alvo > 0 ? Math.max(0, o.alvo - guardado) : 0;
    const meses = o.data ? mesesAte(today, o.data) : null;
    let status = 'sem-prazo';
    if (o.alvo > 0 && falta < 0.005) status = 'atingido';
    else if (!o.alvo) status = 'sem-alvo';
    else if (o.data) status = meses > 0 ? 'andamento' : 'vencido';
    const presos = o.data ? ligados.filter((i) => i.vencimento && i.vencimento > o.data && /vencimento/i.test(i.liquidez || '')) : [];
    return {
      ...o, investido, guardado, falta, meses, status,
      pct: o.alvo > 0 ? guardado / o.alvo : null,
      porMes: status === 'andamento' ? falta / meses : null,
      preso: presos.reduce((s, i) => s + (i.saldo || 0), 0),
      investimentos: ligados.map((i) => ({ produto: i.produto, instituicao: i.plataforma || i.instituicao, saldo: i.saldo, vencimento: i.vencimento, liquidez: i.liquidez })),
    };
  });
}

// ---------- Dinheiro livre para investir ----------

const TIPOS_CAIXA = new Set(['Conta corrente', 'Dinheiro']);
const PARCELA_RE = /\b\d{1,2}\/\d{1,2}\b/;
const COLCHAO_PADRAO = 8000;

/**
 * Quanto do dinheiro parado nas contas correntes pode ir para investimento sem faltar até o
 * dia 5 do mês que vem (quando entram salário e aluguel): saldo de hoje + entradas previstas −
 * despesas previstas fora do cartão − faturas que vencem até lá − gastos do dia a dia (média de
 * 90 dias), dia a dia. O ponto mais baixo menos o colchão é o que está livre.
 * Fica de fora: Wise e Avenue (moeda estrangeira), vales e aplicações.
 */
function dinheiroLivre(d, today) {
  const accs = rankAccounts(d);
  const tipo = Object.fromEntries(accs.map((a) => [a.nome, a.tipo]));
  const contaSaldoEm = Object.fromEntries(accs.map((a) => [a.nome, a.saldoEm]));
  const caixaContas = accs.filter((a) => TIPOS_CAIXA.has(a.tipo) && a.saldo != null && a.saldo !== 0);
  const caixa = caixaContas.reduce((s, a) => s + a.saldo, 0);
  const horizonte = dateIn(shiftMonth(today.slice(0, 7), 1), 5);
  const dias = Math.max(1, Math.round((Date.parse(horizonte) - Date.parse(today)) / 86400000));
  const pagos = new Map((d.pagamentos || []).map((p) => [p.chave, p]));
  const eventos = [];

  // Previsto em conta corrente (salários, aluguel, contas, IPVA…).
  const meses = [today.slice(0, 7), shiftMonth(today.slice(0, 7), 1)];
  (d.forecast || []).filter((f) => meses.includes(f.mes)).forEach((f) => f.itens.forEach((i) => {
    if (!i.dia || !TIPOS_CAIXA.has(tipo[i.conta]) || (i.status && i.status !== 'Previsto')) return;
    const data = dateIn(f.mes, i.dia);
    const pago = pagos.get(`${f.mes}|${i.id}`);
    // Já pago: só conta se o saldo conferido da conta ainda é de antes do pagamento.
    if (pago) {
      if (i.tipo !== 'Despesa' || !(String(pago.pagoEm).slice(0, 10) > (contaSaldoEm[i.conta] || ''))) return;
      eventos.push({ data: today, valor: i.valor, tipo: 'saida', desc: i.descricao });
      return;
    }
    if (data <= today || data > horizonte) return;
    eventos.push({ data, valor: i.valor, tipo: i.tipo === 'Receita' ? 'entrada' : 'saida', desc: i.descricao });
  }));

  // Gastos por cartão nos últimos 90 dias (média por dia), para estimar o que ainda entra na fatura.
  const desde = isoMinusDays(today, 90);
  const porCartao = {};
  let diaADia = 0;
  d.tx.forEach((t) => {
    if (t.t !== 'Despesa' || t.d <= desde || t.d > today) return;
    if (tipo[t.a] === 'Cartão de crédito') {
      const c = (porCartao[t.a] = porCartao[t.a] || { tudo: 0, avista: 0 });
      c.tudo += -t.v;
      if (!PARCELA_RE.test(t.s)) c.avista += -t.v;
    } else if (TIPOS_CAIXA.has(tipo[t.a]) && !['Casa', 'Impostos e Taxas'].includes(t.c) && !t.x) {
      diaADia += -t.v;
    }
  });

  // Faturas que vencem até o horizonte e ainda não foram pagas.
  const faturas = [];
  accs.filter((a) => a.tipo === 'Cartão de crédito' && a.diaVencimento).forEach((a) => {
    meses.concat([shiftMonth(today.slice(0, 7), -1)]).forEach((m) => {
      const venc = dateIn(m, a.diaVencimento);
      if (venc < today || venc > horizonte || pagos.has(`${m}|FAT|${a.nome}`)) return;
      const anterior = dateIn(shiftMonth(m, -1), a.diaVencimento);
      const conferida = a.saldo != null && a.saldo < 0 && a.saldoEm && a.saldoEm > anterior && a.saldoEm <= venc;
      const c = porCartao[a.nome] || { tudo: 0, avista: 0 };
      const exata = faturaExata(d, a.nome, venc);
      let valor;
      let estimada = false;
      if (exata) {
        valor = exata.total - exata.pago; // fatura fechada: o que falta pagar, exato
      } else if (conferida) {
        valor = -a.saldo;
        // Compras que ainda entram até o fechamento (só à vista; as parcelas já estão na fatura).
        if (a.diaFechamento) {
          const fecha = venc > dateIn(m, a.diaFechamento) ? dateIn(m, a.diaFechamento) : dateIn(shiftMonth(m, -1), a.diaFechamento);
          const faltam = Math.max(0, Math.round((Date.parse(fecha) - Date.parse(today)) / 86400000));
          if (faltam > 0) { valor += (c.avista / 90) * faltam; estimada = true; }
        }
      } else {
        valor = c.tudo / 3; // média mensal dos últimos 3 meses
        estimada = true;
      }
      if (valor > 0.5) {
        faturas.push({ conta: a.nome, venc, valor: Math.round(valor * 100) / 100, estimada });
        eventos.push({ data: venc, valor: -valor, tipo: 'fatura', desc: `Fatura ${a.nome}` });
      }
    });
  });

  // Caminho dia a dia, com o gasto do dia a dia espalhado.
  const porDia = diaADia / 90;
  let saldo = caixa;
  let minimo = caixa;
  let dataMinimo = today;
  for (let i = 0; i <= dias; i += 1) {
    const dia = isoAdd(today, i);
    eventos.filter((e) => e.data === dia).sort((x, y) => x.valor - y.valor).forEach((e) => { saldo += e.valor; });
    if (i > 0) saldo -= porDia;
    if (saldo < minimo) { minimo = saldo; dataMinimo = dia; }
  }
  const soma = (t) => eventos.filter((e) => e.tipo === t).reduce((s, e) => s + e.valor, 0);
  const colchao = d.perfil?.aposentadoria?.colchao ?? COLCHAO_PADRAO;
  const livre = Math.max(0, Math.floor((minimo - colchao) / 100) * 100);
  return {
    caixa, contas: caixaContas.map((a) => ({ nome: a.nome, saldo: a.saldo })), horizonte,
    entradas: soma('entrada'), saidas: soma('saida'), faturas, diaADia: porDia * dias,
    minimo, dataMinimo, final: saldo, colchao, livre,
  };
}

// ---------- Lembretes (seguros, impostos, assinaturas anuais, renovações) ----------

function somaMeses(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const alvo = shiftMonth(`${y}-${pad2(m)}`, n);
  return `${alvo}-${pad2(Math.min(d, diasNoMes(alvo)))}`;
}

/**
 * Situação de cada lembrete em relação a hoje. Pendente: vence neste mês (ou já venceu) ou está
 * dentro do aviso. Feito há pouco (até 40 dias): aparece riscado, com "Desfazer".
 */
/**
 * Lembrete com valor que também está no Previsto (despesa do mesmo mês, mesmo valor, com folga de
 * 2% ou R$ 5) é a mesma conta: o Início mostra uma vez só, em A pagar, com a instrução do lembrete.
 */
function previstoDoLembrete(d, l, vence = l.vence) {
  if (l.valor == null || !vence) return null;
  const mes = vence.slice(0, 7);
  const f = (d.forecast || []).find((x) => x.mes === mes);
  const tol = Math.max(5, Math.abs(l.valor) * 0.02);
  const i = f && f.itens.find((x) => x.tipo === 'Despesa' && x.id && Math.abs(Math.abs(x.valor) - Math.abs(l.valor)) <= tol);
  if (!i) return null;
  const pago = (d.pagamentos || []).some((p) => p.chave === `${mes}|${i.id}`);
  return { key: `${mes}|${i.id}`, id: i.id, data: dateIn(mes, i.dia || 1), conta: i.conta, quitado: pago || Boolean(i.status && i.status !== 'Previsto') };
}

function lembretes(d, today) {
  const mes = today.slice(0, 7);
  return (d.lembretes || []).filter((l) => l.vence).map((l) => {
    const dias = Math.round((Date.parse(l.vence) - Date.parse(today)) / 86400000);
    const previsto = previstoDoLembrete(d, l);
    const feitoUnico = !l.repete && Boolean(l.feitoEm);
    // Pago pelo Previsto (Paguei ou extrato) conta como feito neste ciclo, mesmo sem o "Já fiz".
    const pendente = !feitoUnico && !(previsto && previsto.quitado) && (l.vence.slice(0, 7) <= mes || dias <= (l.avisar ?? 30));
    const feitoRecente = Boolean(l.feitoEm) && Math.round((Date.parse(today) - Date.parse(l.feitoEm)) / 86400000) <= 40;
    // Já feito: o ciclo anterior pode estar em A pagar (pago), para o "Desfazer" desfazer os dois.
    const previstoAnterior = l.feitoEm && l.anterior ? previstoDoLembrete(d, l, l.anterior) : null;
    return { ...l, dias, pendente, feitoRecente, previsto, previstoAnterior };
  }).sort((a, b) => a.vence.localeCompare(b.vence));
}

// ---------- API pública do módulo ----------

export const api = {
  mode: CONFIG.MODE,

  isAuthenticated() { return DEMO ? demoLogged : sessionValid(); },
  isLoaded() { return Boolean(dataset); },
  /** Avisos: 'sync' (conferindo), 'fresh' (nada mudou), 'data' (chegou dado novo), 'offline', 'auth' (sessão caiu). */
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  status() { return { ...meta }; },

  async loginDemo() { demoLogged = true; return { user: 'Demonstração' }; },

  /** Notificações no celular: 'chave', 'assinar', 'cancelar' e 'teste' (api/Push.gs). */
  async push(acao, params = {}) {
    if (DEMO) throw new Error('Indisponível na demonstração.');
    return request(`push.${acao}`, params);
  },

  async loginWithGoogle(idToken) {
    const result = await request('auth.login', { idToken });
    storageSet(SESSION_KEY, result.session);
    return result;
  },

  async logout() {
    dataset = null;
    if (DEMO) { demoLogged = false; return; }
    try { await request('auth.logout'); } catch { /* ignora */ }
    await clearLocal();
  },

  /** Força baixar tudo de novo (botão "Atualizar dados"). */
  async reload() {
    if (DEMO) { dataset = null; return load(); }
    dataset = await fetchFull();
    emit('data');
    return dataset;
  },

  /**
   * Meses com dados e o mês atual. O mês de hoje (no fuso do aparelho) entra sempre, mesmo sem
   * lançamento ainda: no dia 1 o app já abre no mês novo.
   */
  async months(mesHoje) {
    const d = await atual();
    if (DEMO || !mesHoje) return { months: d.months, current: d.current };
    const months = d.months.includes(mesHoje) ? d.months : [...d.months, mesHoje].sort();
    return { months, current: mesHoje };
  },
  /** `v` força a visão ('pagamento' ou 'compra'); sem ele, vale a chave escolhida em Relatórios. */
  async summary(month, uso, v) { return summary(await atual(v), month, uso); },
  async categories(month, uso, tipo) { return categories(await atual(), month, uso, tipo); },
  async usoSplit(month) { return usoSplit(await atual(), month); },
  async categoryDetail(cat, month, uso) { return categoryDetail(await atual(), cat, month, uso); },
  async accounts() { return rankAccounts(await load()); },
  /** Open Finance: hora da última importação e de quando o Meu Pluggy atualizou os bancos. */
  async openFinance() { return (await load()).openFinance || null; },
  async transactions(filters) { return transactions(await atual(), filters); },
  async daily(month, uso, today) { return daily(await atual(), month, uso, today); },
  async investments() { return (await load()).investments; },
  async forecast(v) { return (await atual(v)).forecast; },
  async reimbursements() { return (await load()).reimbursements; },
  /**
   * Aporte do mês: quanto sobrou da renda (sem rendimentos e venda de imóvel) depois das
   * despesas, quanto foi de fato para os investimentos (transferências) e a meta da aba Parametros.
   */
  async aporte(month) {
    const d = await atual();
    const s = summary(d, month, 'Todos');
    const renda = s.receitas - s.rendimentos;
    const aplicado = ((await load()).aportes || []).find((a) => a.mes === month)?.valor ?? null;
    return { month, renda, despesas: s.despesas, sobra: renda - s.despesas, aplicado, meta: d.perfil?.aposentadoria?.metaAporte || null };
  },
  /** Metas do mês, na visão escolhida (pagamento da fatura ou dia da compra). */
  async metas(month, v) { return { ...metasDoMes(await atual(v), month), visao: v || visao }; },
  /** Insights ativos; com `today`, sem os que já venceram (o termômetro vale só no dia). */
  async insights(today) { return (await load()).insights.filter((i) => !today || !i.ate || i.ate >= today); },
  /** A frase do dia do termômetro do casal (a rotina escreve na aba Insights), se houver. */
  async termometro(today) { return (await this.insights(today)).find((i) => i.tipo === 'termometro') || null; },
  /** Snapshot inteiro (somente leitura), para a aba Análise. */
  async dataset(v) { return atual(v); },
  /** Os dados sempre pela data da compra, qualquer que seja a chave Pagamento/Compra. */
  async datasetCompra() { return load(); },
  /** 'pagamento' (vencimento da fatura) ou 'compra' (dia da compra). */
  visao() { return visao; },
  setVisao(v) {
    visao = v === 'compra' ? 'compra' : 'pagamento';
    try { localStorage.setItem(VISAO_KEY, visao); } catch { /* sem storage */ }
  },

  /** Opções do formulário de lançamento: categorias por tipo e contas (dia a dia primeiro). */
  async formOptions() {
    const d = await load();
    if (formCache.has(d)) return formCache.get(d);
    let cats = d.categorias;
    if (!cats || !cats.length) {
      const seen = new Map();
      d.tx.forEach((t) => { if (!seen.has(t.c)) seen.set(t.c, t.t); });
      cats = [...seen].map(([nome, tipo]) => ({ nome, tipo }));
    }
    // Mais usadas nos últimos 90 dias primeiro; o resto em ordem alfabética.
    const uso = {};
    const ref = d.tx.reduce((m, t) => (t.d > m ? t.d : m), '');
    const desde = ref ? isoMinusDays(ref, 90) : '';
    d.tx.forEach((t) => { if (t.d > desde) uso[t.c] = (uso[t.c] || 0) + 1; });
    cats = [...cats].sort((a, b) => (uso[b.nome] || 0) - (uso[a.nome] || 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
    const ativas = rankAccounts(d).filter((a) => !['Investimento', 'Conta de investimento', 'FGTS'].includes(a.tipo));
    const contas = ativas.map((a) => a.nome);
    // Lançamento à mão costuma ser dinheiro: a Carteira vem marcada.
    const padrao = (ativas.find((a) => a.tipo === 'Dinheiro') || ativas[0] || {}).nome || '';
    // Descrições já usadas (último ano): ao escolher uma, categoria e uso vêm do lançamento mais recente.
    const desde1a = ref ? isoMinusDays(ref, 365) : '';
    const sugestoes = { Despesa: new Map(), Receita: new Map() };
    [...d.tx].sort((a, b) => (a.d < b.d ? 1 : -1)).forEach((t) => {
      const m = sugestoes[t.t];
      if (!m || t.d <= desde1a || !t.s) return;
      const k = t.s.trim();
      const s = m.get(k);
      if (s) s.n += 1; else m.set(k, { c: t.c, u: t.u, n: 1 });
    });
    const out = { categorias: cats, contas, padrao, sugestoes };
    formCache.set(d, out);
    return out;
  },

  /** Dinheiro livre para investir até o dia 5 do mês que vem. */
  async dinheiroLivre(today) { return dinheiroLivre(await load(), today); },

  /** Contas a pagar: vencidas não pagas (até 15 dias) e as dos próximos `dias` dias. */
  async bills(today, dias = 7) {
    return bills(await load(), today, dias);
  },

  /** Marca/desmarca "Já paguei". Atualiza na hora no aparelho e grava na planilha. */
  async markPaid(bill, pago = true) {
    const d = await load();
    d.pagamentos = (d.pagamentos || []).filter((x) => x.chave !== bill.key);
    if (pago) d.pagamentos.push({ chave: bill.key, pagoEm: new Date().toISOString().slice(0, 16), por: 'você' });
    emit('data');
    if (DEMO) return { ok: true };
    try {
      return await request('pay.mark', { chave: bill.key, pago, descricao: bill.descricao, valor: bill.valor, vencimento: bill.data });
    } finally {
      refresh(null);
    }
  },

  /** Lembretes com a situação em relação a hoje. */
  async lembretes(today) { return lembretes(await load(), today); },
  /** Rendimentos lançados por mês (últimos 12), na conta e nas aplicações. */
  async rendimentos(today) { return rendimentosMensais(await load(), today); },
  /** Objetivos com o quanto já foi guardado e quanto guardar por mês até a data. */
  async objetivos(today) { return objetivosDe(await load(), today); },

  /** "Já fiz" / "Desfazer": a data pula para o próximo ciclo na hora e a planilha confirma. */
  async markLembrete(l, feito = true, today = new Date().toISOString().slice(0, 10)) {
    const d = await load();
    const x = (d.lembretes || []).find((y) => y.id === l.id);
    if (!x) return { ok: false };
    const visto = x.vence;
    if (feito) {
      x.anterior = x.vence;
      if (x.repete) x.vence = somaMeses(x.vence, x.repete);
      x.feitoEm = today;
      x.feitoPor = 'você';
    } else {
      x.vence = x.anterior || x.vence;
      x.anterior = null;
      x.feitoEm = null;
      x.feitoPor = '';
    }
    emit('data');
    if (DEMO) return { ok: true };
    try {
      return await request('lembrete.feito', { id: x.id, vence: visto, feito });
    } finally {
      refresh(null);
    }
  },

  /** Lançamentos com "Categoria a revisar" (todos os meses), do mais novo para o mais antigo. */
  async aRevisar() {
    const d = await load();
    return d.tx.filter((t) => t.c === CAT_REVISAR).sort((a, b) => b.d.localeCompare(a.d));
  },

  /**
   * Corrige categoria, descrição ou uso de um lançamento (`mud` só com o que mudou). Mostra na
   * hora e confirma com a planilha; a API confere se a linha ainda é o mesmo lançamento.
   */
  async editTx(t, mud) {
    const aplica = (d) => {
      const i = d.tx.findIndex((x) => x.l === t.l && x.s === t.s && x.v === t.v);
      if (i === -1) return;
      const x = d.tx[i];
      const tipo = x.t === 'Despesa' && x.c === 'Reembolso' ? 'Receita' : x.t; // tipo como está na planilha
      d.tx[i] = normalizaTx({ ...x, t: tipo, c: mud.categoria ?? x.c, s: mud.descricao ?? x.s, u: mud.uso ?? x.u });
      indices.delete(d);
      derivados.delete(d);
      formCache.delete(d);
    };
    if (DEMO) { aplica(await load()); emit('data'); return { ok: true }; }
    const res = await request('tx.edit', { linha: t.l, antes: { data: t.dc || t.d, valor: t.v, descricao: t.s }, ...mud });
    if (dataset && Array.isArray(dataset.tx)) { aplica(dataset); emit('data'); }
    confirmarDepois();
    return res;
  },

  /**
   * Divide um lançamento em partes ({ valor, categoria, descricao, uso }, valores positivos que
   * somam o total). A primeira parte fica no lugar do original; a planilha cria as outras.
   */
  async splitTx(t, partes) {
    const aplica = (d) => {
      const i = d.tx.findIndex((x) => x.l === t.l && x.s === t.s && x.v === t.v);
      if (i === -1) return;
      const x = d.tx[i];
      const tipo = x.t === 'Despesa' && x.c === 'Reembolso' ? 'Receita' : x.t;
      const sinal = x.v < 0 ? -1 : 1;
      const novas = partes.map((p, j) => normalizaTx({ ...x, t: tipo, v: sinal * p.valor, c: p.categoria, s: p.descricao || x.s, u: p.uso || x.u, l: j === 0 ? x.l : 0 }));
      d.tx.splice(i, 1, ...novas);
      indices.delete(d);
      derivados.delete(d);
      formCache.delete(d);
    };
    if (DEMO) { aplica(await load()); emit('data'); return { ok: true }; }
    const res = await request('tx.split', { linha: t.l, antes: { data: t.dc || t.d, valor: t.v, descricao: t.s }, partes });
    if (dataset && Array.isArray(dataset.tx)) { aplica(dataset); emit('data'); }
    confirmarDepois(1000); // as partes novas só ganham o lápis depois que a planilha confirma
    return res;
  },

  /** Grava um lançamento manual (API valida tudo de novo) e baixa os dados atualizados. */
  async createTx(input) {
    const nonce = nonceDoEnvio(input);
    if (DEMO) {
      const d = await load();
      const v = input.tipo === 'Despesa' ? -input.valor : input.valor;
      d.tx.push(normalizaTx({ d: input.data, s: input.descricao, v, t: input.tipo, c: input.categoria, a: input.conta, u: input.uso }));
      indices.delete(d);
      formCache.delete(d);
      derivados.delete(d);
      emit('data');
      return { ok: true };
    }
    const res = await request('tx.create', { ...input, nonce });
    envioPendente = null;
    // Mostra na hora (sem esperar a planilha remontar o snapshot) e confirma em segundo plano.
    if (dataset && Array.isArray(dataset.tx)) {
      const v = input.tipo === 'Despesa' ? -input.valor : input.valor;
      dataset.tx.push(normalizaTx({ d: input.data, s: input.descricao, v, t: input.tipo, c: input.categoria, a: input.conta, u: input.uso }));
      indices.delete(dataset); // o índice por mês é refeito com o lançamento novo
      formCache.delete(dataset);
      derivados.delete(dataset);
      emit('data');
    }
    this.reload().catch(() => refresh(meta.version));
    return res;
  },
};
