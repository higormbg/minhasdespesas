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
- **Service worker só com o casco do app**: respostas da API nunca são cacheadas.
- **POST `text/plain`**: evita preflight de CORS, que o Apps Script não trata.
- **Sessão própria assinada**: o ID token do Google é validado uma vez no login; depois, sessão HMAC de 14 dias, revalidando a lista de acesso a cada chamada.
- **Planilha só na conta do mantenedor**: a outra usuária acessa os dados pelo app e só compartilha a pasta de Entrada.
- **Camada `api.js`**: as telas não sabem se os dados são fictícios ou reais; trocar `MODE` de `demo` para `live` não muda nenhuma tela.
