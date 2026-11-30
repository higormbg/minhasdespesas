/**
 * Minhas Despesas · Arquivador e rotinas
 *
 * Projeto Apps Script SEPARADO da API, de propósito: mover arquivos e copiar a planilha
 * exigem o escopo amplo do Drive. Mantendo isso fora da API, o web app continua só com
 * acesso à planilha (menor privilégio). Não é publicado como web app: não tem URL e só
 * roda pelos gatilhos, na conta do dono da planilha. Nunca apaga nada.
 *
 * Rotinas:
 *   arquivarProcessados  (de hora em hora) renomeia e move para 02 - Processados/AAAA-MM
 *                        os arquivos marcados como "Processado" na aba Arquivos.
 *   backupMensal         (dia 1, de madrugada) copia a planilha para 03 - Backups.
 *   verificarLembretes   (todo dia, 8h) no dia 1, e-mail com o resumo do mês que fechou e o
 *                        checklist dos extratos; 365 dias depois da última troca do SESSION_SECRET,
 *                        e-mail + aviso no app.
 *   Envio manual         Parametros › "Enviar resumo agora" = Sim: o próximo arquivarProcessados
 *                        (de hora em hora) manda o resumo do mês corrente e grava o resultado na célula.
 *
 * Propriedades do script (Configurações do projeto > Propriedades do script):
 *   SPREADSHEET_ID        ID da planilha "Minhas Despesas - Base de Dados"
 *   PASTA_ENTRADA_ID      ID da pasta "01 - Entrada"
 *   PASTA_PROCESSADOS_ID  ID da pasta "02 - Processados"
 *   PASTA_BACKUPS_ID      ID da pasta "03 - Backups"
 */

var ABA = 'Arquivos';
// Colunas da aba (1 = A)
var C_ID = 1, C_NOVO = 3, C_STATUS = 7, C_ARQUIVADO_EM = 8, C_OBS = 9;

var ROTINAS = ['arquivarProcessados', 'backupMensal', 'verificarLembretes'];

/**
 * Rode uma vez pelo editor (e de novo sempre que atualizar este código): autoriza,
 * recria os gatilhos, arquiva o que estiver pendente e faz o backup do mês se faltar.
 */
function instalar() {
  var cfg = config_(); // falha cedo se faltar alguma propriedade
  if (!cfg.backupsId) throw new Error('Propriedade do script ausente: PASTA_BACKUPS_ID');
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (ROTINAS.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('arquivarProcessados').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('backupMensal').timeBased().onMonthDay(1).atHour(3).create();
  ScriptApp.newTrigger('verificarLembretes').timeBased().everyDays(1).atHour(8).create();
  arquivarProcessados();
  backupMensal();
  Logger.log('Gatilhos criados: arquivar (1h), backup (dia 1), lembretes (diário 8h).');
}

function arquivarProcessados() {
  try { envioManualDoResumo_(); } catch (e) { console.warn('Envio manual do resumo: ' + e); }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    var cfg = config_();
    var sh = SpreadsheetApp.openById(cfg.sheetId).getSheetByName(ABA);
    if (!sh) throw new Error('Aba não encontrada: ' + ABA);
    var ultima = sh.getLastRow();
    if (ultima < 2) return;

    var linhas = sh.getRange(2, 1, ultima - 1, C_OBS).getValues();
    var destinoRaiz = DriveApp.getFolderById(cfg.processadosId);

    linhas.forEach(function (r, i) {
      if (String(r[C_STATUS - 1]).trim() !== 'Processado') return;
      var linha = i + 2;
      try {
        var id = String(r[C_ID - 1]).trim();
        if (!id) throw new Error('linha sem ID do arquivo');
        var arquivo = DriveApp.getFileById(id);
        var naEntrada = temPai_(arquivo, cfg.entradaId);
        var jaArquivado = !naEntrada && estaDentroDe_(arquivo, cfg.processadosId);
        if (!naEntrada && !jaArquivado) throw new Error('o arquivo não está na pasta 01 - Entrada');

        var nomeNovo = String(r[C_NOVO - 1]).trim();
        if (nomeNovo) arquivo.setName(nomeNovo);
        // Também organiza o que foi movido à mão para a raiz da 02: vai para a subpasta do mês.
        var destino = pastaDoMes_(destinoRaiz, nomeNovo);
        if (!temPai_(arquivo, destino.getId())) arquivo.moveTo(destino);

        sh.getRange(linha, C_STATUS, 1, 3).setValues([['Arquivado', new Date(), '']]);
      } catch (e) {
        sh.getRange(linha, C_STATUS, 1, 3).setValues([['Erro', new Date(), String(e && e.message || e)]]);
      }
    });
  } finally {
    lock.releaseLock();
  }
}

