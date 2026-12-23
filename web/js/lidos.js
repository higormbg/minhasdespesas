// "Lido" nos cartões de leitura da Análise: quem marca deixa de ver o cartão neste aparelho.
// Ele volta sozinho se a conclusão mudar ou se o número principal mudar mais de 10%.
// Cada um usa o próprio celular, então a marca de um não esconde o cartão do outro.

import { prefGet, prefSet } from './nucleo.js?v=1.30.0';

const CHAVE = 'md_lidos';
const VOLTA = 10; // passos de 10% até a posição repetir

/**
 * Posição do valor numa régua em que cada passo é 10%, dando a volta a cada 10 passos.
 * Serve para medir a variação sem guardar no aparelho quanto é o valor.
 */
const posicao = (v) => (v > 0 && Number.isFinite(v) ? ((Math.log(v) / Math.log(1.1)) % VOLTA + VOLTA) % VOLTA : null);

/** O que fica guardado de um cartão lido: a conclusão e a posição na régua. */
export const marca = ({ conclusao = '', valor = null }) => ({ c: String(conclusao), p: posicao(valor) });

/** 'novo' (nunca lido), 'lido' (igual ao que foi lido) ou 'mudou' (leu, mas já não é a mesma coisa). */
export function situacaoLeitura(guardada, cartao) {
  if (!guardada) return 'novo';
  const m = marca(cartao);
  if (guardada.c !== m.c || (guardada.p == null) !== (m.p == null)) return 'mudou';
  if (m.p == null) return 'lido';
  const d = Math.abs(m.p - guardada.p);
  return Math.min(d, VOLTA - d) > 1 ? 'mudou' : 'lido';
}

export function lerLidos() {
  try {
    const x = JSON.parse(prefGet(CHAVE) || '{}');
    return x && typeof x === 'object' ? x : {};
  } catch { return {}; }
}

/** Marca (ou desmarca, sem cartão) um cartão como lido neste aparelho. */
export function gravarLido(id, cartao) {
  const x = lerLidos();
  if (cartao) x[id] = marca(cartao); else delete x[id];
  prefSet(CHAVE, JSON.stringify(x));
}
