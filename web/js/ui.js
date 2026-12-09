// Componentes de interface e gráficos leves (CSS/SVG), sem bibliotecas externas.
// Todo texto vindo de dados passa por esc() antes de ir para o HTML.

import { CONFIG } from './config.js?v=1.21.0';

const money = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'currency', currency: CONFIG.CURRENCY });
const moneyShort = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'currency', currency: CONFIG.CURRENCY, maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'percent', maximumFractionDigits: 0 });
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
export const fmtMoney = (v) => (v == null ? '—' : hidden ? MASK : money.format(semZeroNegativo(v)));
const plain = new Intl.NumberFormat(CONFIG.LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Número sem "R$" (tabelas estreitas, com a moeda no cabeçalho). */
export const fmtNum = (v) => (v == null ? '—' : hidden ? '•••' : plain.format(semZeroNegativo(v)));
const inteiro = new Intl.NumberFormat(CONFIG.LOCALE, { maximumFractionDigits: 0 });
/** Número inteiro sem "R$" (tabelas com várias colunas). */
export const fmtInt = (v) => (v == null ? '—' : hidden ? '•••' : inteiro.format(v));
export const fmtMoneyShort = (v) => (v == null ? '—' : hidden ? MASK : moneyShort.format(v));
// Texto livre com valores (insights, observações): no modo privacidade, troca cada quantia pela máscara.
const QUANTIA = /(?:R\$|US\$|U\$|€|\$)\s?-?\d+(?:[.,]\d+)*(?:\s?(?:mil|mi|milhão|milhões|bi)\b)?/gi;
export const maskText = (s) => (hidden ? String(s ?? '').replace(QUANTIA, MASK) : String(s ?? ''));
export const fmtCompact = (v) => (v == null ? '—' : hidden ? '•••' : compact.format(v));
/** Percentual dos números de vocês (poupança, % da meta, participação): some no modo privado. */
export const fmtPct = (v) => (v == null ? '—' : hidden ? '••%' : pct.format(v));
/** Percentual de referência (CDI, meta de 20%, IBGE, retorno esperado): sempre visível. */
export const fmtPctRef = (v) => (v == null ? '—' : pct.format(v));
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
  const t = String(txt || '').replace(/[^\d,.-]/g, '');
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

export const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

// Colunas verticais (tendência mensal). Com href, cada coluna vira link.
/**
 * Colunas por mês. `href(p)` vira link; `attrs(p)` acrescenta atributos à coluna (ex.: o toque do
 * "Por que esse número?", que a tela registra e passa pronto).
 */
export function vBars(points, { highlight, href, attrs } = {}) {
  const max = Math.max(...points.map((p) => p.valor), 1);
  const dense = points.length > 8;
  return `<div class="vbars ${dense ? 'is-dense' : ''}" role="img" aria-label="Evolução mensal">${points.map((p) => {
    const h = Math.max(3, (p.valor / max) * 100);
    const inner = `<span class="vbar-value">${fmtCompact(p.valor)}</span>
      <div class="vbar-track"><div class="vbar-fill" data-h="${h.toFixed(1)}"></div></div>
      <span class="vbar-label">${esc(p.label)}</span>`;
    const cls = `vbar ${p.key === highlight ? 'is-current' : ''} ${p.partial ? 'is-partial' : ''}`;
    if (href) return `<a class="${cls}" href="${href(p)}" aria-label="${esc(p.label)}: ${fmtMoney(p.valor)}">${inner}</a>`;
    return attrs ? `<div class="${cls} vbar-toque" ${attrs(p)} aria-label="${esc(p.label)}: ${fmtMoney(p.valor)}">${inner}</div>` : `<div class="${cls}">${inner}</div>`;
  }).join('')}</div>`;
}

// Colunas finas por dia do mês. Rótulos só em alguns dias para não embolar.
export function dayBars(days, { highlight } = {}) {
  const max = Math.max(...days.map((d) => d.total), 1);
  const n = days.length;
  const showLabel = (i) => i === 0 || i === n - 1 || (i + 1) % 5 === 0;
  return `<div class="daybars" role="img" aria-label="Despesas por dia">${days.map((d, i) => {
    const h = d.total > 0 ? Math.max(2, (d.total / max) * 100) : 0;
    return `<div class="daybar ${d.dia === highlight ? 'is-current' : ''}" title="${esc(d.dia.slice(8))}: ${fmtMoney(d.total)}">
      <div class="daybar-track">${h ? `<div class="daybar-fill" data-h="${h.toFixed(1)}"></div>` : ''}</div>
      <span class="daybar-label">${showLabel(i) ? Number(d.dia.slice(8)) : ''}</span></div>`;
  }).join('')}</div>`;
}

// Rosca (participação de cada categoria). Segmentos via stroke-dasharray; cores por classe (CSP sem inline).
// Com `nome` nas partes, cada fatia fica tocável (o centro mostra nome, valor e % e o segundo toque
// abre os lançamentos) e as fatias de 7% ou mais mostram o percentual em cima delas.
export function donut(parts, { total, label = 'Total' } = {}) {
  const sum = total ?? parts.reduce((s, p) => s + p.valor, 0);
  const r = 80;
  const C = 2 * Math.PI * r;
  const toque = parts.some((p) => p.nome);
  let off = 0;
  let textos = '';
  const segs = parts.map((p, i) => {
    const frac = sum ? p.valor / sum : 0;
    const len = frac * C;
    const gap = parts.length > 1 ? Math.min(2, len / 3) : 0;
    const dados = toque ? ` data-action="donut-sel" data-i="${i}" data-nome="${esc(p.nome || '')}" data-valor="${esc(fmtMoney(p.valor))}" data-pct="${esc(fmtPct(frac))}"${p.href ? ` data-href="${esc(p.href)}"` : ''}` : '';
    const el = `<circle class="c${p.cor ?? i % 10}${toque ? ' donut-seg' : ''}" r="${r}" cx="100" cy="100" stroke-dasharray="${Math.max(len - gap, 0).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"${dados}/>`;
    if (toque && frac >= 0.07) {
      // Meio da fatia, começando no topo e girando no sentido horário.
      const ang = ((off + len / 2) / C) * 2 * Math.PI - Math.PI / 2;
      textos += `<text class="donut-pct" x="${(100 + r * Math.cos(ang)).toFixed(1)}" y="${(100 + r * Math.sin(ang)).toFixed(1)}">${esc(fmtPct(frac))}</text>`;
    }
    off += len;
    return el;
  }).join('');
  const resumo = toque ? parts.filter((p) => p.nome).map((p) => `${p.nome} ${fmtPct(sum ? p.valor / sum : 0)}`).join(', ') : '';
  return `<div class="donut-wrap${toque ? ' is-toque' : ''}" data-l="${esc(label)}" data-v="${esc(fmtMoney(sum))}">
    <svg class="donut" viewBox="0 0 200 200"${toque ? ' data-action="donut-limpa"' : ''} role="img" aria-label="Participação por categoria${resumo ? `: ${esc(resumo)}` : ''}">
    <g transform="rotate(-90 100 100)"><circle class="track" r="${r}" cx="100" cy="100"/>${segs}</g>${textos}</svg>
    <div class="donut-center"><span class="dc-l">${esc(label)}</span><strong class="dc-v">${fmtMoney(sum)}</strong>${toque ? '<em class="dc-p" hidden></em><a class="dc-a" hidden>ver lançamentos ›</a><em class="dc-dica">Toque numa cor</em>' : ''}</div></div>`;
}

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

// Entradas x Saídas: duas colunas por mês. Com href, cada mês vira link.
export function gBars(points, { highlight, href } = {}) {
  // prevEntradas/prevSaidas (opcionais): o mês com o que ainda está previsto. A parte já realizada
  // fica cheia e o previsto aparece mais claro em cima.
  const max = Math.max(...points.flatMap((p) => [p.entradas, p.saidas, p.prevEntradas || 0, p.prevSaidas || 0]), 1);
  const h = (v) => (v > 0 ? Math.max(2, (v / max) * 100).toFixed(1) : '0');
  const col = (cls, real, prev) => (prev > real + 0.004
    ? `<div class="${cls} has-prev" data-h="${h(prev)}"><div class="gbar-real" data-h="${((real / prev) * 100).toFixed(1)}"></div></div>`
    : `<div class="${cls}" data-h="${h(real)}"></div>`);
  return `<div class="gbars" role="img" aria-label="Entradas e saídas por mês">${points.map((p) => {
    const inner = `<div class="gbar-cols">${col('gbar-in', p.entradas, p.prevEntradas || 0)}${col('gbar-out', p.saidas, p.prevSaidas || 0)}</div>
      <span class="gbar-label">${esc(p.label)}</span>`;
    const cls = `gbar ${p.key === highlight ? 'is-current' : ''}`;
    return href ? `<a class="${cls}" href="${href(p)}" aria-label="${esc(p.label)}: entradas ${fmtMoney(p.entradas)}, saídas ${fmtMoney(p.saidas)}">${inner}</a>` : `<div class="${cls}">${inner}</div>`;
  }).join('')}</div>`;
}

// Barra empilhada (divisão por uso)
const SEG = { Comum: 's0', Higor: 's1', 'Ângela': 's2' };
const ORDER = ['Comum', 'Higor', 'Ângela'];
export function stacked(input, { href } = {}) {
  const parts = [...input].sort((a, b) => (ORDER.indexOf(a.label) + 99 * (ORDER.indexOf(a.label) < 0)) - (ORDER.indexOf(b.label) + 99 * (ORDER.indexOf(b.label) < 0)));
  const total = parts.reduce((s, p) => s + p.valor, 0) || 1;
  return `<div class="stacked" role="img" aria-label="Divisão por uso">${parts.map((p, i) =>
    `<div class="stacked-seg ${SEG[p.label] || `s${i}`}" data-w="${((p.valor / total) * 100).toFixed(1)}"></div>`).join('')}</div>
    <ul class="legend">${parts.map((p, i) => {
      const inner = `<span class="dot ${SEG[p.label] || `s${i}`}"></span>${esc(p.label)}<strong>${fmtMoney(p.valor)}</strong><em>${fmtPct(p.valor / total)}</em>`;
      return `<li>${href ? `<a class="legend-link" href="${href(p)}">${inner}</a>` : inner}</li>`;
    }).join('')}</ul>`;
}

// Aplica larguras/alturas via CSSOM (permitido pela CSP sem 'unsafe-inline').
export function applyDims(root) {
  root.querySelectorAll('[data-w]').forEach((el) => { el.style.width = `${el.dataset.w}%`; });
  root.querySelectorAll('[data-h]').forEach((el) => { el.style.height = `${el.dataset.h}%`; });
  root.querySelectorAll('[data-l]').forEach((el) => { el.style.left = `${el.dataset.l}%`; });
}

// Monograma de cada banco: sigla + cor própria do app (não reproduz logotipos das marcas).
const BANKS = [
  [/^ita[uú]/i, 'IT', 0], [/^nubank/i, 'NU', 1], [/^(mercado ?pago|mp\b)/i, 'MP', 3], [/^xp\b/i, 'XP', 5], [/^tesouro/i, 'TD', 4],
  [/^c6/i, 'C6', 8], [/^caixa/i, 'CX', 4], [/^sicredi/i, 'SI', 2], [/^wise/i, 'WS', 7], [/^avenue/i, 'AV', 6],
  [/^amazon/i, 'AZ', 9], [/^rai[oô]/i, 'RA', 7], [/^wiipo/i, 'WP', 2], [/^ticket/i, 'TK', 6], [/^fgts/i, 'FG', 9],
];
export function bankAvatar(banco, nome) {
  const alvo = [banco, nome].filter((x) => x && x !== '—');
  if (/^carteira/i.test(nome || '')) return `<span class="av av0" aria-hidden="true">${icon('wallet', 'ico ico-sm')}</span>`;
  for (const txt of alvo) {
    const hit = BANKS.find(([re]) => re.test(txt));
    if (hit) return `<span class="av av${hit[2]}" aria-hidden="true">${hit[1]}</span>`;
  }
  const base = alvo[alvo.length - 1] || '?';
  const sigla = base.split(/\s+/).filter((w) => /^[\p{L}\d]/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const cor = [...base].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 10;
  return `<span class="av av${cor}" aria-hidden="true">${esc(sigla)}</span>`;
}

export const badge = (text, cls = '') => `<span class="badge ${cls}">${esc(text)}</span>`;

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