// ---------- Auxiliares ----------

function config_() {
  var p = PropertiesService.getScriptProperties();
  function req(k) {
    var v = p.getProperty(k);
    if (!v) throw new Error('Propriedade do script ausente: ' + k);
    return v.trim();
  }
  return {
    sheetId: req('SPREADSHEET_ID'), entradaId: req('PASTA_ENTRADA_ID'), processadosId: req('PASTA_PROCESSADOS_ID'),
    backupsId: (p.getProperty('PASTA_BACKUPS_ID') || '').trim() || null,
  };
}

/** Subpasta AAAA-MM dentro de 02 - Processados, criada se não existir. Sem prefixo de mês: fica na raiz da 02. */
function pastaDoMes_(raiz, nome) {
  var m = /^(\d{4}-\d{2})/.exec(nome || '');
  if (!m) return raiz;
  var it = raiz.getFoldersByName(m[1]);
  return it.hasNext() ? it.next() : raiz.createFolder(m[1]);
}

function temPai_(arquivo, pastaId) {
  var pais = arquivo.getParents();
  while (pais.hasNext()) if (pais.next().getId() === pastaId) return true;
  return false;
}

/** Verdadeiro se o arquivo está na pasta ou em uma subpasta direta dela (as de AAAA-MM). */
function estaDentroDe_(arquivo, pastaId) {
  var pais = arquivo.getParents();
  while (pais.hasNext()) {
    var pai = pais.next();
    if (pai.getId() === pastaId) return true;
    var avos = pai.getParents();
    while (avos.hasNext()) if (avos.next().getId() === pastaId) return true;
  }
  return false;
}

// ---------- Backup mensal ----------

/** Cópia da planilha em 03 - Backups, uma por mês (nome AAAA-MM_...). Cópias antigas ficam. */
function backupMensal() {
  var cfg = config_();
  if (!cfg.backupsId) throw new Error('Propriedade do script ausente: PASTA_BACKUPS_ID');
  var pasta = DriveApp.getFolderById(cfg.backupsId);
  var mes = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  var nome = mes + '_Minhas Despesas - Base de Dados (backup)';
  if (pasta.getFilesByName(nome).hasNext()) return;
  DriveApp.getFileById(cfg.sheetId).makeCopy(nome, pasta);
}

// ---------- Lembretes ----------

/**
 * Roda todo dia. Lê os parâmetros na aba Parametros (coluna D = nome, E = valor):
 *   "Última troca da chave de sessão"  data; 365 dias depois manda e-mail e põe um aviso no app.
 *   "Lembrete mensal de extratos"      Sim/Não; no dia 1 manda o e-mail.
 *   "E-mails do lembrete de extratos"  lista separada por vírgula (vazio = só o dono).
 * Cada lembrete é enviado uma vez só (marcado nas propriedades do script).
 */
