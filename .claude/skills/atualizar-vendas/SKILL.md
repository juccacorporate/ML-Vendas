---
name: atualizar-vendas
description: Atualiza o Painel ML a partir do Mercado Livre e do Mercado Pago. Use quando o usuário pedir "atualiza o software", "atualiza a planilha de vendas", "me atualiza os dados de venda", "levanta as vendas", "atualiza as vendas", "sincroniza as vendas do ML" ou parecido. Faz SEMPRE os dois downloads e as duas importações: (1) Excel de vendas da Central de vendedores e (2) relatório de Liberações do Mercado Pago (dinheiro já na conta). Depois lê o estoque do Full e concilia Full × vendas.
---

# Atualizar vendas do Mercado Livre no Painel ML

O pedido do usuário ("atualiza o software", "atualiza a planilha de vendas") já autoriza baixar os relatórios e importá-los no painel. **Quem alimenta a planilha é você, pela automação: nada de pedir ao usuário para baixar ou subir arquivo.** Peça confirmação só se algo fugir disso.

**Ordem fixa (os dois downloads sempre acontecem):**
1. Excel de vendas (Mercado Livre) → importar no painel (passos 1 a 8 abaixo).
2. Relatório de Liberações (Mercado Pago) → importar em Recebimentos (seção "Liberações").
3. Estoque do Full (Mercado Livre) → conciliar (seção "Estoque do Full").
4. Relatório final único, em português: vendas, dinheiro liberado, Full.
Para ganhar tempo, dispare a geração do relatório de Liberações (leva 1 a 3 min) logo depois de pedir o Excel de vendas e importe cada um quando ficar pronto, mas **sempre importe as vendas antes das liberações** (a ligação usa o ID do envio gravado na venda).

## Regras de segurança (não negociáveis)
- Use o **Claude in Chrome** (`mcp__claude-in-chrome__*`), na sessão do usuário (conta de **colaborador**). Nunca entre na conta do sócio, nunca digite senha.
- Uma execução por pedido. Nada em massa e nada em intervalos curtos.
- Nunca salve o Excel (dados de compradores) no repositório. Apague as cópias no fim.
- Se o painel pedir a senha do portal, peça ao usuário para entrar. Não digite a senha.

## Passo a passo
1. **Carregue as ferramentas** do Chrome numa única ToolSearch: `tabs_context_mcp, tabs_create_mcp, navigate, computer, find, read_page, file_upload, browser_batch, tabs_close_mcp`. Chame `tabs_context_mcp` com `createIfEmpty: true`.
2. **Abra a lista de vendas.** O período vai na URL, de 29/06/2026 (início da operação) até hoje (`AAAA-MM-DD`):
   `https://vendedores.mercadolivre.com.br/vendas/omni/lista?filters=&subFilters=&search=&limit=50&offset=0&startPeriod=WITH_DATE_CLOSED_CUSTOM&toCurrent=<HOJE>&fromCurrent=2026-06-29`
   Anote o total de vendas mostrado na tela, por exemplo "2.474 vendas".
3. **Peça o Excel.** Use `find` para achar o botão "Baixar arquivo Excel de vendas" e clique nele. O ML gera o arquivo em segundo plano e mostra o quadro "Processo em andamento" no canto inferior direito.
4. **Espere o arquivo ficar pronto**, em geral uns 2 minutos para cerca de 2.500 vendas:
   - Faça `browser_batch` com várias esperas de 10 s e um `zoom` no canto inferior direito.
   - Quando aparecer "Pronto! Processo finalizado", use `find` no link **Baixar** e clique.
5. **Pegue o arquivo.** Com o PowerShell, liste o mais novo em `$env:USERPROFILE\Downloads` (nome tipo `AAAAMMDD_Vendas_BR_Mercado_Libre_y_Mercado_Shops_....xlsx`).
   - O `file_upload` só aceita arquivos de dentro da pasta do projeto. Copie o arquivo para a raiz do repo com o nome `vendas-ml-tmp.xlsx` (`*.xlsx` está no .gitignore).
