# Histórico de versões

A versão aparece no app em **Mais › Sobre** e na tela de login.
A cada publicação, rode `node tools/versao.mjs X.Y.Z`: sobe `VERSION` em `web/js/config.js` e em `web/sw.js` e o `?v=` dos arquivos do app.

## API 1.16.0 · 28/12/2026 (Open Finance completo)
- **Movimentos dos investimentos** (aba nova Movimentos OF): aplicações, resgates, juros, cupons, amortizações, IR e IOF de cada investimento nos últimos 400 dias. A rotina passa a separar aporte de rendimento sem extrato.
- **Reservas da conta** (cofrinhos do Mercado Pago, quando o banco manda) e **aplicação automática** (Itaú) entram na posição como linhas próprias.
- **Empréstimos e financiamentos**, quando o banco manda, entram na posição com o saldo devedor.
- Aba Importados ganha **Vencimento fatura** (em que fatura do cartão a compra cai, segundo o banco) e **Categoria banco** (a categoria da Pluggy, só para ajudar a categorizar).

## 1.31.1 · 26/12/2026
- Ao se atualizar, o app apaga só as próprias cópias antigas. Antes apagava também as dos outros apps do mesmo endereço (Meu Painel, Meus Voos e Meus Idiomas), que podiam não abrir sem internet.

## 1.31.0 · 25/12/2026
- **Gastos x inflação** em Relatórios › Ano: na comparação com o período anterior, aparece o IPCA (Banco Central) do intervalo e quanto vocês gastaram a mais ou a menos já descontada a inflação. Só quando o período anterior está completo.

## 1.30.1 · 23/12/2026
- **Botão do Google no login** volta a aparecer normal: o Google precisa saber de qual site vem o pedido. Vai só o endereço do site, nunca a tela nem dados (mesmo ajuste do Meus Voos).

## API 1.15.1 · 23/12/2026 (segurança)
- A API só aceita nomes de ação da própria lista (nomes herdados do JavaScript, como "constructor", passavam pela porta sem login; não devolviam dado nenhum) e recusa pedidos acima de 64 KB.
- A ferramenta que publica o Apps Script (clasp) passa a ter todas as dependências travadas.

## 1.30.0 · 23/12/2026
- **"Lido" na Análise:** os cartões de leitura (Quando dá para parar, Meta de aporte, Fase de usufruir, Alugar ou comprar, Livre para aproveitar e Boas práticas) podem ser marcados como lidos e somem só naquele aparelho. Voltam sozinhos, com aviso, se a conclusão mudar ou se o número principal mudar mais de 10%. "Ver lidos", no fim da tela, abre os que foram marcados.
- "Termômetro do mês" virou **"Salário x gastos"**, para não confundir com o termômetro do dia.
- **Backup semanal** da planilha, além do mensal.

## 1.29.0 · 20/12/2026
- **Folha de cada conta** ("Por que esse número?" em Contas): a lista virou **Últimos movimentos** e mostra também transferências, aplicações, resgates e ajustes de saldo, que antes não apareciam (parecia que a conta de investimento não mexia desde outubro).
- **Rendimento por mês x CDI** nas contas de investimento (e na conta corrente que rende, como a do Mercado Pago): quanto rendeu em cada um dos últimos 6 meses fechados, em R$ e em % do saldo do começo do mês, comparado com o CDI do mês.
- API 1.15.0: o snapshot traz as transferências e os ajustes dos últimos 13 meses só para essa folha (o app antigo ignora).

## 1.28.2
- Previsto: a linha do mês atual mostra quanto ainda falta, que é o que soma ao patrimônio de hoje.

## 1.28.1
- Início: o valor de fim do mês aparece inteiro, em linha própria.
- Relatórios: variação contra uma média quase zero vira "novo no mês"; de 3× para cima mostra "N× a média". "Maior alta" ordena pelo aumento em reais.
- Botão + some ao rolar para baixo e volta ao rolar para cima.
- Indicadores em pares alinhados pelo topo.

## 1.28.0 · 16/12/2026

- **Sinal de menos** tipográfico (−) colado ao valor; "−0%" virou "0%".
- **Início:** a linha dos 6 meses não vaza mais do cartão; o mês virou uma linha só (Receitas · Despesas · Poupança, com o fim do mês embaixo); metas mostram só as 3 que pedem atenção, com barra fina; lembretes só aparecem quando há algo vencendo; termômetro em 3 linhas com "ver mais", e a recomendação de Pix ou cartão sempre visível.
- **A pagar e lembretes:** botão de pagar/feito compacto (check), nome da conta em até 2 linhas, sem o "·" sobrando quando a conta não tem banco.
- **Cabeçalho enxuto:** filtros em pílulas pequenas sobre o fundo da página.
- **Abertura mais leve:** os estilos das telas de detalhe saíram para `css/telas.css`, carregado logo depois do Início (a abertura caiu de 69,7 para 67,1 KB).

## 1.27.0 · 16/12/2026

Visual executivo (aprovado na maquete de antes e depois):
- **Início:** o "Deve sobrar no mês" virou o número de destaque, comparado com o que sobrou no mês passado. Abaixo, 4 indicadores com ▲/▼ contra o mês anterior e uma linha dos últimos 6 meses (gasto e receitas).
- **Status discreto nas contas:** bolinha + texto curto ("ontem 19:09", "extrato de 05/12"); laranja só para "atualizar". O selo "sinc" de cada conta saiu (o rodapé continua dizendo o que vem pelo Open Finance).
- **Sem sublinhado pontilhado** nos valores: o toque continua abrindo o "por que esse número?".
- **Números alinhados** (algarismos de largura fixa) e centavos menores nos valores de destaque.
- **Fonte Inter**, hospedada no próprio app (licença OFL em `web/fonts`), e paleta escura mais sóbria.
- Termômetro: a recomendação de Pix ou cartão ganhou linha própria.

## 1.26.4 · 16/12/2026

- Carteira com desenho próprio (carteira verde com um cartão aparecendo).
- Ícones: quando o Google não acha o ícone do banco (ex.: Sicredi), o app tenta o .ico do próprio site, pelo serviço do DuckDuckGo, antes de voltar à sigla.

## 1.26.3 · 16/12/2026

- Itaú volta ao ícone do site do banco. Raiô passa a usar o ícone do site oficial (raiobeneficios.com).

## 1.26.2 · 16/12/2026

- Itaú com monograma azul-marinho (tom do Personnalité), já que o site do banco só publica o ícone laranja. Raiô volta para o monograma.

## 1.26.1 · 16/12/2026

- Ícones: Itaú tenta primeiro o ícone do Personnalité; Raiô, Bourbon (Zaffari Card) e Sicredi ganharam endereços. Cada banco tem mais de um endereço e o app tenta o próximo quando o site não publica ícone.

## 1.26.0 · 16/12/2026

- **Ícone de cada banco** nas contas, cartões e investimentos: o próprio ícone do site do banco (Itaú, Nubank, Mercado Pago, XP, C6, Caixa, Sicredi, Wise, Avenue, Amazon, Wiipo, Ticket, Tesouro), buscado na hora pelo serviço de ícones do Google. O repositório não guarda logotipos. Sem internet, ou para banco sem ícone (Raiô, Bourbon), continua o monograma colorido.
- Gráficos (colunas, rosca, entradas x saídas, barra empilhada) saíram do módulo da abertura: o Início abre com 2 KB a menos.

## 1.25.1 · 13/12/2026

- **Início sempre pelo vencimento da fatura:** receitas, despesas, saldo do mês, metas e "Deve sobrar no mês" contam a compra no cartão no mês em que a fatura vence. Antes, o Início seguia a chave Pagamento/Compra marcada em Relatórios, que não aparece no Início: com "Compra", a fatura que vence em 01/12 ficava em novembro. A chave continua valendo em Relatórios, Lançamentos, Previsto e Análise. O "Gasto até hoje" segue pela data da compra.
- Pagar a fatura antes do vencimento não muda nada: o pagamento é transferência, e as compras ficam no mês do vencimento.
- Os cartões da demonstração ganharam dia de fechamento e vencimento. 1 teste novo (64 no total).

