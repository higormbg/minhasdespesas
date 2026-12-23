# Operação

## Rotina mensal

1. Dia 1: chega o e-mail com o resumo do mês que fechou e o checklist dos extratos (arquivador).
2. Salvar extratos, faturas e prints na pasta **Minhas Despesas / 01 - Entrada** do Google Drive.
3. Pedir ao Claude (Projeto "Minhas Despesas"): "processa a Entrada".
4. O Claude padroniza, categoriza, marca uso e reembolsos, confere saldos e grava na planilha.
5. O Claude registra cada arquivo processado na aba **Arquivos**; o [arquivador](../tools/arquivador/README.md)
   renomeia (`AAAA-MM_Conta_tipo_periodo.ext`) e move para **02 - Processados / AAAA-MM** em até 1 hora.
   A pasta 01 fica só com o que ainda falta processar.
6. O Claude atualiza o previsto, os parâmetros (CDI, IPCA) e os insights.

## Aba Análise

- Usa os últimos 6 meses fechados (mediana por categoria) e a renda fixa do **Previsto**: mantenha
  salários e benefícios do Previsto em dia (aumento, troca de emprego), senão o termômetro erra.
- **Essencial x opcional** vem da coluna **Natureza** na aba **Categorias**. Categoria nova sem
  natureza conta como opcional (exceto as essenciais padrão do app).
- Referências usadas (em `web/js/analise.js`, objeto `REFS`): meta de poupança 20%, reserva de
  6 meses do essencial (CLT) e 12 de folga, seguro-desemprego 2026 (teto R$ 2.518,65, 5 parcelas).
  Atualizar o teto do seguro todo janeiro.
- Seguro-desemprego por pessoa (aba **Parametros**): **Admissão <nome>**, **Seguro-desemprego já pedido (vezes) · <nome>**,
  **Emprego anterior início/fim · <nome>** e **Último seguro-desemprego (data da dispensa) · <nome>**.
  Trocou de emprego? Atualize a admissão e o emprego anterior.
- Aposentadoria (aba **Parametros**): **Nascimento · <nome>**, **INSS estimado · <nome>** (simulação do Meu INSS),
  **Gasto mensal desejado na aposentadoria**, **Retorno real esperado**, **Taxa de retirada**,
  **Parar de trabalhar (idade)**, **Planejar até (idade)**, **Reserva para cuidados** e **Bem · <nome>** (valor FIPE de carro, moto etc., só informativo).

## Pastas no Google Drive

| Pasta | Uso |
|---|---|
| `Minhas Despesas/` | Raiz, com a planilha "Minhas Despesas - Base de Dados" |
| `01 - Entrada` | Arquivos novos a processar |
| `02 - Processados` | Arquivos já carregados, por mês |
| `03 - Backups` | Cópias mensais e semanais da planilha |
| `04 - Documentação` | Planejamento e guias |

## Segurança no dia a dia

- Trocar `SESSION_SECRET` uma vez por ano.
- Celular perdido: trocar `SESSION_SECRET` (ou incrementar `SESSION_VERSION`) e encerrar sessões do Google na conta afetada.
- Nunca subir arquivos de banco para o GitHub. O `.gitignore` bloqueia os formatos comuns.
- A cada push roda a **Checagem de performance e segurança** (aba Actions do GitHub). Ela mede o tamanho do app e o tempo de cálculo com 24 mil lançamentos fictícios. Também confere a CSP e procura e-mails, IDs de planilha, segredos e tokens no repositório. Se falhar, o GitHub manda e-mail; para rodar no computador, use `node tools/checks/verificar.mjs`.
- A conta do GitHub guarda a credencial que publica no Apps Script: mantenha a verificação em duas etapas ligada no GitHub e no Google.

## Atualizar a API (Apps Script)

### Automático (GitHub Actions)

Com a configuração abaixo feita uma vez, todo push em `main` que mexa em `api/` publica a API
sozinho: o workflow **Deploy Apps Script** envia os `.gs` com o clasp e cria uma **nova versão na
implantação existente** (mesma URL `/exec`, tirada do `API_URL` de `web/js/config.js`). Mudanças em
`tools/arquivador/` atualizam o código do Arquivador (os gatilhos continuam os mesmos). Também dá
para rodar à mão em **Actions › Deploy Apps Script › Run workflow**. Sem os segredos, o workflow
não faz nada.

Configuração (uma vez, num computador com Node.js):

1. Em <https://script.google.com/home/usersettings>, ligar **API do Google Apps Script**.
2. Rodar `npx @google/clasp@2.4.2 login` e entrar com a conta dona dos projetos.
3. No GitHub: **Settings › Secrets and variables › Actions › New repository secret**:
   - `CLASPRC_JSON`: o conteúdo inteiro do arquivo `~/.clasprc.json` criado no passo 2;
   - `APPS_SCRIPT_ID`: ID do projeto da API (editor › Configurações do projeto › ID do script);
   - `ARQUIVADOR_SCRIPT_ID` (opcional): ID do projeto do Arquivador.
4. Apagar o `~/.clasprc.json` do computador, se quiser (`npx @google/clasp@2.4.2 logout`
   invalidaria o token: não use, senão o GitHub perde o acesso).

Cuidados:

- O push substitui todos os arquivos do projeto pelos de `api/`: nada deve ser editado só no
  editor do Apps Script. As **propriedades do script** (segredos) não são afetadas.
- Se o `appsscript.json` ganhar uma permissão nova, abra o editor e rode uma função (ex.:
  `setupCheck`) para aceitar a autorização; até isso, a API nova responde com erro de permissão.
- Gatilhos novos: rodar `instalarGatilhos` (API) ou `instalar` (Arquivador) uma vez no editor.
- Revogar o acesso do GitHub: <https://myaccount.google.com/permissions> › remover o "clasp"
  e apagar o segredo `CLASPRC_JSON`.

### Manual (editor do Apps Script)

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

