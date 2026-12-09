/**
 * Avisos diários por e-mail. Rodam dentro de verificarLembretes (todo dia, 8h), sem gatilho novo.
 * Parametros › "Avisos diários por e-mail" = Sim liga. Vai um e-mail só por dia, e só quando há
 * algo novo para avisar:
 *   - conta do Previsto (fora do cartão), fatura de cartão ou lembrete: quando faltam até 2 dias,
 *     no dia do vencimento e, se ainda não aparece como pago, no dia seguinte;
 *   - meta do mês (visão por pagamento, como no app) que passou de 90% e depois de 100%.
 * Cada etapa de cada aviso sai uma vez só: a marca fica nas propriedades do script e é apagada
 * depois de 60 dias.
 */

var AVISO_DIAS_ANTES_ = 2;
var AVISO_PREFIXO_ = 'aviso|';

/** Chamado por verificarLembretes. Devolve quantos avisos foram enviados (null = desligado). */
function avisosDiarios_(ss, tz, hoje, props) {
  var liga = String(parametro_(ss, 'Avisos diários por e-mail') || '').trim().toLowerCase();
  if (liga !== 'sim') return null;
  var hojeIso = Utilities.formatDate(hoje, tz, 'yyyy-MM-dd');
  var marcas = props.getProperties();
  var r = avisosDoDia_(dadosDosAvisos_(ss, tz, hojeIso), hojeIso, marcas);
  if (r.itens.length) {
    var para = String(parametro_(ss, 'E-mails do lembrete de extratos') || '').trim() || donoEmail_(ss);
    MailApp.sendEmail({ to: para, subject: assuntoAvisos_(r.itens), htmlBody: htmlAvisos_(r.itens), body: textoAvisos_(r.itens), name: 'Minhas Despesas' });
  }
  // Marca só depois de enviar: se o e-mail falhar, o aviso sai no dia seguinte.
  var novas = {};
  r.marcar.forEach(function (k) { novas[k] = hojeIso; });
  if (r.marcar.length) props.setProperties(novas);
  var limite = isoMaisDias_(hojeIso, -60);
  Object.keys(marcas).forEach(function (k) {
    if (k.indexOf(AVISO_PREFIXO_) === 0 && String(marcas[k]) < limite) props.deleteProperty(k);
  });
  return r.itens.length;
}

// ---------- Datas (texto AAAA-MM-DD, sem fuso) ----------

function pad2Aviso_(n) { return (n < 10 ? '0' : '') + n; }
function diasNoMesAviso_(ym) { return new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate(); }
function dataNoMes_(ym, dia) { return ym + '-' + pad2Aviso_(Math.min(dia, diasNoMesAviso_(ym))); }
function msIso_(iso) { return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))); }
function diasEntre_(de, ate) { return Math.round((msIso_(ate) - msIso_(de)) / 86400000); }
function isoMaisDias_(iso, n) { var d = new Date(msIso_(iso) + n * 86400000); return d.getUTCFullYear() + '-' + pad2Aviso_(d.getUTCMonth() + 1) + '-' + pad2Aviso_(d.getUTCDate()); }
function mesMais_(ym, k) {
  var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) + k;
  while (m < 1) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  return y + '-' + pad2Aviso_(m);
}

// ---------- Leitura da planilha ----------

function isoDe_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  var m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(v || ''));
  return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
}