## 1.25.0 · 13/12/2026

- **Aviso do termômetro no celular:** em **Mais › Avisos no celular**, cada um ativa no seu iPhone (app aberto pelo ícone da Tela de Início, iOS 16.4 ou mais novo). Chega uma notificação quando o termômetro muda de carinha ou de recomendação (Pix, cartão, tanto faz ou segurar) e no dia 1. A notificação não traz valores: o texto é fixo e os detalhes aparecem ao abrir o app. Dá para mandar um teste e desligar.
- **Selo "novo"** no termômetro do Início quando a frase mudou desde a última vez que o aparelho a mostrou.
- API 1.14.0: envio padrão Web Push (VAPID, assinatura ES256 feita no próprio Apps Script, sem biblioteca externa). As chaves e os aparelhos ficam só nas propriedades do script. Conferência a cada 30 minutos, junto com o aquecimento do cache, entre 7h e 22h.
- 6 testes novos (63 no total), incluindo a assinatura conferida contra a implementação de referência do Node.

## 1.24.0 · 12/12/2026

- **Termômetro do casal no Início:** a frase do dia com a carinha (😎 🙂 😬 😟 😱 💀), que a rotina escreve todo dia na aba Insights, agora aparece logo abaixo do painel de hoje. Ao tocar, abre as metas do mês. Ela não aparecia porque os insights tinham saído do Início na 1.22.0.
- Os insights trazem a validade ("Vale ate") para o app: o que venceu some sozinho, inclusive o termômetro de ontem, mesmo antes de os dados mudarem.

## 1.23.1 · 11/12/2026

- **Painel do Início, "Gasto até hoje":** agora é sempre pela data da compra, como diz a explicação. Antes ele seguia a chave Pagamento/Compra dos Relatórios e, em Pagamento, somava as faturas que venceram no mês (por exemplo, a fatura da XP de 01/12, com compras de novembro). A comparação com o mês passado segue a mesma regra.

## 1.23.0 · 10/12/2026

- **Rendimentos por mês (Investir):** gráfico novo, em R$, com quanto o dinheiro rendeu em cada um dos últimos 12 meses, sem contar aportes e resgates. Cada barra se divide em duas partes:
  - **Caiu na conta:** cupons de COE, CRA e debêntures, FII, juros do fundo e rendimento das contas.
  - **Rendeu na aplicação:** CDB, LCI, Tesouro, fundos e cofrinhos, que só aumentam o saldo.

  No mês atual, a parte das aplicações, que só entra na planilha no dia 1, aparece estimada pelas taxas contratadas, hachurada. A linha tracejada é a média dos meses completos, e a frase de cima diz quanto isso dá por dia. Ao tocar numa barra, aparece de que conta veio cada valor.
- 2 testes novos (56 no total).

## 1.22.1 · 10/12/2026

- **Painel do Início:** "Gasto hoje", que quase sempre ficava zerado porque o Open Finance traz as compras com atraso, virou **"Gasto até hoje"**: as despesas do mês pela data da compra até hoje.
  - Embaixo aparece quanto foi gasto no mesmo período do mês passado; o valor fica em vermelho se o mês atual estiver mais de 10% acima.
  - Ao tocar, mostra o gasto por categoria.
- O patrimônio de 7 dígitos não corta mais no painel.

## API e arquivador · 09/12/2026

- **Insights com validade:** coluna nova "Vale ate" na aba Insights. Depois dessa data, o insight some do app e do e-mail do dia 1. A rotina reescreve os insights todo dia 1 com base no mês que fechou.

## 1.22.0 · 09/12/2026

- **Início executivo:** no topo, o painel de hoje com:
  - o que há nas contas correntes agora;
  - o gasto de hoje (e o do mês);
  - quanto deve sobrar no mês, contando o que ainda está previsto;
  - o patrimônio.

  Depois vem o que pede atenção (a pagar, revisar, lembretes) e, abaixo, o mês: receitas e despesas, metas, objetivos, saldos de cada conta e dinheiro livre para investir.
- **Saiu do Início:**
  - **Insights:** continuam em Mais › Insights.
  - **Card grande do patrimônio:** virou uma linha no painel; o detalhe abre ao tocar.
  - **Aporte do mês:** foi para Relatórios › Metas.
  - **Chave "Cartão pela data de":** fica em Relatórios, Previsto e Análise. A escolha vale para o app todo.

## 1.21.0 · 09/12/2026

- **Objetivos:** aba nova Objetivos na planilha (nome, valor alvo, data e guardado à parte). O app soma o saldo das aplicações com o mesmo nome na coluna Objetivo da aba Investimentos e mostra a barra de progresso, quanto falta e quanto guardar por mês até a data. Também avisa quando parte do dinheiro está numa aplicação que só vence depois da data alvo. Aparece no Início (versão curta) e em Investir (com as aplicações de cada objetivo). Tocar no valor mostra a conta.
- **Avisos diários por e-mail:** todo dia às 8h, um e-mail só quando há algo novo:
  - conta do Previsto, fatura de cartão ou lembrete vencendo em até 2 dias;
  - o mesmo item no dia do vencimento e, se ainda não aparece como pago, no dia seguinte;
  - meta do mês que passou de 90% e de 100%.

  Cada aviso sai uma vez só. Liga e desliga em Parametros › "Avisos diários por e-mail".
- 10 testes novos (53 no total).

## 1.20.5 · 09/12/2026

- **Sinal ruim:** as chamadas ao servidor têm tempo-limite (25 s; 45 s para baixar os dados). Em vez de ficar em "Salvando…" para sempre, o app avisa que o servidor não respondeu, e a página de erro do Google vira uma mensagem clara.
- **Salvar de novo sem duplicar:** se o envio de um lançamento falhar e você tocar em Salvar de novo com os mesmos dados, a API reconhece o envio e não grava duas vezes, mesmo que a primeira tentativa tenha chegado no meio da segunda.
- **Open Finance:** a importação formata só as linhas novas da aba de importados, não a coluna inteira a cada rodada; fica mais rápida conforme a aba cresce.
- 5 testes novos (43 no total).

## 1.20.4 · 08/12/2026

- **Rosca:** a fatia "Outras" também abre os lançamentos, só das categorias que ela junta (com o filtro "Outras categorias" no topo). No centro, o percentual e o link ficam em linhas separadas e o nome longo quebra em duas linhas, sem cortar.

## 1.20.3 · 08/12/2026

- **Rosca das categorias tocável:** as fatias maiores mostram o percentual em cima. Tocar numa cor destaca a fatia e mostra no centro o nome da categoria, o valor e o percentual; um segundo toque (ou o link "ver lançamentos") abre a categoria. Tocar no miolo volta ao total.

## 1.20.2 · 06/12/2026

- **Testes automáticos:** 38 testes com dados fictícios conferem os cálculos do app (resumo do mês, usos, categorias, faturas do cartão, patrimônio, análise) e as regras da API (edição e rateio, Open Finance, privacidade das descrições, sessão). Rodam no GitHub a cada mudança e o app e a API só são publicados se passarem.
- **Checagem de código** (ESLint 10) no GitHub, com versão travada e atualização mensal pelo Dependabot.
- **GitHub Actions** presas a versões exatas (SHA) e sem guardar credencial no checkout.
- **Busca de dados sensíveis no repositório** ampliada (o plano gratuito do GitHub não tem padrões genéricos): segredo ou senha no código, IDs da Pluggy e de contas, CPF e CNPJ.
- Sem mudança visível no app.

## API e arquivador · 06/12/2026

- **E-mail do dia 1:** o checklist de prints e extratos lista só o que ainda é manual (contas fora do Open Finance e os investimentos que ele não traz), em vez de todas as contas.
- **Open Finance:** o nome do banco nos lembretes de renovação e na hora da última sincronização vem da aba Contas ("C6 Bank", "Amazon"), não do nome técnico que o banco manda ("C6 BANK", "OUTROS"); o app acha a hora certa de cada conta.
- **Resumo da importação:** traz nome e ID de cada conta ainda sem vínculo.

## 1.20.1 · 05/12/2026

