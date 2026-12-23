// Tela Mais: lembretes, reembolsos, contas, insights, segurança (Face ID) e sobre.

import { CONFIG } from './config.js?v=1.30.0';
import { api } from './api.js?v=1.30.0';
import { lock } from './lock.js?v=1.30.0';
import { esc, fmtMoney, maskDesc, maskText, isHidden, fmtDate, icon, badge, toast } from './ui.js?v=1.30.0';
import { state, renderTopbar, mount, card, lancHref, fmtStamp, registrarAcoes } from './nucleo.js?v=1.30.0';
import {
  lembretesById, lembreteLinha, GRUPOS_SALDO, GRUPO_INVEST, grupoSaldos, linhaOpenFinance, setOF,
} from './blocos.js?v=1.30.0';
import { conferirVersao } from './versao.js?v=1.30.0';

function insightItem(i) {
  const tag = { economia: 'Economia', 'dinheiro-parado': 'Dinheiro parado', vencimento: 'Vencimento', reembolso: 'Reembolso', vazamento: 'Vazamento', previsao: 'Previsão', termometro: 'Termômetro do dia' }[i.tipo] || 'Insight';
  return `<li class="insight insight-${esc(i.tipo)}">${icon('bulb', 'ico ico-sm')}<div><span class="insight-tag">${esc(tag)}</span><strong>${esc(maskText(i.titulo))}</strong><p>${isHidden() ? 'Detalhes ocultos no modo privado.' : esc(maskText(i.texto))}</p></div></li>`;
}


