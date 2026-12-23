# Arquivador e rotinas

Apps Script separado da API que cuida das rotinas no Google Drive:

| Rotina | Quando | O que faz |
|---|---|---|
| `arquivarProcessados` | de hora em hora | Renomeia (`AAAA-MM_Conta_tipo_periodo.ext`) e move para `02 - Processados/AAAA-MM` os arquivos marcados como `Processado` na aba **Arquivos** |
| `backupMensal` | dia 1, 3h | Copia a planilha para `03 - Backups` (uma cópia por mês; nada é apagado). Além dela, `verificarLembretes` faz uma cópia por semana |
| `verificarLembretes` | todo dia, 8h | No dia 1, e-mail com o resumo do mês que fechou (receitas, despesas, aporte x meta, maiores gastos, contas do mês, patrimônio, insights) e o checklist dos extratos. 365 dias depois da última troca do `SESSION_SECRET`, e-mail + aviso no app. Todo dia, os avisos de `Avisos.gs`: conta, fatura ou lembrete vencendo em até 2 dias, no dia e no dia seguinte (se ainda não aparece como pago), e meta do mês que passou de 90% e de 100%. Um e-mail só por dia, só quando há aviso novo; liga e desliga em Parametros › "Avisos diários por e-mail" (Sim/Não) |

## Por que um projeto separado

O conector do Drive usado pelo Claude só altera arquivos que ele mesmo criou. Mover arquivos e
copiar a planilha exigem o escopo amplo do Drive (`auth/drive`). Para a API do app continuar só
com acesso à planilha, estas rotinas ficam em outro projeto, sem web app publicado: rodam apenas
por gatilho, na conta do dono da planilha.

## Fluxo dos arquivos

1. O Claude processa um arquivo e grava uma linha na aba **Arquivos** com o ID, o nome novo e
   `Status = Processado`.
2. O arquivador renomeia, move e marca `Arquivado` (ou `Erro`, com o motivo).
3. Para refazer, corrija e volte o status para `Processado`. Para pular, use `Ignorar`.
4. Arquivo movido à mão para a `02` também é renomeado e vai para a subpasta do mês.

## Parâmetros (aba Parametros da planilha)

- **Última troca da chave de sessão (SESSION_SECRET)**: data; base do lembrete anual.
- **Lembrete mensal de extratos (e-mail no dia 1)**: `Sim` ou `Não`.
- **E-mails do lembrete de extratos**: lista separada por vírgula (vazio = só o dono). Recebem o resumo do dia 1.
- **Meta de aporte mensal**: valor que o resumo compara com o aporte do mês.
- **Enviar resumo agora**: `Sim` manda o resumo do mês corrente na próxima rodada do `arquivarProcessados` (até 1 hora); a célula vira "Enviado …" ou "Erro: …".

## Instalar ou atualizar (uns 3 minutos)

1. Abra o projeto **Minhas Despesas - Arquivador** no Apps Script (conta dona da planilha).
2. Substitua todo o conteúdo de `Arquivador.gs` pelo deste repositório.
3. Substitua o `appsscript.json` (Configurações do projeto › "Mostrar o arquivo de manifesto").
4. Configurações do projeto › **Propriedades do script**: `SPREADSHEET_ID`, `PASTA_ENTRADA_ID`,
   `PASTA_PROCESSADOS_ID` e `PASTA_BACKUPS_ID` (valores na documentação privada, no Drive).
5. Selecione `instalar` › **Executar** › autorize (Drive, Planilhas, gatilhos e envio de e-mail).

Não é preciso **Implantar**: o projeto não é um web app.