- **Número do ajuste:** Mais › Sobre e a tela de login mostram o "ajuste nº", que soma 1 a cada mudança publicada no repositório (contagem de commits), para acompanhar quanto o app já mudou. A versão (1.20.1) continua sendo usada para atualizar o app no celular.

## 1.20.0 · 05/12/2026

- **Gráficos do Previsto tocáveis:** tocar numa coluna de "Despesas fixas previstas" (ou "Receitas previstas") mostra os itens daquele mês; tocar numa coluna do "Patrimônio projetado", ou no patrimônio da tabela, mostra a conta do mês (patrimônio do início + receitas − despesas, e de onde vem cada parte, inclusive quando entra o gasto médio).
- **Tabela do patrimônio cabe no celular:** valores sem centavos, sem cortar a coluna Patrimônio.

## 1.19.2 · 05/12/2026 (limpeza)

- Código sem uso removido (gráfico de barras antigo e o estilo dele, um dado fictício e uma função do arquivador que ninguém chamava).
- Documentação atualizada: o que o app pode gravar (lápis), Open Finance na arquitetura e na segurança, arquivos da API.
- API: o levantamento de campos do Open Finance (aba Campos OF) passa a rodar uma vez por semana, com menos chamadas ao banco.
- Planilha: aba LEIA-ME atualizada com todas as abas e as regras novas (lápis, divisão, Open Finance).

## 1.19.1 · 05/12/2026

- **Desempenho nas correções:** cada correção pelo lápis aparece na hora; a confirmação com a planilha agora baixa os dados uma vez só, logo depois da última correção, em vez de uma vez por correção (revisar 10 compras seguidas = 1 download, não 10). As opções do formulário (categorias mais usadas e descrições) são calculadas uma vez por carga de dados.

## 1.19.0 · 05/12/2026

- **Dividir lançamento (rateio):** no lápis, "Dividir o valor" separa uma compra em até 6 partes, cada uma com categoria, descrição e uso próprios (ex.: parte presente, parte gasto pessoal). A primeira parte fica com o que sobra do total, então a soma é sempre o valor que o banco cobrou. Na planilha, a primeira parte fica na linha original e as outras entram no fim da aba, todas com "Rateio da linha N (total R$ X)" na observação; a rotina usa isso para não lançar a compra de novo. Fica registrado na Auditoria.

## API · 05/12/2026 (Open Finance da Ângela)

- **Pagamento de fatura:** cada banco registra o pagamento de um jeito. O Bradescard (cartão Amazon) põe o pagamento na fatura seguinte, e o app teria mostrado a fatura paga como em atraso. Agora a coluna Pago da aba Faturas OF é o quanto foi pago daquela fatura: o jeito de cada cartão sai do histórico dele, e vale também o pagamento que já aparece nas transações do cartão depois do fechamento.

## 1.18.1 · 05/12/2026

- **Open Finance da Ângela (preparação):** a importação aceita os bancos de uma segunda pessoa. Ela pode ter aplicação própria na Pluggy ou usar a do Higor, conectando o Meu Pluggy dela como mais um item. O mesmo banco nas duas pessoas (Mercado Pago, por exemplo) aparece separado na hora da última sincronização, e o lembrete de renovar a autorização leva o nome de quem é.
- **API:** um banco ou uma pessoa com problema não derruba mais a importação dos outros. A falha aparece no resumo da Auditoria, e a posição e as faturas ficam as da importação anterior, para nada parecer sumido.

## 1.18.0 · 05/12/2026

- **Editar lançamento no app:** todo lançamento tem um lápis ao lado do valor. Ele abre um formulário para trocar a categoria (só as cadastradas, as mais usadas primeiro), a descrição e o uso (Comum, Higor, Ângela). Data, valor e conta vêm do banco e não mudam por ali. A planilha confere se o lançamento ainda é o mesmo antes de gravar, anota na observação quem editou e registra o antes e o depois na Auditoria.
- **A revisar no Início:** as compras que o Claude não soube classificar aparecem num card próprio, com o lápis. Quando a mesma descrição já teve categoria antes, o formulário sugere essa categoria. Ao salvar, o item sai da lista. No modo privado o lápis e o card ficam escondidos.

## 1.17.0 · 05/12/2026

- **Fatura exata do cartão:** quando a fatura fecha, o banco manda pelo Open Finance o total, o vencimento, o pagamento mínimo e os encargos. A pagar passa a mostrar esse valor exato (em vez da estimativa) e o "Por que esse número?" mostra quando fechou, o mínimo e os encargos cobrados (juros, IOF, multa), se houver. Quando o banco registra o pagamento, a fatura sai sozinha da lista. O dinheiro livre para investir também usa o valor exato.
- **API:** nova aba Faturas OF, refeita a cada importação, com as faturas dos últimos 13 meses de cada cartão ligado. Encargos zerados que alguns bancos mandam não aparecem mais. Correção: datas que o banco manda (vencimento, aplicação, carência) podiam cair um dia antes por causa do fuso.

## API · 04/12/2026 (Open Finance, mais dados)

- A posição do Open Finance passa a guardar, por investimento, quanto dá para resgatar hoje, o IR e o IOF provisionados, a data da aplicação e a carência; por cartão, o limite total, o limite livre, o vencimento e o pagamento mínimo da fatura aberta.
- As transações importadas ganham a forma de pagamento (Pix, TED, boleto) e o código do ramo da loja (MCC), que ajudam a categorizar. Do pagador e do recebedor nada é guardado.
- Uma vez por dia, a aba Campos OF lista quais campos cada banco realmente manda e em quantos registros vêm preenchidos (só nomes e contagens, nenhum valor), inclusive faturas do cartão e movimentos dos investimentos.

## 1.16.0 · 04/12/2026

- **Lembrete e conta prevista juntos:** um lembrete com valor que também está no Previsto (mesmo mês, mesmo valor), como o IPVA, aparecia duas vezes no Início. Agora aparece uma vez só: no card Lembretes até faltar uma semana e depois em A pagar, com a instrução do lembrete. "Paguei" também marca o lembrete como feito, e "Desfazer" desfaz os dois. Se a conta for quitada pelo extrato, o lembrete deixa de ficar pendente. Em Mais › Lembretes, ele mostra que também está no Previsto.
- **Correção:** duas gravações seguidas (por exemplo, pagar e marcar um lembrete) podiam deixar o app mostrando por um tempo o dado de antes da segunda. Agora o app baixa de novo depois da última gravação.
- **API (Open Finance):** os rendimentos diários da conta corrente (o Mercado Pago credita vários por dia) já chegam como Ignorados em Importados; a rotina soma o mês e lança um rendimento só.

## 1.15.1 · 03/12/2026

- **Correção:** os números dos cartões de resumo (Receitas, Despesas, Saldo, Poupança e os de Relatórios e Investir) voltaram ao tamanho e às cores de antes (verde e vermelho). Desde a 1.14.0 eles pegavam o estilo do rótulo e ficavam menores e cinza.

## 1.15.0 · 03/12/2026

- **Código organizado por tela:** o arquivo principal do app (2.082 linhas) virou um casco de 330 linhas mais um arquivo por tela (Início, Relatórios, Lançamentos, Investir, Previsto, Análise, Novo, Mais) e dois módulos compartilhados. Cada tela é carregada só quando abre; as outras vêm em segundo plano. Nada muda no uso: as 126 telas testadas saíram idênticas à versão anterior.
- **Abertura mais leve:** para mostrar o Início o celular baixa menos da metade do JavaScript de antes (60 KB comprimidos); a análise, a rentabilidade e as explicações dos números só carregam quando usadas. Num celular simulado mais lento, o Início ficou pronto cerca de 24% mais rápido.
- **Checagem automática:** passa a medir o tamanho da abertura separado do app inteiro, com limite por arquivo menor (30 KB).

## 1.14.0 · 03/12/2026

