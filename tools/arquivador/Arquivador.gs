/**
 * Minhas Despesas · Arquivador
 *
 * Projeto Apps Script SEPARADO da API, de propósito: mover e renomear arquivos
 * exige o escopo amplo do Drive. Mantendo isso fora da API, o web app continua
 * só com acesso à planilha (menor privilégio).
 *
 * O que faz, a cada hora:
 *   1. Lê a aba "Arquivos" da planilha.
 *   2. Para cada linha com Status = "Processado":
 *      - confere que o arquivo está na pasta 01 - Entrada (ou já na 02);
 *      - renomeia para "Nome novo";
 *      - move para 02 - Processados / AAAA-MM (prefixo do nome novo).
 *   3. Marca a linha como "Arquivado" (ou "Erro", com o motivo).
 *
 * Nunca apaga nada. Não é publicado como web app: não tem URL e só roda pelo gatilho.
 *
 * Propriedades do script (Configurações do projeto > Propriedades do script):
 *   SPREADSHEET_ID        ID da planilha "Minhas Despesas - Base de Dados"
 *   PASTA_ENTRADA_ID      ID da pasta "01 - Entrada"
 *   PASTA_PROCESSADOS_ID  ID da pasta "02 - Processados"
 */

var ABA = 'Arquivos';
// Colunas da aba (1 = A)
var C_ID = 1, C_NOVO = 3, C_STATUS = 7, C_ARQUIVADO_EM = 8, C_OBS = 9;

/** Rode uma vez pelo editor: autoriza, cria o gatilho de hora em hora e já arquiva o que estiver pendente. */
function instalar() {
  config_(); // falha cedo se faltar alguma propriedade
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'arquivarProcessados') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('arquivarProcessados').timeBased().everyHours(1).create();
  arquivarProcessados();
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
  return { sheetId: req('SPREADSHEET_ID'), entradaId: req('PASTA_ENTRADA_ID'), processadosId: req('PASTA_PROCESSADOS_ID') };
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
