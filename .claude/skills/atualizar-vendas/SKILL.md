---
name: atualizar-vendas
description: Atualiza o Painel ML de uma vez com tudo que vem do Mercado Livre e do Mercado Pago. Use quando o usuário pedir "atualiza o software", "atualiza tudo", "atualiza a planilha de vendas", "me atualiza os dados de venda", "levanta as vendas", "atualiza as vendas", "atualiza o ADS", "atualiza as liberações / entrada de dinheiro", "sincroniza as vendas do ML" ou parecido. Faz SEMPRE os três downloads e as três importações, nesta ordem: (1) Excel de vendas da Central de vendedores, (2) relatório de Liberações do Mercado Pago (dinheiro já na conta) e (3) ADS: sincronizar a API de Publicidade pelo painel e, em seguida, importar só as faturas que cobrem os dias ainda não fechados para fechar o custo de cada dia no centavo. Tudo é INCREMENTAL: baixa apenas os dias que o painel ainda não tem (nunca a base inteira). Depois lê o estoque do Full, concilia Full × vendas e entrega um relatório único.
---

# Atualizar o Painel ML: vendas, entrada de dinheiro e ADS

O pedido do usuário ("atualiza o software", "atualiza a planilha de vendas") já autoriza baixar os relatórios e importá-los no painel. **Quem alimenta a planilha é você, pela automação: nada de pedir ao usuário para baixar ou subir arquivo.** Peça confirmação só se algo fugir disso.

## Regra de ouro: INCREMENTAL (só os dias que faltam)
**Nunca baixe a base inteira nem 60/90 dias "por garantia".** O usuário já tem o histórico no painel; baixe só o que falta, com uma pequena sobreposição para pegar mudança de status. Só refaça um período maior se o usuário pedir ("refazer tudo", "reimportar de X a Y").

**Passo 0 (antes de qualquer download): descobrir o que o painel já tem.** Abra `https://ml-vendas-ten.vercel.app/painel/`, espere carregar (selo "Salvo na planilha") e rode no `javascript_tool`:
`(()=>{const mx=a=>a.reduce((m,x)=>x>m?x:m,'');return {hoje:TODAY, ultimaVenda:mx(S.lines.map(l=>l.day)), ultimaLiberacao:mx(Object.values(S.recv).filter(v=>typeof v==='string')), ultimoDiaFatura:mx(ADS.filter(a=>a.camp==='fatura'||a.camp==='ajuste').map(a=>a.day)), ultimoDiaApi:mx(ADS.filter(a=>adsIsApi(a)).map(a=>a.day))}})()`
Daí saem as datas de início de cada download:
- **Vendas:** de `ultimaVenda − 2 dias` até hoje (a sobreposição de 2 dias atualiza status de vendas recentes: enviada, entregue, cancelada). Mínimo 29/06/2026.
- **Liberações:** de `ultimaLiberacao − 3 dias` até hoje (nunca menos que hoje − 60 dias; o relatório não inclui as últimas ~4 h).
- **Faturas:** só as que cobrem dias depois de `ultimoDiaFatura − 1`: normalmente só a fatura **aberta** (do mês corrente). Se esse dia cair antes do último fechamento (dia 15), baixe também a fatura anterior. Nada de 4 faturas.
- **ADS pela API:** "Sincronizar ADS agora" já é incremental (rebusca os 3 últimos dias). Nunca use "Buscar 90 dias de novo" nesta rotina.
- **Full:** é só a leitura de hoje.
Se um desses períodos já estiver em dia (por exemplo, a última venda é de hoje), diga isso e pule o download correspondente.

**Ordem fixa (todos os passos rodam, mesmo que o usuário cite só um deles; cada um baixa só o que falta):**
1. Excel de vendas (Mercado Livre) → importar no painel (passos 1 a 8 abaixo).
2. Relatório de Liberações (Mercado Pago) → importar em Recebimentos (seção "Liberações").
3. ADS: "Sincronizar ADS agora" (API, custo por anúncio) e depois importar só as faturas dos dias que faltam (Passo 0) em "Custo de publicidade (ADS)", que lança o ajuste para o total de cada dia bater com a fatura (seções "ADS pela API" e "ADS pela fatura").
4. Estoque do Full (Mercado Livre) → conciliar (seção "Estoque do Full").
5. Relatório final único, em português (seção "Relatório final").
Para ganhar tempo, dispare a geração do relatório de Liberações (leva 1 a 3 min) logo depois de pedir o Excel de vendas e baixe as faturas enquanto espera; importe cada um quando ficar pronto, mas **sempre importe as vendas primeiro**: as liberações ligam pelo ID do envio gravado na venda e o ADS é repartido entre as vendas por publicidade de cada dia.