- **Por que esse número? (todas as telas):** tocar num valor (sublinhado pontilhado) abre uma folha com o que ele é, a conta que chegou nele, de onde vem o dado e quando foi atualizado, e um atalho para os lançamentos. Vale para receitas, despesas, saldo e poupança do mês (e a projeção de fim do mês), patrimônio, saldo de cada conta e cartão, contas a pagar, lembretes, metas, aporte, dinheiro livre, categorias, balanço, ano, previsto, carteira, cada aplicação, liquidez e cada lançamento. O resto da linha continua abrindo a lista, como antes.
- A explicação é calculada só no toque, com os dados que já estão no aparelho: nenhuma chamada nova à API e nenhum custo para abrir as telas. Respeita o modo privado (valores e descrições mascarados). O botão voltar do celular fecha a folha.

## 1.13.1 · 03/12/2026

- **Open Finance por banco:** cada conta com a etiqueta "sinc" mostra a hora em que o Meu Pluggy buscou os dados daquele banco ("banco hoje 11:22"); a linha do card Saldos lista a última importação e a hora de cada banco.

## 1.13.0 · 02/12/2026

- **Dinheiro livre para investir (Início):** quanto do dinheiro parado nas contas correntes pode ir para investimento sem faltar até o dia 5 do mês seguinte. Conta o saldo de hoje, as entradas e saídas do Previsto, as faturas que vencem até lá (conferidas ou estimadas pela média de 90 dias, mais o que ainda entra até o fechamento) e os gastos do dia a dia fora do cartão; o ponto mais baixo menos o colchão é o valor livre. "Como chegou nesse valor" abre a conta. O colchão fica em Parametros › Colchão nas contas (padrão R$ 8 mil).

## 1.12.2 · 02/12/2026

- **Cartões, mesma lógica para todos:** o saldo do cartão é a fatura aberta como o banco mostra, já com as parcelas de compras antigas que caem nela. Se a fatura conferida já foi marcada como paga, o app não mostra mais o valor velho: aparece "Fatura paga em dd/mm · falta a próxima" e o cartão sai do total até chegar a fatura seguinte.
- A pagar: o valor conferido de um cartão vale só para a fatura do primeiro vencimento depois da conferência (antes podia repetir a fatura já paga no mês seguinte).

## 1.12.1 · 02/12/2026

- **Etiqueta "sinc":** contas atualizadas pelo Open Finance aparecem com a etiqueta e a hora da última sincronização ("sinc. hoje 12:25"). No fim do card Saldos, uma linha diz quantas contas estão no Open Finance, quando foi a última sincronização e de quando são os dados do banco.
- API 1.9.30: a importação guarda a hora da sincronização e avisa o app (nova versão dos dados).

## 1.12.0 · 02/12/2026

- **Saldos no Início:** card com três grupos (Contas, Cartões de crédito e Benefícios), cada um com o total. Em cada grupo, as mais movimentadas nos últimos 90 dias aparecem primeiro e o resto fica em "Mais N contas". Tocar numa conta abre os lançamentos dela.
- **Mais › Contas e saldos:** mesma divisão, com todas as contas e mais o grupo Investimentos e FGTS.

## 1.11.1 · 01/12/2026

- **Virada do mês:** o app abre sempre no mês de hoje (no fuso do aparelho), mesmo antes de entrar o primeiro lançamento do mês. Antes ficava no último mês com lançamentos. Se o app estava aberto e passou da meia-noite do dia 1, ao voltar para ele a tela vai para o mês novo. Os meses anteriores continuam nas setas.
- Mês sem lançamentos mostra "R$ 0,00" (antes podia aparecer "-R$ 0,00").

## 1.11.0 · 01/12/2026

- **Lembretes de vencimento:** card no Início com o que vence no mês (ou dentro do aviso de cada item) e o que já venceu, com **Já fiz** e **Desfazer**. Ao marcar, a data pula para o próximo ciclo (todo ano, a cada 6 meses…). Lista completa em **Mais › Lembretes e vencimentos**, onde dá para marcar uma renovação antecipada. Os itens ficam na aba Lembretes da planilha.
- O vencimento da autorização do Open Finance entra sozinho nos lembretes.
- API 1.9.21: lembretes no snapshot e ação `lembrete.feito` (confere a data vista no app para não pular duas vezes).

## API · Open Finance (piloto) · 30/11/2026

- **Importação só leitura pelo Meu Pluggy:** função `importarOpenFinance` na API, rodando só por gatilho diário (não é ação do app nem da web). Grava as transações na aba Importados (área de espera) com o mínimo: data, descrição, valor, parcela e a conta do app; sem CPF, agência ou número de conta. A rotina do Claude categoriza, confere duplicidade e lança. Credenciais só nas Propriedades do script. Inerte até ser configurada.

## 1.10.2 · 30/11/2026

- **Modo privado anonimiza as descrições:** com o olho fechado, lançamentos, contas a pagar, Previsto e maiores gastos mostram só a categoria (ex.: "Presentes e doações"), sem nome de pessoa, loja ou motivo. Reembolsos viram "Reembolso · Pessoa", o texto dos insights some e as sugestões do Novo lançamento ficam desligadas. Faturas continuam com o nome do banco.

## 1.10.1 · 30/11/2026

- **Modo privado (olho fechado) mais completo:** além dos valores em reais, somem os percentuais que vêm dos números de vocês (taxa de poupança, % da meta, % de cada categoria e "vs média", divisão da carteira, rendimento da carteira), a cobertura da reserva em meses, os marcos de patrimônio da aposentadoria e o preenchimento das barras de meta. Também os textos lidos pelo leitor de tela. Continuam visíveis só referências públicas (CDI, IPCA, meta de 20%, IBGE, taxa contratada dos produtos), datas e quantidades.

## 1.10.0 · 30/11/2026

Layout próprio para celular e para computador, no mesmo app (Fiori Horizon nos dois). Quem decide é a tela: toque e tela pequena = celular; mouse e tela a partir de 1024 px = computador.

- **Computador (Chrome/Edge):** navegação lateral no lugar das abas, com "Novo lançamento" no pé; barra superior numa linha (título, Todos/Comum/Higor/Ângela, Pagamento/Compra, mês); conteúdo até 1240 px; cartões em duas colunas no Início, Relatórios, Investir, Análise, categoria e Mais (tabelas e faixas na largura toda); linhas de lista mais compactas; destaque ao passar o mouse.
- **Celular (iPhone/Safari):** alvos de toque de 44 px, sem atraso de toque duplo, retorno visual ao tocar, campos com 16 px (o Safari não dá mais zoom ao tocar em busca e filtros), margens que respeitam o entalhe com o iPhone deitado e sem "puxar" a tela no app instalado.

## 1.9.33 · 30/11/2026 (só o e-mail mensal)

- **E-mail mensal mais claro:** abre com uma frase ("sobraram…" ou "gastaram … a mais do que a renda"), e "O mês" mostra a conta inteira: renda do trabalho − gastos do dia a dia − anuais e extraordinários = sobrou, com a meta ao lado.
- Anuais e extraordinários viraram uma nota em letra menor, com os maiores itens e quanto guardar por mês.
- "Onde foi o dinheiro": cada categoria com a média em reais e os meses usados na média (os 3 anteriores, casal, sem fora da rotina).
- Metas antes de começar: mostra como o mês teria ficado (prévia), igual ao app.
- Totais pela data de pagamento (cartão no mês da fatura), igual à visão padrão do app.
- Contas do próximo mês com total a pagar; legível no modo escuro; valores não quebram mais em duas linhas.

## 1.9.32 · 29/11/2026

- **Novo lançamento:** abre sempre em Despesa, com a conta Carteira (dinheiro) já marcada.
- **Novo lançamento:** ao digitar, sugere descrições já usadas; escolhendo uma, categoria e uso vêm da última vez.
- **Correção:** a data de "hoje" usava o horário UTC e, depois das 21h, já mostrava o dia seguinte (no formulário, no ritmo das metas e no A pagar). Agora usa o fuso do aparelho e se atualiza se o app ficar aberto de um dia para o outro.
- **Correção:** no iPhone, o campo de data passava da borda do cartão.

## 1.9.31 · 30/11/2026 (API 1.9.20)

Revisão de redundâncias e desempenho, sem mudar telas nem números (as 22 telas, nas duas visões de datas, conferidas iguais à 1.9.30). Backup antes: branch `backup/1.9.30`.

