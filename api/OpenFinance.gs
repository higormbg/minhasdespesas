/**
 * Open Finance, só leitura, pelo Meu Pluggy (gratuito para uso pessoal, até 5 conexões por titular).
 *
 * Roda SÓ por gatilho de tempo, na conta do dono da planilha. Não é ação da API web: nenhuma
 * chamada do app ou da internet alcança estas funções, e o app nunca fala com a Pluggy.
 *
 * O que faz: busca as transações das contas autorizadas no Meu Pluggy e grava na aba Importados
 * (área de espera); grava também a foto do dia (Posicoes OF: saldos, reservas, investimentos,
 * cartões e empréstimos), as faturas (Faturas OF) e os movimentos dos investimentos (Movimentos OF). Não mexe em Lancamentos: a tarefa agendada do Claude categoriza, confere
 * duplicidade com o que já existe e lança. Guarda só o necessário (data, descrição, valor,
 * parcela e a conta do app); nada de CPF, agência, número de conta ou nome do titular.
 *
 * Propriedades do script (Configurações do projeto › Propriedades do script). NUNCA no GitHub:
 *   PLUGGY_PESSOAS              quem tem Meu Pluggy, separado por vírgula: HIGOR ou HIGOR,ANGELA
 *   PLUGGY_<PESSOA>_CLIENT_ID   Client ID da aplicação no dashboard.pluggy.ai (opcional a partir da
 *                               segunda pessoa: sem ele, usa a aplicação da primeira, que pode
 *                               conectar o Meu Pluggy de outra pessoa como mais um item)
 *   PLUGGY_<PESSOA>_SECRET      Client Secret (aparece uma vez só no dashboard; mesma regra)
 *   PLUGGY_<PESSOA>_ITEMS       itemId de cada banco (página Demo › Itens conectados), por vírgula
 *   PLUGGY_<PESSOA>_NOME        (opcional) nome completo, só se a Pluggy não mandar o titular da conta;
 *                               ele vira "titular" nas descrições de Pix e TED
 *   PLUGGY_DESDE                (opcional) primeira data a buscar, AAAA-MM-DD; depois relê só os
 *                               últimos dias
 *
 * Ligar: preencha as propriedades, rode testarOpenFinance (lista as contas, sem números) e
 * depois instalarOpenFinance (cria o gatilho diário). Sem as propriedades, não faz nada.
 */

var PLUGGY_API = 'https://api.pluggy.ai';
var ABA_IMPORTADOS = 'Importados';
var IMP_CABECALHO = ['ID', 'Data', 'Descricao', 'Valor', 'Conta', 'Situacao banco', 'Parcela', 'Data compra',
  'Importado em', 'Situacao', 'Linha', 'Observacao', 'Forma', 'MCC',
  // Cartão: vencimento da fatura em que o banco diz que a compra cai. Todas: categoria que a Pluggy
  // deu (só ajuda a categorizar; a categoria do app continua sendo escolhida pela rotina).
  'Vencimento fatura', 'Categoria banco'];
var IMP_RELER_DIAS = 10; // compras pendentes no cartão viram definitivas alguns dias depois

// Nome de cada pessoa como aparece no app (as propriedades usam a forma sem acento).
var NOMES_PESSOA_ = { HIGOR: 'Higor', ANGELA: 'Ângela' };
function nomePessoa_(pessoa) { return NOMES_PESSOA_[pessoa] || pessoa.charAt(0) + pessoa.slice(1).toLowerCase(); }

function pluggyConfig_() {
  var p = PropertiesService.getScriptProperties();
  var pessoas = String(p.getProperty('PLUGGY_PESSOAS') || '').split(',').map(function (s) { return s.trim().toUpperCase(); }).filter(String);
  var prop = function (pessoa, k) { return String(p.getProperty('PLUGGY_' + pessoa + '_' + k) || '').trim(); };
  // Credenciais: as da própria pessoa ou, se ela não tiver aplicação própria, as da primeira.
  var base = pessoas.filter(function (x) { return prop(x, 'CLIENT_ID') && prop(x, 'SECRET'); })[0];
  return pessoas.map(function (pessoa, i) {
    var dono = prop(pessoa, 'CLIENT_ID') && prop(pessoa, 'SECRET') ? pessoa : base;
    return {
      pessoa: pessoa,
      principal: i === 0,
      clientId: dono ? prop(dono, 'CLIENT_ID') : '',
      secret: dono ? prop(dono, 'SECRET') : '',
      nome: String(p.getProperty('PLUGGY_' + pessoa + '_NOME') || '').trim(),
      items: String(p.getProperty('PLUGGY_' + pessoa + '_ITEMS') || '').split(',').map(function (s) { return s.trim(); }).filter(String),
    };
  }).filter(function (c) { return c.clientId && c.secret && c.items.length; });
}

/** Chave de acesso temporária (2 h). O secret só sai daqui para a Pluggy, por HTTPS. */
function pluggyChave_(c) {
  var res = UrlFetchApp.fetch(PLUGGY_API + '/auth', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ clientId: c.clientId, clientSecret: c.secret }),
  });
  if (res.getResponseCode() !== 200) throw new Error('Pluggy recusou as credenciais de ' + c.pessoa + ' (HTTP ' + res.getResponseCode() + ')');
  return JSON.parse(res.getContentText()).apiKey;
}

