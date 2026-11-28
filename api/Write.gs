/**
 * Escrita pelo app: lançamento manual.
 * Só roda depois da sessão validada (Main.gs). Tudo é validado aqui no servidor;
 * o formulário do app é só conveniência. Cada gravação vai para a Auditoria.
 */

var USOS_VALIDOS = ['Comum', 'Higor', 'Ângela'];
var ORIGEM_MANUAL = 'App (manual)';

function handleCategoriesList_() {
  return rows_('Categorias').filter(function (r) { return r['Categoria']; }).map(function (r) {
    return { nome: str_(r['Categoria']), tipo: str_(r['Tipo']) || 'Despesa' };
  });
}

/** Texto livre: sem caracteres de controle, sem virar fórmula na planilha, tamanho limitado. */
function cleanText_(v, max) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function handleTxCreate_(p, email) {
  rateLimit_('write:' + email, 20);
  p = p || {};

  // Evita gravar duas vezes o mesmo envio (toque duplo, rede instável).
  var nonce = String(p.nonce || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce)) throw apiError_('INVALID', 'Envio inválido. Tente de novo.');
  var cache = CacheService.getScriptCache();
  if (cache.get('nonce:' + nonce)) return { ok: true, duplicado: true };

  // Data: AAAA-MM-DD, até 1 ano para trás e 60 dias para frente.
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(p.data || ''));
  if (!m) throw apiError_('INVALID', 'Data inválida.');
  var data = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  if (data.getMonth() !== Number(m[2]) - 1) throw apiError_('INVALID', 'Data inválida.');
  var hoje = new Date();
  if (data < new Date(hoje.getTime() - 366 * 864e5) || data > new Date(hoje.getTime() + 60 * 864e5)) {
    throw apiError_('INVALID', 'Data fora do intervalo permitido.');
  }

  var tipo = p.tipo === 'Receita' ? 'Receita' : p.tipo === 'Despesa' ? 'Despesa' : null;
  if (!tipo) throw apiError_('INVALID', 'Tipo inválido.');

  var valor = Math.round(Number(p.valor) * 100) / 100;
  if (!isFinite(valor) || valor <= 0 || valor > 1000000) throw apiError_('INVALID', 'Valor inválido.');
  if (tipo === 'Despesa') valor = -valor;

  var descricao = cleanText_(p.descricao, 120);
  if (!descricao) throw apiError_('INVALID', 'Informe a descrição.');
  var obs = cleanText_(p.observacao, 200);

  var categoria = String(p.categoria || '');
  var cats = handleCategoriesList_();
  if (!cats.some(function (c) { return c.nome === categoria; })) throw apiError_('INVALID', 'Categoria inválida.');

  var conta = String(p.conta || '');
  var contas = rows_('Contas').filter(function (r) { return r['Ativa'] !== 'Não' && r['Conta']; }).map(function (r) { return str_(r['Conta']); });
  if (contas.indexOf(conta) === -1) throw apiError_('INVALID', 'Conta inválida.');

  var uso = USOS_VALIDOS.indexOf(p.uso) !== -1 ? p.uso : 'Comum';

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var linha;
  try {
    var sh = sheet_('Lancamentos');
    var ultima = sh.getLastRow();
    linha = ultima + 1;
    var origem = ORIGEM_MANUAL + ' · ' + email + ' · ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm');
    // Colunas: Data, Descricao, Valor, Tipo, Categoria, Subcategoria, Conta, Uso, Mes, Parcela,
    // A receber, Ref reembolso, Valor liquido, Origem, Observacao, Ref recorrente
    sh.getRange(linha, 1, 1, 8).setValues([[data, descricao, valor, tipo, categoria, '', conta, uso]]);
    sh.getRange(linha, 14, 1, 2).setValues([[origem, obs]]);
    // Fórmulas (Mes e Valor liquido) copiadas da linha anterior, com referências relativas.
    sh.getRange(ultima, 9).copyTo(sh.getRange(linha, 9));
    sh.getRange(ultima, 13).copyTo(sh.getRange(linha, 13));
    sh.getRange(linha, 1).setNumberFormat(sh.getRange(ultima, 1).getNumberFormat());
    sh.getRange(linha, 3).setNumberFormat(sh.getRange(ultima, 3).getNumberFormat());

    // Versão dos dados: avisa os aparelhos que há novidade.
    var par = sheet_('Parametros').getRange('E10');
    par.setValue(Number(par.getValue() || 0) + 1);
    CacheService.getScriptCache().remove(VERSION_CACHE_KEY);
  } finally {
    lock.releaseLock();
  }

  cache.put('nonce:' + nonce, '1', 600);
  audit_(email, 'tx.create', 'Lancamentos', 'linha ' + linha, '',
    tipo + ' ' + valor.toFixed(2) + ' · ' + descricao + ' · ' + categoria + ' · ' + conta + ' · ' + uso);
  return { ok: true, linha: linha };
}