- **API:** a planilha é aberta uma vez por requisição (antes, uma vez por aba: 16 aberturas por snapshot) e os lançamentos são lidos uma vez só. O snapshot sai idêntico, mais rápido de montar depois de cada carga.
- **API:** saíram as ações antigas que o app não usa desde a 1.3 (resumos e listas separadas); toda leitura vem no snapshot. Saiu também o formato antigo de lançamentos.
- **App:** funções de data repetidas em quatro arquivos viraram uma só (em ui.js); saiu código e CSS sem uso.
- **App:** a Análise guarda o cálculo enquanto os dados e o dia são os mesmos (voltar à tela fica instantâneo); a lista de Lançamentos só desenha as linhas visíveis.
- **Arquivador:** cada aba é lida uma vez por execução no e-mail mensal.

## 1.9.30 · 29/11/2026 (API 1.9.19)

- Custos de uma venda de imóvel (comissão e imposto) podem abater da própria venda: lançamento com Tipo Receita, categoria Venda de imóvel e valor negativo. Assim não contam como despesa do mês.
- Categoria nova "Doação recebida", tratada como a venda de imóvel.
- Venda de imóvel, doação recebida e receitas marcadas como extraordinárias não contam como renda do mês (app, API e e-mail mensal).

## 1.9.29 · 29/11/2026 (API 1.9.18)

Backup antes desta versão: branch `backup/1.9.28` e cópia da planilha em 03 - Backups.

- **Aporte do mês** no Início: quanto sobrou da renda (sem rendimentos) contra a meta de aporte, com o "fim do mês" pelo Previsto e quanto foi de fato aplicado nos investimentos (transferências para as contas de investimento).
- **Fora da rotina**: coluna nova em Lançamentos ("Extraordinário" ou "Anual"). Esses gastos ficam no total, mas saem das metas e das médias (Categorias "vs média", Balanço, gasto médio do Previsto e mês típico da Análise). Na lista aparece "extraordinário" ou "anual".
- **Gastos anuais** (aba Anuais): IPVA, licenciamento e seguros, com quanto guardar por mês e o próximo vencimento, em Relatórios › Metas.
- **Início mais enxuto**: A pagar, números do mês, Aporte, Metas, Patrimônio e 2 insights. "Despesas por uso" foi para Relatórios › Categorias; "Contas" fica em Mais › Contas; "Gastos por categoria" em Relatórios.
- **Liquidez** saiu de Relatórios e foi para Investir (Carteira | Liquidez).
- **Pets** e "Pets Não Essencial" viraram uma categoria só.
- **Resumo mensal por e-mail** (dia 1, Arquivador): agora com as metas do mês, os gastos anuais e extraordinários e quanto guardar para os anuais.

## 1.9.28 · 29/11/2026

- Tocar numa meta abre os lançamentos só daquela meta: as categorias dela e o uso (Comum, Higor, Ângela ou todos), com o filtro "Meta: …" removível. Antes, metas com mais de uma categoria (como "sem dono" e o valor livre) abriam todos os lançamentos.

## 1.9.27 · 29/11/2026

- Metas seguem a chave "Cartão pela data de". Em **Pagamento** (padrão), compra no cartão conta na meta do mês em que a fatura vence, e cada meta mostra quanto já foi comprado no cartão para o mês seguinte. Como as faturas caem de uma vez, o aviso é "Perto do limite" (90% da meta) em vez do ritmo do mês. Em **Compra**, conta no dia da compra, com a linha de ritmo.
- Meses antes do início das metas mostram **"Como teria sido"**: simulação com as metas de hoje.
- O card de metas aparece também em meses futuros (na visão por pagamento, com as faturas que já vencem lá).

## 1.9.26 · 29/11/2026 (API 1.9.17)

- **Metas do mês (orçamento).** Card no Início e aba nova Relatórios › Metas: cada meta mostra quanto já foi gasto, a meta, quanto resta (e por dia) e o status (Dentro, Acima do ritmo, Passou). A linha fina na barra é o ritmo do mês.
- Orçamento do casal por categoria + **valor livre de cada um** (Higor e Ângela). "Falta marcar de quem foi" avisa quando roupas e cuidados ficam sem dono; "Fora das metas" lista o que nenhuma meta cobre.
- As metas contam pela data da compra. Ficam na aba Metas da planilha (Meta, Categorias, Uso, Valor mensal, Ativa, Ordem, Observacao, Desde); começam em dez/2026.
- Checagem automática: sintaxe de cada módulo do app.

## 1.9.25 · 29/11/2026 (API 1.9.16)

- Relatórios › Categoria › Viagem: card **Por viagem**, com quanto cada viagem custou (histórico inteiro), quanto já foi pago, quanto falta (parcelas no Previsto) e o período. Toque para ver os lançamentos e as parcelas que faltam. Usa a data da compra mesmo na visão por pagamento. Outras categorias com subcategoria mostram "Por subcategoria".
- API: os lançamentos trazem a subcategoria (campo opcional no formato compacto) e o Previsto traz categoria e subcategoria (coluna nova "Subcategoria" na aba Previsto).

## 1.9.24 · 29/11/2026 (API 1.9.15)

- Investimentos › Atenção: os cofrinhos mostram a regra real da taxa: quanto rende, sobre até quanto, até quando (com os dias que faltam), o que vale acima do limite e quanto do saldo já passou do limite. Fica amarelo a 30 dias do fim ou quando há saldo acima do limite; depois do prazo, avisa para atualizar a taxa.
- Planilha: colunas novas em Investimentos (Taxa vale ate, Limite da taxa, Taxa fora da regra, Regra da taxa). A API manda esses campos.

## 1.9.23 · 29/11/2026

- Relatórios › Balanço: o mês atual e os futuros mostram também o que ainda está no Previsto. Nas barras, a parte cheia já aconteceu e a parte clara é o previsto; na tabela, "prev." embaixo de cada valor; nos quadros, "com o previsto" (ou "fim do mês" no mês atual).
- A média do Balanço passa a usar só os meses fechados (o mês atual e os futuros puxavam a média para baixo).

## 1.9.22 · 29/11/2026

- Início em meses futuros: Receitas, Despesas, Saldo e Taxa de poupança mostram "com o previsto" (salários, contas fixas e parcelas do Previsto somados ao que já está lançado). Na visão por pagamento, dezembro não aparece mais só negativo antes do salário cair. O gasto do dia a dia não entra nessa conta.
- No mês atual, Receitas e Despesas também mostram o "fim do mês", como já faziam Saldo e Taxa de poupança.

## 1.9.21 · 29/11/2026

- Corrige a barra "Versão nova disponível · toque para atualizar" que, no iPhone, recarregava e continuava na versão anterior até fechar e abrir o app. O iPhone reaproveitava da memória o JavaScript antigo, que tinha o mesmo endereço. Agora cada arquivo do app tem a versão no endereço (`?v=`), e uma versão nova é sempre baixada do zero.
- Se mesmo assim a tela seguir na versão antiga, o segundo toque limpa o cache do app e baixa tudo de novo.
- `tools/versao.mjs` sobe a versão em todos os lugares; a checagem automática confere se nenhum arquivo ficou sem a versão.

## 1.9.20 · 29/11/2026

- Chave **Cartão pela data de: Pagamento | Compra** no topo de Início, Relatórios, Lançamentos, Previsto e Análise. Padrão: Pagamento.
- Em Pagamento, cada compra de cartão conta no mês em que a fatura vence (pelo dia de fechamento e de vencimento cadastrados em Contas; sem fechamento, usa 8 dias antes do vencimento). A linha mostra "compra dd/mm".
- No Previsto, as compras já feitas que vencem nos meses seguintes aparecem como "Fatura <cartão> · N compras já feitas". Elas não entram de novo na projeção do patrimônio, que já desconta a fatura de hoje.
- Parcelas e assinaturas de cartão do Previsto também vão para o mês do vencimento.
- A escolha fica salva no aparelho.

## API 1.9.14 · 29/11/2026

- Índices do Banco Central: a busca agora é por período (dataInicial/dataFinal). O pedido de "últimos 48" era recusado com HTTP 400.

