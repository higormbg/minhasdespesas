// Dados FICTÍCIOS para o protótipo. Nenhum valor aqui é real.
// Gerados de forma determinística para que o visual seja sempre o mesmo.

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261127);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const round2 = (n) => Math.round(n * 100) / 100;

export const MONTHS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
export const CURRENT_MONTH = '2026-11';

export const ACCOUNTS = [
  { id: 'c1', nome: 'Banco Alfa C/C', tipo: 'Conta corrente', titular: 'Higor', saldo: 4820.35, saldoEm: '2026-11-25', ultimaCarga: '2026-11-27' },
  { id: 'c2', nome: 'Banco Beta C/C', tipo: 'Conta corrente', titular: 'Ângela', saldo: 3150.1, saldoEm: '2026-11-24', ultimaCarga: '2026-11-27' },
  { id: 'c3', nome: 'Banco Gama C/C', tipo: 'Conta corrente', titular: 'Higor', saldo: 12400.0, saldoEm: '2026-10-31', ultimaCarga: '2026-11-02' },
  { id: 'k1', nome: 'Cartão Roxo', tipo: 'Cartão de crédito', titular: 'Higor', diaFechamento: 25, diaVencimento: 1, saldo: -3240.8, saldoEm: '2026-11-26', ultimaCarga: '2026-11-27' },
  { id: 'k2', nome: 'Cartão Laranja', tipo: 'Cartão de crédito', titular: 'Ângela', diaFechamento: 1, diaVencimento: 15, saldo: -1980.45, saldoEm: '2026-11-25', ultimaCarga: '2026-11-27' },
  { id: 'k3', nome: 'Cartão Preto', tipo: 'Cartão de crédito', titular: 'Higor', saldo: -640.0, saldoEm: '2026-11-10', ultimaCarga: '2026-11-12' },
  { id: 'b1', nome: 'Benefício Alimentação', tipo: 'Benefício', titular: 'Higor', saldo: 412.6, saldoEm: '2026-11-20', ultimaCarga: '2026-11-21' },
  { id: 'b2', nome: 'Benefício Mobilidade', tipo: 'Benefício', titular: 'Ângela', saldo: 96.4, saldoEm: '2026-09-30', ultimaCarga: '2026-10-03' },
  { id: 'u1', nome: 'Conta em dólar', tipo: 'Conta internacional', titular: 'Higor', saldo: 5380.0, saldoEm: '2026-11-22', ultimaCarga: '2026-11-27', moeda: 'USD', saldoMoeda: 1000.0 },
];

const CATS = [
  { cat: 'Moradia', base: 2900, var: 0.02, uso: ['Comum'], desc: ['Aluguel', 'Condomínio'], contas: ['c1'] },
  { cat: 'Alimentação', base: 1850, var: 0.06, uso: ['Comum'], desc: ['Supermercado', 'Hortifruti', 'Padaria', 'Açougue'], contas: ['k1', 'k2', 'b1'] },
  { cat: 'Restaurantes', base: 640, var: 0.06, uso: ['Comum', 'Comum', 'Higor', 'Ângela'], desc: ['Delivery', 'Restaurante', 'Café', 'Lanche'], contas: ['k1', 'k2'] },
  { cat: 'Transporte', base: 720, var: 0.06, uso: ['Higor', 'Ângela'], desc: ['Combustível', 'Aplicativo de transporte', 'Estacionamento', 'Pedágio'], contas: ['k1', 'k2', 'b2'] },
  { cat: 'Pets', base: 430, var: 0.06, uso: ['Comum'], desc: ['Ração', 'Pet shop', 'Veterinário', 'Banho e tosa'], contas: ['k1', 'k2'] },
  { cat: 'Saúde', base: 390, var: 0.06, uso: ['Higor', 'Ângela'], desc: ['Farmácia', 'Consulta', 'Exames'], contas: ['k1', 'k2'] },
  { cat: 'Lazer', base: 520, var: 0.06, uso: ['Comum', 'Higor', 'Ângela'], desc: ['Cinema', 'Show', 'Passeio', 'Jogos'], contas: ['k1', 'k2'] },
  { cat: 'Assinaturas', base: 210, var: 0.06, uso: ['Comum', 'Higor'], desc: ['Streaming de vídeo', 'Streaming de música', 'Armazenamento em nuvem', 'App de academia'], contas: ['k1'] },
  { cat: 'Contas da casa', base: 560, var: 0.06, uso: ['Comum'], desc: ['Energia elétrica', 'Internet', 'Água', 'Gás'], contas: ['c1', 'c2'] },
  { cat: 'Compras', base: 620, var: 0.06, uso: ['Comum', 'Higor', 'Ângela'], desc: ['Loja online', 'Roupas', 'Casa e decoração', 'Eletrônicos'], contas: ['k1', 'k2', 'k3'] },
  { cat: 'Educação', base: 320, var: 0.06, uso: ['Ângela'], desc: ['Curso de idiomas', 'Livros'], contas: ['k2'] },
];