function verificarLembretes() {
  var cfg = config_();
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var tz = Session.getScriptTimeZone();
  var props = PropertiesService.getScriptProperties();
  var dono = donoEmail_(ss);
  var hoje = new Date();

  var chave = parametro_(ss, 'Última troca da chave de sessão');
  if (chave instanceof Date) {
    var vence = new Date(chave.getTime());
    vence.setFullYear(vence.getFullYear() + 1);
    var marca = 'lembrete_chave_' + Utilities.formatDate(vence, tz, 'yyyy-MM-dd');
    if (hoje >= vence && !props.getProperty(marca)) {
      MailApp.sendEmail(dono, 'Minhas Despesas: hora de trocar a chave de sessão',
        'Faz um ano que a chave de sessão (SESSION_SECRET) foi trocada.\n\n' +
        '1. No projeto da API, rode generateSessionSecret e copie o valor que aparece no registro para a propriedade SESSION_SECRET.\n' +
        '2. Todos precisarão entrar de novo no app (é esperado).\n' +
        '3. Atualize a data em Parametros › "Última troca da chave de sessão".');
      avisoNoApp_(ss, 'vencimento', 'Hora de trocar a chave de segurança do app',
        'Faz um ano da última troca do SESSION_SECRET. O passo a passo foi por e-mail.');
      props.setProperty(marca, '1');
    }
  }

  var mensal = String(parametro_(ss, 'Lembrete mensal de extratos') || '').trim().toLowerCase();
  if (mensal === 'sim' && hoje.getDate() === 1) {
    var marcaMes = 'lembrete_extratos_' + Utilities.formatDate(hoje, tz, 'yyyy-MM');
    if (!props.getProperty(marcaMes)) {
      // Dia 1: resumo do mês que acabou de fechar + checklist dos extratos.
      var anterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
      enviarResumo_(ss, cfg, Utilities.formatDate(anterior, tz, 'yyyy-MM'), false);
      props.setProperty(marcaMes, '1');
    }
  }
}

/** Valor da aba Parametros pelo começo do nome na coluna D. */
function parametro_(ss, inicio) {
  var linhas = ss.getSheetByName('Parametros').getRange('D2:E60').getValues();
  for (var i = 0; i < linhas.length; i++) {
    if (String(linhas[i][0]).indexOf(inicio) === 0) return linhas[i][1];
  }
  return null;
}

/** Põe um aviso no topo da aba Insights e avisa o app que há dado novo (contador de edições). */
function avisoNoApp_(ss, tipo, titulo, texto) {
  var sh = ss.getSheetByName('Insights');
  sh.insertRowBefore(2);
  sh.getRange(2, 1, 1, 6).setValues([[new Date(), tipo, titulo, texto, '', 'Sim']]);
  delete LINHAS_['Insights'];
  var par = ss.getSheetByName('Parametros');
  var linhas = par.getRange('D2:D60').getValues();
  for (var i = 0; i < linhas.length; i++) {
    if (String(linhas[i][0]).indexOf('Edições manuais') === 0) {
      var cel = par.getRange(i + 2, 5);
      cel.setValue(Number(cel.getValue() || 0) + 1);
      return;
    }
  }
}


// ---------- Resumo mensal por e-mail ----------

var MESES_ = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
var APP_URL_ = 'https://higormbg.github.io/minhasdespesas/';

