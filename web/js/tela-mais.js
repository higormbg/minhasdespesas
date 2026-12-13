// Tela Mais: lembretes, reembolsos, contas, insights, segurança (Face ID) e sobre.

import { CONFIG } from './config.js?v=1.24.0';
import { api } from './api.js?v=1.24.0';
import { lock } from './lock.js?v=1.24.0';
import { esc, fmtMoney, maskDesc, fmtDate, icon, badge, toast } from './ui.js?v=1.24.0';
import { state, renderTopbar, mount, card, lancHref, fmtStamp, registrarAcoes } from './nucleo.js?v=1.24.0';
import {
  lembretesById, lembreteLinha, GRUPOS_SALDO, GRUPO_INVEST, grupoSaldos, linhaOpenFinance, insightItem, setOF,
} from './blocos.js?v=1.24.0';
import { conferirVersao } from './versao.js?v=1.24.0';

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
  if (CONFIG.MODE === 'live') { renderLockBox(); conferirVersao({ silencioso: true }); }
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
