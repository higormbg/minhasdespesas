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
  js/app.js          Rotas e telas
  js/ui.js           Componentes e gráficos (SVG/CSS, sem dependências)
  js/lock.js         Bloqueio com Face ID (WebAuthn local)
  js/analise.js      Aba Análise (cálculos no aparelho)
api/                 Código do Apps Script (implantado via clasp ou colado no editor)
tools/arquivador/    Apps Script separado que arquiva os extratos processados no Drive
docs/                Arquitetura (fluxograma e organograma) e operação
.github/workflows/   Deploy do `web/` no Pages e do Apps Script (clasp)
```

## Rodar localmente

```bash
python3 -m http.server 8080 --directory web
# abra http://localhost:8080
```

Sem build e sem dependências de terceiros em tempo de execução.

## Modos

- `demo` (padrão): usa `js/mock-data.js`. Todo dado é fictício.
- `live`: usa a API do Apps Script. Exige `GOOGLE_CLIENT_ID` e `API_URL` em `js/config.js`.

## Roadmap

- **Feito:** categorias e uso, filtros, reembolsos, previsto de 12 meses, conferência de saldo, contas a pagar, lançamento manual, Face ID, liquidez, análise de saúde financeira e aposentadoria, deploy automático, backup mensal.
- **Próximos:** orçamento por categoria com acompanhamento da meta de aporte, pacote do IR, resumo mensal por e-mail.
