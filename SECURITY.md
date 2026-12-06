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
2. Se tudo passar, emite uma **sessão própria**: payload com e-mail, expiração (7 dias) e versão, assinado com HMAC-SHA256 usando `SESSION_SECRET`.
3. Demais ações: valida assinatura (comparação em tempo constante), expiração, versão e se o e-mail **continua** na lista.
4. Só então lê ou grava a planilha.
5. Toda escrita é registrada na aba **Auditoria** com o e-mail já verificado, usando `LockService` para evitar concorrência.
6. Limite simples de requisições por usuário (`CacheService`).
7. **Renovação:** se faltam menos de 3 dias para a sessão vencer, a resposta traz uma sessão nova
   (mesmas regras, nova expiração de 7 dias). Sessão sem uso por 7 dias expira.
8. **Login negado:** conta Google válida fora de `ALLOWED_EMAILS` é registrada na Auditoria e gera
   e-mail para `ALERT_EMAIL` (ou o primeiro da lista), no máximo 1 por hora por conta. O e-mail
   tentado não volta para quem tentou.

## Escrita pelo app (lançamento manual, "Paguei", lembrete e lápis)

Escritas permitidas: `tx.create`, `pay.mark`, `lembrete.feito`, `tx.edit` e `tx.split`.
`tx.edit` (lápis) só muda categoria, descrição e uso de uma receita ou despesa; `tx.split` divide
uma em 2 a 6 partes que somam exatamente o valor do banco. Os dois conferem antes de gravar se a
linha ainda é o lançamento que o app mostrou (data, valor e descrição) e recusam se a planilha
mudou; data, valor total e conta nunca mudam pelo app; transferências e lançamentos com reembolso
a receber ficam de fora. Categoria precisa existir e ser do mesmo tipo; texto passa pela mesma
limpeza do `tx.create`. Gravam com `LockService`, anotam na Observacao quem mudou e registram o
antes e o depois na Auditoria.
`pay.mark` `pay.mark` só grava ou apaga uma linha da aba
Pagamentos, com chave validada (`AAAA-MM|ID` ou `AAAA-MM|FAT|conta`), e-mail verificado e Auditoria.

Em `tx.create`: A API valida tudo de novo (o formulário é só conveniência):
data no intervalo de 1 ano para trás e 60 dias para frente, tipo Despesa ou Receita, valor entre
0,01 e 1.000.000, categoria existente na aba Categorias, conta ativa na aba Contas, uso válido.
Texto livre perde caracteres de controle e ganha `'` na frente se começar com `= + - @` (não vira
fórmula). Envio repetido com o mesmo `nonce` não grava de novo. Limite de 20 gravações por minuto.
Grava com `LockService`, marca a Origem com o e-mail verificado e registra na Auditoria.

## Dados no aparelho

Desde a versão 1.3.0 o app guarda o último snapshot no **IndexedDB** do próprio site, para abrir
na hora. Regras:

- Só é usado com sessão válida (a validade é lida do token; quem autoriza continua sendo a API).
- É apagado no **Sair**, quando a sessão expira (7 dias sem uso) e quando a API responde que a sessão
  foi revogada ou o e-mail perdeu acesso. Revogar sessões (`revokeAllSessions`) apaga o cache
  na próxima vez que o app abrir com internet.
- Fica isolado na origem do site e protegido pela criptografia e pelo código do aparelho.
- O service worker continua sem guardar nenhuma resposta da API.
- **Bloqueio com Face ID** (opcional, Mais › Segurança): WebAuthn com o autenticador do próprio
  aparelho e verificação do usuário obrigatória. Pede ao abrir e ao voltar depois de 5 minutos, e
  esconde a tela na prévia do seletor de apps. É uma trava local, como a de app de banco: protege
  contra quem pega o celular desbloqueado; a proteção dos dados continua sendo o login + a API.
  Nenhum dado biométrico chega ao app. O iPhone pode listar a credencial em Ajustes › Senhas.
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
| `ALERT_EMAIL` | Opcional. Quem recebe o alerta de login negado (padrão: primeiro de `ALLOWED_EMAILS`) |

## Rotação e incidentes

- **Rotina:** trocar `SESSION_SECRET` uma vez por ano.
- **Celular perdido, suspeita de acesso, ou retirar alguém:** trocar `SESSION_SECRET` (ou incrementar `SESSION_VERSION`), ajustar `ALLOWED_EMAILS` se for o caso, e encerrar as sessões do Google na conta afetada (Conta Google > Segurança > Seus dispositivos). Lembre que o aparelho pode ter uma cópia dos dados até abrir o app com internet ou a sessão expirar; para um celular perdido, apague-o remotamente pelo Buscar iPhone.

## Configurações recomendadas do repositório

- Settings > Code security: **Secret scanning** e **Push protection** ativos (no plano gratuito, só reconhecem tokens de serviços conhecidos). Os padrões genéricos ficam na checagem própria (`tools/checks/verificar.mjs`), que barra a cada push: segredo, senha ou token atribuído no código, UUID (IDs da Pluggy e de contas), CPF, CNPJ, e-mail, ID de planilha e chave privada.
- Settings > Branches: proteger `main` (sem force push).
- Conta GitHub com MFA.
- Deploy automático do Apps Script: o token do clasp fica só no segredo `CLASPRC_JSON` (GitHub
  Actions); o workflow grava o arquivo com permissão restrita e apaga no fim. Ele só roda em push
  na `main` (protegida), nunca em pull request de fork. Para revogar: remover o acesso "clasp" em
  myaccount.google.com/permissions e apagar o segredo.
- GitHub Actions: cada ação de terceiros fica presa a um commit exato (SHA), não a uma etiqueta
  que pode ser movida; o Dependabot propõe as atualizações. O checkout não guarda credencial
  (`persist-credentials: false`). Ferramentas de checagem (ESLint) têm versão travada com
  lockfile e instalação sem scripts.
- Testes automáticos (`tools/testes`) rodam antes de cada publicação, com dados fictícios: um
  erro de cálculo ou de validação na API para o deploy.

## Reportar um problema

Abra uma issue sem incluir dados pessoais, ou contate o mantenedor.