export async function viewMais(section) {
  if (section === 'insights') {
    renderTopbar({ title: 'Insights', back: '#/inicio' });
    const ins = await api.insights(state.today);
    return mount(card('', ins.length ? `<ul class="insights">${ins.map(insightItem).join('')}</ul>` : '<p class="muted">Os insights aparecem depois da primeira análise.</p>'));
  }
  if (section === 'contas') {
    renderTopbar({ title: 'Contas', back: '#/mais' });
    const [accs] = await Promise.all([api.accounts(), api.openFinance().then(setOF)]);
    return mount(
      [...GRUPOS_SALDO, GRUPO_INVEST].map((g) => {
        const html = grupoSaldos(g, accs, { tudo: true });
        return html ? card('', html) : '';
      }).join('')
      + linhaOpenFinance(accs).replace('fine of-linha', 'fine of-linha is-page')
      + '<p class="fine">Contas com a etiqueta <b>sinc</b> são atualizadas sozinhas pelo Open Finance (6h, 12h e 18h); as outras, pelos extratos e prints. Em cada grupo, as mais movimentadas nos últimos 90 dias vêm primeiro; a ordem se ajusta sozinha. Em dia: até 7 dias · Atenção: 8 a 30 · Desatualizado: mais de 30.</p>');
  }
  if (section === 'lembretes') {
    renderTopbar({ title: 'Lembretes', back: '#/mais' });
    const ls = await api.lembretes(state.today);
    ls.forEach((l) => lembretesById.set(l.id, l));
    const agora = ls.filter((l) => l.pendente || (l.feitoRecente && !l.pendente));
    const depois = ls.filter((l) => !agora.includes(l) && !(!l.repete && l.feitoEm));
    const lista = (xs) => `<ul class="list">${xs.map((l) => lembreteLinha(l, { completo: true })).join('')}</ul>`;
    return mount(
      (agora.length ? card('Agora', lista(agora)) : '')
      + (depois.length ? card('Próximos', lista(depois)) : '')
      + (!ls.length ? card('', '<p class="muted">Nenhum lembrete cadastrado.</p>') : '')
      + '<p class="fine">Aparecem no Início no mês em que vencem (ou antes, pelo aviso de cada um). "Já fiz" pula a data para o próximo ciclo; dá para desfazer. Renovou antes? Pode marcar aqui mesmo. Para incluir ou mudar, edite a aba Lembretes da planilha (ou me peça). O vencimento do Open Finance entra sozinho.</p>');
  }
  if (section === 'reembolsos') {
    renderTopbar({ title: 'Reembolsos', back: '#/mais' });
    const rs = await api.reimbursements();
    const aberto = rs.filter((r) => r.status !== 'Quitado' && r.status !== 'Encerrado').reduce((s, r) => s + (r.combinado - r.recebido), 0);
    if (!rs.length) return mount(card('', '<p class="muted">Nenhum reembolso em aberto.</p>'));
    return mount(`<p class="lead">A receber: <strong>${fmtMoney(aberto)}</strong></p>` + card('', `<ul class="list">${rs.map((r) => `<li class="row"><div><strong>${esc(maskDesc(r.descricao, 'Reembolso'))}</strong><span class="sub">${esc(maskDesc(r.quemDeve, 'Pessoa'))} · recebido ${fmtMoney(r.recebido)} de ${fmtMoney(r.combinado)}${r.dias != null ? ` · há ${r.dias} dias` : ''}</span></div>${badge(r.status, r.status === 'Quitado' ? 'ok' : r.status === 'Parcial' ? 'warn' : 'bad')}</li>`).join('')}</ul>`));
  }
  renderTopbar({ title: 'Mais' });
  mount(`
    ${card('', `<ul class="menu">
      <li><a href="#/mais/lembretes">Lembretes e vencimentos</a></li>
      <li><a href="#/mais/reembolsos">Reembolsos a receber</a></li>
      <li><a href="#/mais/contas">Contas e saldos</a></li>
      <li><a href="#/mais/insights">Todos os insights</a></li>
      <li><a href="${lancHref({})}">Todos os lançamentos do mês</a></li>
    </ul>`)}
    ${CONFIG.MODE === 'live' ? card('Avisos no celular', '<div id="push-box"><p class="muted">Verificando o aparelho…</p></div>') : ''}
    ${CONFIG.MODE === 'live' ? card('Segurança', `<div id="lock-box"><p class="muted">Verificando o aparelho…</p></div>`) : ''}
    ${card('Sobre', `<p class="muted">${CONFIG.MODE === 'demo' ? 'Modo demonstração: todos os dados são fictícios.' : 'Dados protegidos: só usuários autorizados recebem informações da API.'}</p>
      <dl class="about">
        ${CONFIG.AJUSTE ? `<div><dt>Ajuste nº</dt><dd>${esc(CONFIG.AJUSTE)} <span class="muted">(cada mudança publicada soma 1)</span></dd></div>` : ''}
        <div><dt>Versão</dt><dd>${esc(CONFIG.VERSION)} · ${CONFIG.BUILD ? esc(CONFIG.BUILD) : fmtDate(CONFIG.RELEASE_DATE)}</dd></div>
        ${CONFIG.MODE === 'live' ? '<div><dt>Última publicada</dt><dd id="ver-pub">…</dd></div>' : ''}
        <div><dt>Desenvolvido por</dt><dd>${esc(CONFIG.AUTHOR)}</dd></div>
        ${CONFIG.MODE === 'live' ? `<div><dt>Dados conferidos</dt><dd>${fmtStamp(api.status().checkedAt)}</dd></div>` : ''}
      </dl>`)}
    ${CONFIG.MODE === 'live' ? '<button class="btn btn-ghost btn-neutral" data-action="check-update">Procurar versão nova</button>' : ''}
    <button class="btn btn-ghost btn-neutral" data-action="refresh">Atualizar dados</button>
    <button class="btn btn-ghost" data-action="logout">Sair</button>`);
  if (CONFIG.MODE === 'live') { renderLockBox(); renderPushBox(); conferirVersao({ silencioso: true }); }
}

