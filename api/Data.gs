/**
 * Acesso à planilha. Só é chamado depois da sessão validada em Main.gs.
 * Os nomes das abas e colunas seguem a planilha "Minhas Despesas - Base de Dados".
 */

var TZ = 'America/Sao_Paulo';
var API_CODE_VERSION = '1.15.1'; // subir a cada mudança na API

/** A planilha, aberta uma vez por requisição (antes cada aba abria a planilha de novo). */
var SS_ = null;
function ss_() {
  if (!SS_) SS_ = SpreadsheetApp.openById(prop_('SPREADSHEET_ID'));
  return SS_;
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw apiError_('MISCONFIGURED', 'Aba não encontrada: ' + name);
  return sh;
}

/** Abas opcionais (Metas, Anuais, Lembretes, Insights): sem a aba, a lista vem vazia. */
function temAba_(name) { return Boolean(ss_().getSheetByName(name)); }

/** Lê uma aba como lista de objetos, usando a primeira linha como cabeçalho. Cache por requisição. */
var ROWS_CACHE_ = {};
function rows_(name) {
  if (ROWS_CACHE_[name]) return ROWS_CACHE_[name];
  var values = sheet_(name).getDataRange().getValues();
  var header = values.shift();
  // __linha: número da linha na planilha (para editar pelo app).
  ROWS_CACHE_[name] = values
    .map(function (r, n) {
      if (!r.some(function (c) { return c !== '' && c !== null; })) return null;
      var o = { __linha: n + 2 };
      header.forEach(function (h, i) { o[h] = r[i]; });
      return o;
    })
    .filter(Boolean);
  return ROWS_CACHE_[name];
}

function ym_(d) {
  return d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM') : String(d || '').slice(0, 7);
}
function iso_(d) {
  return d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : (d ? String(d) : null);
}
function num_(v) { var n = Number(v); return isFinite(n) ? n : 0; }
function numOrNull_(v) { return v === '' || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v); }
function str_(v) { return v === null || v === undefined ? '' : String(v); }

var LANC_ = null;
function lancamentos_() {
  if (!LANC_) LANC_ = rows_('Lancamentos').filter(function (r) { return r['Data'] instanceof Date; });
  return LANC_;
}

// ---------- Handlers ----------

function handleMonths_() {
  var months = {};
  lancamentos_().forEach(function (r) { months[ym_(r['Data'])] = true; });
  var list = Object.keys(months).sort();
  return { months: list, current: list[list.length - 1] || ym_(new Date()) };
}

function handleAccounts_() {
  return rows_('Contas').filter(function (r) { return r['Ativa'] !== 'Não' && r['Conta']; }).map(function (r) {
    var conferido = numOrNull_(r['Saldo conferido']);
    return {
      nome: str_(r['Conta']), banco: str_(r['Banco']), tipo: str_(r['Tipo']), titular: str_(r['Titular']) || '—',
      saldo: conferido !== null ? conferido : numOrNull_(r['Saldo calculado']),
      conferido: conferido !== null,
      saldoEm: iso_(r['Saldo em']), ultimaCarga: iso_(r['Ultima carga']),
      diaVencimento: numOrNull_(r['Dia vencimento']), diaFechamento: numOrNull_(r['Dia fechamento']),
      openFinance: str_(r['ID Open Finance']) !== '',
    };
  });
}