Todas as importações são seguras para repetir: vendas e liberações só acrescentam/atualizam, e reimportar a fatura só recalcula os mesmos dias (nunca duplica).

## Regras de segurança (não negociáveis)
- Use o **Claude in Chrome** (`mcp__claude-in-chrome__*`), na sessão do usuário (conta de **colaborador**). Nunca entre na conta do sócio, nunca digite senha.
- Uma execução por pedido. Nada em massa e nada em intervalos curtos.
- Nunca salve o Excel (dados de compradores) no repositório. Apague as cópias no fim.
- Se o painel pedir a senha do portal, peça ao usuário para entrar. Não digite a senha.

## Passo a passo
1. **Carregue as ferramentas** do Chrome numa única ToolSearch: `tabs_context_mcp, tabs_create_mcp, navigate, computer, find, read_page, get_page_text, javascript_tool, file_upload, browser_batch, tabs_close_mcp`. Chame `tabs_context_mcp` com `createIfEmpty: true`.
2. **Abra a lista de vendas.** O período vai na URL, de `<DESDE>` (última venda do painel − 2 dias, do Passo 0) até hoje (`AAAA-MM-DD`):
   `https://vendedores.mercadolivre.com.br/vendas/omni/lista?filters=&subFilters=&search=&limit=50&offset=0&startPeriod=WITH_DATE_CLOSED_CUSTOM&toCurrent=<HOJE>&fromCurrent=<DESDE>`
   Anote o total de vendas mostrado na tela, por exemplo "40 vendas" (só desse período).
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
   - **Quais períodos (decisão do usuário):** só o que falta: de `ultimaLiberacao − 3 dias` (Passo 0) até hoje, sem nunca passar de 60 dias para trás (máximo 90 por relatório; não inclui as últimas ~4 h). Importar de novo é seguro (aditivo). Se já existir na lista um relatório gerado hoje que cobre esse período, reaproveite-o.
   - **Gerar:** **Novo relatório › Uma vez › Período personalizado**; no calendário, clique no dia inicial e depois no final (volte/avance de mês pelas setas; o layout sobe quando some o aviso de erro, então tire um screenshot antes de clicar); **Salvar período**; formato **XLSX**; **Gerar relatório**. Status "Em preparação"; recarregue a página a cada ~30 s até aparecer **Baixar**.
   - **Baixar:** clique em **Baixar** da linha certa; o arquivo cai em Downloads como `reserve-release-<conta>-manual-AAAA-MM-DD-HHMMSS.xlsx`.
2. Copie o .xlsx baixado (`reserve-release-...xlsx`) para a raiz do repo como `lib-tmp.xlsx` (gitignored) e suba em `#importar` › "Recebimentos" (input "Arraste o relatório de Liberações"). Apague a cópia no fim.
3. Reporte a mensagem do painel: liberadas, devolvidas, canceladas no painel mas pagas, valor diferente, sem venda.
Importe as VENDAS antes: o painel liga pelo ID do envio guardado na venda. Se a mensagem disser "sem venda no painel" para liberações recentes, reimporte o Excel de vendas e repita.
4. Apague `lib-tmp.xlsx`. Feche a aba que você abriu.

## ADS pela API: SEMPRE, depois das vendas (custo por anúncio e por dia)
O app do ML está conectado (07/12/2026). Em `#planilha`, card "Mercado Livre: custo de publicidade (ADS)", clique em **Sincronizar ADS agora** (rebusca os 3 últimos dias e continua o histórico; pode levar 1 a 3 min; se a mensagem disser que já está rodando, espere). Confira "Última sincronia" e `S.ads` (recarregue a página para ler a planilha). Depois, **sempre importe as faturas** (próxima seção): elas fecham o total de cada dia no centavo sem apagar o custo por anúncio da API. Se aparecer "Mercado Livre não conectado" ou erro de permissão, avise o usuário (o sócio precisa reconectar) e use só a fatura (rateio).