// Tendência proposital para gerar insights: Restaurantes sobe nos últimos meses.
const TREND = { Restaurantes: [0.9, 0.95, 1.0, 1.0, 1.0, 1.3] };

function buildTransactions() {
  const out = [];
  let id = 1;
  MONTHS.forEach((month, mi) => {
    out.push({ id: id++, data: `${month}-05`, descricao: 'Salário', valor: 9000, tipo: 'Receita', categoria: 'Salário', conta: 'c1', uso: 'Higor' });
    out.push({ id: id++, data: `${month}-05`, descricao: 'Salário', valor: 7000, tipo: 'Receita', categoria: 'Salário', conta: 'c2', uso: 'Ângela' });
    if (mi % 2 === 0) out.push({ id: id++, data: `${month}-20`, descricao: 'Rendimentos', valor: round2(180 + rand() * 120), tipo: 'Receita', categoria: 'Rendimentos', conta: 'c3', uso: 'Comum' });
    CATS.forEach((c) => {
      const factor = (TREND[c.cat] || [])[mi] || 1;
      const total = c.base * factor * (1 + (rand() * 2 - 1) * c.var);
      const n = c.cat === 'Moradia' ? 2 : 2 + Math.floor(rand() * 4);
      let remaining = total;
      for (let i = 0; i < n; i++) {
        const part = i === n - 1 ? remaining : remaining * (0.25 + rand() * 0.4);
        remaining -= part;
        const day = String(1 + Math.floor(rand() * 27)).padStart(2, '0');
        out.push({
          id: id++,
          data: `${month}-${day}`,
          descricao: c.cat === 'Moradia' ? c.desc[i] : pick(c.desc),
          valor: -round2(c.cat === 'Moradia' ? (i === 0 ? 2500 : total - 2500) : part),
          tipo: 'Despesa',
          categoria: c.cat,
          conta: pick(c.contas),
          uso: pick(c.uso),
        });
      }
    });
  });
  return out.sort((a, b) => b.data.localeCompare(a.data));
}

export const TRANSACTIONS = buildTransactions();

export const INVESTMENTS = [
  { id: 'INV01', instituicao: 'Banco Alfa', produto: 'Cofrinho', titular: 'Higor', taxa: '110% do CDI', vencimento: null, liquidez: 'Diária', isento: false, fgc: true, aplicado: 12000, saldo: 13850.4, liquidoHoje: 13526.58, objetivo: 'Reserva de emergência', veredito: 'Manter', diferenca: -290.69 },
  { id: 'INV02', instituicao: 'Banco Beta', produto: 'CDB 120% CDI', titular: 'Ângela', taxa: '120% do CDI', vencimento: '2026-12-15', liquidez: 'No vencimento', isento: false, fgc: true, aplicado: 20000, saldo: 21900, liquidoHoje: null, objetivo: 'Viagem', veredito: 'Levar ao vencimento', diferenca: null },
  { id: 'INV03', instituicao: 'Banco Gama', produto: 'LCI 95% CDI', titular: 'Higor', taxa: '95% do CDI', vencimento: '2027-08-10', liquidez: 'Carência', isento: true, fgc: true, aplicado: 30000, saldo: 32300, liquidoHoje: null, objetivo: 'Longo prazo', veredito: 'Levar ao vencimento', diferenca: null, equivalente: '115% do CDI' },
  { id: 'INV04', instituicao: 'Tesouro Direto', produto: 'Tesouro IPCA+ 2035', titular: 'Higor', taxa: 'IPCA + 6,5% a.a.', vencimento: '2035-05-15', liquidez: 'D+1', isento: false, fgc: false, aplicado: 15000, saldo: 17200, liquidoHoje: 16650, objetivo: 'Aposentadoria', veredito: 'Comparar com preço de mercado', diferenca: null },
  { id: 'INV05', instituicao: 'Corretora Delta', produto: 'ETF em dólar', titular: 'Higor', taxa: 'Renda variável', vencimento: null, liquidez: 'D+2', isento: false, fgc: false, aplicado: 8000, saldo: 9150, liquidoHoje: 8977.5, objetivo: 'Diversificação', veredito: 'Manter', diferenca: null, moeda: 'USD' },
];

export const PATRIMONIO = [
  { mes: '2026-06', valor: 82400 }, { mes: '2026-07', valor: 84150 }, { mes: '2026-08', valor: 85980 },
  { mes: '2026-09', valor: 88120 }, { mes: '2026-10', valor: 91330 }, { mes: '2026-11', valor: 94400 },
];

