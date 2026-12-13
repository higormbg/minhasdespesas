/**
 * Funções de manutenção, rodadas manualmente no editor do Apps Script.
 * Não fazem parte da API (não estão em HANDLERS) e não imprimem segredos.
 */

/** Confere a configuração e pede as autorizações necessárias (planilha e chamadas externas). */
function setupCheck() {
  var keys = ['GOOGLE_CLIENT_ID', 'ALLOWED_EMAILS', 'SPREADSHEET_ID', 'SESSION_SECRET', 'SESSION_VERSION'];
  var props = PropertiesService.getScriptProperties();
  keys.forEach(function (k) { Logger.log('%s: %s', k, props.getProperty(k) ? 'ok' : 'FALTANDO'); });
  Logger.log('E-mails autorizados: %s', allowedEmails_().length);
  Logger.log('Tamanho do segredo: %s caracteres (mínimo recomendado: 64)', prop_('SESSION_SECRET').length);

  var ss = ss_();
  Logger.log('Planilha: %s', ss.getName());
  ['Lancamentos', 'Contas', 'Previsto', 'Auditoria'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    Logger.log('Aba %s: %s', n, sh ? (sh.getLastRow() - 1) + ' linhas' : 'NÃO ENCONTRADA');
  });

  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=teste', { muteHttpExceptions: true });
  Logger.log('Endpoint do Google acessível: %s (400 é o esperado para um token de teste)', res.getResponseCode());
}

/** Invalida todas as sessões abertas (celular perdido, retirar acesso). */
function revokeAllSessions() {
  var props = PropertiesService.getScriptProperties();
  var v = Number(props.getProperty('SESSION_VERSION') || '1') + 1;
  props.setProperty('SESSION_VERSION', String(v));
  Logger.log('SESSION_VERSION agora é %s. Todos precisarão entrar de novo.', v);
}

/** Mantém o cache do snapshot sempre pronto: abrir o app fica rápido mesmo depois de uma carga nova. */
function warmCache() {
  handleSnapshot_({ fmt: 2 });
  // Notificação do termômetro do dia (Push.gs), depois que a rotina escreve a frase.
  try { avisarTermometro_(); } catch (e) { console.warn('Aviso do termômetro: ' + e); }
}

/** Rodar uma vez no editor: cria o gatilho que aquece o cache a cada 30 minutos. */
function installWarmTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'warmCache'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('warmCache').timeBased().everyMinutes(30).create();
  warmCache();
  Logger.log('Gatilho criado: warmCache a cada 30 minutos. Cache aquecido agora.');
}

/**
 * Gatilho de edição da planilha: soma 1 em Parametros!E10 a cada edição feita à mão.
 * Assim o app percebe a mudança mesmo sem uma carga nova do Claude.
 * (Gravações feitas por API não disparam este gatilho.)
 */
function marcarEdicaoManual(e) {
  var sh = sheet_('Parametros');
  if (e && e.range && e.range.getSheet().getName() === 'Parametros' && e.range.getA1Notation() === 'E10') return;
  var cel = sh.getRange('E10');
  cel.setValue(Number(cel.getValue() || 0) + 1);
  CacheService.getScriptCache().remove(VERSION_CACHE_KEY); // o app vê a edição na próxima conferência
}

/** Rodar uma vez no editor: cria o gatilho de edição da planilha. */
function installEditTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'marcarEdicaoManual'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('marcarEdicaoManual').forSpreadsheet(prop_('SPREADSHEET_ID')).onEdit().create();
  Logger.log('Gatilho criado: edições manuais na planilha passam a atualizar o app.');
}

/** Atalho: instala os dois gatilhos (cache a cada 30 min e edição manual). */
function instalarGatilhos() {
  installWarmTrigger();
  installEditTrigger();
}

/** Rodar uma vez no editor (1.4.0): autoriza o envio de e-mail e manda um alerta de teste. */
function testarAlerta() {
  CacheService.getScriptCache().remove('alert:' + Utilities.base64EncodeWebSafe('teste@exemplo.com').slice(0, 200));
  alertDeniedLogin_('teste@exemplo.com');
  Logger.log('Alerta de teste enviado. Confira o e-mail e a aba Auditoria (linha "auth.negado").');
}