async function renderLockBox() {
  const box = document.getElementById('lock-box');
  if (!box) return;
  const ok = await lock.supported();
  if (!box.isConnected) return;
  if (!ok) { box.innerHTML = '<p class="muted">Este aparelho não oferece Face ID, Touch ID ou senha do aparelho para o app.</p>'; return; }
  box.innerHTML = lock.enabled()
    ? `<p class="muted">${icon('lock', 'ico ico-sm')} Bloqueio ligado: o app pede Face ID ao abrir e ao voltar depois de 5 minutos.</p>
       <button class="btn btn-ghost btn-neutral" data-action="lock-off">Desligar bloqueio</button>`
    : `<p class="muted">Peça Face ID ao abrir o app, como no app do banco. Fica só neste aparelho.</p>
       <button class="btn btn-primary" data-action="lock-on">Ligar bloqueio com Face ID</button>`;
}

// ---------- Avisos no celular (Web Push, só do termômetro) ----------
// No iPhone funciona com o app na Tela de Início (iOS 16.4+). A notificação chega sem conteúdo:
// o texto é fixo, no service worker, e os valores só aparecem ao abrir o app.

const pushSuportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function chaveBytes(b64) {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function assinaturaAtual() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

async function renderPushBox() {
  const box = document.getElementById('push-box');
  if (!box) return;
  if (!pushSuportado() || !instalado()) {
    box.innerHTML = '<p class="muted">Para receber o aviso do termômetro, abra o app pelo ícone da Tela de Início (no iPhone: Compartilhar → Adicionar à Tela de Início; precisa do iOS 16.4 ou mais novo).</p>';
    return;
  }
  const sub = await assinaturaAtual().catch(() => null);
  if (!box.isConnected) return;
  if (Notification.permission === 'denied') {
    box.innerHTML = '<p class="muted">As notificações estão bloqueadas para este app. Libere em Ajustes → Notificações → Minhas Despesas e volte aqui.</p>';
    return;
  }
  box.innerHTML = sub && Notification.permission === 'granted'
    ? `<p class="muted">${icon('check', 'ico ico-sm')} Ligado neste aparelho: avisa quando o termômetro muda de carinha ou de recomendação (Pix, cartão ou segurar). Sem valores na notificação.</p>
       <button class="btn btn-ghost btn-neutral" data-action="push-teste">Mandar um teste</button>
       <button class="btn btn-ghost btn-neutral" data-action="push-off">Desligar avisos</button>`
    : `<p class="muted">Receba uma notificação quando o termômetro do casal mudar (carinha ou Pix/cartão/segurar). Vale só para este aparelho; cada um ativa no seu.</p>
       <button class="btn btn-primary" data-action="push-on">Ativar avisos do termômetro</button>`;
}

registrarAcoes('click', {
  'push-on': async (el) => {
    el.disabled = true;
    try {
      // Pedir a permissão primeiro, ainda dentro do toque (o iPhone exige o gesto).
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Notificações não permitidas.'); return; }
      const { chave } = await api.push('chave');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(chave) });
      await api.push('assinar', { endpoint: sub.endpoint });
      toast('Avisos ligados neste aparelho.');
    } catch {
      toast('Não foi possível ligar os avisos. Tente de novo.');
    } finally {
      renderPushBox();
    }
  },
  'push-off': async (el) => {
    el.disabled = true;
    try {
      const sub = await assinaturaAtual();
      if (sub) { await api.push('cancelar', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
      toast('Avisos desligados neste aparelho.');
    } catch { toast('Não foi possível desligar.'); }
    renderPushBox();
  },
  'push-teste': async (el) => {
    el.disabled = true;
    try {
      const r = await api.push('teste');
      toast(r.enviados ? 'Teste enviado. Deve chegar em instantes.' : 'Nenhum aparelho respondeu. Desligue e ligue de novo.');
    } catch { toast('Não foi possível enviar o teste.'); }
    el.disabled = false;
  },
});

registrarAcoes('click', {
  'lock-on': async (el) => {
    el.disabled = true;
    try { await lock.enable(); toast('Bloqueio ligado.'); } catch { toast('Bloqueio não ativado.'); }
    renderLockBox();
  },
  'lock-off': async (el) => {
    el.disabled = true;
    toast(await lock.disable() ? 'Bloqueio desligado.' : 'Não foi possível confirmar.');
    renderLockBox();
  },
});
