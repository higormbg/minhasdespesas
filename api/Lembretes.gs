/**
 * Lembretes de vencimento (aba Lembretes): seguros, impostos, assinaturas anuais, renovações
 * de acesso (chave do app, deploy, Open Finance). O app mostra no Início o que vence no mês ou
 * dentro do aviso, com "Já fiz"; ao marcar, a data pula para o próximo ciclo (Repete, em meses).
 *
 * Colunas: ID, Lembrete, Tipo, Vence em, Repete (meses), Avisar (dias antes), Valor, Como fazer,
 * Ativo, Feito em, Feito por, Vencimento anterior (para desfazer).
 */
var ABA_LEMBRETES = 'Lembretes';
var LEMB_COL = { id: 1, vence: 4, repete: 5, ativo: 9, feitoEm: 10, feitoPor: 11, anterior: 12 };

function handleLembretes_() {
  if (!temAba_(ABA_LEMBRETES)) return [];
  return rows_(ABA_LEMBRETES)
    .filter(function (r) { return str_(r['ID']) && str_(r['Lembrete']) && str_(r['Ativo']).toLowerCase() !== 'não'; })
    .map(function (r) {
      return {
        id: str_(r['ID']), item: str_(r['Lembrete']), tipo: str_(r['Tipo']),
        vence: r['Vence em'] instanceof Date ? iso_(r['Vence em']) : null,
        repete: num_(r['Repete (meses)']), avisar: numOrNull_(r['Avisar (dias antes)']),
        valor: numOrNull_(r['Valor']), como: str_(r['Como fazer']),
        feitoEm: r['Feito em'] instanceof Date ? iso_(r['Feito em']) : null,
        feitoPor: str_(r['Feito por']).split('@')[0],
        anterior: r['Vencimento anterior'] instanceof Date ? iso_(r['Vencimento anterior']) : null,
      };
    });
}

/** Soma meses mantendo o dia (31/01 + 1 mês = 28 ou 29/02). */
function somaMeses_(d, meses) {
  var alvo = new Date(d.getFullYear(), d.getMonth() + meses, 1, 12);
  var ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(d.getDate(), ultimo));
  return alvo;
}

/**
 * "Já fiz" / "Desfazer". O app manda a data de vencimento que está vendo: se a planilha já mudou
 * (toque duplo, outro aparelho), nada acontece.
 */
function handleLembreteMark_(p, email) {
  rateLimit_('write:' + email, 30);
  p = p || {};
  var id = String(p.id || '');
  var vistoVence = String(p.vence || '');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(vistoVence)) throw apiError_('INVALID', 'Lembrete inválido.');
  var feito = p.feito !== false;

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var linha, depois;
  try {
    var sh = sheet_(ABA_LEMBRETES);
    var last = sh.getLastRow();
    var ids = last > 1 ? sh.getRange(2, LEMB_COL.id, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var idx = ids.indexOf(id);
    if (idx === -1) throw apiError_('INVALID', 'Lembrete não encontrado.');
    linha = idx + 2;
    var r = sh.getRange(linha, 1, 1, LEMB_COL.anterior).getValues()[0];
    var vence = r[LEMB_COL.vence - 1];
    if (!(vence instanceof Date) || iso_(vence) !== vistoVence) return { ok: true, semMudanca: true };
    var repete = Math.max(0, Math.round(num_(r[LEMB_COL.repete - 1])));
    var anterior = r[LEMB_COL.anterior - 1];

    if (feito) {
      if (repete === 0 && r[LEMB_COL.feitoEm - 1] instanceof Date) return { ok: true, semMudanca: true };
      var nova = repete ? somaMeses_(vence, repete) : vence;
      sh.getRange(linha, LEMB_COL.vence).setValue(nova);
      sh.getRange(linha, LEMB_COL.feitoEm, 1, 3).setValues([[new Date(), email, vence]]);
      depois = 'Feito; próximo ' + iso_(nova);
    } else {
      if (!(anterior instanceof Date) && !(r[LEMB_COL.feitoEm - 1] instanceof Date)) return { ok: true, semMudanca: true };
      if (anterior instanceof Date) sh.getRange(linha, LEMB_COL.vence).setValue(anterior);
      sh.getRange(linha, LEMB_COL.feitoEm, 1, 3).setValues([['', '', '']]);
      depois = 'Desfeito; vence ' + iso_(anterior instanceof Date ? anterior : vence);
    }
    var par = sheet_('Parametros').getRange('E10');
    par.setValue(Number(par.getValue() || 0) + 1);
    CacheService.getScriptCache().remove(VERSION_CACHE_KEY);
  } finally {
    lock.releaseLock();
  }
  audit_(email, feito ? 'lembrete.feito' : 'lembrete.desfeito', ABA_LEMBRETES, linha, vistoVence, depois);
  return { ok: true };
}

/**
 * Cria ou atualiza um lembrete automático (ex.: autorização do Open Finance). Se a data mudou
 * (renovou), o "feito" anterior é limpo. Roda nos gatilhos, sem o lock da API.
 */
function lembreteAutomatico_(id, titulo, tipo, vence, como) {
  var sh = ss_().getSheetByName(ABA_LEMBRETES);
  if (!sh || !(vence instanceof Date) || isNaN(vence.getTime())) return;
  var last = sh.getLastRow();
  var ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var idx = ids.indexOf(id);
  var dia = new Date(vence.getFullYear(), vence.getMonth(), vence.getDate(), 12);
  if (idx === -1) {
    sh.getRange(last + 1, 1, 1, 12).setValues([[id, titulo, tipo, dia, 0, 30, '', como, 'Sim', '', '', '']]);
    sh.getRange(last + 1, 4).setNumberFormat('dd/MM/yyyy');
    return;
  }
  if (String(sh.getRange(idx + 2, 2).getValue()) !== titulo) sh.getRange(idx + 2, 2).setValue(titulo);
  var atual = sh.getRange(idx + 2, 4).getValue();
  if (atual instanceof Date && iso_(atual) === iso_(dia)) return;
  sh.getRange(idx + 2, 4).setValue(dia);
  sh.getRange(idx + 2, LEMB_COL.feitoEm, 1, 3).setValues([['', '', '']]);
}