function handleInvestments_() {
  // Aplicação zerada (resgatada por inteiro) some da carteira; a linha fica na planilha como histórico.
  var itens = rows_('Investimentos').filter(function (r) { return r['ID'] && num_(r['Saldo bruto']) > 0; }).map(function (r) {
    var eq = numOrNull_(r['Equivalente tributado (% CDI)']);
    return {
      id: str_(r['ID']), instituicao: str_(r['Instituicao']), produto: str_(r['Produto']), titular: str_(r['Titular']),
      taxa: str_(r['Taxa contratada']), vencimento: iso_(r['Vencimento']), liquidez: str_(r['Liquidez']),
      isento: r['Isento IR'] === 'Sim', fgc: r['Garantia FGC'] === 'Sim',
      aplicado: num_(r['Valor aplicado']), saldo: num_(r['Saldo bruto']),
      liquidoHoje: numOrNull_(r['Liquido se resgatar hoje']), objetivo: str_(r['Objetivo']),
      veredito: str_(r['Veredito']), diferenca: numOrNull_(r['Diferenca']),
      equivalente: eq !== null ? Math.round(eq) + '% do CDI' : null,
      classe: str_(r['Classe']), alertaFgc: str_(r['Alerta FGC']), situacao: str_(r['Situacao vencimento']),
      plataforma: str_(r['Plataforma']),
      indexador: str_(r['Indexador']), taxaNum: numOrNull_(r['Taxa']),
      dataAplicacao: dataValida_(r['Data aplicacao']), dataSaldo: dataValida_(r['Data do saldo']),
      // Regras de taxa promocional ou por faixa (cofrinhos): até quando vale, sobre quanto e o que vale fora.
      taxaAte: dataValida_(r['Taxa vale ate']), taxaLimite: numOrNull_(r['Limite da taxa']),
      taxaFora: str_(r['Taxa fora da regra']), taxaRegra: str_(r['Regra da taxa']),
    };
  });
  // Por mês: total e quantos investimentos têm saldo naquele mês (o app marca meses incompletos).
  var byMonth = {}, nByMonth = {};
  rows_('Historico Invest').forEach(function (r) {
    if (r['Data referencia'] instanceof Date) {
      var m = ym_(r['Data referencia']);
      byMonth[m] = (byMonth[m] || 0) + num_(r['Saldo bruto']);
      nByMonth[m] = (nByMonth[m] || 0) + 1;
    }
  });
  var patrimonio = Object.keys(byMonth).sort().slice(-12).map(function (m) { return { mes: m, valor: byMonth[m], n: nByMonth[m] }; });
  var indices = indices_();
  return { itens: itens, patrimonio: patrimonio, rentabilidade: rentabilidadeReal_(), indices: indices, indicesErro: INDICES_ERRO_ };
}

/** Data de verdade (a planilha usa 30/12/1899 para "sem data"). */
function dataValida_(v) {
  return v instanceof Date && v.getFullYear() > 2000 ? iso_(v) : null;
}

/**
 * Rendimento real da carteira entre duas fotos seguidas da aba Historico Invest.
 * Só entram os investimentos presentes nas duas datas. Aporte e resgate do período
 * (colunas da foto mais nova) saem da conta: rendimento = fim / (início + aportes − resgates) − 1.
 */
function rentabilidadeReal_() {
  var porData = {};
  rows_('Historico Invest').forEach(function (r) {
    if (!(r['Data referencia'] instanceof Date) || !r['ID']) return;
    var d = iso_(r['Data referencia']);
    (porData[d] = porData[d] || {})[str_(r['ID'])] = {
      saldo: num_(r['Saldo bruto']), aporte: num_(r['Aporte no mes']), resgate: num_(r['Resgate no mes']),
    };
  });
  var datas = Object.keys(porData).sort();
  var out = [];
  for (var i = 1; i < datas.length; i++) {
    var a = porData[datas[i - 1]], b = porData[datas[i]];
    var base = 0, fim = 0, n = 0;
    Object.keys(b).forEach(function (id) {
      if (!a[id]) return;
      base += a[id].saldo + b[id].aporte - b[id].resgate;
      fim += b[id].saldo;
      n += 1;
    });
    if (base > 0) out.push({ mes: datas[i].slice(0, 7), de: datas[i - 1], ate: datas[i], ret: fim / base - 1, n: n, base: base });
  }
  return out.slice(-24);
}

/**
 * CDI e IPCA mensais do Banco Central (SGS 4391 e 433), em fração (0,01 = 1%).
 * Guarda 12 h no cache; se o BC não responder, usa a última resposta boa.
 */
