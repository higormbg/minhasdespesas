// Tela Análise (saúde financeira). As simulações ficam em analise.js.

import { api } from './api.js?v=1.31.0';
import { analisar, analiseHtml, leiturasDe } from './analise.js?v=1.31.0';
import { lerLidos, gravarLido, situacaoLeitura } from './lidos.js?v=1.31.0';
import { toast } from './ui.js?v=1.31.0';
import { state, renderTopbar, mount, registrarAcoes, redesenhar } from './nucleo.js?v=1.31.0';

// A análise roda simulações; com os mesmos dados e o mesmo dia, reaproveita o resultado.
const analiseCache = new WeakMap();
let atual = null;

export async function viewAnalise() {
  renderTopbar({ title: 'Saúde financeira', visao: true });
  const d = await api.dataset();
  let c = analiseCache.get(d);
  if (!c || c.today !== state.today) analiseCache.set(d, (c = { today: state.today, a: analisar(d, state.today) }));
  atual = c.a;
  const lidos = lerLidos();
  mount(analiseHtml(c.a, (cartao) => situacaoLeitura(lidos[cartao.id], cartao)));
}

registrarAcoes('click', {
  'lido-marca': (el) => {
    const cartao = atual && leiturasDe(atual).find((c) => c.id === el.dataset.id);
    if (!cartao) return;
    gravarLido(cartao.id, cartao);
    toast('Lido. Volta se mudar.');
    redesenhar();
  },
  'lido-desfaz': (el) => { gravarLido(el.dataset.id, null); redesenhar(); },
});