export const FORECAST = (() => {
  const months = ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11'];
  return months.map((m) => {
    const itens = [
      { descricao: 'Salário Higor', valor: 9000, tipo: 'Receita' },
      { descricao: 'Salário Ângela', valor: 7000, tipo: 'Receita' },
      { descricao: 'Aluguel', valor: -2500, tipo: 'Despesa' },
      { descricao: 'Condomínio', valor: -400, tipo: 'Despesa' },
      { descricao: 'Energia elétrica (média 3 meses)', valor: -268.4, tipo: 'Despesa' },
      { descricao: 'Internet', valor: -119.9, tipo: 'Despesa' },
      { descricao: 'Assinaturas', valor: -210, tipo: 'Despesa' },
    ];
    if (m === '2026-12') itens.push({ descricao: '13º salário - 2ª parcela', valor: 4200, tipo: 'Receita' });
    if (m === '2027-03') itens.push({ descricao: 'Seguro do carro (anual)', valor: -3000, tipo: 'Despesa' });
    if (m === '2027-01') itens.push({ descricao: 'IPVA (cota única)', valor: -1850, tipo: 'Despesa' });
    if (m === '2027-06') itens.push({ descricao: 'Viagem (parcela final)', valor: -2400, tipo: 'Despesa' });
    return { mes: m, itens };
  });
})();

export const REIMBURSEMENTS = [
  { id: 'R001', descricao: 'Plano família de armazenamento (parte dos outros)', quemDeve: 'Familiar', tipo: 'Pessoa', combinado: 30, recebido: 30, status: 'Quitado', dias: null },
  { id: 'R002', descricao: 'Hotel de viagem a trabalho', quemDeve: 'Empresa', tipo: 'Empresa', combinado: 900, recebido: 750, status: 'Parcial', dias: 19 },
  { id: 'R003', descricao: 'Ingressos do show (2 de 4)', quemDeve: 'Amigos', tipo: 'Pessoa', combinado: 480, recebido: 0, status: 'Pendente', dias: 34 },
];

export const INSIGHTS = [
  { tipo: 'termometro', titulo: '😬 Restaurantes acima do ritmo: R$ 520 de R$ 600', texto: 'O ritmo até hoje era R$ 380: são R$ 140 a mais. Ontem ninguém pediu delivery 👏 Até o fim do mês, delivery só no fim de semana.', valor: 140, ate: null },
  { tipo: 'economia', titulo: 'Restaurantes subiu 26%', texto: 'Novembro ficou R$ 165 acima da média dos 3 meses anteriores, quase tudo em delivery de uso comum.', valor: 165 },
  { tipo: 'dinheiro-parado', titulo: 'R$ 12.400 parados em conta corrente', texto: 'O saldo do Banco Gama está acima da reserva do mês. Em uma aplicação de liquidez diária a 100% do CDI, renderia cerca de R$ 120 por mês.', valor: 120 },
  { tipo: 'vencimento', titulo: 'CDB vence em 18 dias', texto: 'CDB 120% CDI vence em 15/12. Vale decidir antes onde reaplicar os R$ 21.900.', valor: null },
  { tipo: 'reembolso', titulo: 'R$ 630 a receber', texto: 'R$ 150 da empresa (parcial, há 19 dias) e R$ 480 dos ingressos (há 34 dias).', valor: 630 },
  { tipo: 'vazamento', titulo: 'Assinatura sem uso aparente', texto: 'O app de academia é cobrado todo mês há 6 meses. Se não estiver em uso, a economia é de R$ 89,90 por mês.', valor: 89.9 },
];

export const LEMBRETES = [
  { id: 'L01', item: 'IPVA da moto', tipo: 'Imposto', vence: '2026-12-20', repete: 12, avisar: 30, valor: 980, como: 'Pagar no site da Secretaria da Fazenda, com desconto à vista.', feitoEm: null, feitoPor: '', anterior: null },
  { id: 'L02', item: 'Assinatura anual de streaming', tipo: 'Assinatura', vence: '2026-11-25', repete: 12, avisar: 15, valor: 190, como: 'Confirmar se ainda vale renovar.', feitoEm: null, feitoPor: '', anterior: null },
  { id: 'L03', item: 'Seguro do carro', tipo: 'Seguro', vence: '2027-08-19', repete: 12, avisar: 30, valor: 2400, como: 'Cotar antes de renovar.', feitoEm: null, feitoPor: '', anterior: null },
  { id: 'L04', item: 'Trocar a chave de segurança do app', tipo: 'Sistema', vence: '2027-11-27', repete: 12, avisar: 30, valor: null, como: 'Gerar a chave nova no projeto da API.', feitoEm: null, feitoPor: '', anterior: null },
];

// Objetivos (aba Objetivos): o guardado vem dos investimentos com o mesmo nome na coluna Objetivo.
export const OBJETIVOS = [
  { nome: 'Viagem', alvo: 30000, data: '2027-07-31', aParte: 0, obs: 'Férias de julho' },
  { nome: 'Reserva de emergência', alvo: 40000, data: null, aParte: 2000, obs: '' },
  { nome: 'Troca de carro', alvo: 60000, data: '2028-12-31', aParte: 0, obs: '' },
];
