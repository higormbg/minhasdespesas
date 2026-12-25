// "Por que esse número?": tocar num valor abre uma folha com o que ele é, como foi calculado e
// de onde vem. Tudo sai dos dados que o app já tem no aparelho: nenhuma chamada nova à API.
//
// Desempenho: cada número só guarda uma função (a explicação é calculada no toque, não ao
// desenhar a tela). Segurança: todo texto passa por esc(); o HTML da folha não usa estilo inline
// (a CSP só aceita o CSS do app) e os ids são números gerados aqui, nunca dados da planilha.

import { esc, fmtMoney, icon } from './ui.js?v=1.31.0';

const REG = new Map();
let seq = 0;

/**
 * Envolve o HTML de um número com o toque que explica. `fn` devolve (ou promete) a explicação:
 * { titulo, valor, oque, passos: [{ rot, sub, v, txt, total, cls }], passosTitulo,
 *   lista: { titulo, itens: [{ rot, sub, v, txt }] }, listas: [mais listas, mesmo formato], fonte, notas: [], link: { href, rotulo } }.
 * `rot` e `sub` são texto puro; `v` é número formatado em R$ (ou `txt`, já formatado).
 */
export function porque(html, fn) {
  if (!fn) return html;
  return `<span class="pq" ${pqAttrs(fn)}>${html}</span>`;
}

/** Os atributos do toque, para quem desenha o próprio elemento (ex.: uma coluna do gráfico). */
export function pqAttrs(fn) {
  seq += 1;
  REG.set(seq, fn);
  return `data-pq="${seq}" role="button" tabindex="0" aria-haspopup="dialog"`;
}

/**
 * Depois de redesenhar a tela: esquece as explicações de números que já saíram dela.
 * Só apaga ids menores que o menor da tela (um desenho mais novo pode estar a caminho).
 */
export function podarPorque() {
  const ids = [...document.querySelectorAll('[data-pq]')].map((e) => Number(e.dataset.pq));
  const min = ids.length ? Math.min(...ids) : seq + 1;
  for (const k of REG.keys()) if (k < min) REG.delete(k);
}

let dlg = null;
let origem = null;
let irPara = null;

function criar() {
  const d = document.createElement('dialog');
  d.className = 'pq-sheet';
  d.setAttribute('aria-labelledby', 'pq-titulo');
  d.innerHTML = '<div class="pq-corpo"></div>';
  // Toque fora do conteúdo (no fundo escuro) fecha.
  d.addEventListener('click', (ev) => {
    if (ev.target === d || ev.target.closest('[data-pq-fechar]')) { ev.preventDefault(); fecharPorque(); return; }
    const a = ev.target.closest('a[href^="#/"]');
    if (a) { ev.preventDefault(); irPara = a.getAttribute('href'); fecharPorque(); }
  });
  d.addEventListener('cancel', (ev) => { ev.preventDefault(); fecharPorque(); });
  document.body.appendChild(d);
  // Botão voltar do Android/navegador fecha a folha em vez de sair da tela.
  window.addEventListener('popstate', () => {
    if (dlg && dlg.open) fecharDialogo();
    if (irPara) { const h = irPara; irPara = null; location.hash = h; }
  });
  return d;
}

function fecharDialogo() {
  if (!dlg || !dlg.open) return;
  dlg.close();
  document.documentElement.classList.remove('pq-aberto');
  if (origem && origem.isConnected) origem.focus({ preventScroll: true });
  origem = null;
}

/** Fecha a folha (botão, fundo, Esc, link ou troca de tela). */
export function fecharPorque() {
  if (!dlg || !dlg.open) { if (irPara) { const h = irPara; irPara = null; location.hash = h; } return; }
  if (history.state && history.state.pq) history.back(); // o popstate fecha e segue o link
  else { fecharDialogo(); if (irPara) { const h = irPara; irPara = null; location.hash = h; } }
}

const valorHtml = (x) => (x.txt != null ? esc(x.txt) : x.v == null ? '—' : esc(fmtMoney(x.v)));

function linha(x) {
  const cls = x.cls || (x.v != null && x.v < -0.004 ? 'neg' : '');
  return `<li class="pq-l${x.total ? ' is-total' : ''}"><div><span>${esc(x.rot)}</span>${x.sub ? `<span class="sub">${esc(x.sub)}</span>` : ''}</div>
    <span class="pq-v ${esc(cls)}">${valorHtml(x)}</span></li>`;
}

function render(i) {
  const passos = (i.passos || []).filter(Boolean);
  const listas = [i.lista, ...(i.listas || [])].filter((l) => l && l.itens && l.itens.length);
  return `<header class="pq-head"><div><span class="pq-eyebrow">Por que esse número?</span><h2 id="pq-titulo">${esc(i.titulo)}</h2></div>
      <button type="button" class="icon-btn" data-pq-fechar aria-label="Fechar">${icon('close')}</button></header>
    ${i.valor != null ? `<p class="pq-valor">${esc(i.valor)}</p>` : ''}
    ${i.oque ? `<p class="pq-oque">${esc(i.oque)}</p>` : ''}
    ${passos.length ? `<section><h3>${esc(i.passosTitulo || 'Como chegou nesse valor')}</h3><ul class="pq-conta">${passos.map(linha).join('')}</ul></section>` : ''}
    ${listas.map((l) => `<section><h3>${esc(l.titulo)}</h3><ul class="pq-conta">${l.itens.map(linha).join('')}</ul></section>`).join('')}
    ${i.fonte ? `<section><h3>De onde vem</h3><p class="pq-txt">${esc(i.fonte)}</p></section>` : ''}
    ${(i.notas || []).filter(Boolean).map((n) => `<p class="fine">${esc(n)}</p>`).join('')}
    ${i.link && i.link.href !== location.hash ? `<a class="btn btn-primary pq-link" href="${esc(i.link.href)}">${esc(i.link.rotulo || 'Ver os lançamentos')}</a>` : ''}`;
}

async function abrir(el) {
  const fn = REG.get(Number(el.dataset.pq));
  if (!fn) return;
  let info;
  try { info = await fn(); } catch { info = { titulo: 'Não deu para explicar agora', oque: 'Os dados acabaram de mudar. Feche e toque de novo no número.' }; }
  if (!info) return;
  if (!dlg) dlg = criar();
  dlg.querySelector('.pq-corpo').innerHTML = render(info);
  origem = el;
  if (!dlg.open) {
    dlg.showModal();
    document.documentElement.classList.add('pq-aberto');
    history.pushState({ pq: true }, '');
  }
  dlg.querySelector('.pq-corpo').scrollTop = 0;
  dlg.querySelector('[data-pq-fechar]').focus({ preventScroll: true });
}

/** Liga o toque (e Enter/Espaço) em todo número marcado. Chame uma vez. */
export function ligarPorque() {
  // Captura: o toque no número não segue o link nem abre/fecha o <details> em volta.
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest && ev.target.closest('[data-pq]');
    if (!el) return;
    ev.preventDefault();
    ev.stopPropagation();
    abrir(el);
  }, true);
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const el = ev.target.closest && ev.target.closest('[data-pq]');
    if (!el || el !== ev.target) return;
    ev.preventDefault();
    ev.stopPropagation();
    abrir(el);
  }, true);
}
