/**
 * Escrita pelo app: lançamento manual.
 * Só roda depois da sessão validada (Main.gs). Tudo é validado aqui no servidor;
 * o formulário do app é só conveniência. Cada gravação vai para a Auditoria.
 */

var USOS_VALIDOS = ['Comum', 'Higor', 'Ângela'];
var ORIGEM_MANUAL = 'App (manual)';

function handleCategoriesList_() {
  return rows_('Categorias').filter(function (r) { return r['Categoria']; }).map(function (r) {
    return { nome: str_(r['Categoria']), tipo: str_(r['Tipo']) || 'Despesa', natureza: str_(r['Natureza']) };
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

// ---------- Editar lançamento: categoria, descrição e uso ----------

/**
 * Corrige categoria, descrição ou uso de um lançamento que já está na planilha (os dados do banco,
 * como data, valor e conta, não mudam pelo app). O app manda a linha e como o lançamento estava
 * (data, valor, descrição); se a linha não bater mais (planilha mudou), nada é gravado.
 */
function handleTxEdit_(p, email) {
  rateLimit_('write:' + email, 30);
  p = p || {};
  var linha = Number(p.linha);
  if (!isFinite(linha) || linha < 2 || linha !== Math.floor(linha)) throw apiError_('INVALID', 'Lançamento inválido.');
  var antes = p.antes || {};

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var mudou = [];
  var de = [], para = [];
  try {
    var sh = sheet_('Lancamentos');
    if (linha > sh.getLastRow()) throw apiError_('CONFLICT', 'Esse lançamento mudou na planilha. Atualize e tente de novo.');
    // Colunas A..O: Data, Descricao, Valor, Tipo, Categoria, Subcategoria, Conta, Uso, Mes, Parcela,
    // A receber, Ref reembolso, Valor liquido, Origem, Observacao
    var r = sh.getRange(linha, 1, 1, 15).getValues()[0];
    var liquido = Math.round((r[12] === '' || r[12] === null ? Number(r[2]) : Number(r[12])) * 100) / 100;
    var confere = r[0] instanceof Date && Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd') === String(antes.data || '')
      && Math.abs(liquido - Number(antes.valor)) < 0.005 && String(r[1]) === String(antes.descricao || '');
    if (!confere) throw apiError_('CONFLICT', 'Esse lançamento mudou na planilha. Atualize e tente de novo.');
    var tipo = String(r[3]);
    if (tipo !== 'Receita' && tipo !== 'Despesa') throw apiError_('INVALID', 'Só dá para editar receitas e despesas.');

    if (p.categoria != null && String(p.categoria) !== String(r[4])) {
      var categoria = String(p.categoria);
      var ok = handleCategoriesList_().some(function (c) { return c.nome === categoria && (c.tipo || 'Despesa') === tipo; });
      if (!ok) throw apiError_('INVALID', 'Categoria inválida.');
      sh.getRange(linha, 5).setValue(categoria);
      mudou.push('Categoria'); de.push(String(r[4])); para.push(categoria);
    }
    if (p.descricao != null) {
      var descricao = cleanText_(p.descricao, 120);
      if (!descricao) throw apiError_('INVALID', 'Informe a descrição.');
      if (descricao !== String(r[1])) {
        sh.getRange(linha, 2).setValue(descricao);
        mudou.push('Descricao'); de.push(String(r[1])); para.push(descricao);
      }
    }
    if (p.uso != null && String(p.uso) !== String(r[7] || 'Comum')) {
      if (USOS_VALIDOS.indexOf(p.uso) === -1) throw apiError_('INVALID', 'Uso inválido.');
      sh.getRange(linha, 8).setValue(p.uso);
      mudou.push('Uso'); de.push(String(r[7])); para.push(p.uso);
    }
    if (!mudou.length) return { ok: true, semMudanca: true };
    var quem = email.split('@')[0];
    var nota = 'Editado no app por ' + quem + ' em ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy') + ' (' + mudou.join(', ').toLowerCase() + ')';
    var obs = String(r[14] || '').replace(/ · Editado no app por [^·]*$/, '');
    sh.getRange(linha, 15).setValue(cleanText_(obs ? obs + ' · ' + nota : nota, 1000));

    var par = sheet_('Parametros').getRange('E10');
    par.setValue(Number(par.getValue() || 0) + 1);
    CacheService.getScriptCache().remove(VERSION_CACHE_KEY);
  } finally {
    lock.releaseLock();
  }
  audit_(email, 'tx.edit', 'Lancamentos', 'linha ' + linha, mudou.join(', '), de.join(' | ') + ' → ' + para.join(' | '));
  return { ok: true };
}

// ---------- Contas a pagar: "Já paguei" ----------

function handlePaymentsList_() {
  return rows_('Pagamentos').filter(function (r) { return r['Chave']; }).map(function (r) {
    return { chave: str_(r['Chave']), pagoEm: r['Pago em'] instanceof Date ? Utilities.formatDate(r['Pago em'], TZ, "yyyy-MM-dd'T'HH:mm") : str_(r['Pago em']), por: str_(r['Por']) };
  });
}

/**
 * Marca (ou desmarca) uma conta como paga. Chave: "AAAA-MM|ID" (item do Previsto)
 * ou "AAAA-MM|FAT|<conta>" (fatura de cartão). Só grava na aba Pagamentos.
 */
function handlePayMark_(p, email) {
  rateLimit_('write:' + email, 30);
  p = p || {};
  var chave = String(p.chave || '');
  if (!/^\d{4}-\d{2}\|[^\u0000-\u001f=+@]{1,100}$/.test(chave)) throw apiError_('INVALID', 'Pagamento inválido.');
  var pagar = p.pago !== false;

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var sh;
  try {
    sh = sheet_('Pagamentos');
    var last = sh.getLastRow();
    var chaves = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var idx = chaves.indexOf(chave);
    if (pagar && idx === -1) {
      var venc = /^\d{4}-\d{2}-\d{2}$/.test(String(p.vencimento || '')) ? String(p.vencimento) : '';
      var valor = Math.round(Number(p.valor) * 100) / 100;
      sh.appendRow([chave, cleanText_(p.descricao, 120), isFinite(valor) ? valor : '', venc, new Date(), email]);
    } else if (!pagar && idx !== -1) {
      sh.deleteRow(idx + 2);
    } else {
      return { ok: true, semMudanca: true };
    }
    var par = sheet_('Parametros').getRange('E10');
    par.setValue(Number(par.getValue() || 0) + 1);
    CacheService.getScriptCache().remove(VERSION_CACHE_KEY);
  } finally {
    lock.releaseLock();
  }
  audit_(email, pagar ? 'pay.mark' : 'pay.unmark', 'Pagamentos', chave, '', pagar ? 'Marcado como pago' : 'Desmarcado');
  return { ok: true };
}