/** Parametros › "Enviar resumo agora" = Sim: manda o resumo do mês corrente e grava o resultado. */
function envioManualDoResumo_() {
  var cfg = config_();
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var cel = celulaParametro_(ss, 'Enviar resumo agora');
  if (!cel || String(cel.getValue()).trim().toLowerCase() !== 'sim') return;
  var tz = Session.getScriptTimeZone();
  try {
    var mes = Utilities.formatDate(new Date(), tz, 'yyyy-MM');
    var para = enviarResumo_(ss, cfg, mes, true);
    cel.setValue('Enviado ' + Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm') + ' para ' + para);
  } catch (e) {
    cel.setValue('Erro: ' + String(e && e.message || e).slice(0, 200));
  }
}

/**
 * E-mail do dono para avisos só dele. Session.getEffectiveUser exige o escopo
 * userinfo.email, que o manifesto não pede (pedir obrigaria a reautorizar os
 * gatilhos); então usa o primeiro endereço da lista de e-mails dos lembretes.
 */
function donoEmail_(ss) {
  var lista = String(parametro_(ss, 'E-mails do lembrete de extratos') || '').split(/[,;\s]+/).filter(Boolean);
  if (lista.length) return lista[0];
  try { return Session.getEffectiveUser().getEmail(); } catch (e) { return ''; }
}

/** Monta e envia o resumo do mês (AAAA-MM). Devolve a lista de destinatários. */
function enviarResumo_(ss, cfg, mes, parcial) {
  var para = String(parametro_(ss, 'E-mails do lembrete de extratos') || '').trim() || donoEmail_(ss);
  var r = dadosDoResumo_(ss, mes);
  var pasta = DriveApp.getFolderById(cfg.entradaId).getUrl();
  var nomeMes = MESES_[Number(mes.slice(5, 7)) - 1] + ' de ' + mes.slice(0, 4);
  var assunto = 'Minhas Despesas: resumo de ' + nomeMes + (parcial ? ' (parcial)' : '') + ' e extratos do mês';
  MailApp.sendEmail({ to: para, subject: assunto, htmlBody: htmlResumo_(r, nomeMes, parcial, pasta), body: textoResumo_(r, nomeMes, parcial, pasta), name: 'Minhas Despesas' });
  return para;
}

// Cada aba é lida uma vez por execução (o resumo usava o Previsto duas vezes, por exemplo).
var LINHAS_ = {};
function linhas_(ss, aba) {
  if (LINHAS_[aba]) return LINHAS_[aba];
  var v = ss.getSheetByName(aba).getDataRange().getValues();
  var cab = v.shift();
  LINHAS_[aba] = v.map(function (l) { var o = {}; cab.forEach(function (h, i) { o[h] = l[i]; }); return o; });
  return LINHAS_[aba];
}

function num_(v) { var n = Number(v); return isFinite(n) ? n : 0; }

function mesDe_(d, tz) { return d instanceof Date ? Utilities.formatDate(d, tz, 'yyyy-MM') : ''; }

function mesAntes_(mes, k) {
  var y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7)) - k;
  while (m < 1) { m += 12; y -= 1; }
  return y + '-' + (m < 10 ? '0' : '') + m;
}

