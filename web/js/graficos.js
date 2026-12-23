// Gráficos das telas de detalhe (Relatórios, Investir, Previsto, Análise): colunas por mês e por
// dia, rosca, entradas x saídas e barra empilhada. Ficam fora do ui.js para não pesar na abertura.

import { esc, fmtMoney, fmtPct, fmtCompact } from './ui.js?v=1.30.0';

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
