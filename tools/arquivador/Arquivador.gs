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
 *   verificarLembretes   (todo dia, 8h) e-mail no dia 1 com o lembrete dos extratos e,
 *                        365 dias depois da última troca do SESSION_SECRET, e-mail + aviso no app.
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
  var dono = Session.getEffectiveUser().getEmail();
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
      var lista = String(parametro_(ss, 'E-mails do lembrete de extratos') || '').trim() || dono;
      var pasta = DriveApp.getFolderById(cfg.entradaId).getUrl();
      MailApp.sendEmail(lista, 'Minhas Despesas: extratos do mês',
        'Dia de exportar os extratos e faturas do mês e colocar na pasta 01 - Entrada:\n' + pasta + '\n\n' +
        'Depois é só pedir ao Claude: "processa a Entrada".');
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