function dadosDosAvisos_(ss, tz, hojeIso) {
  var aba = function (nome) { return ss.getSheetByName(nome) ? linhas_(ss, nome) : []; };
  var contas = aba('Contas').filter(function (a) { return a['Conta'] && a['Ativa'] !== 'Não'; });
  var mes = hojeIso.slice(0, 7);

  // Metas do mês como no e-mail do dia 1 (e no app): compra no cartão conta no mês da fatura.
  var mesPag = mesPagamento_(contas, tz);
  var tx = aba('Lancamentos').filter(function (t) { return t['Data'] instanceof Date; }).map(function (t) { return { t: t, m: mesPag(t) }; });
  var fora = function (t) { return String(t['Fora da rotina'] || '').trim() !== ''; };
  var metas = metasDoResumo_(ss, tx, mes, tz, fora);

  return {
    mes: mes,
    contas: contas.map(function (a) {
      var saldo = a['Saldo conferido'];
      return {
        conta: String(a['Conta']), tipo: String(a['Tipo'] || ''), diaVencimento: num_(a['Dia vencimento']) || null,
        saldo: saldo === '' || saldo === null || !isFinite(Number(saldo)) ? null : Number(saldo), saldoEm: isoDe_(a['Saldo em'], tz),
      };
    }),
    previsto: aba('Previsto').map(function (p) {
      return {
        id: String(p['ID'] || ''), mes: p['Mes'] instanceof Date ? Utilities.formatDate(p['Mes'], tz, 'yyyy-MM') : String(p['Mes'] || '').slice(0, 7),
        dia: num_(p['Dia']) || null, descricao: String(p['Descricao'] || ''), tipo: String(p['Tipo'] || ''), conta: String(p['Conta'] || ''),
        valor: Math.abs(num_(p['Valor considerado'])), status: String(p['Status'] || ''),
      };
    }),
    faturas: aba('Faturas OF').filter(function (f) { return f['Cartao'] && f['Vencimento']; }).map(function (f) {
      return { conta: String(f['Cartao']), vence: isoDe_(f['Vencimento'], tz), total: f['Total'] === '' ? null : num_(f['Total']), pago: num_(f['Pago']) };
    }),
    pagos: aba('Pagamentos').map(function (p) { return String(p['Chave'] || ''); }).filter(String),
    lembretes: aba('Lembretes').filter(function (l) { return l['ID'] && l['Lembrete'] && String(l['Ativo']).toLowerCase() !== 'não'; }).map(function (l) {
      return { id: String(l['ID']), item: String(l['Lembrete']), vence: isoDe_(l['Vence em'], tz), valor: l['Valor'] === '' ? null : num_(l['Valor']) || null };
    }),
    metas: metas.simulacao ? [] : metas.lista,
  };
}

// ---------- O que avisar hoje (sem planilha: testável) ----------

/**
 * Contas, faturas e lembretes perto do vencimento e metas que passaram de 90% ou 100%.
 * `marcas`: propriedades do script (o que já foi avisado). Devolve os itens e as marcas novas.
 */
