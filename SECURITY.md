# Segurança

## Princípio

Este repositório é público. Tudo que está aqui pode ser lido e alterado por qualquer pessoa no navegador dela. Por isso **nenhuma decisão de acesso acontece no front-end**: esconder botões ou checar e-mail em JavaScript não protege nada. Toda proteção está na API (Apps Script), antes de qualquer leitura ou escrita.

## O que pode ficar no repositório

- Google OAuth **Client ID** (público por natureza).
- URL pública da API do Apps Script (inútil sem token válido).
- HTML, CSS, JavaScript, ícones e manifest da PWA.
- Categorias genéricas e **dados fictícios** do protótipo.

## O que nunca pode ficar no repositório

- Segredo de assinatura de sessão (`SESSION_SECRET`).
- Refresh tokens, access tokens, chaves privadas, credenciais de Service Account.
- E-mails autorizados (ficam em Script Properties).
- ID da planilha (fica em Script Properties).
- Extratos, faturas, planilhas ou qualquer dado financeiro real.
- Arquivos `.env` ou `.clasp.json` com IDs pessoais.

O `.gitignore` bloqueia os formatos mais comuns (`.xlsx`, `.csv`, `.ofx`, `.pdf`, `.env`), mas a regra vale para qualquer formato.

## Fluxo de validação na API

Para **toda** requisição, nesta ordem:

1. `auth.login`: recebe o ID token do Google e valida no endpoint `tokeninfo`:
   - `aud` igual ao Client ID configurado;
   - `iss` igual a `accounts.google.com` ou `https://accounts.google.com`;
   - `exp` no futuro;
   - `email_verified` verdadeiro;
   - e-mail presente na lista `ALLOWED_EMAILS`.
2. Se tudo passar, emite uma **sessão própria**: payload com e-mail, expiração (14 dias) e versão, assinado com HMAC-SHA256 usando `SESSION_SECRET`.
3. Demais ações: valida assinatura (comparação em tempo constante), expiração, versão e se o e-mail **continua** na lista.
4. Só então lê ou grava a planilha.
5. Toda escrita é registrada na aba **Auditoria** com o e-mail já verificado, usando `LockService` para evitar concorrência.
6. Limite simples de requisições por usuário (`CacheService`).

## Dados no aparelho

Desde a versão 1.3.0 o app guarda o último snapshot no **IndexedDB** do próprio site, para abrir
na hora. Regras:

- Só é usado com sessão válida (a validade é lida do token; quem autoriza continua sendo a API).
- É apagado no **Sair**, quando a sessão expira (14 dias) e quando a API responde que a sessão
  foi revogada ou o e-mail perdeu acesso. Revogar sessões (`revokeAllSessions`) apaga o cache
  na próxima vez que o app abrir com internet.
- Fica isolado na origem do site e protegido pela criptografia e pelo código do aparelho.
- O service worker continua sem guardar nenhuma resposta da API.
- **Modo privacidade** (olho no topo): os valores em dinheiro são mascarados na geração da tela,
  então nem chegam ao HTML. A escolha fica salva no aparelho.

## Segredos e configuração (Script Properties do Apps Script)

| Chave | Conteúdo |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID do OAuth |
| `ALLOWED_EMAILS` | E-mails autorizados, separados por vírgula |
| `SPREADSHEET_ID` | ID da planilha |
| `SESSION_SECRET` | Segredo aleatório, 64+ caracteres |
| `SESSION_VERSION` | Número inteiro; incrementar invalida todas as sessões |

## Rotação e incidentes

- **Rotina:** trocar `SESSION_SECRET` uma vez por ano.
- **Celular perdido, suspeita de acesso, ou retirar alguém:** trocar `SESSION_SECRET` (ou incrementar `SESSION_VERSION`), ajustar `ALLOWED_EMAILS` se for o caso, e encerrar as sessões do Google na conta afetada (Conta Google > Segurança > Seus dispositivos). Lembre que o aparelho pode ter uma cópia dos dados até abrir o app com internet ou a sessão expirar; para um celular perdido, apague-o remotamente pelo Buscar iPhone.

## Configurações recomendadas do repositório

- Settings > Code security: **Secret scanning** e **Push protection** ativos.
- Settings > Branches: proteger `main` (sem force push).
- Conta GitHub com MFA.

## Reportar um problema

Abra uma issue sem incluir dados pessoais, ou contate o mantenedor.