## 1.9.19 · 29/11/2026 (API 1.9.13)

- A versão dos dados agora inclui a versão da API. Depois de publicar uma mudança na API, o app baixa tudo de novo sozinho; antes, seguia com os dados guardados no formato antigo até a planilha mudar. Era por isso que o card "Carteira x CDI x inflação" aparecia sem índices.
- Se o Banco Central não responder, o card mostra o motivo em vez de só "ainda não chegaram".

## 1.9.18 · 29/11/2026 (API 1.9.12)

- **Investir: novo card "Carteira x CDI x inflação".**
  - Gráfico dos últimos 12 meses, por mês ou acumulado, com tabela.
  - Rendimento real da carteira quando há duas fotos seguidas na aba Historico Invest (a primeira é novembro/2026). Nos meses de antes, uma estimativa pelas taxas contratadas da carteira de hoje, em linha tracejada e com "≈".
  - "Desde a aplicação": quanto a carteira rendeu, quanto teria rendido no CDI, % do CDI e ganho acima da inflação no mesmo período. Também mostra a lista de cada investimento. Ficam fora os que pagam juros ou amortizam no caminho (CRA, debêntures, cupom).
- API: busca o CDI e o IPCA mensais na API pública do Banco Central (séries 4391 e 433), com cache de 12 h e a última resposta guardada se o BC não responder. Também manda indexador, taxa e datas de cada investimento e o rendimento real mês a mês.

## 1.9.17 · 29/11/2026

- **Reembolso agora abate o gasto e não conta mais como renda.** Vale para quando alguém devolve a parte dele de uma compra, para reembolso da empresa e para compra cancelada. Os lançamentos da categoria Reembolso continuam na planilha como estão. No app, viram desconto nas despesas:
  - entradas e saídas mostram os valores reais;
  - a sobra do mês não muda;
  - a taxa de poupança passa a ser calculada sobre a renda real.
- **Onde aparece:**
  - Categorias e "Para onde foi" (aba Ano) fecham com "Reembolsos recebidos" e "Gasto líquido";
  - na lista de lançamentos, o reembolso aparece em verde com "−" e a marca "abate o gasto";
  - na Análise, o mês típico desconta os reembolsos;
  - o e-mail mensal usa a mesma regra.

## 1.9.16 · 28/11/2026

- Análise abre cerca de 8x mais rápido: as simulações da aposentadoria calculam as datas uma vez só e reaproveitam o resultado. Os números são exatamente os mesmos.
- Lançamentos agrupados por mês na memória (índice): as telas não varrem mais o histórico inteiro a cada consulta, então o app continua rápido com o histórico crescendo.
- Nova checagem automática a cada publicação (`tools/checks/verificar.mjs`):
  - tamanho do app;
  - tempo de cálculo com 24 mil lançamentos fictícios;
  - procura de e-mails, IDs de planilha, segredos e tokens no repositório público;
  - política de conteúdo (CSP) e uso de código perigoso;
  - versão do app igual à do service worker.

## 1.9.15 · 28/11/2026

- Previsto: o filtro Tudo, Despesas e Receitas agora muda o gráfico (despesas fixas ou receitas previstas) e o total de cada mês, não só os itens dentro do mês.
- Gráficos de barras com 12 meses: a barra em destaque não fica mais larga que as outras, nem espreme o mês ao lado.

## 1.9.14 · 28/11/2026

- Lançamentos:
  - abas Tudo, Despesas e Receitas;
  - seletores de categoria e de conta (com o que existe no mês);
  - ordenação por data (recentes ou antigos), maior valor, menor valor ou descrição. A ordem escolhida fica salva no aparelho.
- Relatórios › Categorias: alterna entre Despesas e Receitas e ordena por valor, nome ou maior alta contra a média.
- Relatórios › Ano: "Para onde foi" ganha a versão "De onde veio" (receitas) e a mesma ordenação.
- Previsto:
  - filtro Tudo, Despesas e Receitas nos meses;
  - no mês corrente, os totais e o fechamento contam só o que ainda não aconteceu, para não somar duas vezes o que já entrou ou saiu;
  - a média de rendimentos usa os mesmos meses da média de gastos.
- Investimentos: o rendimento aparece como "—" quando falta o valor aplicado, em vez de NaN.

## 1.9.13 · 28/11/2026 (API 1.9.11)

- Relatórios: nova aba **Ano**, com o ano, cada semestre e os últimos 12 meses. Mostra entradas, saídas, quanto sobrou e a taxa de poupança do período. Tem também:
  - um gráfico de quanto sobrou ou faltou em cada mês;
  - o mês mais apertado e o melhor mês, com o que puxou cada um;
  - uma estimativa de como o período deve fechar (o que falta vem do Previsto ou da média de gastos);
  - a meta de aporte do período;
  - as categorias com a média por mês e a comparação com o período anterior;
  - uma tabela mês a mês com o acumulado.
- Início: a estimativa de "fim do mês" agora conta só os itens do Previsto que ainda não aconteceram.
- API: envia a meta de aporte mensal dos Parametros para o app.

## Arquivador · 28/11/2026 (correção)

- O envio do resumo falhava ao descobrir o e-mail do dono (o Google exige uma permissão extra para isso). Agora usa o primeiro endereço da lista de e-mails dos lembretes, sem pedir nova autorização.

## 1.9.12 · 28/11/2026

- Análise: card **Fase de usufruir**. Depois de parar, compara viver só da renda com gastar o
  patrimônio aos poucos até a idade do horizonte (Parametros › "Planejar até", padrão 95),
  guardando uma reserva para saúde e cuidados (Parametros › "Reserva para cuidados", padrão 36
  meses do essencial). Mostra também a opção de gastar mais nos anos ativos e menos depois.

## API 1.9.10 · 28/11/2026

- Perfil lê "Planejar até" e "Reserva para cuidados" da aba Parametros.

## 1.9.11 · 28/11/2026

- Versão de teste da atualização pela barra (sem mudanças no app).

## 1.9.10 · 28/11/2026

- Corrige o app abrir na versão anterior depois de atualizar (era preciso fechar e abrir de novo):
  o cache da versão nova não é mais sobrescrito por cópias antigas guardadas pelo navegador.
- O app confere a versão publicada ao abrir, ao voltar para ele e a cada 30 minutos; se houver
  uma mais nova, aparece a barra "Versão X disponível · toque para atualizar", que baixa e recarrega
  na hora. Se o caminho normal falhar, limpa o cache do app e baixa tudo de novo.
- Mais › Sobre: "Última publicada" e o botão "Procurar versão nova".

## Arquivador · 28/11/2026

- Resumo mensal por e-mail no dia 1 (substitui o lembrete simples): o mês que fechou, aporte x meta,
  maiores gastos contra a média, contas do mês seguinte, patrimônio, insights e checklist dos extratos.
- Parametros › "Enviar resumo agora" = Sim: envia o resumo do mês corrente na próxima hora (teste).
- Documentação pública sem exemplos com valores ou datas pessoais; a documentação completa fica só no Drive.

## 1.9.9 · 28/11/2026

- Previsto: texto do patrimônio projetado atualizado (já inclui os dados dos dois).
- Documentação: fluxograma do sistema e organograma do projeto em `docs/arquitetura.md`.

## API 1.9.9 · 28/11/2026

- Aplicações com saldo zero (resgatadas por inteiro) deixam de aparecer na carteira; a linha
  continua na planilha como histórico.

## 1.9.8 · 28/11/2026

- Análise › **Alugar ou comprar**: compara o aluguel do ano com o custo de ter um imóvel
  equivalente (rendimento líquido que deixaria de ganhar − valorização + IPTU e manutenção) e
  mostra o CDI em que a conta vira. Acende o aviso "Revisar" quando comprar passa a custar quase o
  mesmo que alugar (API 1.9.8; usa o CDI da aba Parametros).

## 1.9.7 · 28/11/2026

- Meta de aporte: a dica sobre aluguel passa a refletir a decisão do casal (alugar perto do
  trabalho enquanto o juro rende mais que o aluguel); o aluguel segue dentro do gasto da aposentadoria.