var INDICES_ERRO_ = null;
function indices_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('indices:v3');
  if (hit) return JSON.parse(hit);
  var props = PropertiesService.getScriptProperties();
  try {
    var hoje = new Date();
    var ini = new Date(hoje.getFullYear(), hoje.getMonth() - 48, 1);
    var inicio = Utilities.formatDate(ini, TZ, 'dd/MM/yyyy');
    var fim = Utilities.formatDate(hoje, TZ, 'dd/MM/yyyy');
    var serie = function (codigo) {
      // O BC limita "últimos N" a poucos valores (48 dá HTTP 400): pede o período por data.
      var res = UrlFetchApp.fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.' + codigo + '/dados?formato=json&dataInicial=' + inicio + '&dataFinal=' + fim,
        { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
      if (res.getResponseCode() !== 200) throw new Error('BCB ' + codigo + ': HTTP ' + res.getResponseCode());
      var map = {};
      JSON.parse(res.getContentText()).forEach(function (p) {
        var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(p.data);
        var v = Number(String(p.valor).replace(',', '.'));
        if (m && isFinite(v)) map[m[3] + '-' + m[2]] = v / 100;
      });
      return map;
    };
    var cdi = serie(4391), ipca = serie(433);
    var meses = Object.keys(cdi).concat(Object.keys(ipca)).filter(function (m, i, xs) { return xs.indexOf(m) === i; }).sort();
    var out = meses.map(function (m) {
      return { mes: m, cdi: cdi[m] !== undefined ? cdi[m] : null, ipca: ipca[m] !== undefined ? ipca[m] : null };
    }).slice(-48);
    var json = JSON.stringify(out);
    cache.put('indices:v3', json, 43200);
    props.setProperty('INDICES_ULTIMO', json);
    return out;
  } catch (e) {
    console.warn('Índices do BC indisponíveis: ' + e);
    INDICES_ERRO_ = String(e && e.message || e).slice(0, 160);
    var ultimo = props.getProperty('INDICES_ULTIMO');
    return ultimo ? JSON.parse(ultimo) : [];
  }
}

function handleForecast_() {
  var byMonth = {};
  rows_('Previsto').forEach(function (r) {
    var m = str_(r['Mes']);
    if (!m) return;
    var dia = numOrNull_(r['Dia']);
    (byMonth[m] = byMonth[m] || []).push({ id: str_(r['ID']), descricao: str_(r['Descricao']), valor: num_(r['Valor considerado']), tipo: str_(r['Tipo']), status: str_(r['Status']),
      dia: dia ? Math.min(Math.max(Math.round(dia), 1), 31) : null, conta: str_(r['Conta']), categoria: str_(r['Categoria']), sub: str_(r['Subcategoria']) });
  });
  return Object.keys(byMonth).sort().map(function (m) { return { mes: m, itens: byMonth[m] }; });
}

/**
 * Dados de emprego para a aba Análise (Parametros), por pessoa: admissão no emprego atual,
 * emprego anterior (início e fim), quantas vezes já pediu seguro-desemprego e a data da
 * dispensa que gerou o último seguro. O nome vem no fim do rótulo ("Admissão Higor", "… · Ângela").
 */
function handlePerfil_() {
  var out = { admissao: {}, pedidosSeguro: {}, anteriorInicio: {}, anteriorFim: {}, ultimoSeguro: {}, nascimento: {}, inss: {}, aposentadoria: {}, bens: {} };
  var data = function (v) {
    if (v instanceof Date) return iso_(v);
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str_(v).trim());
    return m ? m[3] + '-' + m[2] + '-' + m[1] : null;
  };
  var numero = function (v) { return v !== '' && v !== null && isFinite(Number(v)) ? Number(v) : null; };
  var regras = [
    [/^Admiss[aã]o\s+(.+)$/i, 'admissao', data],
    [/^Seguro-desemprego j[aá] pedido.*·\s*(.+)$/i, 'pedidosSeguro', numero],
    [/^Emprego anterior in[ií]cio\s*·\s*(.+)$/i, 'anteriorInicio', data],
    [/^Emprego anterior fim\s*·\s*(.+)$/i, 'anteriorFim', data],
    [/^[ÚU]ltimo seguro-desemprego.*·\s*(.+)$/i, 'ultimoSeguro', data],
    [/^Nascimento\s*·\s*(.+)$/i, 'nascimento', data],
    [/^INSS estimado\s*·\s*(.+)$/i, 'inss', numero],
    [/^Bem\s*·\s*(.+)$/i, 'bens', numero],
  ];
  // Parâmetros da aposentadoria (um valor só cada).
  var simples = [
    [/^Gasto mensal desejado na aposentadoria/i, 'gastoMensal'],
    [/^Retorno real esperado/i, 'retornoReal'],
    [/^Taxa de retirada/i, 'taxaRetirada'],
    [/^Parar de trabalhar/i, 'idadeAlvo'],
    [/^CDI anual atual/i, 'cdi'],
    [/^Im[oó]vel equivalente/i, 'imovel'],
    [/^Valoriza[cç][aã]o do im[oó]vel/i, 'valorizacao'],
    [/^Planejar at[eé]/i, 'horizonte'],
    [/^Reserva para cuidados/i, 'reservaCuidados'],
    [/^Meta de aporte/i, 'metaAporte'],
    [/^Colch[aã]o nas contas/i, 'colchao'],
  ];
  rows_('Parametros').forEach(function (r) {
    var p = str_(r['Parametro']).trim();
    simples.forEach(function (g) {
      if (g[0].test(p)) { var n = numero(r['Valor']); if (n !== null) out.aposentadoria[g[1]] = n; }
    });
    regras.some(function (g) {
      var m = g[0].exec(p);
      if (!m) return false;
      var v = g[2](r['Valor']);
      if (v !== null) out[g[1]][m[1].trim()] = v;
      return true;
    });
  });
  return out;
}