## ADS pela fatura: SEMPRE, depois de sincronizar a API (fecha o custo de cada dia no centavo)
A tarifa de Product Ads entra na fatura no dia SEGUINTE ao consumo (API do dia D = fatura do dia D+1); o painel já converte isso. Nos dias que a API cobre (hoje ~2,5 meses para trás), o custo por anúncio da API é mantido e entra uma linha "ajuste" (sem produto) com a diferença para a fatura. Nos dias sem dados da API, o painel reparte o custo da fatura entre os anúncios com venda por publicidade.
O relatório "Faturamento do Mercado Livre" traz a tarifa diária de Product Ads (cancelamentos subtraem).
1. **Quais faturas (incremental):** a fatura fecha no dia **15** de cada mês e cobre do dia 16 do mês anterior ao dia 15. Baixe só as que cobrem dias depois de `ultimoDiaFatura − 1` (Passo 0): em geral **só a fatura aberta** (do mês corrente). Se o último dia fechado for anterior ao último fechamento (dia 15), baixe também a anterior (do mais antigo para o mais novo). Se a do mês ainda não fechou, ela traz os dias até ontem e é atualizada depois: reimportar resolve. Não baixe faturas de meses já fechados no painel.
2. **Abrir:** `https://vendedores.mercadolivre.com.br/billing/detail/AAAAMMDD?fromSummary=true`, com AAAAMMDD = data de fechamento (dia 15 do mês da fatura; ex.: `20261215` = fatura de dezembro, dias 16/11 a 15/12). Se a URL não abrir, vá por Faturamento › Minhas faturas e clique na fatura.
3. **Baixar:** aba **Relatórios** → botão **Baixar** ao lado de "Faturamento do Mercado Livre". Cai em Downloads como `Relatorio_Faturamento_MercadoLivre_<Mes>AAAA.xlsx` (só o mais novo de cada mês interessa).
4. **Importar:** copie cada arquivo para a raiz do repo como `fat-tmp-1.xlsx`, `fat-tmp-2.xlsx`… (gitignored). Em `#importar`, card **"Custo de publicidade (ADS)"**, faça `file_upload` no input "Arraste o relatório Faturamento do Mercado Livre" (`#f4`), **um arquivo por vez**. A página redesenha após cada importação: faça `find` de novo antes do próximo upload.
5. **Conferir** (via `javascript_tool`): `S.ui.msg4` (dias, período, total da fatura, quanto veio da API, ajuste total e maior ajuste), `S.ads.length` e `Object.keys(Cloud.queue).length` até chegar a 0 (= salvo na planilha). Depois recarregue a página e confira que a soma de `S.ads` por dia é igual ao total da fatura (dia D = tarifa do dia D+1) nos dias fechados. Ajuste grande (mais de R$ 5 num dia) ou dias sem API antes do histórico: registre no relatório. O dia de ontem e hoje ainda não têm fatura: ficam só com a API.
6. Apague os `fat-tmp-*.xlsx`.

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
     - Diferença **positiva grande** (ex.: +100): provavelmente uma remessa da casa chegou ao Full. Pergunte ao usuário. **Nunca grave `full_envio` para isso**: a casa (Flex) só baixa pelas vendas Flex e pela contagem que o usuário digita. Remessa da casa para o Full entra como `full_ajuste` (só aumenta o Full, não mexe na casa), com nota explicando. Confira depois que a casa não mudou.
     - Diferença pequena (±1 a 3): devolução, extravio ou venda de hoje feita depois do Excel. Grave `full_ajuste` com a nota.
5. Reporte uma tabela produto × vendas Full no período × Full esperado (painel) × Full no ML × diferença × dias de duração (`statsAll().list[i].ch.dlF`).
   - O "Depósito: N un." da lista de anúncios é o estoque **declarado** para Flex. Não grave sozinho: o Flex físico o usuário digita na caixinha.

## Se der errado
- O botão não aparece ou o ML pede login: pare e avise. O usuário precisa estar logado na Central de vendedores no Chrome.
- O arquivo demora mais de 5 minutos: avise. O ML também manda o arquivo para o e-mail da conta.
- A extensão do Chrome não responde: peça ao usuário para abrir o Chrome com a extensão conectada.
- Mercado Pago pede login: pare e avise (o usuário entra no Chrome; você nunca digita senha).
- Futuro: se a API do ML for liberada (ver memória "ADS do ML pausado"), dá para trocar este fluxo por leitura direta de pedidos (`orders/search`) pelo Apps Script.

## Relatório final (um só, em português)
- **Vendas:** período, linhas lidas, novas, atualizadas, iguais; total no ML × painel (pacotes viram N linhas).
- **Entrada de dinheiro:** liberadas agora, já estavam, devolvidas, canceladas no painel mas pagas, valor diferente, sem venda; período do relatório.
- **ADS:** dias cobertos pela API e pela fatura (de–até), total gasto, ajuste total para a fatura (e o maior dia), ACOS/TACOS, e o que ainda falta (hoje/ontem só têm API até a fatura lançar).
- **Full:** tabela da conciliação.
- **Números do painel nos últimos 30 dias** (Visão geral): faturamento, lucro líquido, ADS, lucro final (− ADS), TACOS.
- O que não deu para fazer e por quê (login pedido, relatório demorando etc.).