## 1.9.6 · 28/11/2026

- Análise › **Meta de aporte**: quanto investir por mês e até quanto gastar para parar numa idade
  do titular (alvo na aba Parametros, padrão 50), mantendo o mesmo padrão de vida antes e depois,
  com o INSS como ponte. Compara com o aporte real dos últimos 3 meses e mostra as opções 5 anos
  antes e depois. Bens (carro, moto) aparecem à parte, fora da conta (API 1.9.6).

## 1.9.5 · 28/11/2026

- Independência financeira: o INSS agora entra como "ponte". A meta passa a ser o valor que banca
  o gasto inteiro até cada um começar a receber o INSS e, depois, só a diferença (antes o INSS só
  contava depois de atingida a idade).

## 1.9.4 · 28/11/2026

- Análise › **Quando dá para parar de trabalhar**: patrimônio de hoje (com FGTS), quanto ele já
  sustenta por mês sem acabar (saque de 4% ao ano) e em quantos anos o patrimônio paga o padrão
  de vida em três cenários (ritmo de hoje, guardando 20%, só o essencial). Projeção em valores de
  hoje com retorno real de 4% a.a.; conta o INSS a partir dos 65/62 anos quando a data de
  nascimento e o valor estimado estiverem na aba Parametros (API 1.9.4).

## 1.9.3 · 28/11/2026

- Insights de **previsão** (etiqueta "Previsão"): o Claude passa a gravar projeções a partir do
  histórico (13º, viagens, próximos 12 meses, extras como PLR e férias).

## 1.9.2 · 28/11/2026

- Seguro-desemprego com o histórico completo: emprego anterior (início e fim), carência de
  16 meses desde a dispensa que gerou o seguro anterior, regra do 2º pedido (9 meses nos últimos
  12) e parcelas pelos meses trabalhados nos últimos 36. Mostra em que mês a pessoa passa a ter
  direito e com quantas parcelas (API 1.9.2; linhas novas na aba Parametros).

## 1.9.1 · 28/11/2026

- Análise › "E se perder o emprego?": o seguro-desemprego agora é calculado **por pessoa**, pela
  data de admissão e por quantas vezes já pediu (linhas novas na aba Parametros). Regra do 1º
  pedido: mínimo de 12 meses de carteira; 4 parcelas de 12 a 23 meses, 5 a partir de 24. Quem
  ainda não tem direito aparece com a data a partir da qual passa a ter (API 1.9.1).

## 1.9.0 · 28/11/2026

- Nova aba **Análise** (saúde financeira da casa), calculada no aparelho com os mesmos dados:
  - **Termômetro do mês:** quanto da renda do trabalho (salários e benefícios do Previsto) sobra
    depois do "mês típico", com meta de 20%. Mostra à parte a taxa contando rendimentos.
  - **Mês típico:** mediana de cada categoria nos últimos 6 meses fechados, para compras grandes
    isoladas (carro, imposto da venda do imóvel, viagem grande) não distorcerem a conta.
  - **Margem de segurança:** reserva que dá para usar em até 30 dias (contas + aplicações com
    resgate até D+30 − faturas) em meses de custo essencial, com marcas em 6 e 12 meses.
  - **E se perder o emprego?** Três cenários (cada pessoa e os dois): renda de quem continua,
    seguro-desemprego (tabela 2026) e FGTS de quem saiu; quanto tempo a reserva aguenta no padrão
    de hoje e só no essencial.
  - **Pra onde vai o dinheiro:** essencial x opcional, categorias do mês típico e comparação com
    a POF/IBGE (alimentação e moradia).
  - **Tendências**, **Onde dá para economizar**, **Livre para aproveitar** e **Boas práticas**.
- Planilha: nova coluna **Natureza** (Essencial/Opcional) na aba Categorias; a API passa a enviá-la
  (API 1.9.0). Sem ela, o app usa a mesma classificação padrão.
- Barra de abas com 6 itens.

## 1.8.9 · 28/11/2026

- Modo privacidade: os valores escritos dentro dos **insights** (ex.: "R$ X mil em parcelas")
  e o saldo em moeda estrangeira das contas também ficam mascarados.

## 1.8.8 · 28/11/2026

- Lançamento manual mais rápido: depois de salvar, o lançamento aparece na hora e os dados são
  conferidos com a planilha em segundo plano (antes esperava a planilha remontar tudo).
- Receita negativa (ex.: variação cambial para baixo) aparece como "−R$ 0,25", não "+-R$ 0,25".

## Infra · 28/11/2026

- **Deploy automático do Apps Script** (`.github/workflows/apps-script.yml`): push em `main` que
  altere `api/` publica a API como nova versão da implantação existente (mesma URL), e mudanças
  em `tools/arquivador/` atualizam o Arquivador. Fica inativo até configurar os segredos
  (veja `docs/operacao.md`). O app não muda.

## 1.8.7 · 28/11/2026

- Previsto: salário, adiantamento e 13º que caem em **sábado ou domingo** aparecem na **sexta
  anterior**, como a empresa paga, com a nota "antecipado". Ex.: um pagamento que cai num sábado
  aparece na sexta anterior.

## 1.8.6 · 28/11/2026

- Mais › Sobre: a versão mostra **data e hora** da publicação (ex.: `1.8.6 · 28/11/2026 11:02`).
  O deploy carimba sozinho, a partir do horário do commit, em horário de Brasília.
- Início: a **Taxa de poupança** também mostra a projeção de **fim do mês** (com o que ainda
  falta entrar e sair no Previsto), como o Saldo do mês. No meio do mês a taxa real costuma
  sair negativa porque o salário ainda não entrou.

## 1.8.5 · 28/11/2026

- Atualização do app: ao tocar em "Nova versão disponível", o app às vezes recarregava ainda na
  versão anterior e só mudava depois de fechar e abrir. Causa: logo após publicar, a CDN do
  GitHub Pages ainda entregava alguns arquivos antigos e a versão nova os guardava. Agora o
  service worker baixa cada arquivo furando esse cache, confere se o `config.js` é da versão
  certa (se não for, tenta de novo mais tarde) e o app recarrega sozinho uma vez se a tela estiver
  com código de uma versão diferente da do service worker.

## 1.8.4 · 28/11/2026

- Previsto: o acumulado vira **patrimônio projetado**. Parte do patrimônio conferido hoje e soma
  o saldo de cada mês (do mês atual, só o que ainda falta). Mostra a variação em 12 meses.
- "Com gasto médio" também soma os **rendimentos médios** dos investimentos (média real dos últimos
  3 meses), que não estão no Previsto; antes só as despesas usavam a média e a projeção ficava
  negativa demais.

## 1.8.3 · 28/11/2026

- Previsto: cartão **Saldo mês a mês e acumulado** (gráfico do acumulado + tabela com receitas,
  despesas, saldo e acumulado de cada mês, a partir do fechamento previsto do mês atual).
  Opção "Com gasto médio" (padrão): quando as contas fixas do mês ficam abaixo da média real de
  despesas dos últimos 3 meses, usa a média, para contar o gasto do dia a dia; "Só o previsto"
  mostra só o cadastrado.

## 1.8.2 · 28/11/2026

- Atualização do app: procura versão nova toda vez que o app volta do segundo plano (o iPhone
  não recarrega PWAs ao reabrir) e a cada 30 min; se a versão nova chega logo na abertura,
  recarrega sozinho; depois disso, mostra a barra "Nova versão disponível".

## 1.8.1 · 28/11/2026

- **Fechamento previsto do mês**: no Previsto, tabela "Já foi / Falta / Fim do mês" de receitas,
  despesas e saldo; no Início, o cartão "Saldo do mês" mostra "fim do mês: R$ …" quando ainda
  há entradas ou saídas previstas.
- API: a chave do cache do snapshot inclui a versão do código (`API_CODE_VERSION`), para o
  código novo nunca servir uma resposta montada pelo antigo depois de implantar.

## 1.8.0 · 28/11/2026

