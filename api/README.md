# API (Google Apps Script)

Status: **completa para as telas do MVP** (início, gastos, categoria, investimentos, previsto, reembolsos, contas, insights). O app roda em modo `demo` até `MODE` virar `live`.

## Arquivos

- `Main.gs`: roteamento, tratamento de erro, ações públicas x protegidas.
- `Auth.gs`: validação do ID token do Google, sessão HMAC de 7 dias renovável, lista de acesso, limite de requisições, alerta de login negado.
- `Data.gs`: leitura da planilha, snapshot com cache e auditoria.
- `Write.gs`: únicas escritas do app, validadas no servidor: `tx.create` (lançamento manual), `pay.mark` ("Paguei"), `tx.edit` e `tx.split` (lápis: corrigir e dividir).
- `Lembretes.gs`: aba Lembretes e "Já fiz" (`lembrete.feito`).
- `OpenFinance.gs`: importação só leitura do Open Finance (Meu Pluggy), por gatilho de tempo: transações na aba Importados, posição em Posicoes OF (contas, reservas, investimentos, cartões e empréstimos), faturas em Faturas OF e movimentos dos investimentos em Movimentos OF. Credenciais só nas Propriedades do script.
- `Setup.gs`: `setupCheck()` (confere configuração e pede autorizações) e `revokeAllSessions()` (derruba todas as sessões), `instalarGatilhos()` e `testarAlerta()`.
- `appsscript.json`: manifesto (fuso, escopos mínimos, Web App).

## Configuração (Script Properties)

Em **Configurações do projeto > Propriedades do script**:

| Chave | Valor |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID do OAuth (Google Cloud) |
| `ALLOWED_EMAILS` | os dois e-mails, separados por vírgula |
| `SPREADSHEET_ID` | ID da planilha "Minhas Despesas - Base de Dados" |
| `SESSION_SECRET` | rode `generateSessionSecret()` no editor e copie o resultado do log |
| `SESSION_VERSION` | `1` |

Depois de preencher, rode `setupCheck()` no editor: ele pede as autorizações e confere tudo sem mostrar segredos.

## Implantação

1. Implantar > Nova implantação > Tipo **App da Web**.
2. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**.
3. Copie a URL `/exec` para `web/js/config.js` (`API_URL`) e mude `MODE` para `live`.

"Qualquer pessoa" é necessário para o app chamar a API do GitHub Pages; a proteção está no código: sem sessão válida e e-mail autorizado, nenhuma ação devolve dados.

## Deploy automático (clasp + GitHub Actions)

O workflow `.github/workflows/apps-script.yml` publica esta pasta a cada push em `main` que
altere `api/`, como nova versão da implantação existente (a URL `/exec` não muda). Configuração
e cuidados em [docs/operacao.md](../docs/operacao.md#automático-github-actions).

Para rodar o clasp à mão:

```bash
npx @google/clasp@2.4.2 login
echo '{"scriptId":"<ID do script>","rootDir":"."}' > api/.clasp.json   # ignorado pelo git
cd api && npx @google/clasp@2.4.2 push --force
```
