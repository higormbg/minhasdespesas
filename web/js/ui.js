// Componentes de interface e gráficos leves (CSS/SVG), sem bibliotecas externas.
// Todo texto vindo de dados passa por esc() antes de ir para o HTML.

import { CONFIG } from './config.js?v=1.29.0';

const money = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'currency', currency: CONFIG.CURRENCY });
const moneyShort = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'currency', currency: CONFIG.CURRENCY, maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'percent', maximumFractionDigits: 0 });
const pct2 = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(CONFIG.LOCALE, { notation: 'compact', maximumFractionDigits: 1 });
const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_FULL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

// Datas no formato AAAA-MM (compartilhadas por todas as telas).
export const pad2 = (n) => String(n).padStart(2, '0');
/** Dias do mês AAAA-MM. */
export const diasNoMes = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
/** Mês AAAA-MM deslocado k meses (k pode ser negativo). */
export function shiftMonth(ym, k) {
  let [y, m] = ym.split('-').map(Number);
  m += k;
  y += Math.floor((m - 1) / 12);
  m = (((m - 1) % 12) + 12) % 12 + 1;
  return `${y}-${pad2(m)}`;
}

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Modo privacidade (olho fechado): valores em dinheiro viram máscara, já na geração do HTML,
// então os números nem chegam à tela. Percentuais, datas e quantidades continuam visíveis.
let hidden = false;
export const setHidden = (v) => { hidden = Boolean(v); };
const MASK = 'R$ •••••';
// Menos de meio centavo vira zero (evita "-R$ 0,00" em mês ainda sem lançamentos).
const semZeroNegativo = (v) => (Math.abs(v) < 0.005 ? 0 : v);
// Sinal de menos tipográfico (−), colado ao valor; "-0%" vira "0%".
const menos = (s) => s.replace(/^-(?=0(?:,0+)?\s?%$)/, '').replace(/^-/, '−');
export const fmtMoney = (v) => (v == null ? '—' : hidden ? MASK : menos(money.format(semZeroNegativo(v))));
const plain = new Intl.NumberFormat(CONFIG.LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Número sem "R$" (tabelas estreitas, com a moeda no cabeçalho). */
export const fmtNum = (v) => (v == null ? '—' : hidden ? '•••' : menos(plain.format(semZeroNegativo(v))));
const inteiro = new Intl.NumberFormat(CONFIG.LOCALE, { maximumFractionDigits: 0 });
/** Número inteiro sem "R$" (tabelas com várias colunas). */
export const fmtInt = (v) => (v == null ? '—' : hidden ? '•••' : menos(inteiro.format(v)));
export const fmtMoneyShort = (v) => (v == null ? '—' : hidden ? MASK : menos(moneyShort.format(v)));
// Texto livre com valores (insights, observações): no modo privacidade, troca cada quantia pela máscara.
const QUANTIA = /(?:R\$|US\$|U\$|€|\$)\s?-?\d+(?:[.,]\d+)*(?:\s?(?:mil|mi|milhão|milhões|bi)\b)?/gi;
export const maskText = (s) => (hidden ? String(s ?? '').replace(QUANTIA, MASK) : String(s ?? ''));
export const fmtCompact = (v) => (v == null ? '—' : hidden ? '•••' : menos(compact.format(v)));
/** Percentual dos números de vocês (poupança, % da meta, participação): some no modo privado. */
export const fmtPct = (v) => (v == null ? '—' : hidden ? '••%' : menos(pct.format(v)));
/** Percentual de referência (CDI, meta de 20%, IBGE, retorno esperado): sempre visível. */
export const fmtPctRef = (v) => (v == null ? '—' : menos(pct.format(v)));
/** Percentual com 2 casas (rendimento do mês, CDI do mês). */
export const fmtPct2 = (v) => (v == null ? '—' : hidden ? '••%' : menos(pct2.format(v)));
export const isHidden = () => hidden;
/**
 * Descrição (lançamento, conta prevista, reembolso): no modo privado vira um rótulo genérico,
 * para não mostrar nomes de pessoas, lojas nem o motivo do gasto.
 */
export const maskDesc = (texto, generico = 'Lançamento') => (hidden ? generico : String(texto ?? ''));
export const fmtMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS_FULL[m - 1]} ${y}`; };
export const fmtMonthShort = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS_PT[m - 1]}/${String(y).slice(2)}`; };
export const fmtDate = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export function freshness(saldoEm, today) {
  if (!saldoEm) return { label: 'Sem extrato conferido', cls: 'bad', dias: null };
  const d = daysBetween(saldoEm, today);
  if (d <= 7) return { label: 'Em dia', cls: 'ok', dias: d };
  if (d <= 30) return { label: 'Atenção', cls: 'warn', dias: d };
  return { label: 'Desatualizado', cls: 'bad', dias: d };
}

