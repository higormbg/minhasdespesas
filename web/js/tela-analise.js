// Tela Análise (saúde financeira). As simulações ficam em analise.js.

import { api } from './api.js?v=1.20.4';
import { analisar, analiseHtml } from './analise.js?v=1.20.4';
import { state, renderTopbar, mount } from './nucleo.js?v=1.20.4';

// A análise roda simulações; com os mesmos dados e o mesmo dia, reaproveita o resultado.
const analiseCache = new WeakMap();

export async function viewAnalise() {
  renderTopbar({ title: 'Saúde financeira', visao: true });
  const d = await api.dataset();
  let c = analiseCache.get(d);
  if (!c || c.today !== state.today) analiseCache.set(d, (c = { today: state.today, a: analisar(d, state.today) }));
  mount(analiseHtml(c.a));
}