function dadosDoResumo_(ss, mes) {
  var tz = Session.getScriptTimeZone();
  var tx = linhas_(ss, 'Lancamentos').filter(function (t) { return t['Data'] instanceof Date; });
  var doMes = tx.filter(function (t) { return mesDe_(t['Data'], tz) === mes; });
  var soma = function (xs) { return xs.reduce(function (s, t) { return s + num_(t['Valor liquido']); }, 0); };
  // Reembolso não é renda: abate as despesas (mesma regra do app).
  var reembolsos = soma(doMes.filter(function (t) { return t['Tipo'] === 'Receita' && t['Categoria'] === 'Reembolso'; }));
  // Venda de imóvel, doação recebida e receitas extraordinárias não são renda do mês.
  var receitas = soma(doMes.filter(function (t) {
    return t['Tipo'] === 'Receita' && ['Venda de imóvel', 'Doação recebida', 'Reembolso'].indexOf(t['Categoria']) < 0 && !String(t['Fora da rotina'] || '').trim();
  }));
  var despesas = -soma(doMes.filter(function (t) { return t['Tipo'] === 'Despesa'; })) - reembolsos;
  // Fora da rotina (coluna "Fora da rotina": Anual / Extraordinário): no total, fora das médias e metas.
  var fora = function (t) { return String(t['Fora da rotina'] || '').trim() !== ''; };
  var foraAnual = -soma(doMes.filter(function (t) { return t['Tipo'] === 'Despesa' && /^anual/i.test(String(t['Fora da rotina'] || '')); }));
  var foraExtra = -soma(doMes.filter(function (t) { return t['Tipo'] === 'Despesa' && /^extra/i.test(String(t['Fora da rotina'] || '')); }));
  var rendimentos = soma(doMes.filter(function (t) { return t['Tipo'] === 'Receita' && t['Categoria'] === 'Rendimentos'; }));
  var aporte = receitas - rendimentos - despesas;

  // Categorias do mês contra a média dos 3 meses anteriores.
  var porCat = {}, antes = {};
  var anteriores = [mesAntes_(mes, 1), mesAntes_(mes, 2), mesAntes_(mes, 3)];
  tx.forEach(function (t) {
    if (t['Tipo'] !== 'Despesa' || fora(t)) return;
    var m = mesDe_(t['Data'], tz), c = t['Categoria'] || 'Outros';
    if (m === mes) porCat[c] = (porCat[c] || 0) - num_(t['Valor liquido']);
    else if (anteriores.indexOf(m) >= 0) antes[c] = (antes[c] || 0) - num_(t['Valor liquido']) / 3;
  });
  var categorias = Object.keys(porCat).map(function (c) { return { nome: c, valor: porCat[c], media: antes[c] || 0 }; })
    .filter(function (c) { return c.valor > 0; }).sort(function (a, b) { return b.valor - a.valor; }).slice(0, 6);

  // Patrimônio: investimentos + contas conferidas (fora as de investimento) − faturas.
  var investido = linhas_(ss, 'Investimentos').reduce(function (s, i) { return s + (i['ID'] ? num_(i['Saldo bruto']) : 0); }, 0);
  var contas = linhas_(ss, 'Contas').filter(function (a) { return a['Conta'] && a['Ativa'] !== 'Não'; });
  var emContas = 0, faturas = [];
  contas.forEach(function (a) {
    var saldo = a['Saldo conferido'];
    if (saldo === '' || saldo === null || !isFinite(Number(saldo))) return;
    if (a['Tipo'] === 'Investimento' || a['Tipo'] === 'Conta de investimento') return;
    emContas += Number(saldo);
    if (a['Tipo'] === 'Cartão de crédito' && Number(saldo) < 0) faturas.push({ nome: a['Conta'], valor: -Number(saldo), dia: num_(a['Dia vencimento']) });
  });

  // Contas do próximo mês (Previsto fora do cartão) e faturas abertas.
  var prox = mesAntes_(mes, -1);
  var tipoConta = {};
  contas.forEach(function (a) { tipoConta[a['Conta']] = a['Tipo']; });
  var previsto = linhas_(ss, 'Previsto').filter(function (p) {
    return String(p['Mes']) === prox && p['Tipo'] === 'Despesa' && tipoConta[p['Conta']] !== 'Cartão de crédito';
  }).map(function (p) { return { nome: p['Descricao'], valor: Math.abs(num_(p['Valor considerado'])), dia: num_(p['Dia']) }; })
    .sort(function (a, b) { return a.dia - b.dia; });
  var receitasPrevistas = linhas_(ss, 'Previsto').filter(function (p) { return String(p['Mes']) === prox && p['Tipo'] === 'Receita'; })
    .reduce(function (s, p) { return s + num_(p['Valor considerado']); }, 0);

  var metas = metasDoResumo_(ss, tx, contas, mes, tz, fora);
  var anuais = ss.getSheetByName('Anuais') ? linhas_(ss, 'Anuais').filter(function (a) { return a['Item'] && a['Ativo'] !== 'Não'; }) : [];
  var mesNum = Number(prox.slice(5, 7));
  var proxAnuais = anuais.filter(function (a) { var m = num_(a['Mes (vence)']); return m && ((m - mesNum + 12) % 12) <= 1; })
    .map(function (a) { return { nome: a['Item'], valor: num_(a['Valor por ano']), mes: num_(a['Mes (vence)']) }; });
  var provisao = anuais.reduce(function (s, a) { return s + num_(a['Valor por ano']); }, 0) / 12;

  var insights = linhas_(ss, 'Insights').filter(function (i) { return i['Titulo'] && i['Ativo'] !== 'Não'; }).slice(0, 3);
  var titulares = {};
  contas.filter(function (a) { return a['Ultima carga'] && a['Tipo'] !== 'FGTS'; })
    .forEach(function (a) { var t = a['Titular'] || 'Conjunta'; (titulares[t] = titulares[t] || []).push(a['Conta']); });

  return {
    receitas: receitas, despesas: despesas, saldo: receitas - despesas, poupanca: receitas ? (receitas - despesas) / receitas : null,
    rendimentos: rendimentos, aporte: aporte, meta: num_(parametro_(ss, 'Meta de aporte mensal')),
    categorias: categorias, patrimonio: investido + emContas, investido: investido,
    previsto: previsto, receitasPrevistas: receitasPrevistas, faturas: faturas, insights: insights,
    titulares: titulares, prox: prox,
    metas: metas, foraAnual: foraAnual, foraExtra: foraExtra, provisao: provisao, proxAnuais: proxAnuais,
  };
}