function avisosDoDia_(d, hojeIso, marcas) {
  var pagos = {};
  (d.pagos || []).forEach(function (k) { pagos[k] = true; });
  var tipo = {};
  d.contas.forEach(function (a) { tipo[a.conta] = a.tipo; });
  var meses = [mesMais_(d.mes, -1), d.mes, mesMais_(d.mes, 1)];
  var contas = [];

  // Previsto fora do cartão (no cartão, a compra sai na fatura).
  d.previsto.forEach(function (p) {
    if (p.tipo !== 'Despesa' || !p.dia || !p.id || meses.indexOf(p.mes) < 0 || tipo[p.conta] === 'Cartão de crédito') return;
    if (p.status && p.status !== 'Previsto') return; // já saiu no extrato
    var chave = p.mes + '|' + p.id;
    contas.push({ chave: chave, data: dataNoMes_(p.mes, p.dia), nome: p.descricao, valor: p.valor || null, pago: Boolean(pagos[chave]), tipo: 'conta' });
  });

  // Faturas: valor e vencimento exatos quando o banco já fechou (Faturas OF); senão, o saldo conferido.
  d.contas.filter(function (a) { return a.tipo === 'Cartão de crédito' && a.diaVencimento; }).forEach(function (a) {
    meses.forEach(function (m) {
      var venc = dataNoMes_(m, a.diaVencimento);
      var chave = m + '|FAT|' + a.conta;
      var nome = 'Fatura ' + a.conta.replace(/ Cart[aã]o$/i, '');
      var exata = null;
      d.faturas.forEach(function (f) { if (!exata && f.conta === a.conta && f.total !== null && Math.abs(diasEntre_(venc, f.vence)) <= 6) exata = f; });
      if (exata) {
        if (exata.total < 0.01) return;
        var falta = Math.round((exata.total - exata.pago) * 100) / 100;
        contas.push({ chave: chave, data: exata.vence, nome: nome, valor: falta > 0.01 ? falta : exata.total, pago: falta <= 0.01 || Boolean(pagos[chave]), tipo: 'fatura' });
        return;
      }
      var anterior = dataNoMes_(mesMais_(m, -1), a.diaVencimento);
      var recente = a.saldo !== null && a.saldo < 0 && a.saldoEm && a.saldoEm > anterior && a.saldoEm <= venc;
      contas.push({ chave: chave, data: venc, nome: nome, valor: recente ? -a.saldo : null, pago: Boolean(pagos[chave]), tipo: 'fatura' });
    });
  });

  // Lembretes: ao marcar "Já fiz", a data pula para o próximo ciclo; o que está na data está pendente.
  // Lembrete que também é conta do Previsto (o IPVA, por exemplo) sai uma vez só, como conta.
  var previstas = contas.filter(function (c) { return c.tipo === 'conta'; });
  d.lembretes.forEach(function (l) {
    if (!l.vence) return;
    if (l.valor && previstas.some(function (c) { return c.valor && Math.abs(c.valor - l.valor) < 1 && Math.abs(diasEntre_(c.data, l.vence)) <= 10; })) return;
    contas.push({ chave: 'L|' + l.id + '|' + l.vence, data: l.vence, nome: l.item, valor: l.valor, pago: false, tipo: 'lembrete' });
  });

  var itens = [], marcar = [];
  var avisa = function (etapa, chave, item) {
    var k = AVISO_PREFIXO_ + etapa + '|' + chave;
    if (marcas[k]) return false;
    marcar.push(k);
    itens.push(item);
    return true;
  };
  contas.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; }).forEach(function (c) {
    if (c.pago) return;
    var dias = diasEntre_(hojeIso, c.data);
    var etapa = dias >= 1 && dias <= AVISO_DIAS_ANTES_ ? 'breve' : dias === 0 ? 'hoje' : dias === -1 ? 'atrasado' : null;
    if (etapa) avisa(etapa, c.chave, { grupo: 'conta', etapa: etapa, tipo: c.tipo, nome: c.nome, valor: c.valor, data: c.data, dias: dias });
  });

  // Metas: 90% e 100%, uma vez cada no mês. Se passou direto de 100%, avisa só o 100%.
  (d.metas || []).forEach(function (m) {
    if (!(m.valor > 0)) return;
    var pct = m.gasto / m.valor;
    var base = d.mes + '|' + m.nome;
    if (pct >= 1) {
      if (avisa('meta100', base, { grupo: 'meta', etapa: 'meta100', nome: m.nome, gasto: m.gasto, valor: m.valor, pct: pct })) {
        if (!marcas[AVISO_PREFIXO_ + 'meta90|' + base]) marcar.push(AVISO_PREFIXO_ + 'meta90|' + base);
      }
    } else if (pct >= 0.9) {
      avisa('meta90', base, { grupo: 'meta', etapa: 'meta90', nome: m.nome, gasto: m.gasto, valor: m.valor, pct: pct });
    }
  });
  return { itens: itens, marcar: marcar };
}

// ---------- E-mail ----------