6. **Importe no painel.** Na mesma aba, abra `https://ml-vendas-ten.vercel.app/painel/#importar`.
   - Se aparecer "Entrar no Painel ML", peça ao usuário para entrar e espere.
   - Use `find` para achar o file-input "Arraste a planilha de vendas (.xlsx)" e faça `file_upload` com `C:\Users\Foundever\ML-Vendas\vendas-ml-tmp.xlsx`.
   - A prévia diz "Arquivo lido: N linhas · período · X novas · Y com mudança · Z iguais".
   - Clique em **"Importar N linha(s)"** e espere "Importação concluída… Salvando na planilha" e depois o selo "Salvo na planilha".
   - Não precisa apagar as 5 primeiras linhas do Excel: o leitor (`parseMatrix`) acha o cabeçalho "N.º de venda" sozinho.
7. **Limpe.** Apague `vendas-ml-tmp.xlsx` e feche a aba que você criou. O original fica em Downloads, que é do usuário.
8. **Confira e reporte ao usuário**, em português:
   - Período, linhas lidas, novas, atualizadas e iguais.
   - Total no ML × total no painel.
   - A diferença esperada: o ML conta um "Pacote de N produtos" como 1 venda, e o painel divide o pacote em N linhas, uma por produto.
   - Se quiser conferir a fundo, rode no painel (`javascript_tool`, no navegador em uso):
     `S.lines.length`, unidades `S.lines.reduce((s,x)=>s+(+x.units||0),0)` e a contagem por dia.
   - Compare com o arquivo lendo-o com `node_modules/xlsx` e o `parseMatrix` de `painel-src/base-v1.html`. Faça isso com um script no scratchpad, nunca no repo.
   - Venda que está no painel mas sumiu do relatório não é apagada pela importação: só avise.

## Liberações do Mercado Pago (dinheiro já na conta): SEMPRE, depois de importar as vendas
Casa cada venda com o dinheiro liberado e a marca como recebida (lucro realizado). Faça em toda atualização, mesmo que o usuário só diga "atualiza as vendas".
1. No Chrome abra `https://www.mercadopago.com.br/balance/reports/release/statements` (Relatórios › Liberações; a conta já está logada no Chrome do usuário, como no ML). A lista mostra os relatórios já gerados com botão **Baixar**.
   - **Quais períodos (decisão do usuário):** só os **últimos 60 dias**; o que é mais antigo já foi recebido e a regra dos 30 dias conclui sozinha. Gere um relatório de (hoje − 60 dias) até hoje (máximo 90 dias por relatório; não inclui as últimas ~4 h). Importar de novo é seguro (aditivo). Se já existir na lista um relatório gerado hoje que cobre os 60 dias, reaproveite-o.
   - **Gerar:** **Novo relatório › Uma vez › Período personalizado**; no calendário, clique no dia inicial e depois no final (volte/avance de mês pelas setas; o layout sobe quando some o aviso de erro, então tire um screenshot antes de clicar); **Salvar período**; formato **XLSX**; **Gerar relatório**. Status "Em preparação"; recarregue a página a cada ~30 s até aparecer **Baixar**.
   - **Baixar:** clique em **Baixar** da linha certa; o arquivo cai em Downloads como `reserve-release-<conta>-manual-AAAA-MM-DD-HHMMSS.xlsx`.
2. Copie o .xlsx baixado (`reserve-release-...xlsx`) para a raiz do repo como `lib-tmp.xlsx` (gitignored) e suba em `#importar` › "Recebimentos" (input "Arraste o relatório de Liberações"). Apague a cópia no fim.
3. Reporte a mensagem do painel: liberadas, devolvidas, canceladas no painel mas pagas, valor diferente, sem venda.
Importe as VENDAS antes: o painel liga pelo ID do envio guardado na venda. Se a mensagem disser "sem venda no painel" para liberações recentes, reimporte o Excel de vendas e repita.
4. Apague `lib-tmp.xlsx`. Feche a aba que você abriu.

## Como o sistema se interliga (explique assim se perguntarem)
- Cada venda importada com envio **Full** (coluna "Forma de entrega") a partir da 1ª contagem do Full do produto baixa do **Full** (`soldViaFull` em sec-calc.js); as demais baixam do **Flex (casa)**. Canceladas não baixam.
- A Estatística usa o ritmo de cada canal (`channelPlan`: vendas Full/dia → quanto o Full dura, quando enviar ao Full e quanto comprar). Então importar as vendas já atualiza Full, ritmo e reposição sozinho.
- A leitura do Full no ML serve de **conciliação**: depois de importar, o Full do painel (contagem anterior − vendas Full desde então) deve bater com o ML. A diferença é o que o painel não sabe: remessa que chegou ao Full, devolução que voltou ao Full, perda ou extravio.