/**
 * Metas do mês como no app (padrão: data de pagamento — compra no cartão conta no mês em que
 * a fatura vence). Gastos fora da rotina não entram. Sem a aba Metas, lista vazia.
 */
function metasDoResumo_(ss, tx, contas, mes, tz, fora) {
  var sh = ss.getSheetByName('Metas');
  if (!sh) return [];
  var cartoes = {};
  contas.forEach(function (a) {
    if (a['Tipo'] === 'Cartão de crédito' && num_(a['Dia vencimento'])) cartoes[a['Conta']] = { V: num_(a['Dia vencimento']), F: num_(a['Dia fechamento']) };
  });
  var mesPag = function (t) {
    var c = cartoes[t['Conta']], d = t['Data'];
    if (!c) return mesDe_(d, tz);
    var F = c.F || ((c.V - 8 + 30) % 30 || 30);
    var y = Number(Utilities.formatDate(d, tz, 'yyyy')), m = Number(Utilities.formatDate(d, tz, 'M')), dia = Number(Utilities.formatDate(d, tz, 'd'));
    if (dia >= F) m += 1;
    if (c.V <= F) m += 1;
    while (m > 12) { m -= 12; y += 1; }
    return y + '-' + (m < 10 ? '0' : '') + m;
  };
  var doMes = tx.filter(function (t) { return t['Tipo'] === 'Despesa' && !fora(t) && mesPag(t) === mes; });
  return linhas_(ss, 'Metas').filter(function (m) {
    var desde = m['Desde'] instanceof Date ? Utilities.formatDate(m['Desde'], tz, 'yyyy-MM') : '';
    return m['Meta'] && String(m['Ativa']).toLowerCase() !== 'não' && (!desde || desde <= mes);
  }).map(function (m) {
    var cats = String(m['Categorias'] || '').split(';').map(function (c) { return c.trim(); });
    var uso = String(m['Uso'] || 'Todos');
    var gasto = -doMes.filter(function (t) { return cats.indexOf(t['Categoria']) >= 0 && (uso === 'Todos' || (t['Uso'] || 'Comum') === uso); })
      .reduce(function (s, t) { return s + num_(t['Valor liquido']); }, 0);
    return { nome: String(m['Meta']), valor: num_(m['Valor mensal']), gasto: gasto, pessoal: uso !== 'Todos' && uso !== 'Comum' };
  }).filter(function (m) { return m.valor > 0 || m.gasto > 0.004; });
}

