# Minhas Despesas

App web (PWA) de finanças do casal: gastos por categoria e por uso, contas a pagar, reembolsos, previsto de 12 meses, carteira de investimentos e liquidez, insights e uma aba de **Análise** (saúde financeira, reserva, cenários de desemprego, independência financeira e meta de aporte).

> **Este repositório é público e contém apenas a interface.** Nenhum dado financeiro, extrato, token, segredo ou credencial fica aqui. Os dados ficam numa planilha privada no Google, e a API só responde a usuários autenticados e autorizados. Veja [SECURITY.md](SECURITY.md).

## Arquitetura

| Camada | Onde | Papel |
|---|---|---|
| Interface (PWA) | GitHub Pages (`web/`) | Telas, gráficos e navegação. Sem dados. |
| API | Google Apps Script (`api/`) | Valida o login, aplica a lista de acesso, lê e grava a planilha, registra auditoria. |
| Dados | Google Sheets (privado) | Lançamentos, contas, investimentos, previsto, reembolsos, auditoria. |
| Arquivos | Google Drive (privado) | Pasta `01 - Entrada` recebe extratos e faturas. |
| Open Finance | Apps Script + Meu Pluggy (só leitura) | Importa transações, saldos, investimentos e faturas por gatilho de tempo. |
| Login | Google Identity Services | ID token do Google, validado no servidor. |
| Processamento | Claude | Lê os arquivos, categoriza, confere saldos e gera insights. |

Detalhes em [docs/arquitetura.md](docs/arquitetura.md).

## Estrutura

```
web/                 Interface publicada no GitHub Pages
  index.html
  manifest.webmanifest
  sw.js              Service worker: só o "casco" do app, nunca dados
  css/app.css
  js/config.js       Configuração pública (Client ID, URL da API, modo)
  js/api.js          Camada de dados: modo demo (fictício) ou live (API)
  js/mock-data.js    Dados fictícios do protótipo
  js/app.js          Casco: login, bloqueio, roteador e eventos globais
  js/nucleo.js       Estado, topo, montagem da tela e central de ações
  js/blocos.js       Peças usadas em mais de uma tela (saldos, metas, objetivos, lembretes)
  js/tela-*.js       Uma tela por arquivo, carregada só quando abre
  js/relatorio-ano.js  Relatórios › Ano (período inteiro)
  js/porque.js       "Por que esse número?" (folha que explica cada valor)
  js/edita.js        Lápis: corrigir ou dividir um lançamento (carregado no primeiro toque)
  js/explica.js      Conteúdo das explicações (carregado no primeiro toque)
  js/versao.js       Versão nova do app e service worker
  js/ui.js           Componentes e gráficos (SVG/CSS, sem dependências)
  js/lock.js         Bloqueio com Face ID (WebAuthn local)
  js/analise.js      Aba Análise (cálculos no aparelho)
  js/rentabilidade.js  Rentabilidade da carteira
api/                 Código do Apps Script (implantado via clasp ou colado no editor)
tools/arquivador/    Apps Script separado que arquiva os extratos processados no Drive
tools/testes/        Testes automáticos (cálculos do app e regras da API) com dados fictícios
tools/checks/        Checagem de tamanho, velocidade e dados sensíveis no repositório
tools/lint/          Checagem de código (ESLint com versão travada)
docs/                Arquitetura (fluxograma e organograma) e operação
.github/workflows/   Deploy do `web/` no Pages e do Apps Script (clasp), testes e checagens
```

## Rodar localmente

```bash
python3 -m http.server 8080 --directory web
# abra http://localhost:8080
```

Sem build e sem dependências de terceiros em tempo de execução.

## Testes e checagens

Rodam sozinhos no GitHub a cada mudança; o app e a API só são publicados se os testes passarem.
Usam só dados fictícios (nunca a planilha real).

```bash
node --import ./tools/testes/registrar.mjs --test 'tools/testes/*.test.mjs'   # testes
node tools/checks/verificar.mjs                                               # tamanho, velocidade e dados sensíveis
npm ci --prefix tools/lint && tools/lint/node_modules/.bin/eslint -c tools/lint/eslint.config.mjs web tools api
```

Os testes conferem, entre outros: resumo do mês, usos e categorias contra uma soma feita do zero;
fatura em que cai cada compra no cartão; patrimônio; ida e volta dos lançamentos entre API e app;
edição e rateio (validações e bloqueio de fórmula); faturas e pagamentos do Open Finance;
remoção de nome, CPF, CNPJ e conta das descrições; e a sessão (assinatura, validade e revogação).

## Modos

- `demo` (padrão): usa `js/mock-data.js`. Todo dado é fictício.
- `live`: usa a API do Apps Script. Exige `GOOGLE_CLIENT_ID` e `API_URL` em `js/config.js`.

## Roadmap

- **Feito:** categorias e uso, filtros, reembolsos, previsto de 12 meses, conferência de saldo, contas a pagar (com a fatura exata do cartão), lançamento manual, correção e divisão de lançamentos pelo app, Open Finance só leitura, Face ID, liquidez, análise de saúde financeira e aposentadoria, deploy automático, backup semanal e mensal.
- **Próximos:** orçamento por categoria com acompanhamento da meta de aporte, pacote do IR.
