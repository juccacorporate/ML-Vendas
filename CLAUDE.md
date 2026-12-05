# ML-Vendas — Painel de controle de vendas do Mercado Livre

App React 19 + Vite + Tailwind 4, com servidor Express (`server.ts`) e funções serverless da Vercel (`api/`).
A **planilha do Google Sheets é a fonte da verdade** (via Google Apps Script publicado como Web App).

## Comandos
- `npm run dev` — servidor local (Express + Vite) em http://localhost:3000 (`PORT`/`HOST` configuráveis)
- `npm run build` — build de produção (Vite + bundle do servidor)
- `npx tsc --noEmit` — checagem de tipos (`npm run lint`). Atenção: o projeto **não tem `@types/react`**, então props de JSX não são checadas de fato.

## Arquitetura da sincronização (não quebrar)
- `api/_lib/sheetsProxy.js` é o **único** código que fala com o Apps Script. `server.ts` (local) e `api/*.js` (Vercel) só adaptam req/res. Nunca duplicar essa lógica.
- O proxy só aceita URLs `https://script.google.com/.../exec` (anti-SSRF). Não reabrir CORS `*`.
- `src/App.tsx`: toda leitura da nuvem passa por `applyCloudResult`; toda gravação por `pushSnapshot`.
- Depois de QUALQUER edição do usuário, chamar `setHasPendingWrite(true)` (gravação automática com debounce).
- Proteções contra perda de dados — não remover: `isLocalOnlyMode` (bloqueia gravação sem ter lido a planilha), `getWriteSafetyProblem` (queda de ≥50% de produtos/vendas), trava de lista de produtos vazia no proxy, `LockService` no Apps Script.
- `sanitizeCloudData` reconstrói as vendas a partir de `mlRecords`; se `mlRecords` estiver vazio ele preserva as vendas do ML existentes (não apagar isso).
- Estoque: use `calculateCurrentStock` / `calculateProductSalesVolume` (usam índice em cache por par vendas×produtos). Não reintroduzir loops produto×venda×produto.

## Convenções
- Textos de interface e comentários em português do Brasil.
- Arquivos em CRLF (Windows) — preserve os fins de linha ao editar.
- `localStorage` só via `src/storage.ts` (nunca lança). Não gravar produtos/vendas no localStorage.
- Divisões em indicadores/percentuais: use `safeDiv` (`src/utils.ts`) para evitar NaN/Infinity.
- O script do Apps Script fica em `SheetsIntegration.tsx` (`APPS_SCRIPT_CODE`, um template literal: sem crases nem `${}` dentro). Ao alterá-lo, o usuário precisa colar o novo código no Apps Script e **implantar uma Nova versão**.

## Pontos conhecidos
- A senha do painel é validada no navegador (`App.tsx`) — não é segurança real. Ideal: autenticação no servidor.
- Os scripts `fix_*.py`, `patch_*.py`, `rewrite_*.py` na raiz são resíduos do desenvolvimento no AI Studio e não fazem parte do app.

