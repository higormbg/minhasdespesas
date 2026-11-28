# Arquitetura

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
- **Escrita mínima pelo app**: só lançamento manual (`tx.create`) e "Paguei" (`pay.mark`, aba Pagamentos). Todo o resto chega pelo Claude a partir dos extratos.
- **Contas a pagar** calculadas no aparelho: Previsto (com dia e conta) fora do cartão + faturas pelo dia de vencimento da conta, cruzados com a aba Pagamentos.
- **Bloqueio com Face ID**: WebAuthn com o autenticador do aparelho; trava local, a proteção dos dados continua no login + API.
- **Camada `api.js`**: as telas não sabem se os dados são fictícios ou reais; trocar `MODE` de `demo` para `live` não muda nenhuma tela.
