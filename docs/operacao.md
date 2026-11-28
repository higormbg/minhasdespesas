# Operação

## Rotina mensal

1. Dia 1: lembrete no iPhone.
2. Salvar extratos, faturas e prints na pasta **Minhas Despesas / 01 - Entrada** do Google Drive.
3. Pedir ao Claude (Projeto "Minhas Despesas"): "processa a Entrada".
4. O Claude padroniza, categoriza, marca uso e reembolsos, confere saldos e grava na planilha.
5. O Claude registra cada arquivo processado na aba **Arquivos**; o [arquivador](../tools/arquivador/README.md)
   renomeia (`AAAA-MM_Conta_tipo_periodo.ext`) e move para **02 - Processados / AAAA-MM** em até 1 hora.
   A pasta 01 fica só com o que ainda falta processar.
6. O Claude atualiza o previsto, os parâmetros (CDI, IPCA) e os insights.

## Pastas no Google Drive

| Pasta | Uso |
|---|---|
| `Minhas Despesas/` | Raiz, com a planilha "Minhas Despesas - Base de Dados" |
| `01 - Entrada` | Arquivos novos a processar |
| `02 - Processados` | Arquivos já carregados, por mês |
| `03 - Backups` | Cópia mensal da planilha |
| `04 - Documentação` | Planejamento e guias |

## Segurança no dia a dia

- Trocar `SESSION_SECRET` uma vez por ano.
- Celular perdido: trocar `SESSION_SECRET` (ou incrementar `SESSION_VERSION`) e encerrar sessões do Google na conta afetada.
- Nunca subir arquivos de banco para o GitHub. O `.gitignore` bloqueia os formatos comuns.

## Atualizar a API (Apps Script)

1. Abra o projeto da API no editor do Apps Script.
2. Substitua o conteúdo dos arquivos alterados pelo da pasta `api/` do repositório.
3. Se mudou algo na API, suba `API_CODE_VERSION` no topo do `Data.gs` (limpa o cache do servidor).
4. **Implantar › Gerenciar implantações › lápis › Versão: Nova versão › Implantar.**
   Editar a implantação existente mantém a mesma URL (não crie uma implantação nova).
5. Se a versão trouxer gatilhos novos, rode `instalarGatilhos` uma vez no editor.
6. Se o `appsscript.json` ganhou permissão nova (ex.: 1.4.0, envio de e-mail), rode qualquer
   função no editor (ex.: `testarAlerta`, que também manda um e-mail de teste) e aceite a autorização **antes** de implantar.

### Ordem segura de publicação

O celular pode continuar com a versão anterior do app em cache por uma abertura. Por isso:

- Mudança de formato na API sempre **compatível com a versão anterior do app** (o app pede o
  formato novo por parâmetro; sem o parâmetro, a API responde no formato antigo).
- Quando houver as duas coisas, publique **primeiro o app** (GitHub) e só depois atualize a API.