function handleReimbursements_() {
  return rows_('Reembolsos').filter(function (r) { return r['ID']; }).map(function (r) {
    return {
      id: str_(r['ID']), descricao: str_(r['Descricao']), quemDeve: str_(r['Quem deve']), tipo: str_(r['Tipo']),
      combinado: num_(r['Valor combinado']), recebido: num_(r['Recebido']), status: str_(r['Status']),
      dias: numOrNull_(r['Dias em aberto']),
    };
  });
}

/**
 * Metas mensais (orçamento) da aba Metas: nome, categorias (separadas por ;), uso
 * (Todos, Comum, Higor, Ângela), valor mensal, ativa e ordem. Sem a aba, lista vazia.
 */
function handleMetas_() {
  if (!temAba_('Metas')) return [];
  return rows_('Metas').filter(function (r) { return str_(r['Meta']) && str_(r['Ativa']).toLowerCase() !== 'não' && str_(r['Ativa']).toLowerCase() !== 'nao'; })
    .map(function (r) {
      return {
        nome: str_(r['Meta']),
        categorias: str_(r['Categorias']).split(';').map(function (c) { return c.trim(); }).filter(String),
        uso: str_(r['Uso']) || 'Todos', valor: num_(r['Valor mensal']), ordem: numOrNull_(r['Ordem']), obs: str_(r['Observacao']),
        desde: r['Desde'] instanceof Date ? ym_(r['Desde']) : null,
      };
    })
    .sort(function (a, b) { return (a.ordem == null ? 999 : a.ordem) - (b.ordem == null ? 999 : b.ordem); });
}

/**
 * Objetivos (aba Objetivos): viagem, reserva, troca de carro. O app soma o que já foi guardado
 * pelos investimentos com o mesmo nome na coluna Objetivo da aba Investimentos, mais o
 * "Guardado à parte" (dinheiro fora da carteira). Sem a aba, lista vazia.
 * Colunas: Objetivo, Valor alvo, Data alvo, Guardado à parte, Ativo, Observacao.
 */
function handleObjetivos_() {
  if (!temAba_('Objetivos')) return [];
  return rows_('Objetivos').filter(function (r) {
    var ativo = str_(r['Ativo']).trim().toLowerCase();
    return str_(r['Objetivo']).trim() && ativo !== 'não' && ativo !== 'nao';
  }).map(function (r) {
    return {
      nome: str_(r['Objetivo']).trim(), alvo: num_(r['Valor alvo']),
      data: r['Data alvo'] instanceof Date ? iso_(r['Data alvo']) : null,
      aParte: num_(r['Guardado à parte']), obs: str_(r['Observacao']),
    };
  });
}

/**
 * Insights ativos. Coluna "Vale ate" (opcional): depois dessa data o insight some sozinho; a rotina
 * reescreve os insights no dia 1 de cada mês com base no mês que fechou.
 */
