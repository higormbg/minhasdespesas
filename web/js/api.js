// Camada de dados. As telas só falam com este módulo.
// Estratégia de performance: o app busca um "snapshot" completo UMA vez (modo live)
// e todos os cálculos de mês, filtro e categoria acontecem localmente, em memória.
// Nada financeiro é gravado no aparelho: o snapshot vive só enquanto o app está aberto.
// O front-end nunca decide acesso: no modo live, quem autoriza é a API.

import { CONFIG } from './config.js';

const SESSION_KEY = 'md_session';
const DEMO = CONFIG.MODE === 'demo';
let demoLogged = false;
let dataset = null;
let loading = null;

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* sem storage */ }
}

async function request(action, params = {}) {
  if (!CONFIG.API_URL) throw new Error('API_URL não configurada.');
  const body = JSON.stringify({ action, params, session: storageGet(SESSION_KEY) });
  // text/plain evita o preflight de CORS, que o Apps Script não trata.
  const res = await fetch(CONFIG.API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body,
    redirect: 'follow',
  });
  const data = await res.json();
  if (!data.ok) {
    if (data.error === 'UNAUTHENTICATED' || data.error === 'FORBIDDEN') storageSet(SESSION_KEY, null);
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
    tx: mock.TRANSACTIONS.map((t) => ({ d: t.data, s: t.descricao, v: t.valor, t: t.tipo, c: t.categoria, a: nome(t.conta), u: t.uso })),
    accounts: mock.ACCOUNTS,
    investments: { itens: mock.INVESTMENTS, patrimonio: mock.PATRIMONIO },
    forecast: mock.FORECAST,
    reimbursements: mock.REIMBURSEMENTS,
    insights: mock.INSIGHTS,
  };
}

async function load() {
  if (dataset) return dataset;
  if (!loading) {
    // Os dados fictícios só são baixados no modo demonstração.
    loading = (DEMO ? import('./mock-data.js').then(demoDataset) : request('data.snapshot'))
      .then((d) => { dataset = d; return d; })
      .finally(() => { loading = null; });
  }
  return loading;
}

// ---------- Cálculos locais ----------

const byUso = (uso) => (t) => !uso || uso === 'Todos' || t.u === uso;
const inMonth = (m) => (t) => t.d.startsWith(m);

export function shiftMonth(ym, k) {
  let [y, m] = ym.split('-').map(Number);
  m += k;
  y += Math.floor((m - 1) / 12);
  m = (((m - 1) % 12) + 12) % 12 + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

function sumCategories(tx, month) {
  const out = {};
  tx.filter(inMonth(month)).forEach((t) => { out[t.c] = (out[t.c] || 0) - t.v; });
  return out;
}

function summary(d, month, uso) {
  const tx = d.tx.filter(inMonth(month)).filter(byUso(uso));
  const receitas = tx.filter((t) => t.t === 'Receita' && t.c !== 'Venda de imóvel').reduce((s, t) => s + t.v, 0);
  const despesas = -tx.filter((t) => t.t === 'Despesa').reduce((s, t) => s + t.v, 0);
  return { month, receitas, despesas, saldo: receitas - despesas, poupanca: receitas ? (receitas - despesas) / receitas : null };
}

function categories(d, month, uso) {
  const desp = d.tx.filter((t) => t.t === 'Despesa').filter(byUso(uso));
  const cur = sumCategories(desp, month);
  const prev = [1, 2, 3].map((k) => sumCategories(desp, shiftMonth(month, -k)));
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
  return d.accounts
    .map((a) => {
      const movimentos = mov[a.nome] || 0;
      return { ...a, movimentos, diaADia: TIPOS_DIA_A_DIA.has(a.tipo) && movimentos >= MIN_MOVIMENTOS };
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
  return d.tx
    .filter((t) => (!f.month || t.d.startsWith(f.month))
      && (!f.dia || t.d === f.dia)
      && (!f.tipo || t.t === f.tipo)
      && (!f.cat || t.c === f.cat)
      && (!f.conta || t.a === f.conta)
      && byUso(f.uso)(t)
      && (!q || norm(`${t.s} ${t.c} ${t.a}`).includes(q)))
    .sort((a, b) => b.d.localeCompare(a.d) || a.v - b.v);
}

const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

/** Despesas do mês dia a dia, com acumulado corrido. */
function daily(d, month, uso, today) {
  const n = daysInMonth(month);
  const days = Array.from({ length: n }, (_, i) => {
    const dia = `${month}-${String(i + 1).padStart(2, '0')}`;
    return { dia, total: 0, itens: [] };
  });
  d.tx.filter((t) => t.t === 'Despesa' && t.d.startsWith(month)).filter(byUso(uso)).forEach((t) => {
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
  d.tx.filter((t) => t.t === 'Despesa').filter(inMonth(month)).forEach((t) => { out[t.u] = (out[t.u] || 0) - t.v; });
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
  return { categoria, trend, porConta, porUso, lancamentos: tx.map((t) => ({ data: t.d, descricao: t.s, valor: t.v, contaNome: t.a, uso: t.u })) };
}

// ---------- API pública do módulo ----------

export const api = {
  mode: CONFIG.MODE,

  isAuthenticated() { return DEMO ? demoLogged : Boolean(storageGet(SESSION_KEY)); },
  isLoaded() { return Boolean(dataset); },

  async loginDemo() { demoLogged = true; return { user: 'Demonstração' }; },

  async loginWithGoogle(idToken) {
    const result = await request('auth.login', { idToken });
    storageSet(SESSION_KEY, result.session);
    return result;
  },

  async logout() {
    dataset = null;
    if (DEMO) { demoLogged = false; return; }
    try { await request('auth.logout'); } catch { /* ignora */ }
    storageSet(SESSION_KEY, null);
  },

  async reload() { dataset = null; return load(); },

  async months() { const d = await load(); return { months: d.months, current: d.current }; },
  async summary(month, uso) { return summary(await load(), month, uso); },
  async categories(month, uso) { return categories(await load(), month, uso); },
  async usoSplit(month) { return usoSplit(await load(), month); },
  async categoryDetail(cat, month, uso) { return categoryDetail(await load(), cat, month, uso); },
  async accounts() { return rankAccounts(await load()); },
  async transactions(filters) { return transactions(await load(), filters); },
  async daily(month, uso, today) { return daily(await load(), month, uso, today); },
  async investments() { return (await load()).investments; },
  async forecast() { return (await load()).forecast; },
  async reimbursements() { return (await load()).reimbursements; },
  async insights() { return (await load()).insights; },
};