function brlCentavos_(v) {
  var neg = v < 0, n = Math.abs(v).toFixed(2).split('.');
  return (neg ? '−' : '') + 'R$ ' + n[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + n[1];
}

function dataCurta_(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }

/** Uma linha por aviso: [título, detalhe]. */
function linhaAviso_(a) {
  if (a.grupo === 'meta') {
    var resta = a.valor - a.gasto;
    return a.etapa === 'meta100'
      ? ['Meta ' + a.nome + ' passou do limite', brlCentavos_(a.gasto) + ' de ' + brlCentavos_(a.valor) + ' (' + Math.round(a.pct * 100) + '%)']
      : ['Meta ' + a.nome + ' em ' + Math.round(a.pct * 100) + '%', brlCentavos_(a.gasto) + ' de ' + brlCentavos_(a.valor) + '; restam ' + brlCentavos_(resta) + ' até o fim do mês'];
  }
  var valor = a.valor ? brlCentavos_(a.valor) : (a.tipo === 'fatura' ? 'valor ainda não fechado' : '');
  var quando = a.etapa === 'hoje' ? 'vence hoje'
    : a.etapa === 'breve' ? 'vence ' + dataCurta_(a.data) + (a.dias === 1 ? ' (amanhã)' : ' (em ' + a.dias + ' dias)')
      : 'venceu ontem e ainda não aparece como ' + (a.tipo === 'lembrete' ? 'feito' : 'pago');
  var dica = a.etapa === 'atrasado' ? (a.tipo === 'lembrete' ? ' Se já fez, toque em "Já fiz" no app.' : ' Se já pagou, toque em "Paguei" no app.') : '';
  return [a.nome + ' ' + quando, (valor ? valor + '.' : '') + dica];
}

function assuntoAvisos_(itens) {
  if (itens.length === 1) return 'Minhas Despesas: ' + linhaAviso_(itens[0])[0];
  var hoje = itens.filter(function (a) { return a.etapa === 'hoje'; }).length;
  return 'Minhas Despesas: ' + itens.length + ' avisos' + (hoje ? ' (' + hoje + ' vence' + (hoje > 1 ? 'm' : '') + ' hoje)' : '');
}

function htmlAvisos_(itens) {
  var CINZA = '#5b6b7b', VERM = '#b3261e', LARANJA = '#b44f00';
  var bloco = function (titulo, xs) {
    if (!xs.length) return '';
    return '<div class="c" style="background:#ffffff;border:1px solid #e3e7eb;border-radius:12px;padding:12px 16px;margin:12px 0">' +
      '<div style="font-size:15px;font-weight:700;margin-bottom:4px">' + titulo + '</div>' +
      xs.map(function (a) {
        var l = linhaAviso_(a);
        var cor = a.etapa === 'atrasado' || a.etapa === 'meta100' ? VERM : a.etapa === 'hoje' || a.etapa === 'meta90' ? LARANJA : '';
        return '<div style="padding:6px 0;border-top:1px solid #eef1f4"><div style="font-size:14px;font-weight:600;' + (cor ? 'color:' + cor : '') + '">' + esc_(l[0]) + '</div>' +
          (l[1] ? '<div class="m" style="font-size:13px;color:' + CINZA + '">' + esc_(l[1]) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
  };
  return '<!DOCTYPE html><html><head><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">' +
    '<style>@media (prefers-color-scheme: dark){.c{background:#1c2127!important;border-color:#2e353d!important}.m{color:#9fb0c0!important}.t{color:#e8edf2!important}}</style></head>' +
    '<body style="margin:0;padding:0"><div class="t" style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;padding:8px 4px;color:#1d2d3e;max-width:560px;margin:auto">' +
    bloco('Contas', itens.filter(function (a) { return a.grupo === 'conta'; })) +
    bloco('Metas do mês', itens.filter(function (a) { return a.grupo === 'meta'; })) +
    '<div style="text-align:center;margin:16px 0"><a href="' + APP_URL_ + '" style="background:#0064d9;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px">Abrir o app</a></div>' +
    '<div class="m" style="font-size:11px;color:#8396a8;text-align:center">Avisos automáticos do Minhas Despesas, no máximo um e-mail por dia. Para desligar: Parametros › Avisos diários por e-mail = Não.</div></div></body></html>';
}

function textoAvisos_(itens) {
  return itens.map(function (a) { var l = linhaAviso_(a); return '- ' + l[0] + (l[1] ? ': ' + l[1] : ''); }).join('\n') + '\n\n' + APP_URL_;
}