export const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/>',
  chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
  invest: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  pulse: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V7z"/><path d="M4 7l11-3v3"/><path d="M16 13.5h1"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17.8 17.8 0 0 1-3.2 4.1"/><path d="M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
};
/** "1.234,56" / "1234.56" / "35" → número (NaN se não for valor). */
export function parseValor(txt) {
  const t = String(txt || '').replace(/−/g, '-').replace(/[^\d,.-]/g, '');
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

export const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/** Toque numa fatia da rosca: 1º toque destaca e mostra no centro; 2º abre os lançamentos. */
export function donutSel(seg) {
  const wrap = seg.closest('.donut-wrap');
  if (!wrap) return;
  const atual = wrap.querySelector('.donut-seg.is-sel');
  if (atual === seg) {
    if (seg.dataset.href) location.hash = seg.dataset.href.replace(/^#/, '');
    return;
  }
  if (atual) atual.classList.remove('is-sel');
  seg.classList.add('is-sel');
  wrap.classList.add('has-sel');
  wrap.querySelector('.dc-l').textContent = seg.dataset.nome;
  wrap.querySelector('.dc-v').textContent = seg.dataset.valor;
  const p = wrap.querySelector('.dc-p');
  p.textContent = seg.dataset.pct;
  p.hidden = false;
  const a = wrap.querySelector('.dc-a');
  if (seg.dataset.href) a.setAttribute('href', seg.dataset.href); else a.removeAttribute('href');
  a.hidden = !seg.dataset.href;
}

/** Toque fora das fatias (no miolo da rosca): volta ao total. */
export function donutLimpa(wrap) {
  const atual = wrap.querySelector('.donut-seg.is-sel');
  if (!atual) return;
  atual.classList.remove('is-sel');
  wrap.classList.remove('has-sel');
  wrap.querySelector('.dc-l').textContent = wrap.dataset.l;
  wrap.querySelector('.dc-v').textContent = wrap.dataset.v;
  wrap.querySelector('.dc-p').hidden = true;
  wrap.querySelector('.dc-a').hidden = true;
}


// Aplica larguras/alturas via CSSOM (permitido pela CSP sem 'unsafe-inline').
export function applyDims(root) {
  root.querySelectorAll('[data-w]').forEach((el) => { el.style.width = `${el.dataset.w}%`; });
  root.querySelectorAll('[data-h]').forEach((el) => { el.style.height = `${el.dataset.h}%`; });
  root.querySelectorAll('[data-l]').forEach((el) => { el.style.left = `${el.dataset.l}%`; });
}

// Ícone do site de cada banco, buscado na hora (o repositório não guarda logotipos), sobre o
// monograma do app, que fica se o ícone não carregar.
const BANKS = [
  [/^ita[uú]/i, 'IT', 0, 'itau.com.br'], [/^nubank/i, 'NU', 1, 'nubank.com.br'],
  [/^(mercado ?pago|mp\b)/i, 'MP', 3, 'mercadopago.com.br'], [/^xp\b/i, 'XP', 5, 'xpi.com.br'], [/^tesouro/i, 'TD', 4, 'tesourodireto.com.br'],
  [/^c6/i, 'C6', 8, 'c6bank.com.br'], [/^caixa/i, 'CX', 4, 'caixa.gov.br'], [/^sicredi/i, 'SI', 2, 'www.sicredi.com.br sicredi.com.br'],
  [/^wise/i, 'WS', 7, 'wise.com'], [/^avenue/i, 'AV', 6, 'avenue.us'], [/^amazon/i, 'AZ', 9, 'amazon.com.br'],
  [/^rai[oô]/i, 'RA', 7, 'raiobeneficios.com www.raiobeneficios.com'], [/^wiipo/i, 'WP', 2, 'wiipo.com.br'],
  [/^ticket/i, 'TK', 6, 'ticket.com.br'], [/^fgts/i, 'FG', 9, 'caixa.gov.br'],
  [/^(bourbon|zaffari)/i, 'BO', 2, 'zaffaricard.com.br grupozaffaricard.com.br zaffari.com.br'],
];
const iconeDe = (site) => `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=64&url=https://${site}`;
// Segunda fonte, quando o Google não acha: o .ico do próprio site, pelo serviço do DuckDuckGo.
const icoDe = (site) => `https://icons.duckduckgo.com/ip3/${site.split('/')[0]}.ico`;
// Carteira: desenho próprio do app (carteira com um cartão aparecendo).
const CARTEIRA = '<svg class="av-art" viewBox="0 0 32 32" aria-hidden="true"><rect x="7" y="5" width="17" height="11" rx="2" transform="rotate(-10 15 10)" fill="#4f9dde"/>'
  + '<rect x="9" y="7.5" width="9" height="1.6" rx=".8" transform="rotate(-10 15 10)" fill="#d6e9fb"/><rect x="4" y="11" width="24" height="16" rx="3.5" fill="#0f6e56"/>'
  + '<path d="M4 14.5a3.5 3.5 0 0 1 3.5-3.5h17A3.5 3.5 0 0 1 28 14.5" fill="#14876a"/><rect x="18" y="16.5" width="10" height="6" rx="3" fill="#1aa37f"/><circle cx="22" cy="19.5" r="1.5" fill="#f5c542"/></svg>';

export function bankAvatar(banco, nome) {
  const alvo = [banco, nome].filter((x) => x && x !== '—');
  if (/^carteira/i.test(nome || '')) return `<span class="av av0" aria-hidden="true">${CARTEIRA}</span>`;
  for (const txt of alvo) {
    const hit = BANKS.find(([re]) => re.test(txt));
    if (hit) {
      // Sem endereço, fica o monograma. Com vários, se um não tiver ícone, tenta o próximo.
      if (!hit[3]) return `<span class="av av${hit[2]}" aria-hidden="true">${hit[1]}</span>`;
      const [site, ...outros] = hit[3].split(' ');
      const logo = `<img class="av-logo" src="${iconeDe(site)}" data-alt="${outros.join(' ')}" data-d="${site}" alt="" loading="lazy" referrerpolicy="no-referrer" width="32" height="32">`;
      return `<span class="av av${hit[2]} has-logo" aria-hidden="true">${hit[1]}${logo}</span>`;
    }
  }
  const base = alvo[alvo.length - 1] || '?';
  const sigla = base.split(/\s+/).filter((w) => /^[\p{L}\d]/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const cor = [...base].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 10;
  return `<span class="av av${cor}" aria-hidden="true">${esc(sigla)}</span>`;
}

// Ícone que falhou, ou o globo genérico (16 px) de quando o site não tem ícone: tenta o próximo
// endereço do banco, depois o .ico do site; sem mais nenhum, sai e fica o monograma.
if (typeof document !== 'undefined') {
  const tira = (e) => {
    const img = e.target;
    if (!img?.classList?.contains('av-logo') || (e.type === 'load' && (img.naturalWidth > 16 || img.dataset.ico))) return;
    const [prox, ...resto] = (img.dataset.alt || '').split(' ').filter(Boolean);
    if (prox) { img.dataset.alt = resto.join(' '); img.src = iconeDe(prox); return; }
    if (!img.dataset.ico) { img.dataset.ico = '1'; img.src = icoDe(img.dataset.d); return; }
    img.parentElement?.classList.remove('has-logo');
    img.remove();
  };
  document.addEventListener('error', tira, true);
  document.addEventListener('load', tira, true);
}

/** Centavos menores nos valores de destaque: "R$ 12.871,91" → "R$ 12.871<span class=cents>,91</span>". */
export const centavos = (txt) => String(txt).replace(/(,\d{2})(?=[^\d]*$)/, '<span class="cents">$1</span>');

/** Linha dos últimos meses (mini gráfico). A cor vem do CSS (currentColor). */
export function spark(vals) {
  const xs = vals.filter((v) => Number.isFinite(v));
  if (xs.length < 2) return '';
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  const pts = xs.map((v, i) => `${((i / (xs.length - 1)) * 60 + 2).toFixed(1)},${(18 - (max > min ? (v - min) / (max - min) : 0.5) * 16).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 64 20" aria-hidden="true"><polyline points="${pts}"/></svg>`;
}

export const badge = (text, cls = '') => `<span class="badge ${cls}">${esc(text)}</span>`;

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
