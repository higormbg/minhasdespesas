// Ambiente mínimo de navegador para importar os módulos do app no Node, sem dependências.
// Qualquer coisa que o app tocar no DOM vira um objeto "faz nada"; os cálculos rodam de verdade.
const nada = () => new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === 'length' ? 0 : nada()),
  apply: () => nada(),
  construct: () => nada(),
  set: () => true,
});
const armazenamento = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
};
for (const [k, v] of Object.entries({
  document: nada(), localStorage: armazenamento(), sessionStorage: armazenamento(), indexedDB: nada(),
  matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, removeEventListener() {},
  location: { hash: '', search: '', href: 'http://localhost/', origin: 'http://localhost' }, history: nada(),
  requestAnimationFrame: (f) => setTimeout(f, 0), getComputedStyle: () => nada(), HTMLElement: class {}, CSS: { escape: (s) => s },
})) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
if (!('window' in globalThis)) globalThis.window = globalThis;
if (!globalThis.navigator || !globalThis.navigator.serviceWorker) {
  try { Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: 'node', serviceWorker: nada() }, configurable: true }); } catch { /* Node antigo */ }
}
