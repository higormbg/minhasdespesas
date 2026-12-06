// Troca, só nos testes, MODE: 'live' por 'demo' no config.js do app.
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  if (/\/web\/js\/config\.js(\?|$)/.test(url)) {
    const src = String(r.source).replace(/MODE:\s*'live'/, "MODE: 'demo'");
    return { ...r, format: 'module', source: src };
  }
  return r;
}