## Estoque do Full: SEMPRE depois de importar as vendas ("atualiza o software" = vendas + Full)
1. Importe as vendas primeiro, para o painel já ter as vendas Full de hoje.
2. No Chrome, abra `https://vendedores.mercadolivre.com.br/anuncios/lista/space_management` (Anúncios › Gestão de estoque Full › Controle de estoque) e use `get_page_text`.
   - Cada produto é um bloco com: Código ML, título, cor, colunas (Vendas 30d · R$ · Estoque médio · **A caminho** · Não aptas · **Aptas para venda** · Com tempo de estoque · Tempo até esgotar).
   - "A caminho" com o texto "Em transferência" são unidades já no Full, mudando de centro.
   - **Full do produto = Aptas para venda + Em transferência.** Não conte as extraviadas/não aptas. A soma de todos bate com "Uso dos seus espaços".
3. Case cada bloco com os produtos do painel pelo título e pela cor (ex.: "Kit 144 Xuxinha Rabicó · Marrom-escuro Liso"). Produto do ML que não existe no painel (sem vendas ainda): só avise.
4. No painel (aba logada, `javascript_tool`), para cada produto com Full no ML (ou que vende pelo Full):
   - `qty = contagemML - stockOf(p).full` (se o produto ainda não usa Full, `stockOf(p).full` é 0).
   - Crie `{id:'m'+…, pid, date:TODAY, type:'full_ajuste', qty, cost:0, note:'contagem do Full lida no ML: A aptas + T em transferência'}`, depois `S.moves.push(m); pushMove(m)` e, no fim, `render()`.
   - Ao **ativar** o Full hoje, o painel desconta de novo as vendas Full de hoje, que o ML já descontou. Por isso confira `stockOf(p).full` depois e, se não bater com o ML, grave um segundo `full_ajuste` com a diferença (nota "acerto: vendas Full de hoje já descontadas pelo ML").
   - Espere o selo "Salvo na planilha".
   - **Conciliação** (antes de gravar): para cada produto anote `esperado = stockOf(p).full` (painel, já descontadas as vendas Full importadas) e `ML`. Diferença 0 = tudo certo, não grave nada.
     - Diferença **positiva grande** (ex.: +100): provavelmente uma remessa da casa chegou ao Full. Pergunte ao usuário. Se foi envio da casa, grave `full_envio` (tira da casa e põe no Full) em vez de `full_ajuste`.
     - Diferença pequena (±1 a 3): devolução, extravio ou venda de hoje feita depois do Excel. Grave `full_ajuste` com a nota.
5. Reporte uma tabela produto × vendas Full no período × Full esperado (painel) × Full no ML × diferença × dias de duração (`statsAll().list[i].ch.dlF`).
   - O "Depósito: N un." da lista de anúncios é o estoque **declarado** para Flex. Não grave sozinho: o Flex físico o usuário digita na caixinha.

## Se der errado
- O botão não aparece ou o ML pede login: pare e avise. O usuário precisa estar logado na Central de vendedores no Chrome.
- O arquivo demora mais de 5 minutos: avise. O ML também manda o arquivo para o e-mail da conta.
- A extensão do Chrome não responde: peça ao usuário para abrir o Chrome com a extensão conectada.
- Mercado Pago pede login: pare e avise (o usuário entra no Chrome; você nunca digita senha).
- Futuro: se a API do ML for liberada (ver memória "ADS do ML pausado"), dá para trocar este fluxo por leitura direta de pedidos (`orders/search`) pelo Apps Script.

## Passo extra: ADS pela fatura
Depois das vendas e das liberações: baixar em Faturamento › fatura › Relatórios o relatório de faturamento (XLSX, últimos 60 dias) e importar no card "Custo de publicidade (ADS)" da tela Planilha. Copiar o arquivo para a raiz do repo e apagar depois.