## Painel ML (novo dashboard, independente do app React)
HTML único, sem framework, em `/painel/` (build em `public/painel/index.html`). Banco = Google Sheets via Apps Script próprio.
- Fontes em `painel-src/` (`sec-state/calc/views/app.js` + `base-v1.html`); `node painel-src/build.cjs` gera `public/painel/index.html` (modo público: **sem dados**). `--demo <xlsx>` gera `painel-src/demo.html` com dados reais (nunca commitar).
- Backend: `painel-backend/Code.gs` (abas Vendas, Produtos, Movimentos, Confirmacoes, Config, Importacoes, Ads; token; LockService; `replace` recusa lista vazia). Proxy: `api/painel.js` + `api/_lib/painelProxy.js` (reusa helpers de `sheetsProxy.js`; env opcionais `PAINEL_WEBAPP_URL`, `PAINEL_TOKEN`).
- Testes: `node painel-backend/test/backend.test.cjs` e `node painel-backend/test/proxy.test.mjs`; `painel-backend/test/dev-server.mjs <porta>` sobe o painel com planilha simulada.
- Regras: nada de dados reais (vendas, custos, IDs de anúncio, dados de compradores) no repositório; `painel-src/seed.json`, `demo.html` e `*.xlsx` ficam no .gitignore. Ao mudar o `Code.gs` o usuário precisa colar o código de novo e implantar **Nova versão**.
- Estoque = inicial + movimentos − unidades vendidas; estatística de reposição: ponto de pedido = μ·prazo + z·σ·√prazo.
- Produtos são cadastro fixo (aba Produtos): importar nunca apaga nem junta; cada anúncio novo vira produto (variação/cor = produto próprio; título idêntico = mesmo produto). `archived`: 0 ativo, 1 arquivado manual, 2 automático (sem venda > 20 dias, volta se vender), 3 reativado. Excluir produto põe os anúncios em `cfg.ignoreL`.
- Baixa automática: venda com 30+ dias sem OK/recebimento é concluída e gravada em Confirmacoes (kind `auto`).
- Sincronia (não quebrar): entrada por **senha do portal** conferida pelo **Apps Script** (`PORTAL` = `sal:sha256(sal+senha sem espaços)` no Code.gs, gerado na tela Planilha › "Senha do portal"; ação `login` com limite de tentativas no CacheService), que devolve sessão assinada com o TOKEN (HMAC, 30 dias, header `x-painel-sessao` → param `session`). Na Vercel só `PAINEL_WEBAPP_URL` (liga `?action=modo`/`login` no proxy); o token nunca sai da planilha. Conexão antiga por token (`pml.conn`, link `#acesso=`) segue aceita. Fora da demo, **nenhum dado fica no localStorage** (só `pml.ui` e `pml.sess`): toda abertura lê a planilha e nada aparece antes disso (`gateHtml`). Trava de conflito: cada linha guarda `_u` (updatedAt lido) e é gravada com `_base`; o Code.gs (VERSION 2) recusa linha mudada por outra tela e, em Produtos/Movimentos, qualquer atualização sem `_base` (painel antigo). Conflito → a tela relê a planilha (`S.syncMsg` avisa, exceto em mudanças automáticas marcadas com `asAuto`). Produto criado por anúncio novo tem id derivado do anúncio (sem duplicar entre telas). Sincronia: `checkRemote` a cada 15 s e ao focar; versão nova do painel recarrega sozinha (`autoUpdate`, espera pendências/digitação). `BUILD` aparece na barra lateral.
- Publicidade (Code.gs VERSION 4): aba **Ads** (`id` = `dia|MLB…` ou `dia|grp:<ad_group>` para custo sem anúncio) preenchida só pelo script via API do ML (Product Ads, rotas novas de Ad Groups: `campaigns/{id}/ad_groups/metrics` por dia + `ad_groups/{id}/ads` quando o grupo não é do tipo ITEM; 90 dias de histórico; rebusca os 3 últimos dias; dia que some vira custo 0, nunca apaga). Chaves do app ML, refresh token e progresso ficam nas **Propriedades do script** (`ml_*`, `ads_*`), nunca na planilha/painel/repo; a chave secreta não volta ao navegador. Ações `mlStatus/mlSetup/mlAuthUrl/mlCode/mlDisconnect/adsSync` (o proxy repassa só os campos de `ML_ACTIONS`). OAuth: redirect = `<origem>/painel/`, `state` no CacheService; o painel captura `?code=` no boot (`ML_RET`/`mlFinish`). Gatilho diário 11h instalado rodando `instalarSincroniaAds` no editor (pede autorização de UrlFetch/gatilhos: rodar ANTES de implantar a versão nova, senão o Web App fica sem autorização). No cálculo: `indexAds`/`adsAgg`/`adsByDay`/`adsByPid`/`withAds` (lucro final = lucro líquido − ADS no dia do gasto; ACOS = ADS ÷ vendas atribuídas; TACOS = ADS ÷ faturamento). Simulação da API: `painel-backend/test/fake-ml.cjs`.
- **Publicidade (ADS) está PAUSADA** (decisão do usuário, 05/12/2026): o script v4 e o painel estão publicados e prontos, mas falta o dono da conta mestre do ML (o sócio; o usuário é só colaborador e não deve logar na conta dele) gerar uma chave secreta nova no app, configurar o redirect `https://ml-vendas-ten.vercel.app/painel/` com permissão de Publicidade (leitura) e conectar em Planilha › Mercado Livre. As chaves NÃO estão salvas no script nem no repositório (a chave antiga foi colada em chat; trocar por uma nova). Para retomar: preencher ID e chave na tela e clicar em Conectar.
- Estoque em dois locais (Full × Casa, sem coluna nova na planilha): movimentos `full_envio` (casa→Full), `full_retorno`, `full_compra` (fornecedor→Full, conta no caixa), `full_ajuste` (contagem), `full_perda` na aba Movimentos. `stockOf`/`kardex` (sec-calc.js) usam `moveFx` → [casa, Full]. Tudo numa página só (Controle de estoque): colunas **Flex (casa)** e **Full** na tabela (link 'ativar Full'/'contar'), pontos de cor Full=azul/Flex=roxo, linha fina Full/Flex no gantt da Estatística; parâmetros do Full ficam no cabeçalho da Estatística. Sem abas. O Full de um produto só existe a partir da data do 1º movimento `full_*` (`fullFromOf`): dali em diante vendas com `modo === 'Full'` baixam do Full, antes baixavam da casa (legado, sem salto de saldo). Primeira contagem do Full: unidades 'já contadas na casa' viram `full_envio`; 'à parte' viram `full_ajuste`. Estatística: `channelPlan` (ritmo por canal, ponto de envio ao Full com `cfg.leadFull`/`cfg.coverFull`, envio limitado ao que a casa pode ceder, compra = alvo casa + alvo Full − tudo que existe; com Full ativo `sugg` = essa compra). Futuro (se conectar o ML): saldo do Full pela API de inventário/fulfillment, a confirmar na documentação.
- Em operações em lote use `qUpMany` (o cache local é gravado com debounce; a fila guarda só a chave de vendas/produtos/movimentos).
