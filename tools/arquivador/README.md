# Arquivador

Move os arquivos já processados de `01 - Entrada` para `02 - Processados/AAAA-MM`
e renomeia no padrão `AAAA-MM_Conta_tipo_periodo.ext`.

## Por que um projeto separado

O conector do Drive usado pelo Claude só pode alterar arquivos que ele mesmo criou,
então não consegue mover nem renomear o que vocês sobem. Mover arquivos exige o escopo
amplo do Drive (`auth/drive`). Para a API do app continuar só com acesso à planilha,
o arquivador é outro projeto, sem web app publicado: roda apenas por gatilho, na conta do Higor.

## Fluxo

1. O Claude processa um arquivo e grava uma linha na aba **Arquivos** com o ID, o nome
   novo e `Status = Processado`.
2. A cada hora o arquivador renomeia e move, e marca `Arquivado` (ou `Erro` com o motivo).
3. Para refazer uma linha com erro, corrija e volte o status para `Processado`.
   Para pular, use `Ignorar`.
4. Se alguém mover o arquivo à mão para a `02`, tudo bem: ele é renomeado e vai
   para a subpasta do mês do mesmo jeito.

## Instalação (uma vez, uns 3 minutos)

1. Acesse <https://script.new> logado como higormbg@gmail.com e dê o nome
   **Minhas Despesas - Arquivador**.
2. Cole o conteúdo de `Arquivador.gs` no arquivo `Código.gs`.
3. Configurações do projeto (engrenagem) → marque **Mostrar o arquivo de manifesto
   "appsscript.json"** → volte ao editor e cole o `appsscript.json` desta pasta.
4. Configurações do projeto → **Propriedades do script** → adicione
   `SPREADSHEET_ID`, `PASTA_ENTRADA_ID` e `PASTA_PROCESSADOS_ID`
   (os valores ficam fora do repositório; o Claude passa no chat).
5. No editor, selecione a função `instalar` e clique em **Executar**. Autorize o acesso
   ao Drive e às Planilhas.

Pronto: os pendentes são arquivados na hora e depois de hora em hora.
