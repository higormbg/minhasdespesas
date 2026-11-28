/**
 * Acesso à planilha. Só é chamado depois da sessão validada em Main.gs.
 * Os nomes das abas e colunas seguem a planilha "Minhas Despesas - Base de Dados".
 */

function sheet_(name) {
  var sh = SpreadsheetApp.openById(prop_('SPREADSHEET_ID')).getSheetByName(name);
  if (!sh) throw apiError_('MISCONFIGURED', 'Aba não encontrada: ' + name);
  return sh;
}

/** Lê uma aba como lista de objetos, usando a primeira linha como cabeçalho. */
function rows_(name) {
  var values = sheet_(name).getDataRange().getValues();
  var header = values.shift();
  return values
    .filter(function (r) { return r.some(function (c) { return c !== '' && c !== null; }); })
    .map(function (r) {
      var o = {};
      header.forEach(function (h, i) { o[h] = r[i]; });
      return o;
    });
}

function ym_(d) {
  return d instanceof Date ? Utilities.formatDate(d, 'America/Sao_Paulo', 'yyyy-MM') : String(d).slice(0, 7);
}

function filterUso_(uso) {
  return function (r) { return !uso || uso === 'Todos' || r['Uso'] === uso; };
}

function handleMonths_() {
  var months = {};
  rows_('Lancamentos').forEach(function (r) { if (r['Data']) months[ym_(r['Data'])] = true; });
  var list = Object.keys(months).sort();
  return { months: list, current: list[list.length - 1] || ym_(new Date()) };
}

function handleSummary_(p) {
  var tx = rows_('Lancamentos').filter(function (r) { return r['Data'] && ym_(r['Data']) === p.month; }).filter(filterUso_(p.uso));
  var receitas = 0, despesas = 0;
  tx.forEach(function (r) {
    if (r['Tipo'] === 'Receita') receitas += Number(r['Valor liquido']) || 0;
    if (r['Tipo'] === 'Despesa') despesas -= Number(r['Valor liquido']) || 0;
  });
  return { month: p.month, receitas: receitas, despesas: despesas, saldo: receitas - despesas, poupanca: receitas ? (receitas - despesas) / receitas : null };
}

function handleCategories_(p) {
  var all = rows_('Lancamentos').filter(function (r) { return r['Tipo'] === 'Despesa' && r['Data']; }).filter(filterUso_(p.uso));
  var sumFor = function (month) {
    var out = {};
    all.forEach(function (r) { if (ym_(r['Data']) === month) out[r['Categoria']] = (out[r['Categoria']] || 0) - (Number(r['Valor liquido']) || 0); });
    return out;
  };
  var prevMonths = [1, 2, 3].map(function (k) {
    var d = new Date(p.month + '-15T12:00:00'); d.setMonth(d.getMonth() - k); return ym_(d);
  });
  var cur = sumFor(p.month);
  var prev = prevMonths.map(sumFor);
  return Object.keys(cur).map(function (cat) {
    var media = prev.reduce(function (s, m) { return s + (m[cat] || 0); }, 0) / prev.length;
    return { categoria: cat, total: cur[cat], media: media || null, variacao: media ? (cur[cat] - media) / media : null };
  }).sort(function (a, b) { return b.total - a.total; });
}

function handleAccounts_() {
  return rows_('Contas').filter(function (r) { return r['Ativa'] !== 'Não'; }).map(function (r) {
    var iso = function (d) { return d instanceof Date ? Utilities.formatDate(d, 'America/Sao_Paulo', 'yyyy-MM-dd') : String(d || ''); };
    return { nome: r['Conta'], tipo: r['Tipo'], titular: r['Titular'], saldo: Number(r['Saldo conferido']) || 0, saldoEm: iso(r['Saldo em']), ultimaCarga: iso(r['Ultima carga']) };
  });
}

/** Registra uma alteração na aba Auditoria com o e-mail já verificado. */
function audit_(email, acao, aba, linha, anterior, novo) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet_('Auditoria').appendRow([new Date(), email, 'App', aba || acao, linha || '', acao, anterior || '', novo || '', '']);
  } finally {
    lock.releaseLock();
  }
}
