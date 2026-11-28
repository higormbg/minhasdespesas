// Camada de dados. As telas só falam com este módulo.
// - Modo 'demo': calcula tudo a partir de dados fictícios.
// - Modo 'live': chama a API do Apps Script, que valida a sessão antes de qualquer leitura.
// O front-end nunca decide acesso: no modo live, quem autoriza é a API.

import { CONFIG } from './config.js';
import * as mock from './mock-data.js';

const SESSION_KEY = 'md_session';
let demoLogged = false;

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* sem storage */ }
}

// ---------- Live ----------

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
    if (data.error === 'UNAUTHENTICATED') storageSet(SESSION_KEY, null);
    const err = new Error(data.message || data.error || 'Erro na API');
    err.code = data.error;
    throw err;
  }
  return data.result;
}

// ---------- Demo (cálculos locais sobre dados fictícios) ----------

const byUso = (uso) => (t) => !uso || uso === 'Todos' || t.uso === uso;

function demoSummary(month, uso) {
  const tx = mock.TRANSACTIONS.filter((t) => t.data.startsWith(month)).filter(byUso(uso));
  const receitas = tx.filter((t) => t.tipo === 'Receita').reduce((s, t) => s + t.valor, 0);
  const despesas = -tx.filter((t) => t.tipo === 'Despesa').reduce((s, t) => s + t.valor, 0);
  return { month, receitas, despesas, saldo: receitas - despesas, poupanca: receitas ? (receitas - despesas) / receitas : null };
}

function demoCategories(month, uso) {
  const idx = mock.MONTHS.indexOf(month);
  const prev = mock.MONTHS.slice(Math.max(0, idx - 3), idx);
  const sumCat = (m) => {
    const out = {};
    mock.TRANSACTIONS.filter((t) => t.tipo === 'Despesa' && t.data.startsWith(m)).filter(byUso(uso))
      .forEach((t) => { out[t.categoria] = (out[t.categoria] || 0) - t.valor; });
    return out;
  };
  const cur = sumCat(month);
  const prevSums = prev.map(sumCat);
  return Object.entries(cur)
    .map(([categoria, total]) => {
      const media = prevSums.length ? prevSums.reduce((s, p) => s + (p[categoria] || 0), 0) / prevSums.length : null;
      return { categoria, total, media, variacao: media ? (total - media) / media : null };
    })
    .sort((a, b) => b.total - a.total);
}

function demoUsoSplit(month) {
  const out = { Comum: 0, Higor: 0, 'Ângela': 0 };
  mock.TRANSACTIONS.filter((t) => t.tipo === 'Despesa' && t.data.startsWith(month))
    .forEach((t) => { out[t.uso] = (out[t.uso] || 0) - t.valor; });
  return out;
}

function demoCategoryDetail(categoria, month, uso) {
  const all = mock.TRANSACTIONS.filter((t) => t.tipo === 'Despesa' && t.categoria === categoria).filter(byUso(uso));
  const trend = mock.MONTHS.map((m) => ({ mes: m, total: -all.filter((t) => t.data.startsWith(m)).reduce((s, t) => s + t.valor, 0) }));
  const tx = all.filter((t) => t.data.startsWith(month));
  const porConta = {};
  const porUso = {};
  tx.forEach((t) => {
    const conta = mock.ACCOUNTS.find((a) => a.id === t.conta)?.nome || t.conta;
    porConta[conta] = (porConta[conta] || 0) - t.valor;
    porUso[t.uso] = (porUso[t.uso] || 0) - t.valor;
  });
  return {
    categoria, trend, porConta, porUso,
    lancamentos: tx.map((t) => ({ ...t, contaNome: mock.ACCOUNTS.find((a) => a.id === t.conta)?.nome || t.conta })),
  };
}

// ---------- API pública do módulo ----------

export const api = {
  mode: CONFIG.MODE,

  isAuthenticated() {
    return CONFIG.MODE === 'demo' ? demoLogged : Boolean(storageGet(SESSION_KEY));
  },

  async loginDemo() { demoLogged = true; return { user: 'Demonstração' }; },

  async loginWithGoogle(idToken) {
    const result = await request('auth.login', { idToken });
    storageSet(SESSION_KEY, result.session);
    return result;
  },

  async logout() {
    if (CONFIG.MODE === 'demo') { demoLogged = false; return; }
    try { await request('auth.logout'); } catch { /* ignora */ }
    storageSet(SESSION_KEY, null);
  },

  async months() {
    return CONFIG.MODE === 'demo' ? { months: mock.MONTHS, current: mock.CURRENT_MONTH } : request('meta.months');
  },
  async summary(month, uso) {
    return CONFIG.MODE === 'demo' ? demoSummary(month, uso) : request('dash.summary', { month, uso });
  },
  async categories(month, uso) {
    return CONFIG.MODE === 'demo' ? demoCategories(month, uso) : request('dash.categories', { month, uso });
  },
  async usoSplit(month) {
    return CONFIG.MODE === 'demo' ? demoUsoSplit(month) : request('dash.usoSplit', { month });
  },
  async categoryDetail(categoria, month, uso) {
    return CONFIG.MODE === 'demo' ? demoCategoryDetail(categoria, month, uso) : request('dash.category', { categoria, month, uso });
  },
  async accounts() {
    return CONFIG.MODE === 'demo' ? mock.ACCOUNTS : request('accounts.list');
  },
  async investments() {
    return CONFIG.MODE === 'demo' ? { itens: mock.INVESTMENTS, patrimonio: mock.PATRIMONIO } : request('investments.list');
  },
  async forecast() {
    return CONFIG.MODE === 'demo' ? mock.FORECAST : request('forecast.list');
  },
  async reimbursements() {
    return CONFIG.MODE === 'demo' ? mock.REIMBURSEMENTS : request('reimbursements.list');
  },
  async insights() {
    return CONFIG.MODE === 'demo' ? mock.INSIGHTS : request('insights.list');
  },
};