- **Relatórios › Liquidez**: quanto dá para tirar hoje e de qual banco (resgate diário, valor
  líquido estimado), o que fica livre em poucos dias (D+1, D+30, com o prazo) e o que está preso
  até o vencimento, agrupado por ano com datas. Barra com a divisão e % livre hoje. Usa os dados
  que a API já envia (liquidez, vencimento, líquido se resgatar hoje).

## 1.7.2 · 28/11/2026

- Investimentos: banco/corretora onde cada aplicação está (sigla + nome; o emissor aparece à parte
  quando é outro) e cartão **Por banco** com total e % de cada um; tocar filtra a carteira.
  Planilha: coluna `Plataforma` (AN) na aba Investimentos; API envia `plataforma`.

## 1.7.1 · 28/11/2026

- Previsto: o mês corrente aparece como "até o fim do mês" (só o que ainda falta) e sai do
  gráfico de despesas fixas; corrige "Despesas −R$ 0,00".

## 1.7.0 · 28/11/2026

- **Contas a pagar** no topo do Início: o que vence nos próximos 7 dias e o que atrasou
  (até 15 dias), com dia, conta, valor e quanto falta. Entram as despesas previstas fora do
  cartão (aluguel, energia, internet, boletos) e as faturas de cada cartão pelo dia de
  vencimento cadastrado em Contas (com o valor conferido, quando houver).
- Botão **Paguei**: some da lista na hora, para os dois (grava na aba nova **Pagamentos**).
  "Desfazer" na seção Pagas. Item já realizado pelo extrato aparece como pago sozinho.
- API `pay.mark` (exige a API 1.7.0): valida a chave, grava com o e-mail verificado, sobe a
  versão dos dados e registra na Auditoria. Snapshot traz `pagamentos`, dia de vencimento e
  fechamento dos cartões e o `id` de cada item do Previsto.

## 1.6.2 · 28/11/2026

- **Previsto com dia**: cada item mostra o dia (e o dia da semana) e a conta, em ordem de data;
  dias já passados ficam esmaecidos. Planilha: colunas `Dia` e `Conta` na aba Previsto
  (recorrentes pelo dia da aba Recorrentes; parcelas pela data da compra).

## 1.6.1 · 28/11/2026

- Evolução do patrimônio marca como **parcial** (barra hachurada e `*`) o mês que tem menos
  investimentos com saldo do que hoje, com explicação: a diferença não é rendimento.
  A API passa a mandar `n` (quantos investimentos) por mês.
- Espaço extra no fim das telas com o botão "+", para ele não cobrir o último valor.

## 1.6.0 · 28/11/2026

- **Lançamento manual**: botão "+" no Início, Relatórios e Lançamentos abre o formulário
  (Despesa/Receita, valor, descrição, categoria, conta, uso, data e observação). Categorias
  filtradas pelo tipo e ordenadas pelas mais usadas; contas do dia a dia primeiro.
- API `tx.create` (exige a API 1.6.0): valida tudo no servidor (data, tipo, valor, categoria da aba
  Categorias, conta ativa, uso), neutraliza texto que viraria fórmula, evita gravação duplicada
  (nonce), limita 20 gravações por minuto, grava com Origem "App (manual) · e-mail · data/hora",
  sobe a versão dos dados e registra na Auditoria.
- Snapshot traz a lista de `categorias` (aba Categorias).

## 1.5.0 · 28/11/2026

- **Novo visual no estilo SAP Fiori (Horizon)**: claro de dia e escuro à noite, conforme o
  ajuste do celular. Barra superior e de abas brancas com sombra leve, cartões sem borda,
  indicadores com número grande, filtros como botões segmentados, azul Fiori como cor de ação
  e paleta de gráficos do Fiori. Ícone do app e cor da barra do sistema atualizados.
- **Aba Relatórios** (substitui Gastos), com três visões:
  - **Categorias**: rosca com a participação de cada categoria e lista com valor, % do total e
    variação contra a média dos 3 meses anteriores.
  - **Balanço**: Entradas x Saídas dos últimos 12 meses em colunas e tabela mês a mês com
    resultado e média. Cada mês abre os lançamentos.
  - **Por dia**: despesas dia a dia com acumulado (o que antes ficava em Gastos).
- Links antigos `#/gastos` continuam funcionando.

## 1.4.0 · 28/11/2026

- **Bloqueio com Face ID** (Mais › Segurança): o app pede Face ID, Touch ID ou a senha do aparelho
  ao abrir e ao voltar depois de 5 minutos. Ao sair do app, a prévia no seletor de apps não mostra
  valores. Usa WebAuthn com o autenticador do próprio aparelho; fica só naquele aparelho.
- **Login de 7 dias renovável**: a sessão passa de 14 para 7 dias. Faltando menos de 3 dias, a API
  devolve uma sessão nova e o app troca sozinho; quem usa toda semana não precisa entrar de novo.
- **Alerta de acesso negado**: conta Google fora da lista que tentar entrar gera e-mail
  (no máximo 1 por hora por conta) e linha na Auditoria. Nenhum dado é enviado.
- **Patrimônio na tela inicial**: investimentos + saldo das contas − faturas abertas, só com
  saldos conferidos.
- **Aba Investir**: total pela posição atual, rendimento acumulado, cartão "Atenção" (troca que
  compensa, taxa promocional, limite do FGC) e agenda de vencimentos de 90 dias com valor.
- **Puxar para baixo para atualizar** em qualquer tela.
- API: versão dos dados guardada 60 s no cache do servidor (a conferência ao abrir o app não abre
  mais a planilha); edição manual limpa esse cache na hora. Script Properties lidas uma vez por
  chamada. Investimentos trazem `classe`, `alertaFgc` e `situacao`.
- API ganha permissão de enviar e-mail (`script.send_mail`), usada só no alerta acima.

## 1.3.1 · 27/11/2026

- Corrige "d.tx.filter is not a function": um app 1.2.0 ainda em cache no celular recebia o
  formato novo da API. Agora o app pede o formato compacto (`fmt: 2`) e a API só o envia para
  quem pede; sem o parâmetro, responde no formato antigo.
- Tela de erro com botão "Tentar de novo".
- Documentada a ordem segura de publicação (app antes da API).

## 1.3.0 · 27/11/2026

- **Modo privacidade**: olho no topo de todas as telas. Fechado, os valores em dinheiro viram
  `R$ •••••` (nomes, datas e percentuais continuam). A escolha fica salva no aparelho.
- **Abre na hora**: o último snapshot fica guardado no aparelho (IndexedDB) e o app confere a
  versão na API em segundo plano, com uma linha animada no topo enquanto confere. A tela só se
  redesenha se chegou dado novo. Cache apagado no logout e na sessão expirada ou revogada.
- API: snapshot com lançamentos compactados (cerca de metade do tamanho), resposta mínima quando
  a versão não mudou (`since`) e versão que também conta edições manuais na planilha (gatilho).
- Mais › Sobre mostra quando os dados foram conferidos.
- Contas com monograma de cada banco (sigla + cor própria do app).
- API: conta traz o campo `banco`.

## 1.2.0 · 27/11/2026

- Números clicáveis: receitas, despesas, saldo, divisão por uso, contas, meses do gráfico
  e contas de cada categoria abrem a lista de lançamentos já filtrada.
- Nova tela **Lançamentos**: filtros removíveis, busca por texto e agrupamento por dia.
- **Gastos**: despesas por dia do mês, com gráfico, média diária, maior dia e acumulado corrido.
- Abertura sem tela preta: tela inicial estática e esqueleto enquanto os dados chegam.
- Service worker serve o app do cache na hora e atualiza em segundo plano; aviso de nova versão.
- Dados fictícios só são baixados no modo demonstração.
- Versão e autoria visíveis no app.

## 1.1.0 · 27/11/2026

- Início: contas ordenadas pelo movimento dos últimos 90 dias; as de pouco movimento ficam recolhidas.
- Arquivador (Apps Script separado) para mover os extratos processados de `01` para `02`.

## 1.0.0 · 27/11/2026

- Modo real: login com Google, API no Apps Script, snapshot único com cache no servidor.

## 0.1.0 · 27/11/2026

- Protótipo com dados fictícios, API e documentação iniciais.
