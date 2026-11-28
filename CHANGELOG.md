# Histórico de versões

A versão aparece no app em **Mais › Sobre** e na tela de login.
A cada publicação, suba `VERSION` em `web/js/config.js` e em `web/sw.js`.

## 1.2.0 · 27/11/2026

- Números clicáveis: receitas, despesas, saldo, divisão por uso, contas, meses do gráfico
  e contas de cada categoria abrem a lista de lançamentos já filtrada.
- Nova tela **Lançamentos**: filtros removíveis, busca por texto e agrupamento por dia.
- **Gastos**: despesas por dia do mês, com gráfico, média diária, maior dia e acumulado corrido.
- Abertura sem tela preta: tela inicial estática e esqueleto enquanto os dados chegam.
- Service worker serve o app do cache na hora e atualiza em segundo plano; aviso de nova versão.
- Dados fictícios só são baixados no modo demonstração.
- Versão e autoria visíveis no app.

## 1.1.0 · 27/11/2026

- Início: contas ordenadas pelo movimento dos últimos 90 dias; as de pouco movimento ficam recolhidas.
- Arquivador (Apps Script separado) para mover os extratos processados de `01` para `02`.

## 1.0.0 · 27/11/2026

- Modo real: login com Google, API no Apps Script, snapshot único com cache no servidor.

## 0.1.0 · 27/11/2026

- Protótipo com dados fictícios, API e documentação iniciais.