function pluggyGet_(caminho, chave) {
  var res = UrlFetchApp.fetch(PLUGGY_API + caminho, { headers: { 'X-API-KEY': chave }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Pluggy ' + caminho.split('?')[0] + ': HTTP ' + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

/**
 * Todas as transações de uma conta no período. Usa GET /v2/transactions (paginação por cursor);
 * o /transactions por página foi desativado pela Pluggy (HTTP 410). O "next" vem pronto
 * ("?accountId=...&after=...") e não deve ser montado nem alterado.
 */
function pluggyTransacoes_(contaId, de, ate, chave) {
  var out = [];
  var consulta = '?accountId=' + encodeURIComponent(contaId) + '&dateFrom=' + de + '&dateTo=' + ate;
  for (var paginas = 0; consulta && paginas < 50; paginas++) {
    var r = pluggyGet_('/v2/transactions' + consulta, chave);
    out = out.concat(r.results || []);
    consulta = r.next || null;
  }
  return out;
}

var ABA_POSICOES = 'Posicoes OF';
var POS_CABECALHO = ['Atualizado em', 'Registro', 'Conta', 'Nome', 'Tipo', 'Emissor', 'Taxa', 'Vencimento',
  'Valor aplicado', 'Saldo bruto', 'Saldo liquido', 'Situacao', 'ID',
  // Investimento: quanto dá para resgatar hoje, IR e IOF provisionados, data da aplicação e carência.
  'Disponivel resgate', 'IR', 'IOF', 'Aplicado em', 'Carencia ate',
  // Cartão: limite total, limite livre, vencimento e pagamento mínimo da fatura aberta.
  'Limite', 'Limite disponivel', 'Vencimento fatura', 'Pagamento minimo'];

function numOuVazio_(v) { return typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : ''; }

/** Investimentos de um item (paginação por página; a Pluggy ainda não tem versão por cursor). */
function pluggyInvestimentos_(itemId, chave) {
  var out = [], pagina = 1, total = 1;
  while (pagina <= total && pagina <= 20) {
    var r = pluggyGet_('/investments?itemId=' + encodeURIComponent(itemId) + '&pageSize=500&page=' + pagina, chave);
    out = out.concat(r.results || []);
    total = r.totalPages || 1;
    pagina += 1;
  }
  return out;
}

// ---------- Movimentos dos investimentos ----------
// Aba "Movimentos OF", reescrita a cada importação: aplicações, resgates, juros, cupons,
// amortizações e impostos de cada investimento nos últimos MOV_DIAS dias. Com ela a rotina sabe
// quanto entrou e saiu de cada aplicação no mês (aporte x rendimento) sem extrato nem print.
var ABA_MOVIMENTOS = 'Movimentos OF';
var MOV_CABECALHO = ['Atualizado em', 'Data', 'Conta', 'Investimento', 'ID investimento', 'Tipo', 'Sentido',
  'Descricao', 'Valor', 'Valor liquido', 'IR', 'IOF', 'Quantidade', 'ID'];
var MOV_DIAS = 400;

/** Movimentos de um investimento (paginação por página), só os dos últimos MOV_DIAS dias. */
function pluggyMovimentos_(invId, chave, hoje) {
  var out = [], pagina = 1, total = 1;
  var limite = hoje.getTime() - MOV_DIAS * 86400000;
  while (pagina <= total && pagina <= 10) {
    var r = pluggyGet_('/investments/' + encodeURIComponent(invId) + '/transactions?pageSize=500&page=' + pagina, chave);
    out = out.concat(r.results || []);
    total = r.totalPages || 1;
    pagina += 1;
  }
  return out.filter(function (m) { var d = dataOuVazio_(m.date || m.tradeDate); return d && d.getTime() >= limite; });
}

/** Uma linha da aba Movimentos OF. Valor sempre positivo; o Sentido (Entrada ou Saída do investimento) diz a direção. */
function linhaMovimento_(m, v, conta, hoje) {
  var exp = m.expenses || {};
  var sentido = m.movementType === 'CREDIT' ? 'Entrada' : m.movementType === 'DEBIT' ? 'Saída' : String(m.movementType || '');
  return [hoje, dataOuVazio_(m.date || m.tradeDate), conta, String(v.name || '').slice(0, 120), v.id,
    String(m.type || ''), sentido, descricaoSegura_(m.description || '', ''),
    numOuVazio_(Math.abs(Number(m.amount != null ? m.amount : m.value) || 0)), numOuVazio_(m.netAmount != null ? Math.abs(m.netAmount) : ''),
    numOuVazio_(exp.incomeTax), numOuVazio_(exp.iof), numOuVazio_(m.quantity), m.id];
}

function gravarMovimentos_(linhas) {
  var sh = ss_().getSheetByName(ABA_MOVIMENTOS) || ss_().insertSheet(ABA_MOVIMENTOS);
  sh.clearContents();
  sh.getRange(1, 1, 1, MOV_CABECALHO.length).setValues([MOV_CABECALHO]).setFontWeight('bold');
  sh.setFrozenRows(1);
  if (!linhas.length) return;
  linhas.sort(function (a, b) { return (b[1] || 0) - (a[1] || 0); });
  sh.getRange(2, 1, linhas.length, MOV_CABECALHO.length).setValues(linhas);
  sh.getRange(2, 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  sh.getRange(2, 2, linhas.length, 1).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, 9, linhas.length, 4).setNumberFormat('#,##0.00');
}

/**
 * Saldos guardados à parte dentro da conta (cofrinhos/reservas do Mercado Pago, aplicação
 * automática do Itaú): viram linhas próprias na posição, para a rotina não depender de print.
 * O formato das reservas varia por banco: aceita nome/descrição e valor/saldo.
 */
function linhasReservas_(a, nome, hoje) {
  var bd = a.bankData || {}, out = [];
  var linha = function (registro, titulo, valor) {
    return [hoje, registro, nome, String(titulo || '').slice(0, 120), a.subtype || a.type || '', '', '', '', '', numOuVazio_(valor), '', '', a.id,
      '', '', '', '', '', '', '', '', ''];
  };
  (Array.isArray(bd.reservedBalances) ? bd.reservedBalances : []).forEach(function (r, i) {
    if (!r || typeof r !== 'object') return;
    var valor = [r.amount, r.balance, r.value, r.availableAmount].filter(function (x) { return typeof x === 'number'; })[0];
    if (typeof valor !== 'number') return;
    out.push(linha('Reserva', r.name || r.description || r.type || 'Reserva ' + (i + 1), valor));
  });
  if (typeof bd.automaticallyInvestedBalance === 'number' && bd.automaticallyInvestedBalance > 0) {
    out.push(linha('Aplicação automática', 'Saldo aplicado automaticamente', bd.automaticallyInvestedBalance));
  }
  return out;
}

/** Empréstimos e financiamentos do item (quando o banco manda): saldo devedor na posição. */
function linhaEmprestimo_(l, conta, hoje) {
  var devedor = [l.outstandingBalance, l.contractOutstandingBalance, l.balance, l.contractAmount]
    .filter(function (x) { return typeof x === 'number'; })[0];
  return [hoje, 'Empréstimo', conta, String(l.productName || l.type || l.productType || 'Empréstimo').slice(0, 120), l.type || l.productType || '',
    '', l.CET != null ? 'CET ' + l.CET + '%' : '', dataOuVazio_(l.dueDate || l.contractDueDate),
    numOuVazio_(l.contractAmount), typeof devedor === 'number' ? -Math.abs(devedor) : '', '', l.status || '', l.id,
    '', '', '', dataOuVazio_(l.contractDate), '', '', '', '', ''];
}

/**
 * Foto do dia: saldos das contas e posição dos investimentos (aba Posicoes OF, reescrita a cada
 * importação). A rotina do Claude confere com as abas Contas e Investimentos.
 */
function gravarPosicoes_(linhas) {
  var sh = ss_().getSheetByName(ABA_POSICOES) || ss_().insertSheet(ABA_POSICOES);
  sh.clearContents();
  sh.getRange(1, 1, 1, POS_CABECALHO.length).setValues([POS_CABECALHO]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange(2, 1, linhas.length, POS_CABECALHO.length).setValues(linhas);
  sh.getRange(2, 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  sh.getRange(2, 8, linhas.length, 1).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, 9, linhas.length, 3).setNumberFormat('#,##0.00');
  sh.getRange(2, 14, linhas.length, 3).setNumberFormat('#,##0.00');
  sh.getRange(2, 17, linhas.length, 2).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, 19, linhas.length, 2).setNumberFormat('#,##0.00');
  sh.getRange(2, 21, linhas.length, 1).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, 22, linhas.length, 1).setNumberFormat('#,##0.00');
}

// Datas do banco vêm como meia-noite UTC ("2026-12-17T00:00:00Z"), que no fuso de Brasília cairia
// no dia anterior: usa só o dia (ao meio-dia local, longe da virada).
var dataOuVazio_ = function (x) {
  var m = x ? String(x).match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : '';
};

// ---------- Faturas dos cartões ----------
// Aba "Faturas OF", reescrita a cada importação: uma linha por fatura dos últimos 13 meses
// (vencimento, fechamento, total, mínimo, encargos e quanto já foi pago). O app usa o total
// exato da fatura fechada em A pagar e mostra os encargos (juros, IOF, anuidade, tarifas).
// "Pago" é quanto foi pago DESTA fatura (ver atribuirPagamentos_).
var ABA_FATURAS = 'Faturas OF';
var FAT_CABECALHO = ['Atualizado em', 'Cartao', 'Vencimento', 'Fechamento', 'Total', 'Pagamento minimo',
  'Encargos', 'Tipos de encargo', 'Pago', 'ID'];

var NOMES_ENCARGO_ = {
  JUROS_REMUNERATORIOS_ATRASO_PAGAMENTO_FATURA: 'juros por atraso', MULTA_ATRASO_PAGAMENTO_FATURA: 'multa por atraso',
  JUROS_MORA_ATRASO_PAGAMENTO_FATURA: 'juros de mora', IOF: 'IOF', SEM_ENCARGO: '', OUTROS: 'outros',
};

function linhaFatura_(f, nome, hoje) {
  if (!f || !f.dueDate) return null;
  var venc = dataOuVazio_(f.dueDate);
  if (venc.getTime() < hoje.getTime() - 400 * 86400000) return null;
  // Só encargos de verdade: alguns bancos mandam linhas zeradas ou com "na". O Bradescard manda
  // todo mês "late_payment_fee" de 2% da fatura anterior, que é a multa contratual informada,
  // não cobrada (conferido com a fatura em PDF): fica de fora.
  var encargos = (f.financeCharges || []).filter(function (c) {
    return c && c.type !== 'SEM_ENCARGO' && Math.abs(Number(c.amount) || 0) >= 0.01
      && String(c.additionalInfo || c.type || '').toLowerCase() !== 'late_payment_fee';
  });
  var totalEnc = encargos.reduce(function (s, c) { return s + Math.abs(Number(c.amount) || 0); }, 0);
  var tipos = encargos.map(function (c) { return NOMES_ENCARGO_[c.type] || String(c.additionalInfo || c.type || '').toLowerCase().slice(0, 40); })
    .filter(function (t, i, xs) { return t && xs.indexOf(t) === i; }).join(', ');
  var pago = (f.payments || []).reduce(function (s, x) { return s + Math.abs(Number(x.amount) || 0); }, 0);
  return [hoje, nome, venc, dataOuVazio_(f.billClosingDate), Math.max(0, Number(f.totalAmount) || 0),
    numOuVazio_(f.minimumPaymentAmount), numOuVazio_(totalEnc), tipos, numOuVazio_(pago), f.id];
}

/**
 * Quanto foi pago de cada fatura. Os bancos não contam igual: Itaú, XP, Nubank e Mercado Pago
 * põem o pagamento na própria fatura; outros (Bradescard) põem na fatura seguinte, no ciclo em
 * que o dinheiro entrou. O jeito de cada cartão sai do histórico dele. Para a fatura mais
 * recente vale também o pagamento que já aparece nas transações do cartão depois do fechamento.
 * Muda a coluna Pago (índice 8) das linhas, que ficam do mesmo cartão.
 */
function atribuirPagamentos_(linhas, txs) {
  var n = function (v) { return typeof v === 'number' ? v : 0; };
  var t = function (d) { return d instanceof Date ? d.getTime() : 0; };
  linhas.sort(function (a, b) { return t(a[2]) - t(b[2]); });
  var propria = 0, seguinte = 0;
  for (var i = 1; i < linhas.length; i++) {
    var pago = n(linhas[i][8]), tot = n(linhas[i][4]), totAnt = n(linhas[i - 1][4]);
    var bateProp = tot > 0 && Math.abs(pago - tot) < 0.05, bateAnt = totAnt > 0 && Math.abs(pago - totAnt) < 0.05;
    if (bateProp && !bateAnt) propria += 1;
    if (bateAnt && !bateProp) seguinte += 1;
  }
  var naSeguinte = seguinte > propria;
  var pagamentos = (txs || []).filter(function (x) {
    return valorOpenFinance_(x) > 0 && /pag(amento|to)|pgto/i.test(semAcento_(x.description || ''));
  }).map(function (x) { return { quando: dataOuVazio_(x.date), valor: valorOpenFinance_(x) }; });
  var brutos = linhas.map(function (l) { return n(l[8]); });
  linhas.forEach(function (l, j) {
    var proprio = naSeguinte ? (j + 1 < linhas.length ? brutos[j + 1] : 0) : brutos[j];
    var ini = l[3] instanceof Date ? t(l[3]) : t(l[2]) - 10 * 86400000;
    var fim = j + 1 < linhas.length && linhas[j + 1][3] instanceof Date ? t(linhas[j + 1][3]) : Infinity;
    var nasTransacoes = pagamentos.filter(function (p) { var q = t(p.quando); return q > ini && q <= fim; })
      .reduce(function (s, p) { return s + p.valor; }, 0);
    l[8] = numOuVazio_(Math.max(proprio, nasTransacoes));
  });
}

function gravarFaturas_(linhas) {
  var sh = ss_().getSheetByName(ABA_FATURAS) || ss_().insertSheet(ABA_FATURAS);
  sh.clearContents();
  sh.getRange(1, 1, 1, FAT_CABECALHO.length).setValues([FAT_CABECALHO]).setFontWeight('bold');
  sh.setFrozenRows(1);
  if (!linhas.length) return;
  linhas.sort(function (a, b) { return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : b[2] - a[2]; });
  sh.getRange(2, 1, linhas.length, FAT_CABECALHO.length).setValues(linhas);
  sh.getRange(2, 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  sh.getRange(2, 3, linhas.length, 2).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, 5, linhas.length, 3).setNumberFormat('#,##0.00');
  sh.getRange(2, 9, linhas.length, 1).setNumberFormat('#,##0.00');
}

/** Para o app: faturas por cartão (sem a aba, lista vazia). */
function faturasOpenFinance_() {
  if (!ss_().getSheetByName(ABA_FATURAS)) return [];
  return rows_(ABA_FATURAS).filter(function (r) { return r['Cartao'] && r['Vencimento']; }).map(function (r) {
    return {
      conta: str_(r['Cartao']), vence: iso_(r['Vencimento']), fecha: iso_(r['Fechamento']) || null,
      total: numOrNull_(r['Total']), minimo: numOrNull_(r['Pagamento minimo']), encargos: numOrNull_(r['Encargos']) || 0,
      tiposEncargo: str_(r['Tipos de encargo']), pago: numOrNull_(r['Pago']) || 0,
    };
  });
}

// ---------- Levantamento dos campos (uma vez por semana) ----------
// Para saber o que cada banco realmente manda: aba "Campos OF" com o nome de cada campo e em
// quantos registros ele veio preenchido. Só nomes e contagens; nenhum valor é gravado.
var ABA_CAMPOS = 'Campos OF';

function contarCampos_(censo, objeto, lista) {
  var c = censo[objeto] || (censo[objeto] = { total: 0, campos: {} });
  lista.forEach(function (o) {
    c.total += 1;
    (function visitar(x, caminho, nivel) {
      Object.keys(x || {}).forEach(function (k) {
        var v = x[k], p = caminho ? caminho + '.' + k : k;
        if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && nivel < 2) { visitar(v, p, nivel + 1); return; }
        var cheio = Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== '';
        c.campos[p] = (c.campos[p] || 0) + (cheio ? 1 : 0);
      });
    })(o, '', 0);
  });
}

function gravarCampos_(censo) {
  var linhas = [];
  var agora = new Date();
  Object.keys(censo).sort().forEach(function (obj) {
    var c = censo[obj];
    if (!c.total) { linhas.push([obj, '(nenhum registro)', 0, 0, agora]); return; }
    Object.keys(c.campos).sort().forEach(function (k) { linhas.push([obj, k, c.campos[k], c.total, agora]); });
  });
  var sh = ss_().getSheetByName(ABA_CAMPOS) || ss_().insertSheet(ABA_CAMPOS);
  sh.clearContents();
  sh.getRange(1, 1, 1, 5).setValues([['Objeto', 'Campo', 'Preenchidos', 'Total', 'Atualizado em']]).setFontWeight('bold');
  sh.setFrozenRows(1);
  if (linhas.length) {
    sh.getRange(2, 1, linhas.length, 5).setValues(linhas);
    sh.getRange(2, 5, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  }
}

/** Faturas de um cartão e movimentos de um investimento (só para o levantamento, por enquanto). */
function pluggyLista_(caminho, chave) {
  try { return pluggyGet_(caminho, chave).results || []; } catch (e) { return null; }
}

function abaImportados_() {
  var sh = ss_().getSheetByName(ABA_IMPORTADOS);
  if (!sh) {
    sh = ss_().insertSheet(ABA_IMPORTADOS);
    sh.getRange(1, 1, 1, IMP_CABECALHO.length).setValues([IMP_CABECALHO]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Conta da Pluggy → nome da conta no app, pela coluna "ID Open Finance" da aba Contas. */
function mapaContasOpenFinance_() {
  var mapa = {};
  rows_('Contas').forEach(function (r) {
    String(r['ID Open Finance'] || '').split(',').map(function (s) { return s.trim(); }).filter(String)
      .forEach(function (id) { mapa[id] = str_(r['Conta']); });
  });
  return mapa;
}

/** ID Open Finance → { banco, titular } como estão na aba Contas (nomes que o app usa). */
function bancosContasOpenFinance_() {
  var mapa = {};
  rows_('Contas').forEach(function (r) {
    String(r['ID Open Finance'] || '').split(',').map(function (s) { return s.trim(); }).filter(String)
      .forEach(function (id) { mapa[id] = { banco: str_(r['Banco']), titular: str_(r['Titular']) }; });
  });
  return mapa;
}

/** Tira acentos e caixa, para comparar nomes. */
function semAcento_(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

/**
 * Nome do titular da conta (vem da Pluggy a cada busca, nunca é guardado) vira "titular" na
 * descrição: "Pix recebido de <nome completo>" → "Pix recebido de titular". Basta o primeiro e o
 * último nome baterem (o banco às vezes grafa o meio diferente).
 */
function semTitular_(txt, titular) {
  var partes = semAcento_(titular).split(/\s+/).filter(function (w) { return w.length > 1; });
  if (partes.length < 2) return txt;
  var base = semAcento_(txt);
  var ini = base.search(new RegExp('\\b' + partes[0] + '\\b'));
  if (ini < 0) return txt;
  var fimRe = new RegExp('\\b' + partes[partes.length - 1] + '\\b', 'g');
  fimRe.lastIndex = ini;
  var m = fimRe.exec(base);
  if (!m || m.index - ini > 60) return txt;
  return txt.slice(0, ini) + 'titular' + txt.slice(m.index + m[0].length);
}

/**
 * Descrição sem dados bancários: TED/Pix às vezes trazem agência, conta ou CPF/CNPJ no texto.
 * Troca esses números por "•••" (a descrição continua servindo para categorizar).
 */
function descricaoSegura_(txt, titular) {
  return semTitular_(String(txt || ''), titular)
    .replace(/\b(AGE?|AG[ÊE]NCIA|AG|CTA|CONTA|C\/C|CC)\b\.?:?\s*[\d][\d.\-\s]*\d/gi, '$1 •••')
    .replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '•••')
    .replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '•••')
    .replace(/\d{6,}/g, '•••')
    .replace(/\s{2,}/g, ' ').trim().slice(0, 200);
}

function isoDia_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }

/** Valor com o sinal do app: saída negativa, entrada positiva (vale para conta e cartão). */
function valorOpenFinance_(t) {
  var v = Math.abs(Number(t.amount) || 0);
  return Math.round((t.type === 'CREDIT' ? v : -v) * 100) / 100;
}

/** Crédito pequeno de rendimento numa conta corrente: o banco credita todo dia, a planilha lança por mês. */
function rendimentoDiario_(t, conta) {
  var v = valorOpenFinance_(t);
  return conta.type === 'BANK' && v > 0 && v < 100 && /^rendimentos?$/.test(semAcento_(t.description).trim());
}

/** Gatilho diário. Também pode ser rodado à mão no editor. */
function importarOpenFinance() {
  var cfgs = pluggyConfig_();
  if (!cfgs.length) { console.log('Open Finance: sem propriedades PLUGGY_* configuradas; nada a fazer.'); return; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  var resumo = '', bancoEm = '', bancosEm = {};
  try {
    var sh = abaImportados_();
    var ultima = sh.getLastRow();
    var existentes = {};
    if (ultima > 1) {
      sh.getRange(2, 1, ultima - 1, 6).getValues().forEach(function (r, i) { existentes[String(r[0])] = { linha: i + 2, situacao: r[5], conta: String(r[4]) }; });
    }
    var mapa = mapaContasOpenFinance_();
    var bancosDasContas = bancosContasOpenFinance_();
    var hoje = new Date();
    var props = PropertiesService.getScriptProperties();
    var desde = String(props.getProperty('PLUGGY_DESDE') || '').trim();
    var inicio = new Date(hoje.getTime() - IMP_RELER_DIAS * 86400000);
    // PLUGGY_DESDE vale uma vez por valor: trocar a data faz uma nova busca desde ela (sem duplicar,
    // pelo ID); depois volta a reler só os últimos dias.
    var usarDesde = /^\d{4}-\d{2}-\d{2}$/.test(desde) && desde !== String(props.getProperty('PLUGGY_DESDE_FEITO') || '');
    var de = usarDesde ? desde : isoDia_(inicio);
    var ate = isoDia_(hoje);
    var novos = [], atualizados = 0, semConta = {}, posicoes = [];
    // Levantamento dos campos (ver contarCampos_).
    // Uma vez por semana basta (são várias chamadas a mais à Pluggy).
    var ultimoCenso = Date.parse(String(props.getProperty('OF_CENSO_DIA') || '')) || 0;
    var fazerCenso = hoje.getTime() - ultimoCenso >= 7 * 86400000 - 3600000;
    var censo = {};
    var faturas = [];
    var movimentos = [];
    var falhas = [];

    // Um banco (ou uma pessoa) com problema não impede a importação dos outros.
    cfgs.forEach(function (c) {
      var chave;
      try { chave = pluggyChave_(c); } catch (e) { falhas.push(nomePessoa_(c.pessoa) + ': ' + e.message); return; }
      c.items.forEach(function (itemId) {
       try {
        var contas = pluggyGet_('/accounts?itemId=' + encodeURIComponent(itemId), chave).results || [];
        // Vencimento da autorização vira lembrete no app (aba Lembretes), com "Já fiz". O Meu Pluggy
        // cria um item por banco, todos com o conector "MeuPluggy": o nome do banco vem das contas.
        var item = null;
        try {
          item = pluggyGet_('/items/' + encodeURIComponent(itemId), chave);
          // Quando o Meu Pluggy buscou os dados no banco pela última vez (o mais antigo entre os bancos).
          if (item.lastUpdatedAt && (!bancoEm || item.lastUpdatedAt < bancoEm)) bancoEm = item.lastUpdatedAt;
          // Nome do banco como na aba Contas ("C6 Bank", "Amazon"); sem conta ligada, o que a Pluggy manda.
          var ligada = contas.map(function (a) { return bancosDasContas[a.id]; }).filter(Boolean)[0];
          var conta0 = contas.filter(function (a) { return a.type === 'BANK'; })[0] || contas[0] || {};
          var banco = ligada && ligada.banco ? ligada.banco : String(conta0.marketingName || conta0.name || (item.connector && item.connector.name) || 'banco')
            .replace(/\s*\(.*\)\s*$/, '').replace(/^MeuPluggy$/i, 'Meu Pluggy');
          // Hora da última busca, pela chave que o app procura ("Banco · Titular") e, para a primeira
          // pessoa, também só pelo banco.
          if (item.lastUpdatedAt) {
            if (ligada) bancosEm[banco + ' · ' + ligada.titular] = item.lastUpdatedAt;
            if (c.principal) bancosEm[banco] = item.lastUpdatedAt;
          }
          if (item.consentExpiresAt) {
            lembreteAutomatico_('OF-' + itemId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8), 'Renovar Open Finance · ' + banco + ' (' + nomePessoa_(c.pessoa) + ')',
              'Sistema', new Date(item.consentExpiresAt),
              'No dashboard da Pluggy: Demo › Conectar conta › MeuPluggy, autorizando de novo este banco. Se ganhar um itemId novo, trocar em PLUGGY_' + c.pessoa + '_ITEMS.');
          }
        } catch (e) { console.warn('Open Finance: vencimento da autorização não lido: ' + e.message); }
        var contasDoItem = [];
        if (fazerCenso) {
          contarCampos_(censo, 'Item', [item || {}]);
          contarCampos_(censo, 'Conta (corrente)', contas.filter(function (a) { return a.type === 'BANK'; }));
          contarCampos_(censo, 'Conta (cartão)', contas.filter(function (a) { return a.type === 'CREDIT'; }));
        }
        contas.forEach(function (a) {
          var nome = mapa[a.id];
          if (nome && a.type === 'BANK' && contasDoItem.indexOf(nome) === -1) contasDoItem.push(nome);
          if (nome && typeof a.balance === 'number') {
            var cd = a.creditData || {};
            posicoes.push([hoje, a.type === 'CREDIT' ? 'Cartão' : 'Conta', nome, a.marketingName || a.name || '', a.subtype || a.type || '', '', '', '',
              '', a.type === 'CREDIT' ? -Math.abs(a.balance) : a.balance, '', '', a.id,
              '', '', '', '', '',
              numOuVazio_(cd.creditLimit), numOuVazio_(cd.availableCreditLimit), dataOuVazio_(cd.balanceDueDate), numOuVazio_(cd.minimumPayment)]);
            if (a.type === 'BANK') {
              posicoes = posicoes.concat(linhasReservas_(a, nome, hoje));
              if (fazerCenso && a.bankData && Array.isArray(a.bankData.reservedBalances)) contarCampos_(censo, 'Reserva da conta', a.bankData.reservedBalances);
            }
          }
          // Faturas do cartão (fechadas e a aberta, quando o banco manda): valor exato de cada vencimento.
          var fatsCartao = [];
          if (a.type === 'CREDIT') {
            var fats = pluggyLista_('/bills?accountId=' + encodeURIComponent(a.id), chave);
            if (fazerCenso) contarCampos_(censo, fats ? 'Fatura do cartão' : 'Fatura do cartão (indisponível)', fats || []);
            if (nome && fats) fats.forEach(function (f) { var l = linhaFatura_(f, nome, hoje); if (l) fatsCartao.push(l); });
          }
          if (!nome) { semConta[a.id] = (a.marketingName || a.name || 'conta') + ' (' + (a.subtype || a.type || '') + ')'; nome = '? ' + semConta[a.id]; }
          var txs = pluggyTransacoes_(a.id, de, ate, chave);
          if (fatsCartao.length) { atribuirPagamentos_(fatsCartao, txs); faturas = faturas.concat(fatsCartao); fatsCartao = []; }
          if (fazerCenso) contarCampos_(censo, a.type === 'CREDIT' ? 'Transação (cartão)' : 'Transação (conta)', txs);
          txs.forEach(function (t) {
            var situacaoBanco = t.status || 'POSTED';
            var ja = existentes[t.id];
            if (ja) {
              // Conta vinculada depois da primeira importação: troca o "? ..." pelo nome da conta.
              if (ja.linha && ja.conta.charAt(0) === '?' && nome.charAt(0) !== '?') { sh.getRange(ja.linha, 5).setValue(nome); ja.conta = nome; atualizados += 1; }
              // Pendente que virou definitiva: só atualiza a situação do banco.
              if (ja.situacao !== situacaoBanco) { sh.getRange(ja.linha, 6).setValue(situacaoBanco); atualizados += 1; }
              return;
            }
            var m = t.creditCardMetadata || {};
            // Rendimento diário da conta (Mercado Pago credita vários por dia): já entra como Ignorado;
            // a rotina soma o mês e lança um rendimento só, no fim do mês.
            var auto = rendimentoDiario_(t, a);
            novos.push([
              t.id, new Date(t.date), descricaoSegura_(t.description, a.owner || c.nome), valorOpenFinance_(t), nome, situacaoBanco,
              m.totalInstallments > 1 ? m.installmentNumber + '/' + m.totalInstallments : '',
              m.purchaseDate ? new Date(m.purchaseDate) : '', hoje, auto ? 'Ignorado' : 'Novo', '',
              // Cartão adicional: o final do cartão diz quem comprou (só os 4 últimos dígitos).
              auto ? 'rendimento diário: entra no rendimento do mês (automático)'
                : m.cardNumber ? 'Cartão final ' + String(m.cardNumber).replace(/\D/g, '').slice(-4) : '',
              // Forma (Pix, TED, boleto) e o código do ramo da loja (MCC) ajudam a categorizar.
              // Do pagador e do recebedor não se guarda nada (documento, agência, conta).
              (t.paymentData && t.paymentData.paymentMethod) || '', m.payeeMCC || '',
              dataOuVazio_(m.billForecastDate) || '', String(t.category || '').slice(0, 60),
            ]);
            existentes[t.id] = { linha: 0, situacao: situacaoBanco };
          });
        });
        // Posição dos investimentos do banco (saldo bruto, aplicado, vencimento, taxa). Falha aqui não
        // impede a importação das transações.
        try {
          var invs = pluggyInvestimentos_(itemId, chave);
          if (fazerCenso) contarCampos_(censo, 'Investimento', invs);
          var contaInv = contasDoItem.join(' / ') || '?';
          invs.forEach(function (v) {
            // Movimentos de todos, inclusive dos resgatados por inteiro (o resgate do mês aparece).
            var mov = null;
            try { mov = pluggyMovimentos_(v.id, chave, hoje); } catch (e) { console.warn('Open Finance: movimentos não lidos: ' + e.message); }
            if (mov) {
              if (fazerCenso) contarCampos_(censo, 'Movimento do investimento', mov);
              mov.forEach(function (m) { movimentos.push(linhaMovimento_(m, v, contaInv, hoje)); });
            }
            if (v.status === 'TOTAL_WITHDRAWAL') return;
            var taxa = v.fixedAnnualRate != null ? (v.rateType ? v.rateType + ' + ' : '') + v.fixedAnnualRate + '%'
              : v.rate != null ? v.rate + '% ' + (v.rateType || '') : '';
            // O Meu Pluggy junta vários bancos num item só e o investimento não diz de qual conta é:
            // vão os nomes das contas do item e a rotina acha o investimento pelo nome e emissor.
            posicoes.push([hoje, 'Investimento', contasDoItem.join(' / ') || '?', String(v.name || '').slice(0, 120), v.subtype || v.type || '',
              String(v.issuer || '').slice(0, 80), String(taxa).trim(), v.dueDate ? new Date(v.dueDate) : '',
              numOuVazio_(v.amountOriginal), numOuVazio_(v.amount != null ? v.amount : v.balance), numOuVazio_(v.balance), v.status || '', v.id,
              numOuVazio_(v.amountWithdrawal), numOuVazio_(v.taxes), numOuVazio_(v.taxes2),
              dataOuVazio_(v.purchaseDate || v.issueDate), dataOuVazio_(v.gracePeriodDate), '', '', '', '']);
          });
        } catch (e) { console.warn('Open Finance: investimentos não lidos: ' + e.message); }
        // Empréstimos e financiamentos (o Meu Pluggy só manda se o banco tiver e a autorização incluir).
        var emps = pluggyLista_('/loans?itemId=' + encodeURIComponent(itemId), chave);
        if (fazerCenso) contarCampos_(censo, emps ? 'Empréstimo' : 'Empréstimo (indisponível)', emps || []);
        (emps || []).forEach(function (l) { posicoes.push(linhaEmprestimo_(l, contasDoItem.join(' / ') || '?', hoje)); });
       } catch (e) {
        falhas.push(nomePessoa_(c.pessoa) + ', item ' + String(itemId).slice(0, 8) + ': ' + e.message);
        console.warn('Open Finance: item não lido (' + c.pessoa + '): ' + e.message);
       }
      });
    });

    // Posição e faturas são reescritas inteiras: se algum banco falhou, fica a versão anterior
    // (completa), para não parecer que um investimento ou uma fatura sumiu.
    if (!falhas.length) {
      if (posicoes.length) gravarPosicoes_(posicoes);
      try { gravarFaturas_(faturas); } catch (e) { console.warn('Open Finance: faturas não gravadas: ' + e.message); }
      try { gravarMovimentos_(movimentos); } catch (e) { console.warn('Open Finance: movimentos não gravados: ' + e.message); }
    }
    if (fazerCenso) {
      try { gravarCampos_(censo); props.setProperty('OF_CENSO_DIA', isoDia_(hoje)); } catch (e) { console.warn('Open Finance: levantamento não gravado: ' + e.message); }
    }
    // Colunas novas no fim da aba Importados (Forma, MCC): completa o cabeçalho de quem já tinha a aba.
    if (sh.getLastColumn() < IMP_CABECALHO.length) {
      sh.getRange(1, 1, 1, IMP_CABECALHO.length).setValues([IMP_CABECALHO]).setFontWeight('bold');
    }

    if (novos.length) {
      // Formata só as linhas novas: reformatar a coluna inteira a cada rodada fica mais lento
      // conforme a aba cresce e aproxima a importação do limite de tempo do Apps Script.
      var primeira = sh.getLastRow() + 1;
      sh.getRange(primeira, 1, novos.length, IMP_CABECALHO.length).setValues(novos);
      sh.getRange(primeira, 2, novos.length, 1).setNumberFormat('dd/MM/yyyy');
      sh.getRange(primeira, 8, novos.length, 2).setNumberFormat('dd/MM/yyyy');
      sh.getRange(primeira, 4, novos.length, 1).setNumberFormat('#,##0.00');
      sh.getRange(primeira, 15, novos.length, 1).setNumberFormat('dd/MM/yyyy');
    }
    if (usarDesde) props.setProperty('PLUGGY_DESDE_FEITO', desde);
    var faltam = Object.keys(semConta).length;
    resumo = novos.length + ' novas, ' + atualizados + ' atualizadas (' + de + ' a ' + ate + '); ' +
      posicoes.filter(function (r) { return r[1] === 'Investimento'; }).length + ' investimentos na posição, ' +
      movimentos.length + ' movimentos de investimento' +
      (posicoes.some(function (r) { return r[1] === 'Reserva'; }) ? ', ' + posicoes.filter(function (r) { return r[1] === 'Reserva'; }).length + ' reservas' : '') +
      (posicoes.some(function (r) { return r[1] === 'Empréstimo'; }) ? ', ' + posicoes.filter(function (r) { return r[1] === 'Empréstimo'; }).length + ' empréstimos' : '') +
      // Nome e ID de cada conta sem vínculo: basta colar o ID na coluna ID Open Finance da aba Contas.
      (faltam ? '; ' + faltam + ' conta(s) sem ID Open Finance na aba Contas: ' + Object.keys(semConta).map(function (id) {
        return semConta[id].replace(/\s+/g, ' ') + ' = ' + id;
      }).join(' | ') : '') +
      (falhas.length ? '; FALHOU (posição e faturas mantidas da importação anterior): ' + falhas.join(' | ').slice(0, 300) : '');
  } finally {
    lock.releaseLock();
  }
  // Última sincronização (para a etiqueta "Open Finance" no app) e nova versão dos dados.
  var p = PropertiesService.getScriptProperties();
  p.setProperty('OF_ULTIMA_SINC', new Date().toISOString());
  if (bancoEm) p.setProperty('OF_BANCO_EM', bancoEm);
  if (Object.keys(bancosEm).length) p.setProperty('OF_BANCOS', JSON.stringify(bancosEm));
  var par = sheet_('Parametros').getRange('E10');
  par.setValue(Number(par.getValue() || 0) + 1);
  CacheService.getScriptCache().remove(VERSION_CACHE_KEY);
  // Fora do lock: a Auditoria usa o mesmo lock do script.
  sheet_('Auditoria').appendRow([new Date(), 'Open Finance', 'Gatilho', ABA_IMPORTADOS, '', 'Importação Open Finance', '', resumo, '']);
  console.log('Open Finance: ' + resumo);
}

/**
 * Rodar no editor depois de preencher as propriedades: confere as credenciais e lista as contas
 * de cada banco (nome, tipo e o ID da Pluggy, que vai na coluna "ID Open Finance" da aba Contas).
 * Não mostra número de conta, agência nem saldo.
 */
function testarOpenFinance() {
  var cfgs = pluggyConfig_();
  if (!cfgs.length) { Logger.log('Preencha PLUGGY_PESSOAS e as propriedades PLUGGY_<PESSOA>_* primeiro.'); return; }
  cfgs.forEach(function (c) {
    var chave = pluggyChave_(c);
    Logger.log(nomePessoa_(c.pessoa) + ': credenciais ok, ' + c.items.length + ' banco(s)');
    c.items.forEach(function (itemId) {
      var item = pluggyGet_('/items/' + encodeURIComponent(itemId), chave);
      Logger.log('  Banco: %s · situação %s · autorização até %s', (item.connector && item.connector.name) || itemId, item.status, item.consentExpiresAt || '?');
      (pluggyGet_('/accounts?itemId=' + encodeURIComponent(itemId), chave).results || []).forEach(function (a) {
        Logger.log('    %s (%s) → ID Open Finance: %s', a.marketingName || a.name, a.subtype || a.type, a.id);
      });
    });
  });
}

/** Rodar uma vez no editor: cria os gatilhos (6h, 12h e 18h) e importa agora. */
function instalarOpenFinance() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'importarOpenFinance'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  // Três vezes ao dia, cerca de 1 h antes de cada rodada da rotina do Claude (7h55, 13h55, 19h55).
  [6, 12, 18].forEach(function (h) {
    ScriptApp.newTrigger('importarOpenFinance').timeBased().everyDays(1).atHour(h).create();
  });
  importarOpenFinance();
  Logger.log('Gatilhos criados: importarOpenFinance todo dia por volta das 6h, 12h e 18h.');
}

/** Para o app: quando foi a última importação e quando o Meu Pluggy atualizou os bancos. */
function infoOpenFinance_() {
  var p = PropertiesService.getScriptProperties();
  var bancos = {};
  try { bancos = JSON.parse(p.getProperty('OF_BANCOS') || '{}'); } catch (e) { bancos = {}; }
  return { sinc: p.getProperty('OF_ULTIMA_SINC') || null, banco: p.getProperty('OF_BANCO_EM') || null, bancos: bancos };
}