function brl_(v) {
  var neg = v < 0, n = Math.round(Math.abs(v));
  var s = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '−' : '') + 'R$ ' + s;
}
function pct_(v) { return v === null || !isFinite(v) ? '—' : Math.round(v * 100) + '%'; }
function esc_(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

function htmlResumo_(r, nomeMes, parcial, pasta) {
  var cor = function (v) { return v >= 0 ? '#256f3a' : '#aa0808'; };
  var linha = function (a, b, estilo) { return '<tr><td style="padding:6px 0;color:#556b82">' + a + '</td><td style="padding:6px 0;text-align:right;font-weight:600;' + (estilo || '') + '">' + b + '</td></tr>'; };
  var cartao = function (titulo, corpo) { return '<div style="background:#fff;border:1px solid #e5e8eb;border-radius:12px;padding:16px;margin:12px 0"><div style="font-size:15px;font-weight:700;margin-bottom:8px;color:#1d2d3e">' + titulo + '</div>' + corpo + '</div>'; };
  var h = '<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f5f6f7;padding:16px;color:#1d2d3e;max-width:560px;margin:auto">';
  h += '<div style="font-size:20px;font-weight:700;margin:4px 0">Resumo de ' + esc_(nomeMes) + (parcial ? ' <span style="font-size:13px;color:#556b82;font-weight:400">(até hoje)</span>' : '') + '</div>';
  h += cartao('O mês', '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
    linha('Receitas', brl_(r.receitas), 'color:#256f3a') + linha('Despesas', brl_(r.despesas)) +
    linha('Saldo', brl_(r.saldo), 'color:' + cor(r.saldo)) + linha('Taxa de poupança', pct_(r.poupanca)) + '</table>');
  var metaTxt = r.meta ? linha('Meta de aporte', brl_(r.meta)) + linha('Diferença', brl_(r.aporte - r.meta), 'color:' + cor(r.aporte - r.meta)) : '';
  h += cartao('Aporte (sem rendimentos)', '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
    linha('Sobrou da renda do trabalho', brl_(r.aporte), 'color:' + cor(r.aporte)) + metaTxt +
    linha('Rendimentos dos investimentos', brl_(r.rendimentos)) + '</table>');
  if (r.metas && r.metas.length) {
    var casal = r.metas.filter(function (m) { return !m.pessoal && m.valor > 0; });
    var dentro = casal.filter(function (m) { return m.gasto <= m.valor; }).length;
    h += cartao('Metas do mês · ' + dentro + ' de ' + casal.length + ' dentro', '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
      r.metas.map(function (m) {
        var passou = m.valor ? m.gasto > m.valor : m.gasto > 0;
        return linha(esc_(m.nome) + (m.valor ? '' : ' (sem dono)'), brl_(m.gasto) + (m.valor ? ' <span style="color:#556b82;font-weight:400">de ' + brl_(m.valor) + '</span>' : ''), passou ? 'color:#aa0808' : '');
      }).join('') + '</table>' +
      '<div style="font-size:12px;color:#556b82;margin-top:6px">Pela data de pagamento (compra no cartão conta no mês da fatura). Anuais e extraordinários ficam fora.</div>');
  }
  if (r.foraAnual || r.foraExtra || r.provisao) {
    h += cartao('Gastos anuais e extraordinários', '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
      (r.foraAnual ? linha('Anuais pagos no mês', brl_(r.foraAnual)) : '') + (r.foraExtra ? linha('Extraordinários no mês', brl_(r.foraExtra)) : '') +
      (r.provisao ? linha('Guardar por mês para os anuais', brl_(r.provisao)) : '') +
      (r.proxAnuais || []).map(function (a) { return linha('Vence em ' + MESES_[a.mes - 1] + ': ' + esc_(a.nome), brl_(a.valor)); }).join('') + '</table>');
  }
  h += cartao('Maiores gastos', '<table style="width:100%;border-collapse:collapse;font-size:14px">' + r.categorias.map(function (c) {
    var d = c.media ? (c.valor - c.media) / c.media : null;
    var tag = d === null ? '' : ' <span style="font-size:12px;color:' + (d > 0.1 ? '#aa0808' : d < -0.1 ? '#256f3a' : '#556b82') + '">' + (d > 0 ? '+' : '') + Math.round(d * 100) + '% vs média</span>';
    return linha(esc_(c.nome) + tag, brl_(c.valor));
  }).join('') + '</table>');
  var prox = MESES_[Number(r.prox.slice(5, 7)) - 1];
  h += cartao('Contas de ' + prox, '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
    r.faturas.map(function (f) { return linha('Fatura ' + esc_(f.nome.replace(/ Cart[aã]o$/i, '')) + (f.dia ? ' · dia ' + f.dia : ''), brl_(f.valor)); }).join('') +
    r.previsto.map(function (p) { return linha(esc_(p.nome) + (p.dia ? ' · dia ' + p.dia : ''), brl_(p.valor)); }).join('') +
    linha('Receitas previstas', brl_(r.receitasPrevistas), 'color:#256f3a') + '</table>' +
    '<div style="font-size:12px;color:#556b82;margin-top:6px">Faturas pelo último saldo conferido; gastos novos no cartão ainda não entram.</div>');
  h += cartao('Patrimônio', '<div style="font-size:22px;font-weight:700">' + brl_(r.patrimonio) + '</div><div style="font-size:12px;color:#556b82">investimentos, contas e FGTS, menos faturas (saldos conferidos)</div>');
  if (r.insights.length) h += cartao('Insights', r.insights.map(function (i) { return '<div style="margin:8px 0"><div style="font-weight:600;font-size:14px">' + esc_(i['Titulo']) + '</div><div style="font-size:13px;color:#556b82">' + esc_(i['Texto']) + '</div></div>'; }).join(''));
  h += cartao('Extratos do mês', '<div style="font-size:14px">Exportem extratos e faturas e coloquem na pasta <a href="' + pasta + '">01 - Entrada</a>. Depois é só pedir ao Claude: "processa a Entrada".</div>' +
    Object.keys(r.titulares).sort().map(function (t) { return '<div style="font-size:13px;margin-top:8px"><b>' + esc_(t) + ':</b> ' + r.titulares[t].map(esc_).join(', ') + '</div>'; }).join(''));
  h += '<div style="text-align:center;margin:16px 0"><a href="' + APP_URL_ + '#/analise" style="background:#0064d9;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px">Abrir a Análise no app</a></div>';
  h += '<div style="font-size:11px;color:#8396a8;text-align:center">E-mail automático do Minhas Despesas. Para mudar quem recebe, edite Parametros › E-mails do lembrete de extratos.</div></div>';
  return h;
}

function textoResumo_(r, nomeMes, parcial, pasta) {
  return 'Resumo de ' + nomeMes + (parcial ? ' (até hoje)' : '') + '\n\n' +
    'Receitas: ' + brl_(r.receitas) + '\nDespesas: ' + brl_(r.despesas) + '\nSaldo: ' + brl_(r.saldo) + '\nTaxa de poupança: ' + pct_(r.poupanca) + '\n' +
    'Aporte (sem rendimentos): ' + brl_(r.aporte) + (r.meta ? ' · meta ' + brl_(r.meta) : '') + '\n' +
    (r.metas && r.metas.length ? 'Metas: ' + r.metas.map(function (m) { return m.nome + ' ' + brl_(m.gasto) + (m.valor ? '/' + brl_(m.valor) : ''); }).join('; ') + '\n' : '') +
    (r.foraAnual || r.foraExtra ? 'Fora da rotina: anuais ' + brl_(r.foraAnual) + ', extraordinários ' + brl_(r.foraExtra) + '\n' : '') +
    'Patrimônio: ' + brl_(r.patrimonio) + '\n\n' +
    'Extratos do mês: coloquem na pasta 01 - Entrada (' + pasta + ') e peçam ao Claude "processa a Entrada".\n\n' + APP_URL_;
}

/** Célula (coluna E) do parâmetro cujo nome (coluna D) começa com o texto. */
function celulaParametro_(ss, inicio) {
  var sh = ss.getSheetByName('Parametros');
  var nomes = sh.getRange('D2:D60').getValues();
  for (var i = 0; i < nomes.length; i++) if (String(nomes[i][0]).indexOf(inicio) === 0) return sh.getRange(i + 2, 5);
  return null;
}
