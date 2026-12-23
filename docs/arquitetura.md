# Arquitetura

## Fluxograma do sistema

```mermaid
flowchart TD
  subgraph Fontes
    B[Bancos e cartões<br/>extratos, faturas, prints]
    OF[Open Finance<br/>Meu Pluggy, só leitura]
  end
  subgraph Drive[Google Drive privado]
    E[01 - Entrada]
    P[02 - Processados/AAAA-MM]
    K[03 - Backups]
  end
  subgraph IA[Processamento]
    C[Claude<br/>carga, categorização,<br/>conferência, insights]
  end
  subgraph Google[Google privado]
    S[(Planilha<br/>Lançamentos, Contas, Previsto,<br/>Investimentos, Parametros,<br/>Insights, Auditoria)]
    A[API Apps Script<br/>login, lista de acesso,<br/>snapshot com cache]
    R[Arquivador Apps Script<br/>arquiva, backup, lembretes,<br/>avisos diários por e-mail]
  end
  subgraph GitHub[GitHub público]
    G[Repositório<br/>web/ e api/]
    W[Actions]
    PG[GitHub Pages<br/>PWA sem dados]
  end
  U[iPhones<br/>login Google + Face ID]

  B -->|exportação manual| E
  OF -->|gatilho 6h, 12h, 18h<br/>Importados, posição, faturas| S
  E -->|lê arquivos| C
  C -->|grava + Auditoria + versão| S
  R -->|move os processados| P
  R -->|backup semanal e dia 1| K
  S --> R
  A <-->|lê / grava| S
  U -->|POST + sessão| A
  U -->|abre o app| PG
  G --> W
  W -->|publica web/| PG
  W -->|clasp: nova versão| A
  W -->|clasp| R
```

Ações que o app grava (todas validadas na API e registradas na Auditoria): lançamento manual
(`tx.create`), "Paguei" (`pay.mark`), lembrete feito (`lembrete.feito`) e o lápis: corrigir
(`tx.edit`) e dividir (`tx.split`) um lançamento. Todo o resto chega pela carga dos extratos e do
Open Finance.

## Organograma do projeto

```mermaid
flowchart TD
  M[Mantenedor<br/>dono das contas Google e GitHub,<br/>aprova mudanças, envia extratos]
  U2[Usuária<br/>usa o app, envia extratos,<br/>revisa categorias]
  C[Claude<br/>operação de dados e desenvolvimento]
  M --> C
  U2 --> C
  C --> D1[Dados<br/>cargas, conciliação, Previsto,<br/>Investimentos, insights]
  C --> D2[Desenvolvimento<br/>app, API, documentação, deploy]
  M --> I[Infraestrutura<br/>Google: planilha, Apps Script, Drive<br/>GitHub: repositório, Pages, Actions, segredos]
```

## Visão em camadas

```
Bancos, Organizze, pesquisa web
            │ arquivos (Drive / 01 - Entrada)
            ▼
         Claude ── conector Google Sheets ──► Google Sheets (privado)
                                                   ▲
                                                   │ lê/grava só com sessão válida
                                          Apps Script (API)
                                                   ▲
                                                   │ POST text/plain + sessão
                                     GitHub Pages (PWA, sem dados)
                                                   ▲
                                         iPhones (login Google)
```

## Decisões

- **Front-end sem build e sem dependências em tempo de execução**: menos superfície de ataque e manutenção simples.
- **CSP em meta tag**: o GitHub Pages não permite headers. Sem `unsafe-inline`; dimensões dos gráficos aplicadas via CSSOM.
- **Service worker só com o casco do app**: respostas da API nunca passam por ele. O casco abre do cache e se atualiza em segundo plano.
- **Snapshot guardado no aparelho (IndexedDB)**: o app abre com os dados da última vez e pergunta à API, com a versão que tem, se algo mudou. Sem mudança, a resposta é mínima (`unchanged`). Detalhes de segurança em `SECURITY.md`.
- **Versão dos dados** = `Parametros!E9` (carga do Claude) + `E10` (edições manuais, contadas por gatilho `onEdit`). Muda a chave do cache do servidor e avisa o app.
- **Lançamentos compactos no snapshot**: dicionários para tipo, categoria, conta e uso; cada linha vira uma lista. Cerca de metade do tamanho.
- **POST `text/plain`**: evita preflight de CORS, que o Apps Script não trata.
- **Sessão própria assinada**: o ID token do Google é validado uma vez no login; depois, sessão HMAC de 7 dias (renovada enquanto o app é usado), revalidando a lista de acesso a cada chamada.
- **Planilha só na conta do mantenedor**: a outra usuária acessa os dados pelo app e só compartilha a pasta de Entrada.
- **Escrita mínima pelo app**: lançamento manual (`tx.create`), "Paguei" (`pay.mark`, aba Pagamentos), lembrete feito e o lápis (`tx.edit`, `tx.split`: categoria, descrição, uso e divisão; data, valor total e conta nunca mudam pelo app). O snapshot leva a linha de cada lançamento na planilha, e a API confere se ainda é o mesmo antes de gravar. Todo o resto chega pelo Claude a partir dos extratos e do Open Finance.
- **Open Finance só leitura** (`api/OpenFinance.gs`): roda só por gatilho de tempo, na conta do dono da planilha; nenhuma ação da API web alcança essas funções. Grava numa área de espera (Importados); o Claude confere duplicidade e lança. Sem CPF, agência ou número de conta.
- **Contas a pagar** calculadas no aparelho: Previsto (com dia e conta) fora do cartão + faturas pelo dia de vencimento da conta, cruzados com a aba Pagamentos.
- **Bloqueio com Face ID**: WebAuthn com o autenticador do aparelho; trava local, a proteção dos dados continua no login + API.
- **Uma tela por arquivo** (`web/js/tela-*.js`): o `app.js` só tem o login, o roteador e os eventos globais. Cada tela é carregada na primeira vez que abre (`import()`), e as outras são baixadas em segundo plano depois que o Início aparece. Cada tela registra os próprios botões em `nucleo.js` (`registrarAcoes`); o `app.js` tem um único ouvinte por tipo de evento. A checagem automática mede o que o celular baixa para abrir o Início (limite 70 KB gzip) separado do app inteiro.
- **Aviso do termômetro por Web Push** (`api/Push.gs`): padrão VAPID com assinatura ES256 feita no Apps Script (BigInt, nonce determinístico da RFC 6979), sem biblioteca. Par de chaves criado no primeiro uso e guardado só nas propriedades do script; os endereços dos aparelhos também (nunca na planilha). A notificação vai **sem conteúdo**: nenhum valor passa pelo serviço de push; o texto fixo está no `sw.js`. O `warmCache` (30 min) confere se a carinha ou a recomendação mudaram e manda uma vez por mudança, das 7h às 22h. Só aceita endereços dos serviços de push conhecidos (Apple, Google, Mozilla, Microsoft).
- **Camada `api.js`**: as telas não sabem se os dados são fictícios ou reais; trocar `MODE` de `demo` para `live` não muda nenhuma tela.
- **Análise calculada no aparelho** (`web/js/analise.js`): mês típico por mediana, margem de segurança, cenários de desemprego, independência financeira, meta de aporte e alugar x comprar. Parâmetros pessoais (datas, INSS, metas) ficam só na planilha e chegam pela API em `perfil`.
- **Deploy automático**: push em `main` publica `web/` no Pages e, quando muda `api/` ou `tools/arquivador/`, envia o Apps Script por clasp (nova versão da mesma implantação, mesma URL).