function handleInsights_() {
  if (!temAba_('Insights')) return [];
  var hoje = iso_(new Date());
  var ateDe = function (r) {
    var v = r['Vale ate'], m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str_(v).trim());
    return v instanceof Date ? iso_(v) : m ? m[3] + '-' + m[2] + '-' + m[1] : '';
  };
  return rows_('Insights').filter(function (r) {
    if (r['Ativo'] === 'Não' || !r['Titulo']) return false;
    var ate = ateDe(r);
    return !ate || ate >= hoje;
  }).map(function (r) {
    // "ate" vai junto: o app esconde sozinho o que venceu (o termômetro do casal vale só no dia).
    return { tipo: str_(r['Tipo']), titulo: str_(r['Titulo']), texto: str_(r['Texto']), valor: numOrNull_(r['Valor']), ate: ateDe(r) || null };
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

// ---------- Snapshot (uma chamada por abertura do app) ----------

/**
 * Versão dos dados = Parametros!E9 (o Claude incrementa a cada carga) + E10 (edições
 * manuais, contadas pelo gatilho marcarEdicaoManual). Muda a chave do cache e avisa o app.
 */
/**
 * Versão dos dados (Parametros E9.E10). Guardada 60 s no cache do servidor: a conferência
 * "mudou algo?" deixa de abrir a planilha a cada abertura do app. A edição manual limpa o
 * cache na hora (Setup.gs); a carga do Claude aparece em até 1 minuto.
 */
var VERSION_CACHE_KEY = 'dataVersion';
function dataVersion_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get(VERSION_CACHE_KEY);
  if (hit) return hit;
  var v = sheet_('Parametros').getRange('E9:E10').getValues();
  var version = String(v[0][0] || '0') + '.' + String(v[1][0] || '0');
  cache.put(VERSION_CACHE_KEY, version, 60);
  return version;
}

/**
 * Lançamentos em formato compacto: dicionários para os campos repetidos e uma lista por
 * linha [data, descrição, valor, tipo, categoria, conta, uso] (índices nos dicionários).
 * Cerca de metade do tamanho do formato com chaves.
 */
function compactTx_(list) {
  var dict = { t: [], c: [], a: [], u: [], sb: [] };
  var idx = { t: {}, c: {}, a: {}, u: {}, sb: {} };
  function id(k, v) {
    if (!(v in idx[k])) { idx[k][v] = dict[k].length; dict[k].push(v); }
    return idx[k][v];
  }
  // Campos opcionais no fim: 8º = subcategoria (índice, ou -1), 9º = fora da rotina
  // (1 = extraordinário, 2 = anual). Só vêm quando preenchidos.
  // Linha na planilha de cada lançamento, como diferença para o anterior (quase sempre 1: comprime bem).
  var ant = 0;
  var linhas = list.map(function (t) { var dl = (t.l || 0) - ant; ant = t.l || ant; return dl; });
  var rows = list.map(function (t) {
    var row = [t.d, t.s, t.v, id('t', t.t), id('c', t.c), id('a', t.a), id('u', t.u)];
    if (t.sb || t.x) row.push(t.sb ? id('sb', t.sb) : -1);
    if (t.x) row.push(t.x);
    return row;
  });
  return { f: 2, dict: dict, rows: rows, ld: linhas };
}

/** "Fora da rotina": 1 = extraordinário (gasto único), 2 = anual (IPVA, seguros…), 0 = do dia a dia. */
function foraDaRotina_(v) {
  var t = str_(v).trim().toLowerCase();
  if (!t) return 0;
  if (t.indexOf('anual') === 0) return 2;
  return t.indexOf('extra') === 0 ? 1 : 0;
}

/** Gastos anuais (aba Anuais): para guardar um pouco por mês e não estourar o mês em que vencem. */
function handleAnuais_() {
  if (!temAba_('Anuais')) return [];
  return rows_('Anuais').filter(function (r) { return str_(r['Item']) && str_(r['Ativo']).toLowerCase() !== 'não'; })
    .map(function (r) {
      return { item: str_(r['Item']), categoria: str_(r['Categoria']), valor: num_(r['Valor por ano']),
        mes: numOrNull_(r['Mes (vence)']), como: str_(r['Como paga']), obs: str_(r['Observacao']) };
    });
}

/**
 * Aplicado por mês: saldo das transferências que entram e saem das contas de investimento
 * (tipo Investimento ou Conta de investimento). Pagamento de fatura feito a partir delas entra
 * com sinal negativo, então dinheiro que só passou pela conta de investimento zera.
 */
function handleAportes_() {
  var tipos = {};
  rows_('Contas').forEach(function (a) { tipos[str_(a['Conta'])] = str_(a['Tipo']); });
  var porMes = {};
  lancamentos_().forEach(function (r) {
    if (r['Tipo'] !== 'Transferência') return;
    var tipo = tipos[str_(r['Conta'])];
    if (tipo !== 'Investimento' && tipo !== 'Conta de investimento') return;
    var m = ym_(r['Data']);
    var v = numOrNull_(r['Valor liquido']);
    porMes[m] = (porMes[m] || 0) + (v === null ? num_(r['Valor']) : v);
  });
  return Object.keys(porMes).sort().slice(-24).map(function (m) { return { mes: m, valor: Math.round(porMes[m] * 100) / 100 }; });
}

/**
 * Transferências, aplicações, resgates e ajustes de saldo dos últimos 13 meses (o snapshot só
 * manda receitas e despesas em tx). Servem só para a folha de cada conta: últimos movimentos e
 * saldo no começo de cada mês (base do rendimento x CDI). Formato: { t: [tipos], a: [contas],
 * rows: [[data, descrição, valor, tipo, conta]] }.
 */
function movimentosContas_() {
  var hoje = new Date();
  var desde = new Date(hoje.getFullYear(), hoje.getMonth() - 13, 1);
  var dict = { t: [], a: [] }, idx = { t: {}, a: {} };
  function id(k, v) {
    if (!(v in idx[k])) { idx[k][v] = dict[k].length; dict[k].push(v); }
    return idx[k][v];
  }
  var rows = [];
  lancamentos_().forEach(function (r) {
    var tipo = str_(r['Tipo']);
    if (!tipo || tipo === 'Receita' || tipo === 'Despesa' || r['Data'] < desde) return;
    var conta = str_(r['Conta']);
    if (!conta) return;
    var v = numOrNull_(r['Valor liquido']);
    if (v === null) v = num_(r['Valor']);
    rows.push([iso_(r['Data']), str_(r['Descricao']), Math.round(v * 100) / 100, id('t', tipo), id('a', conta)]);
  });
  return { t: dict.t, a: dict.a, rows: rows };
}

/** Lançamentos sempre no formato compacto (o app pede fmt 2 desde a 1.3.0). */
function buildSnapshot_() {
  var m = handleMonths_();
  var tx = lancamentos_()
    .filter(function (r) { return r['Tipo'] === 'Receita' || r['Tipo'] === 'Despesa'; })
    .map(function (r) {
      return { d: iso_(r['Data']), s: str_(r['Descricao']), v: Math.round(num_(r['Valor liquido']) * 100) / 100,
        t: str_(r['Tipo']), c: str_(r['Categoria']), a: str_(r['Conta']), u: str_(r['Uso']) || 'Comum', sb: str_(r['Subcategoria']), l: r.__linha,
        x: foraDaRotina_(r['Fora da rotina']) };
    });
  return {
    version: dataVersion_() + '-' + API_CODE_VERSION, geradoEm: new Date().toISOString(),
    months: m.months, current: m.current, tx: compactTx_(tx),
    accounts: handleAccounts_(), openFinance: infoOpenFinance_(), investments: handleInvestments_(), forecast: handleForecast_(),
    reimbursements: handleReimbursements_(), insights: handleInsights_(),
    categorias: handleCategoriesList_(),
    pagamentos: handlePaymentsList_(),
    perfil: handlePerfil_(),
    metas: handleMetas_(),
    anuais: handleAnuais_(),
    lembretes: handleLembretes_(),
    faturas: faturasOpenFinance_(),
    aportes: handleAportes_(),
    objetivos: handleObjetivos_(),
    mov: movimentosContas_(),
  };
}

/** Cache no servidor (CacheService), em pedaços de até ~50 mil caracteres (limite de 100 KB por chave). */
function cachedJson_(key, ttlSeconds, builder) {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get(key + ':n') || 0);
  if (n > 0) {
    var keys = [];
    for (var i = 0; i < n; i++) keys.push(key + ':' + i);
    var parts = cache.getAll(keys);
    if (keys.every(function (k) { return parts[k] !== undefined && parts[k] !== null; })) {
      return JSON.parse(keys.map(function (k) { return parts[k]; }).join(''));
    }
  }
  var obj = builder();
  var json = JSON.stringify(obj);
  var size = 50000, chunks = {}, count = Math.ceil(json.length / size);
  for (var j = 0; j < count; j++) chunks[key + ':' + j] = json.slice(j * size, (j + 1) * size);
  chunks[key + ':n'] = String(count);
  try { cache.putAll(chunks, ttlSeconds); } catch (e) { console.warn('Cache não gravado: ' + e); }
  return obj;
}

/**
 * Snapshot completo, com cache no servidor. Se o app mandar a versão que já tem
 * (params.since) e nada mudou, responde só { unchanged: true }: resposta mínima.
 */
function handleSnapshot_(params) {
  // A versão do código entra na versão: depois de implantar, o app baixa tudo de novo
  // (sem isso, ele seguia com os dados guardados no formato antigo até a planilha mudar).
  var v = dataVersion_() + '-' + API_CODE_VERSION;
  if (params && params.since && String(params.since) === v) return { unchanged: true, version: v };
  // A versão do código entra na chave: depois de implantar, nada do código antigo fica no cache.
  return cachedJson_('snap2:' + API_CODE_VERSION + ':' + v, 21600, buildSnapshot_);
}
