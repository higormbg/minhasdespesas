# API (Google Apps Script)

Status: **esqueleto de segurança pronto; endpoints de dados parciais.** O app roda em modo `demo` até a fase de instalação.

## Arquivos

- `Main.gs`: roteamento, tratamento de erro, ações públicas x protegidas.
- `Auth.gs`: validação do ID token do Google, sessão HMAC de 14 dias, lista de acesso, limite de requisições.
- `Data.gs`: leitura da planilha e auditoria.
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

## Implantação

1. Implantar > Nova implantação > Tipo **App da Web**.
2. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**.
3. Copie a URL `/exec` para `web/js/config.js` (`API_URL`) e mude `MODE` para `live`.

"Qualquer pessoa" é necessário para o app chamar a API do GitHub Pages; a proteção está no código: sem sessão válida e e-mail autorizado, nenhuma ação devolve dados.

## Deploy com clasp (opcional)

```bash
npm i -g @google/clasp
clasp login
clasp clone <scriptId> --rootDir api   # gera .clasp.json (ignorado pelo git)
clasp push
```
