/* ====================== gráfico genérico (barras + linhas + referências) ====================== */
function plot(w, o) {
  const h = o.h || 220, ml = 46, mr = 10, mt = 10, mb = 26, pw = w - ml - mr, ph = h - mt - mb;
  const n = (o.bars || o.lines[0]).vals.length; if (!n) return '<div class="empty">Sem dados.</div>';
  const all = []; (o.bars ? [o.bars] : []).concat(o.lines || []).forEach(s => s.vals.forEach(v => all.push(v))); (o.hl || []).forEach(l => all.push(l.v));
  const tk = niceTicks(Math.min(0, ...all), Math.max(1, ...all), 4), y0 = tk[0], y1 = tk[tk.length - 1];
  const Y = v => mt + ph - (v - y0) / (y1 - y0) * ph, slot = pw / n, X = i => ml + slot * i + slot / 2;
  let s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`;
  tk.forEach(v => { s += `<line class="gl" x1="${ml}" x2="${w - mr}" y1="${Y(v)}" y2="${Y(v)}" ${v === 0 ? 'stroke-width="1.5"' : 'stroke-dasharray="3 4"'}/><text x="${ml - 7}" y="${Y(v) + 4}" text-anchor="end">${o.fmt ? o.fmt(v) : short(v)}</text>`; });
  if (o.bars) { const bw = Math.max(2, Math.min(28, slot * .7)); o.bars.vals.forEach((v, i) => { const c = o.bars.colors ? o.bars.colors[i] : (o.bars.col || 'var(--accent)'); s += `<rect x="${X(i) - bw / 2}" y="${Math.min(Y(v), Y(0))}" width="${bw}" height="${Math.max(1, Math.abs(Y(v) - Y(0)))}" rx="2" fill="${c}"/>`; }); }
  (o.hl || []).forEach(l => { s += `<line x1="${ml}" x2="${w - mr}" y1="${Y(l.v)}" y2="${Y(l.v)}" stroke="${l.col}" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${w - mr - 2}" y="${Y(l.v) - 5}" text-anchor="end" style="fill:${l.col}">${l.label}</text>`; });
  (o.lines || []).forEach(l => { s += `<polyline points="${l.vals.map((v, i) => X(i) + ',' + Y(v)).join(' ')}" fill="none" stroke="${l.col}" stroke-width="${l.sw || 2.2}" ${l.dash ? 'stroke-dasharray="5 4"' : ''}/>`; });
  const every = Math.ceil(n / Math.max(2, Math.floor(pw / 54)));
  for (let i = 0; i < n; i++) { if (i % every === 0 && o.labels) s += `<text x="${X(i)}" y="${h - 8}" text-anchor="middle">${o.labels[i]}</text>`; if (o.tip) s += `<rect x="${ml + slot * i}" y="${mt}" width="${slot}" height="${ph}" fill="transparent"${tipAttr(o.tip(i))}/>`; }
  return s + '</svg>';
}

/* ====================== Visão geral: extras (reposição, caixa, impostos, boas-vindas) ====================== */
function welcomeCard() {
  return `<section class="card"><header><h3>${ico('bolt')}Bem-vindo ao Painel ML</h3></header><div class="body stack">
    <p style="margin:0">Ainda não há vendas aqui. Em dois passos o painel começa a funcionar:</p>
    <div class="form" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">
      <a class="card kpi" style="text-decoration:none;color:inherit" href="#planilha"><div class="l">${ico('grid')}1. Conectar a planilha</div><div class="s">É o banco de dados: tudo que você fizer aqui fica salvo no Google Sheets.</div></a>
      <a class="card kpi" style="text-decoration:none;color:inherit" href="#importar"><div class="l">${ico('up')}2. Importar as vendas</div><div class="s">Suba a planilha de vendas baixada do Mercado Livre. O formato é o mesmo de sempre.</div></a></div></div></section>`;
}
function extraCards(A) {
  const c = caixa(), st = statsAll(), urgent = st.list.filter(x => x.status === 'ruptura' || x.status === 'comprar').sort((a, b) => URG[a.status] - URG[b.status] || (a.daysLeft || 0) - (b.daysLeft || 0));
  return `<div class="grid4">
    <div class="card kpi"><div class="l">${ico('cash')}Caixa disponível</div><div class="v num ${c.cash < 0 ? 'neg' : ''}">${brl(c.cash)}</div><div class="s"><span>aporte ${brl(S.cfg.capital)} − estoque ${brl(c.invest)} + recebido ${brl(c.entradas)}${c.perdas ? ' − perdas ' + brl(c.perdas) : ''}${c.ads ? ' − ADS ' + brl(c.ads) : ''}</span></div></div>
    <div class="card kpi"><div class="l">${ico('pie')}Patrimônio</div><div class="v num">${brl(c.equity)}</div><div class="s"><span>caixa + estoque a custo ${brl(c.stockCost)} + a receber ${brl(c.receber)}</span></div></div>
    <div class="card kpi"><div class="l">${ico('list')}Impostos a pagar (${nf2.format(S.cfg.tax)}%)</div><div class="v num">${brl(A.tax)}</div><div class="s"><span>sobre o faturamento do período · <a class="link" href="#importar">alterar alíquota</a></span></div></div>
    <div class="card kpi"><div class="l">${ico('box')}Reposição de estoque</div><div class="v num ${urgent.length ? 'neg' : ''}">${urgent.length}</div><div class="s"><span>${urgent.length ? urgent.slice(0, 2).map(x => esc(x.p.name)).join(', ') + (urgent.length > 2 ? '…' : '') : 'nenhum produto precisa de compra agora'} · <a class="link" href="#estatistica">ver estatística</a></span></div></div>
  </div>`;
}
// Frete e bônus de envio no período escolhido: quanto o ML repassou por entrega, quanto é do entregador (Flex) e quanto fica com você (Agência/Full)
function bonusCard(A) {
  const r = range(), cur = E.filter(x => inR(x, r) && !x.ign && !x.refunded);
  const fx = cur.filter(x => x.modo === 'Flex' && x.flexRec > 0.005), fxRec = sum(fx, x => x.flexRec), fxPay = sum(fx, x => x.flexPay);
  const fxIn = sum(fx.filter(x => x.isRecv), x => x.flexRec), fxOut = fxRec - fxIn;
  const ot = cur.filter(x => x.modo !== 'Flex' && x.disc > 0.005), ag = ot.filter(x => x.modo !== 'Full'), fu = ot.filter(x => x.modo === 'Full');
  const agV = sum(ag, x => x.disc), fuV = sum(fu, x => x.disc), tot = fxRec + agV + fuV, devo = fxPay + A.tax;
  return `<section class="card"><header><h3>${ico('cash')}Frete e bônus de envio (entra na conta)</h3><span class="hint">vendas do período escolhido · sem canceladas e devolvidas</span><a class="link" href="#vendas">ver vendas</a></header><div class="body stack">
    <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
      <div><small title="Frete que o Mercado Livre repassa nas vendas Flex. É do entregador, não é lucro.">Bônus Flex recebido</small><b class="num">${brl(fxRec)}</b><small>${int(fx.length)} vendas · liberado ${brl(fxIn)} · a liberar ${brl(fxOut)}</small></div>
      <div><small title="Frete Flex que você repassa a quem entrega (usa o custo real do envio Flex, se estiver preenchido).">A pagar ao entregador (Flex)</small><b class="num neg">${brl(fxPay)}</b><small>${S.cfg.flexCost > 0 ? 'custo real ' + brl(S.cfg.flexCost) + ' por entrega' : 'igual ao bônus recebido'}</small></div>
      <div><small title="Desconto ou estorno de frete nas vendas por Correios, pontos de envio e coleta. Já está dentro do total da venda: nada a pagar.">Agência e coleta (fica com você)</small><b class="num">${brl(agV)}</b><small>${int(ag.length)} vendas · já no total da venda</small></div>
      <div><small title="Desconto de tarifa nas vendas Full. Já está dentro do total da venda: nada a pagar.">Full (fica com você)</small><b class="num">${brl(fuV)}</b><small>${int(fu.length)} vendas · já no total da venda</small></div>
      <div><small>Total de bônus e descontos de envio</small><b class="num">${brl(tot)}</b><small>Flex + Agência + Full</small></div>
      <div><small title="O que entrou e precisa sair depois: frete Flex ao entregador e impostos sobre o faturamento do período.">A repassar depois</small><b class="num neg">${brl(devo)}</b><small>frete Flex ${brl(fxPay)} + impostos ${brl(A.tax)}</small></div>
    </div></div></section>`;
}
// publicidade (Product Ads) = tema em acompanhamento: gasto, vendas atribuídas, ACOS/TACOS, lucro final, gráfico por dia e produtos que mais gastam
function adsCard(A, P, AD, showD) {
  if (!hasAds()) return `<section class="card"><header><h3>${ico('trend')}Publicidade (ADS) · em acompanhamento</h3><a class="link" href="#importar">importar a fatura</a></header><div class="body"><p class="hint" style="margin:0">Ainda sem custo de publicidade. Importe o relatório "Faturamento do Mercado Livre" na tela Importe do Mercado Livre (card Custo de publicidade) e o ADS passa a descontar do lucro por dia, por anúncio e por produto.</p></div></section>`;
  const r = range(), last = S.ml && S.ml.lastSync ? new Date(S.ml.lastSync).toLocaleString('pt-BR') : '';
  // série por dia (ou por semana em períodos longos): vendas atribuídas ao ADS (para cima) × custo do ADS (para baixo)
  const wk = ddiff(r[1], r[0]) + 1 > 75, ser = {};
  const kf = d => wk ? dadd(d, -((dparse(d).getDay() + 6) % 7)) : d;
  ADS.forEach(a => { if (a.day < r[0] || a.day > r[1]) return; const k = kf(a.day), o = ser[k] = ser[k] || { a: 0, c: 0, u: 0 }; o.a += a.damt + a.iamt; o.c += a.cost; o.u += a.dun + a.iun; });
  const bs = Object.keys(ser).sort().map(k => { const o = ser[k]; return { a: o.a, b: 0, c: o.c, lab: dbr(k), tip: [(wk ? 'Semana de ' : '') + dbry(k), 'Vendas por ADS: ' + brl(o.a) + ' (' + int(o.u) + ' un.)', 'Gasto com ADS: ' + brl(-o.c), 'ACOS: ' + (o.a > 0 ? pc(o.c / o.a) : '—')] }; });
  charts.ads = w => barsChart(w, bs, { h: 200 });
  const cur = E.filter(x => inR(x, r)), apid = adsByPid(r);
  const rows = Object.entries(apid).map(([k, ad]) => ({ k, p: PBY[k], a: withAds(agg(cur.filter(x => (x.pid || '-') === k)), adsAgg(r, k === '-' ? '' : k)) })).sort((x, y) => y.a.ads - x.a.ads).slice(0, 8);
  const sit = a => a.final < 0 ? '<span class="chip bad">ADS dá prejuízo</span>' : a.net > 0 && a.ads / a.net > .5 ? '<span class="chip warn">ADS come mais de 50% do lucro</span>' : '<span class="chip good">ok</span>';
  return `<section class="card"><header><h3>${ico('trend')}Publicidade (ADS) · em acompanhamento</h3><span class="hint">custo por anúncio e por dia${last ? ' · sincronizado em ' + last : ''}</span><a class="link" href="#produtos">ver por produto</a></header><div class="body stack">
    <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      <div><small>Gasto com ADS</small><b class="num neg">${brl(-AD.cost)}</b>${showD && P.ads ? '<small>período anterior: ' + brl(-P.ads) + '</small>' : ''}</div>
      <div><small>Vendas que vieram dos anúncios</small><b class="num">${brl(AD.amt)}</b><small>${int(AD.un)} un.${AD.clicks ? ' · ' + int(AD.clicks) + ' cliques' : ''}</small></div>
      <div><small title="Custo de ADS ÷ vendas atribuídas aos anúncios">ACOS</small><b class="num">${pc(AD.acos)}</b><small>ROAS ${AD.roas == null ? '—' : nf2.format(AD.roas) + 'x'}</small></div>
      <div><small title="Custo de ADS ÷ faturamento total do período (com e sem publicidade)">TACOS</small><b class="num">${pc(A.tacos)}</b><small>sobre ${brl(A.rev)} faturados</small></div>
      <div><small>Lucro líquido antes do ADS</small><b class="num">${brl(A.net)}</b></div>
      <div><small>Lucro líquido final (− ADS)</small><b class="num ${A.final < 0 ? 'neg' : 'pos'}">${brl(A.final)}</b>${showD ? '<small>' + delta(A.final, P.final) + ' vs período anterior</small>' : ''}</div>
    </div>
    <div class="legend"><span><i style="background:var(--accent)"></i>Vendas atribuídas ao ADS</span><span><i style="background:var(--bad)"></i>Gasto com ADS</span></div>
    <div class="chart" data-chart="ads"></div>
    ${rows.length ? `<div class="tw"><table><thead><tr><th>Produto que mais gasta</th><th class="r">ADS</th><th class="r">Vendas por ADS</th><th class="r" title="ADS ÷ vendas atribuídas">ACOS</th><th class="r" title="ADS ÷ faturamento do produto">TACOS</th><th class="r">Lucro antes</th><th class="r">Lucro final</th><th>Situação</th></tr></thead><tbody>${rows.map(x => `<tr><td><b>${esc(x.p ? x.p.name : 'Sem produto')}</b></td><td class="r neg">${brl(-x.a.ads)}</td><td class="r">${brl(x.a.adsAmt)}</td><td class="r">${pc(x.a.acos)}</td><td class="r">${x.a.ads ? pc(x.a.tacos) : '—'}</td><td class="r">${brl(x.a.net)}</td><td class="r ${x.a.final < 0 ? 'neg' : 'pos'}"><b>${brl(x.a.final)}</b></td><td>${sit(x.a)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <p class="hint" style="margin:0">O ADS é descontado no dia em que foi gasto, mesmo que a venda não tenha acontecido naquele dia (dia com ADS e sem venda vira prejuízo do dia). Esse mesmo valor aparece no Histórico de vendas (cabeçalho de cada dia) e no Raio-X de cada produto (dia a dia e por anúncio).</p></div></section>`;
}

/* ====================== Estoque (uma página só: colunas Flex/casa e Full) ====================== */
// caixinha "tem Flex / tem Full" de cada produto (Controle de estoque)
const chanBox = (bind, id, on, nm, tip) => `<label class="hint" style="display:flex;gap:5px;align-items:center;justify-content:flex-end;margin-top:4px;cursor:pointer" title="${esc(tip)}"><input type="checkbox" data-bind="${bind}" data-id="${id}" ${on ? 'checked' : ''}> tem ${nm}</label>`;
const chipOf = (L, k) => { const [lb, cl] = L[k]; return `<span class="chip ${cl}">${lb}</span>`; };
function vEstoque() {
  const st = statsAll(), SM = {}; st.list.forEach(x => { SM[x.p.id] = x; });
  const nArch = S.products.filter(isArch).length;
  const rows = S.products.filter(p => S.ui.showArch || !isArch(p)).map(p => ({ p, s: stockOf(p), t: SM[p.id] })).sort((a, b) => isArch(a.p) - isArch(b.p) || b.s.sold - a.s.sold);
  const val = sum(rows, r => r.s.value), units = sum(rows, r => Math.max(0, r.s.stock)), uC = sum(rows, r => Math.max(0, r.s.casa)), uF = sum(rows.filter(r => r.s.usesFull), r => Math.max(0, r.s.full)), neg = rows.filter(r => r.s.stock < 0).length, alert = rows.filter(r => r.t && (r.t.status === 'comprar' || r.t.status === 'ruptura')).length;
  const kp = S.ui.kprod && PBY[S.ui.kprod];
  let o = `<div class="grid4">
    <div class="card kpi"><div class="l">${ico('cash')}Valor em estoque (custo)</div><div class="v num">${brl(val)}</div><div class="s"><span>capital parado</span></div></div>
    <div class="card kpi"><div class="l">${ico('box')}Unidades em estoque</div><div class="v num">${int(units)}</div><div class="s"><span><i class="dot c"></i>Flex ${int(uC)} · <i class="dot f"></i>Full ${int(uF)} · ${nArch} arquivados</span></div></div>
    <div class="card kpi"><div class="l">${ico('warn')}Precisam de compra</div><div class="v num ${alert ? 'neg' : ''}">${alert}</div><div class="s"><span><a class="link" href="#estatistica">ver sugestões de reposição</a></span></div></div>
    <div class="card kpi"><div class="l">${ico('warn')}Saldo negativo</div><div class="v num ${neg ? 'neg' : ''}">${neg}</div><div class="s"><span>${neg ? 'digite o Flex (casa) de cada produto' : 'tudo conciliado'}</span></div></div></div>
  <div class="alert ok">${ico('box')}<div><b>Cadastro fixo, salvo na aba Produtos da planilha.</b> Importar vendas nunca apaga nem junta produtos: cada anúncio novo (cada cor/variação) é cadastrado sozinho. Produto sem venda há mais de ${ARCH_DAYS} dias vai para os arquivados e volta se vender de novo. <b>Flex (casa) = o que você digita na caixinha, caindo a cada venda</b> (canceladas não contam); registre compras, perdas e remessas pelo link <b>contar</b> / <b>ativar Full</b> da coluna Full (abre a janela de movimentos). As colunas <b>Flex (casa)</b> e <b>Full</b> mostram onde está cada unidade. Na caixinha do <b>Flex</b>, digite quanto você tem em casa hoje: o painel registra o ajuste da diferença. Para o Full, em um produto, clique em <b>ativar Full</b> e informe quantas unidades estão no Full hoje; depois registre cada remessa na mesma janela, em <b>Enviar ao Full</b>. Vendas pelo Full baixam do Full; as demais, do Flex. A reposição (enviar ao Full e comprar) aparece em <b>Situação</b> e na Estatística.</div></div>
  <section class="card"><header><h3>${ico('box')}Produtos em circulação</h3>
    <label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-bind="showArch" ${S.ui.showArch ? 'checked' : ''}> mostrar arquivados (${nArch})</label>
    <button class="btn sm" data-act="newprod">+ Novo produto</button></header>
  <div class="tw"><table class="est"><thead><tr><th>Produto</th><th>Custo (CMV)</th><th class="r">Vendidas</th><th class="r"><i class="dot c"></i>Flex (casa)</th><th class="r"><i class="dot f"></i>Full</th><th class="r">Cobertura</th><th>Mín.</th><th title="Recomprar a cada N unidades vendidas">Recompra</th><th>Situação</th><th></th></tr></thead><tbody>
  ${rows.map(({ p, s, t }) => {
    const ev = p.every > 0 ? s.since / p.every : 0, ng = s.stock < 0;
    const sit = p.cost <= 0 ? '<span class="chip warn">sem custo</span>' : ng ? '<span class="chip bad">saldo negativo</span>' : t && t.status === 'off' ? '<span class="chip" title="Flex e Full desligados neste produto">sem reposição</span>' : t && (t.status === 'comprar' || t.status === 'ruptura') ? '<span class="chip bad">comprar</span>' : s.stock <= p.min ? '<span class="chip bad">abaixo do mínimo</span>' : p.every > 0 && ev >= 1 ? '<span class="chip bad">recomprar</span>' : t && t.status === 'planejar' ? '<span class="chip warn">planejar</span>' : '<span class="chip good">ok</span>';
    return `<tr class="${S.ui.kprod === p.id ? 'pick on' : ''}"><td style="min-width:200px;max-width:260px"><textarea rows="2" data-bind="pname" data-id="${p.id}" title="${esc(p.name)}" style="width:100%;resize:vertical;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:6px 9px;color:var(--fg);font:inherit;line-height:1.35">${esc(p.name)}</textarea>${p.archived === 2 ? ' <span class="chip" title="Arquivado automaticamente: sem vendas há mais de ' + ARCH_DAYS + ' dias">arquivado · sem venda há ' + ddiff(E.anchor, p.lastSale) + ' d</span>' : p.archived === 1 ? ' <span class="chip">arquivado</span>' : ''}<div class="hint">${p.listings.map(l => esc(l)).join(' · ') || 'sem anúncio vinculado'}${p.lastSale ? ' · última venda ' + dbry(p.lastSale) : ''}</div></td>
    <td><input type="number" step="0.01" min="0" class="small-in" value="${p.cost}" data-bind="pcost" data-id="${p.id}">${s.lastCost && Math.abs(s.lastCost - p.cost) > 0.004 ? `<div class="hint">última compra ${brl(s.lastCost)}</div>` : ''}</td>
    <td class="r">${int(s.sold)}${s.usesFull ? `<div class="hint">Full ${int(s.soldF)} · Flex ${int(s.soldC)}</div>` : ''}</td>
    <td class="r ${s.casa < 0 ? 'neg' : ''}">${s.offFlex ? '<span class="hint">desligado</span>' : `<input type="number" min="0" step="1" class="small-in flex-in" value="${Math.round(s.casa)}" data-bind="pflex" data-id="${p.id}" title="Digite quantas unidades você tem em casa (Flex) hoje. O painel registra o ajuste da diferença."><div class="hint">${brl(s.valueCasa)}</div>`}${chanBox('pflexon', p.id, !s.offFlex, 'Flex', 'Marque se este produto tem estoque em casa (Flex e agência). Desmarcado: sem saldo e sem aviso de reposição do Flex.')}</td>
    <td class="r ${s.full < 0 ? 'neg' : ''}">${s.offFull ? '<span class="hint">desligado</span>' : s.usesFull ? `<b>${int(s.full)}</b><div class="hint">${brl(s.valueFull)}</div><button class="link" data-act="fmove" data-k="f_contagem" data-id="${p.id}" title="Informar a contagem atual do Full">contar</button>` : `<span class="hint">—</span><div><button class="link" data-act="fmove" data-k="f_contagem" data-id="${p.id}" title="Começar a controlar o estoque deste produto no Full">ativar Full</button></div>`}${chanBox('pfullon', p.id, !s.offFull, 'Full', 'Marque se este produto vai para o Full. Desmarcado: sem saldo, sem envio e sem aviso de reposição do Full.')}</td>
    <td class="r">${s.cover == null ? '—' : s.cover > 999 ? '>999 d' : int(s.cover) + ' d'}<div class="hint">${nf2.format(s.u14)} un./dia</div>${s.usesFull && t ? `<div class="hint"><i class="dot f"></i>${t.ch.dlF == null ? '—' : int(t.ch.dlF) + ' d'} · <i class="dot c"></i>${t.ch.dlC == null ? '—' : int(t.ch.dlC) + ' d'}</div>` : ''}</td>
    <td><input type="number" step="1" min="0" class="small-in" style="width:64px" value="${p.min}" data-bind="pmin" data-id="${p.id}"></td>
    <td><input type="number" step="1" min="0" class="small-in" value="${p.every || ''}" placeholder="ex.: 400" data-bind="pevery" data-id="${p.id}">${p.every > 0 ? `<div class="bar" style="margin-top:6px" title="${int(s.since)} vendidas desde ${s.lastBuy ? dbry(s.lastBuy) : 'o início'}"><i style="width:${Math.min(100, ev * 100)}%;background:${ev >= 1 ? 'var(--bad)' : ev >= .8 ? 'var(--warn)' : 'var(--accent)'}"></i></div><div class="hint">${int(s.since)}/${int(p.every)} un. vendidas</div>` : ''}</td>
    <td>${sit}${s.usesFull && t ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${chipOf(FULL_LABEL, t.ch.stF)}${chipOf(CASA_LABEL, t.ch.stC)}</div>${t.ch.send || t.sugg ? `<div class="hint">${t.ch.send ? 'enviar ao Full ' + int(t.ch.send) : ''}${t.ch.send && t.sugg ? ' · ' : ''}${t.sugg ? 'comprar ' + int(t.sugg) + ' (Full ' + int(t.ch.buyFull) + ' · Flex ' + int(t.ch.buyCasa) + ')' : ''}</div>` : ''}` : ''}</td>
    <td class="acts"><button class="btn sm" data-act="archive" data-id="${p.id}">${isArch(p) ? 'Reativar' : 'Arquivar'}</button> <button class="btn sm del" data-act="pdel" data-id="${p.id}" title="Excluir o produto do cadastro">Excluir</button></td></tr>`;
  }).join('') || '<tr><td colspan="10"><div class="empty">Nenhum produto ainda. Importe as vendas ou crie um produto.</div></td></tr>'}
  </tbody></table></div></section>`;
  if (kp) {
    const s = stockOf(kp), kd = kardex(kp), comprasW = s.buys.length ? sum(s.buys, m => m.qty * m.cost) / (sum(s.buys, m => m.qty) || 1) : 0;
    o += `<section class="card"><header><h3>${ico('list')}Kardex: ${esc(kp.name)}</h3><button class="btn sm" data-act="move" data-id="${kp.id}">+ Movimento</button><button class="btn sm" data-act="kardex" data-id="">Fechar</button></header><div class="body stack">
      <div class="stats"><div><small>Saldo atual</small><b class="num ${s.stock < 0 ? 'neg' : ''}">${int(s.stock)} un.</b></div><div><small>Valor em estoque</small><b class="num">${brl(s.value)}</b></div><div><small>Custo médio das compras</small><b class="num">${comprasW ? brl(comprasW) : '—'}</b></div><div><small>Última compra</small><b class="num">${s.lastBuy ? dbry(s.lastBuy) : '—'}</b></div></div>
      ${comprasW && Math.abs(comprasW - kp.cost) > 0.004 ? `<div class="alert">${ico('warn')}<div>O CMV cadastrado (${brl(kp.cost)}) difere do custo médio das compras (${brl(comprasW)}). <button class="link" data-act="usecmp" data-id="${kp.id}">Usar ${brl(comprasW)} como CMV</button></div></div>` : ''}
      <div class="tw" style="max-height:420px;overflow:auto"><table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th class="r">Entrada</th><th class="r">Saída</th>${s.usesFull ? '<th class="r">Casa</th><th class="r">Full</th>' : ''}<th class="r">Saldo</th><th></th></tr></thead><tbody>
      ${kd.slice().reverse().map(r => `<tr><td class="num">${r.date ? dbry(r.date) : '—'}</td><td><span class="chip ${r.type === 'venda' ? '' : r.type === 'perda' || r.type === 'full_perda' ? 'bad' : 'acc'}">${r.type === 'venda' ? 'Venda' : r.type === 'base' ? 'Inicial' : esc(MOVE_TYPES[r.type] || r.type)}</span></td><td>${esc(r.desc)}</td><td class="r pos">${r.qin ? '+' + int(r.qin) : ''}</td><td class="r neg">${r.qout ? '-' + int(r.qout) : ''}</td>${s.usesFull ? `<td class="r ${r.balC < 0 ? 'neg' : ''}">${int(r.balC)}</td><td class="r ${r.balF < 0 ? 'neg' : ''}">${int(r.balF)}</td>` : ''}<td class="r ${r.bal < 0 ? 'neg' : ''}"><b>${int(r.bal)}</b></td><td>${r.mid ? `<button class="link" data-act="delmove" data-id="${r.mid}">remover</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div></div></section>`;
  }
  o += `<section class="card"><header><h3>${ico('tag')}Anúncios vinculados a produtos</h3><span class="hint">Cada produto pode ter vários anúncios (ex.: cores do mesmo kit).</span></header><div class="tw" style="max-height:420px;overflow:auto"><table><thead><tr><th>ID do anúncio</th><th>Título</th><th class="r">Un. vendidas</th><th>Produto vinculado</th></tr></thead><tbody>
  ${(() => { const m = {}; E.forEach(x => { const k = x.lid || NOLISTING; (m[k] = m[k] || { k, t: x.title, u: 0, p: x.pid }); if (!x.refunded) m[k].u += x.units; }); return Object.values(m).sort((a, b) => b.u - a.u).map(l => `<tr><td class="mono">${esc(l.k)}</td><td><div class="trunc" style="max-width:420px" title="${esc(l.t)}">${esc(l.t)}</div></td><td class="r">${int(l.u)}</td><td><select data-bind="relink" data-l="${esc(l.k)}"><option value="" ${l.p ? '' : 'selected'}>— nenhum (não controlar) —</option>${S.products.map(p => `<option value="${p.id}" ${p.id === l.p ? 'selected' : ''}>${esc(p.name)}${isArch(p) ? ' (arquivado)' : ''}</option>`).join('')}</select></td></tr>`).join(''); })()}
  </tbody></table></div></section>`;
  return o;
}

/* ====================== Estatística: resumo visual para reunião ====================== */
// plano de reposição de um produto no ritmo atual
function repPlan(x) {
  const mu = x.mu, stock = Math.max(0, x.sk.stock);
  if (!(mu > 0)) return null;
  const c = x.ch, fullOn = x.sk.usesFull && c && c.muF > 0;
  // com Full: reposição = metade do mês de venda do Full (a cada ~15 dias); a data é a do canal que chega primeiro ao gatilho
  const lot = fullOn ? Math.max(1, c.lotF) : x.p.every > 0 ? x.p.every : Math.max(1, Math.ceil(mu * x.C));
  const cycle = fullOn ? lot / c.muF : lot / mu;
  const dOrder = x.sk.usesFull && c ? Math.min(...[[c.offC ? 0 : c.muC, x.sk.casa, c.ropC], [c.muF, x.sk.full, c.ropF]].filter(h => h[0] > 0).map(h => Math.max(0, (Math.max(0, h[1]) - h[2]) / h[0])), 1e9) : Math.max(0, (stock - x.rop) / mu);
  const orders = []; for (let d = dOrder; d <= 90 && orders.length < 40; d += cycle) orders.push(d);
  return { lot, cycle, dOrder, orders, n30: orders.filter(d => d <= 30).length, cost: lot * x.p.cost, daysLeft: stock / mu };
}
const fmtD = d => (d < 1 ? 'hoje' : 'em ' + int(Math.round(d)) + ' dias');
/* Balão do losango de pedido: o que repor (Flex e/ou Full) e quanto comprar para cobrir 15, 30 e 60 dias no ritmo de saída de cada canal. */
function orderTip(x, a, d, i) {
  const sk = x.sk, c = x.ch, on = sk.usesFull, cost = x.p.cost || 0;
  const chs = (on ? [{ k: 'c', nm: 'Flex (casa)', mu: c.muC, st: sk.casa, rop: c.ropC }, { k: 'f', nm: 'Full', mu: c.muF, st: sk.full, rop: c.ropF }]
    : [{ k: 'c', nm: 'Estoque', mu: x.mu, st: sk.stock, rop: x.rop }]).filter(h => !(on && h.k === 'c' && c.offC)).map(h => {
    const proj = Math.max(0, h.st - h.mu * d);
    return Object.assign(h, { proj, days: h.mu > 0 ? proj / h.mu : null, need: N => (h.mu > 0 ? Math.max(0, Math.ceil(h.mu * N - proj)) : 0) });
  });
  const act = chs.filter(h => h.mu > 0);
  let flag = act.filter(h => h.proj <= h.rop);
  if (!flag.length && act.length) flag = [act.slice().sort((p, q) => p.days - q.days)[0]];
  const names = flag.map(h => (on ? (h.k === 'f' ? 'Full' : 'Flex') : 'estoque'));
  const head = 'Repor ' + (on ? 'estoque do ' : '') + names.join(' e ');
  const when = d < 1 ? 'agora' : dbry(dadd(a, Math.floor(d)));
  const tot30 = sum(chs, h => h.need(30));
  let o = `<div class="tp-t">${i === 0 ? 'Próximo pedido' : (i + 1) + 'º pedido'} · ${when}</div><div class="tp-h ${d < 1 ? 'bad' : 'ok'}">${head}</div><div class="tp-n">${esc(x.p.name)}</div>`;
  chs.forEach(h => {
    const isF = flag.includes(h);
    o += `<div class="tp-c"><span class="tp-flag ${isF ? '' : 'ok'}">${isF ? 'repor' : 'ok por enquanto'}</span><b class="${h.k}">● ${h.nm}</b>`
      + (h.mu > 0
        ? `<div class="tp-s">${d < 1 ? 'saldo hoje' : 'saldo previsto'}: <b>${int(h.proj)} un.</b> · vende ${nf2.format(h.mu)}/dia · dura ${h.days < 1 ? 'menos de 1 dia' : int(h.days) + ' dias'}</div><div class="tp-s">${h.k === 'f' ? 'repor quando restar ≤ <b>' + int(Math.ceil(h.rop)) + ' un.</b> (metade do mês ' + int(c.lotF) + ' + ' + (S.cfg.alertFull == null ? 5 : S.cfg.alertFull) + ' dias de saída)' : 'repor quando restar ≤ <b>' + int(Math.ceil(h.rop)) + ' un.</b> (' + (S.cfg.alertFlex || 5) + ' dias de saída)'}</div><div class="tp-g">${[15, 30, 60].map(N => { const n = h.need(N); return `<span>para cobrir ${N} dias<b>${n > 0 ? 'faltam ' + int(n) + ' un.' : 'já cobre'}</b></span>`; }).join('')}</div>`
        : '<div class="tp-s">sem vendas neste canal no período</div>')
      + '</div>';
  });
  o += `<div class="tp-f">"Faltam" = quanto ainda precisa chegar para o estoque cobrir aqueles dias (vendas/dia × dias − saldo previsto, sem folga). "Já cobre" = o saldo já dura mais que isso.${cost > 0 && tot30 > 0 ? ` Para 30 dias no total: <b>${int(tot30)} un. ≈ ${brl(tot30 * cost)}</b>.` : ''}`
    + (on && c.lotF > 0 && flag.some(h => h.k === 'f') ? `<br>Reposição do Full (metade do mês de saída do Full): <b>${int(c.lotF)} un.</b>` : '')
    + (d < 1 && on && c.send > 0 ? `<br>Do Flex dá para mandar ao Full agora: <b>${int(c.send)} un.</b>` : '')
    + (d < 1 && x.sugg > 0 ? `<br>A análise sugere comprar <b>${int(x.sugg)} un.</b>${on ? ` (Full ${int(c.buyFull)} · Flex ${int(c.buyCasa)})` : ''} considerando prazo e cobertura.` : '')
    + '</div>';
  return o;
}
const tipRich = h => ' data-tiph="' + esc(h) + '"';
function sparkSvg(vals, col) {
  if (!vals.length) return '';
  const w = 120, h = 34, mx = Math.max(1, ...vals), st = vals.length > 1 ? w / (vals.length - 1) : w;
  const pts = vals.map((v, i) => (i * st).toFixed(1) + ',' + (h - 3 - (v / mx) * (h - 8)).toFixed(1)).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:block"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/></svg>`;
}
// ritmo de saída por canal (Flex = casa/agência/coleta; Full) para os cards da Estatística
function chanRhythm(x) {
  const c = x.ch || {}, box = (nm, k, mu, off, none) => `<div class="rz-ch"><small><i class="dot ${k}"></i>Saída no ${nm}</small>${off ? '<b>desligado</b><span>caixinha no Controle de estoque</span>' : none ? '<b>—</b><span>sem vendas pelo Full</span>' : `<b>${nf2.format(mu)}</b><span>un./dia · ${int(Math.round(mu * 7))} por semana · ${int(Math.round(mu * 30))} por mês</span>`}</div>`;
  return box('Flex', 'c', c.muC, !!x.sk.offFlex, false) + box('Full', 'f', c.muF, !!x.sk.offFull, !x.sk.usesFull && !(c.muF > 0));
}
function meetingView(st) {
  const a = E.anchor, W = st.W, from = dadd(a, -(W - 1));
  const act = st.list.filter(x => x.mu > 0 && x.status !== 'off').map(x => ({ x, r: repPlan(x) })).sort((p, q) => p.r.dOrder - q.r.dOrder || q.x.mu - p.x.mu);
  const idle = st.list.filter(x => !(x.mu > 0) && x.status !== 'off'), semCanal = st.list.filter(x => x.status === 'off');
  if (!act.length) return `<section class="card"><header><h3>${ico('trend')}Ritmo de saída e reposição</h3></header><div class="empty">Nenhum produto com vendas nos últimos ${W} dias.</div></section>`;
  const units = sum(act, o => sum(o.x.ser, v => v)), perDay = units / W;
  const d30 = sum(act, o => o.x.mu * 30), c30 = sum(act, o => o.x.mu * 30 * o.x.p.cost), ord30 = sum(act, o => o.r.n30);
  const next = act[0];
  const H = 60, pct = d => Math.max(0, Math.min(100, d / H * 100));
  const ticks = []; for (let d = 0; d <= H; d += 7) ticks.push(d);
  // linha fina sob cada produto: quanto dura o estoque do Full (azul) e do Flex/casa (roxo)
  const subLine = (x, r) => {
    const on = x.sk.usesFull, c = x.ch || {}, w = d => (d == null ? 0 : pct(d));
    const dF = on ? c.dlF : null, dC = on ? c.dlC : r.daysLeft;
    const one = (k, nm, u, d, off, offMsg) => `<div class="rz-sl"><i class="rz-sb ${k}" style="width:${w(d)}%"${tipAttr([nm + ': ' + (off ? (offMsg || 'não ativado') : int(u) + ' un.'), off ? (offMsg ? 'ligue de novo na caixinha do Controle de estoque' : 'clique em "ativar Full" no Controle de estoque') : d == null ? 'sem vendas por aqui' : 'dura ~' + int(d) + ' dias'])}></i><span class="rz-sl-t ${k}" style="${w(d) > 68 ? 'right:0;padding-left:6px;background:var(--surface)' : 'left:calc(' + w(d) + '% + 6px)'}">${nm} ${off ? '—' : int(u) + ' un.' + (d == null ? '' : ' · ' + int(d) + ' d')}</span></div>`;
    return `<div class="rz-sub">${one('f', 'Full', x.sk.full, dF, !on, x.sk.offFull ? 'desligado' : '')}${one('c', 'Flex', on ? x.sk.casa : x.sk.stock, dC, !!x.sk.offFlex, x.sk.offFlex ? 'desligado' : '')}</div>`;
  };
  const colOf = x => (x.status === 'ruptura' || x.status === 'comprar' ? 'var(--bad)' : x.status === 'planejar' ? 'var(--warn)' : 'var(--good)');
  const gantt = `<div class="rz-gantt">
    <div class="rz-row rz-head"><div></div><div class="rz-track">${ticks.map(d => `<span class="rz-tick" style="left:${pct(d)}%">${d === 0 ? 'hoje' : dbr(dadd(a, d))}</span>`).join('')}</div></div>
    ${act.filter(({ x }) => S.ui.hid[x.p.id]).length ? `<div class="rz-hidbar"><span>${act.filter(({ x }) => S.ui.hid[x.p.id]).length} produto(s) oculto(s):</span>${act.filter(({ x }) => S.ui.hid[x.p.id]).map(({ x }) => `<button class="rz-chip" data-act="showp" data-id="${x.p.id}" title="Mostrar de novo">+ ${esc(x.p.name)}</button>`).join('')}<button class="rz-chip all" data-act="showall">mostrar todos</button></div>` : ''}
    ${act.filter(({ x }) => !S.ui.hid[x.p.id]).map(({ x, r }) => `<div class="rz-row" data-act="spick" data-id="${x.p.id}" title="Clique para ver a análise detalhada">
      <div class="rz-name"><b><button class="rz-tg" data-act="hidep" data-id="${x.p.id}" title="Ocultar este produto da linha do tempo">−</button>${esc(x.p.name)}</b><span class="hint">${nf2.format(x.mu)} un./dia · saldo ${int(x.sk.stock)}</span><span class="hint"><i class="dot f"></i>Full ${x.sk.usesFull ? int(x.sk.full) : '—'} · <i class="dot c"></i>Flex ${int(x.sk.usesFull ? x.sk.casa : x.sk.stock)}</span></div>
      <div class="rz-lane"><div class="rz-track">${ticks.map(d => `<i class="rz-grid" style="left:${pct(d)}%"></i>`).join('')}
        <div class="rz-bar" style="width:${pct(r.daysLeft)}%;background:${colOf(x)}"${tipAttr([x.p.name, 'Estoque atual: ' + int(x.sk.stock) + ' un.', x.sk.stock > 0 ? 'Dura ~' + int(r.daysLeft) + ' dias (até ' + dbry(dadd(a, Math.floor(r.daysLeft))) + ')' : 'Sem estoque'])}>${r.daysLeft >= 6 ? `<span>${int(r.daysLeft)} d</span>` : ''}</div>
        ${r.orders.filter(d => d <= H).map((d, i) => `<span class="rz-ord ${i === 0 ? 'first' : ''}" style="left:${pct(d)}%"${tipRich(orderTip(x, a, d, i))}></span>`).join('')}
      </div>${subLine(x, r)}</div></div>`).join('')}
    <div class="rz-legend"><span><i style="background:var(--good)"></i>estoque cobre com folga</span><span><i style="background:var(--warn)"></i>planejar compra</span><span><i style="background:var(--bad)"></i>comprar agora</span><span><i class="rz-dia"></i>data de pedido (no ritmo atual)</span><span><i style="background:var(--blue);height:5px;vertical-align:2px"></i>Full · <i style="background:var(--accent);height:5px;vertical-align:2px"></i>Flex (casa): as duas linhas finas embaixo de cada produto mostram quanto dura o estoque de cada um</span></div></div>`;
  const cards = act.filter(({ x }) => !S.ui.hid[x.p.id]).map(({ x, r }) => {
    const [lb, cl] = STAT_LABEL[x.status], sold = sum(x.ser, v => v), wk = x.wk.slice().reverse();
    const tr = x.trend == null ? '' : `<span class="chip ${x.trend >= 0 ? 'good' : 'bad'}" title="Últimos 14 dias contra os 14 anteriores">${x.trend >= 0 ? '▲' : '▼'} ${x.trend > 3 ? '>300' : nf0.format(Math.abs(x.trend * 100))}%</span>`;
    const cov = Math.min(100, r.daysLeft / Math.max(1, x.L + x.C) * 100);
    return `<div class="rz-card" data-act="spick" data-id="${x.p.id}">
      <div class="rz-top"><b class="rz-title">${esc(x.p.name)}</b><span class="chip ${cl}">${lb}</span></div>
      <div class="rz-say">Nos últimos <b>${W} dias</b> vendemos <b class="rz-big">${int(sold)} un.</b></div>
      <div class="rz-rhythm"><div><small>ritmo</small><b>${nf2.format(x.mu)}</b><span>un./dia</span></div><div><small>semana</small><b>${int(Math.round(x.mu * 7))}</b><span>un.</span></div><div><small>mês</small><b>${int(Math.round(x.mu * 30))}</b><span>un.</span></div><div class="rz-spark">${sparkSvg(wk, 'var(--accent)')}<span class="hint">por semana ${tr}</span></div></div>
      <div class="rz-chan">${chanRhythm(x)}</div>
      <div class="rz-stock"><div class="rz-st-l">Estoque <b>${int(x.sk.stock)} un.</b> ${x.sk.stock > 0 ? `· dura <b>${int(r.daysLeft)} dias</b> (até ${dbr(dadd(a, Math.floor(r.daysLeft)))})` : x.sk.stock < 0 ? '· <b class="neg">saldo negativo</b> <span class="hint">(registre o estoque inicial ou as compras em Controle de estoque)</span>' : '· <b class="neg">acabou</b>'}</div><div class="bar"><i style="width:${cov}%;background:${colOf(x)}"></i></div></div>
      <div class="rz-proj"><div><small>próx. 7 dias</small><b>~${int(Math.round(x.mu * 7))}</b></div><div><small>próx. 30 dias</small><b>~${int(Math.round(x.mu * 30))}</b></div><div><small>próx. 90 dias</small><b>~${int(Math.round(x.mu * 90))}</b></div></div>
      <div class="rz-rec ${cl}">${ico('box')}<div>Nesse ritmo, <b>repor a cada ~${int(Math.max(1, Math.round(r.cycle)))} dias</b>, comprando <b>${int(r.lot)} un.</b> por pedido${x.p.cost > 0 ? ` (${brl(r.cost)})` : ''}.<br>Próximo pedido: <b>${r.dOrder < 1 ? 'fazer agora' : 'até ' + dbry(dadd(a, Math.floor(r.dOrder))) + ' (' + fmtD(r.dOrder) + ')'}</b>.</div></div>
    </div>`;
  }).join('');
  return `<section class="card rz"><header><h3>${ico('trend')}Ritmo de saída e reposição</h3><span class="hint">${dbry(from)} a ${dbry(a)} · projeções no ritmo atual</span><button class="btn sm" data-act="fullscreen" title="Mostrar em tela cheia (para reunião)">Tela cheia</button></header><div class="body stack">
    <div class="rz-lead">Nos últimos <b>${W} dias</b> (${dbr(from)} a ${dbr(a)}) vendemos <b>${int(units)} unidades</b>, uma média de <b>${nf2.format(perDay)} por dia</b>. Mantido esse ritmo, os <b>próximos 30 dias</b> pedem <b>~${int(Math.round(d30))} unidades</b>${c30 > 0 ? ` (<b>${brl(c30)}</b> em mercadoria, a custo)` : ''} e <b>${ord30} pedido(s) de reposição</b>. ${next.r.dOrder < 1 ? `<b class="neg">${esc(next.x.p.name)}</b> precisa de pedido <b class="neg">agora</b>.` : `O próximo pedido é de <b>${esc(next.x.p.name)}</b>, até <b>${dbry(dadd(a, Math.floor(next.r.dOrder)))}</b>.`}</div>
    <div class="grid4">
      <div class="card kpi"><div class="l">${ico('trend')}Saída no período</div><div class="v num">${int(units)} un.</div><div class="s"><span>${nf2.format(perDay)} por dia · ${int(Math.round(perDay * 7))} por semana</span></div></div>
      <div class="card kpi"><div class="l">${ico('clock')}Demanda próximos 30 dias</div><div class="v num">~${int(Math.round(d30))} un.</div><div class="s"><span>${c30 > 0 ? brl(c30) + ' em mercadoria (custo)' : 'cadastre o custo para ver o valor'}</span></div></div>
      <div class="card kpi"><div class="l">${ico('box')}Pedidos nos próximos 30 dias</div><div class="v num">${ord30}</div><div class="s"><span>somando todos os produtos ativos</span></div></div>
      <div class="card kpi"><div class="l">${ico('warn')}Próximo pedido</div><div class="v num ${next.r.dOrder < 1 ? 'neg' : ''}">${next.r.dOrder < 1 ? 'agora' : dbr(dadd(a, Math.floor(next.r.dOrder)))}</div><div class="s"><span>${esc(next.x.p.name)}</span></div></div></div>
    <div><h4 style="margin:4px 0 8px;font-size:13px">Linha do tempo dos próximos ${H} dias <span class="hint">(barra = quanto o estoque atual dura · losango = quando fazer cada pedido)</span></h4>${gantt}</div>
    <div class="rz-cards">${cards}</div>
    ${semCanal.length ? `<p class="hint" style="margin:0">Sem reposição (Flex e Full desligados no Controle de estoque): ${semCanal.map(x => esc(x.p.name)).join(' · ')}.</p>` : ''}
    ${idle.length ? `<p class="hint" style="margin:0">Sem saída nos últimos ${W} dias: ${idle.map(x => esc(x.p.name) + (x.sk.stock > 0 ? ' (' + int(x.sk.stock) + ' un. paradas)' : '')).join(' · ')}.</p>` : ''}
    <p class="hint" style="margin:0">Como as contas são feitas: ritmo = média de unidades por dia na janela escolhida. "Repor a cada" = tamanho do pedido ÷ ritmo. O tamanho do pedido é o lote de recompra do produto (Controle de estoque) ou, se não houver, o suficiente para ${S.cfg.cover} dias. Sem Full, o aviso de pedido vem quando faltam ${S.cfg.alertFlex || 5} dias de estoque. Com Full: o Flex avisa nos mesmos ${S.cfg.alertFlex || 5} dias; o Full repõe a metade do mês de saída do Full e avisa quando faltam ${S.cfg.alertFull == null ? 5 : S.cfg.alertFull} dias para o estoque dele chegar a essa metade.</p>
  </div></section>`;
}

// detalhe da análise: as duas contas do produto (Full e casa)
function fullCasaBlock(x) {
  const c = x.ch, dl = (v, s) => (v == null ? '—' : s <= 0 ? 'já acabou' : int(v) + ' dias');
  return `<div class="stack"><h4 style="margin:0;font-size:13px">Full × casa (os dois estoques deste produto)</h4>
    <div class="stats"><div><small>Full: saldo · venda/dia</small><b class="num">${int(x.sk.full)} un. · ${nf2.format(c.muF)}</b></div><div><small>Full dura</small><b class="num">${dl(c.dlF, x.sk.full)}</b></div><div><small>Ponto de envio ao Full</small><b class="num">${c.muF > 0 ? int(Math.ceil(c.ropF)) + ' un.' : '—'}</b></div><div><small>Enviar ao Full agora</small><b class="num">${c.needF ? int(c.send) + ' de ' + int(c.needF) + ' un.' : 'nada'}</b></div></div>
    <div class="stats"><div><small>Flex (casa): saldo · venda/dia</small><b class="num">${int(x.sk.casa)} un. · ${nf2.format(c.muC)}</b></div><div><small>Flex dura (após o envio)</small><b class="num">${dl(c.dlC, c.casaAfter)}</b></div><div><small>Ponto de pedido do Flex</small><b class="num">${c.muC > 0 ? int(Math.ceil(c.ropC)) + ' un.' : '—'}</b></div><div><small>Comprar: p/ Full · p/ Flex</small><b class="num">${int(c.buyFull)} · ${int(c.buyCasa)}</b></div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${chipOf(FULL_LABEL, c.stF)}${chipOf(CASA_LABEL, c.stC)}${c.needF > c.send ? '<span class="chip warn">o Flex não tem unidades sobrando para o Full: comprar direto para o Full</span>' : ''}</div></div>`;
}

/* ====================== Estatística de saídas ====================== */
function vEstatistica() {
  const st = statsAll();
  if (!st.list.length) return welcomeCard();
  let list = st.list.slice();
  const srt = S.ui.srt;
  list.sort((a, b) => srt === 'venda' ? b.mu - a.mu : srt === 'lucro' ? b.profit - a.profit : srt === 'cobertura' ? (a.daysLeft == null) - (b.daysLeft == null) || (a.daysLeft || 0) - (b.daysLeft || 0) : (URG[a.status] - URG[b.status]) || ((a.daysLeft == null ? 9e9 : a.daysLeft) - (b.daysLeft == null ? 9e9 : b.daysLeft)));
  const buy = list.filter(x => x.status === 'ruptura' || x.status === 'comprar'), plan = list.filter(x => x.status === 'planejar');
  const invest = sum(buy.concat(plan), x => x.cost), parado = sum(list, x => x.sk.value), semGiro = list.filter(x => x.status === 'semgiro' && x.sk.stock > 0);
  let sel = S.ui.sprod && list.find(x => x.p.id === S.ui.sprod) || list.find(x => x.mu > 0) || list[0];
  const sh = n => `<option value="${n}"`;
  let o = `<section class="card"><div class="body" style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end">
    <label class="hint" style="display:flex;flex-direction:column;gap:4px">Janela de análise<select data-bind="cfg_win">${[14, 30, 60, 90].map(v => `<option value="${v}" ${S.cfg.win === v ? 'selected' : ''}>últimos ${v} dias</option>`).join('')}</select></label>
    <label class="hint" style="display:flex;flex-direction:column;gap:4px">Prazo do fornecedor (dias)<input type="number" min="1" max="120" class="small-in" value="${S.cfg.lead}" data-bind="cfg_lead"></label>
    <label class="hint" style="display:flex;flex-direction:column;gap:4px">Comprar para cobrir (dias)<input type="number" min="1" max="365" class="small-in" value="${S.cfg.cover}" data-bind="cfg_cover"></label>
    <label class="hint" style="display:flex;flex-direction:column;gap:4px">Nível de serviço<select data-bind="cfg_service">${[90, 95, 98].map(v => `<option value="${v}" ${S.cfg.service === v ? 'selected' : ''}>${v}% (folga de segurança)</option>`).join('')}</select></label>
    <label class="hint" style="display:flex;flex-direction:column;gap:4px">Prazo p/ o Full receber (dias)<input type="number" min="1" max="90" class="small-in" value="${S.cfg.leadFull || 10}" data-bind="cfg_leadFull"></label>
    <label class="hint" style="display:flex;flex-direction:column;gap:4px" title="Avisa para repor o Flex quando o estoque de casa durar essa quantidade de dias ou menos">Alerta Flex (dias de estoque)<input type="number" min="1" max="60" class="small-in" value="${S.cfg.alertFlex || 5}" data-bind="cfg_alertFlex"></label>
    <label class="hint" style="display:flex;flex-direction:column;gap:4px" title="O Full repõe a metade do mês de saída do Full. Avisa quando faltam esses dias para o estoque do Full chegar a essa metade">Alerta Full (dias antes da metade)<input type="number" min="0" max="30" class="small-in" value="${S.cfg.alertFull == null ? 5 : S.cfg.alertFull}" data-bind="cfg_alertFull"></label>
    <span class="hint" style="margin-left:auto;max-width:420px">A análise usa as saídas dos últimos ${st.W} dias${st.W < S.cfg.win ? ' (todo o histórico disponível)' : ''}. Produtos podem ter prazo e cobertura próprios no detalhe.</span></div></section>
  ${meetingView(st)}
  <div class="grid4">
    <div class="card kpi"><div class="l">${ico('warn')}Comprar agora</div><div class="v num ${buy.length ? 'neg' : ''}">${buy.length}</div><div class="s"><span>abaixo do ponto de pedido ou sem estoque</span></div></div>
    <div class="card kpi"><div class="l">${ico('cash')}Investimento sugerido</div><div class="v num">${brl(invest)}</div><div class="s"><span>${buy.length + plan.length} produto(s) · cobre ${S.cfg.cover} dias</span></div></div>
    <div class="card kpi"><div class="l">${ico('box')}Capital parado em estoque</div><div class="v num">${brl(parado)}</div><div class="s"><span>a custo, todos os produtos</span></div></div>
    <div class="card kpi"><div class="l">${ico('clock')}Sem giro com estoque</div><div class="v num ${semGiro.length ? 'wn' : ''}">${semGiro.length}</div><div class="s"><span>${semGiro.length ? 'sem vendas na janela e com saldo' : 'nenhum produto parado'}</span></div></div></div>
  <section class="card"><header><h3>${ico('trend')}Painel de reposição</h3>
    <div class="seg">${[['urgencia', 'Urgência'], ['venda', 'Mais vendidos'], ['lucro', 'Maior lucro'], ['cobertura', 'Menor cobertura']].map(([k, l]) => `<button data-act="ui" data-k="srt" data-v="${k}" class="${srt === k ? 'on' : ''}">${l}</button>`).join('')}</div></header>
  <div class="tw"><table><thead><tr><th>Produto</th><th title="Curva ABC (lucro) · XYZ (regularidade da demanda)">ABC·XYZ</th><th class="r">Saldo</th><th class="r" title="Média de unidades vendidas por dia na janela">Venda/dia</th><th class="r" title="Últimos 14 dias contra os 14 anteriores">Tendência</th><th class="r">Dura</th><th class="r" title="Estoque no qual é hora de pedir: demanda no prazo + folga de segurança">Ponto de pedido</th><th class="r">Sugestão</th><th class="r">Custo da compra</th><th>Situação</th></tr></thead><tbody>
  ${list.map(x => { const [lb, cl] = STAT_LABEL[x.status]; return `<tr class="pick ${sel && sel.p.id === x.p.id ? 'on' : ''}" data-act="spick" data-id="${x.p.id}"><td><b>${esc(x.p.name)}</b><div class="hint">prazo ${x.L} d · cobertura ${x.C} d</div></td>
    <td><span class="chip ${x.abc === 'A' ? 'good' : x.abc === 'B' ? 'acc' : ''}">${x.abc}</span> <span class="chip">${x.xyz}</span></td>
    <td class="r ${x.sk.stock < 0 ? 'neg' : ''}">${int(x.sk.stock)}${x.sk.usesFull ? `<div class="hint">Full ${int(x.sk.full)} · Flex ${int(x.sk.casa)}</div>` : ''}</td><td class="r">${nf2.format(x.mu)}${x.ch.muF > 0 || x.sk.usesFull ? `<div class="hint">Full ${nf2.format(x.ch.muF)} · Flex ${nf2.format(x.ch.muC)}</div>` : ''}</td>
    <td class="r ${x.trend == null ? '' : x.trend >= 0 ? 'pos' : 'neg'}">${x.trend == null ? '—' : (x.trend >= 0 ? '+' : '') + nf0.format(x.trend * 100) + '%'}</td>
    <td class="r">${x.daysLeft == null ? '—' : x.sk.stock <= 0 ? '0 d' : int(x.daysLeft) + ' d'}${x.out && x.sk.stock > 0 ? `<div class="hint">até ${dbr(x.out)}</div>` : ''}</td>
    <td class="r">${x.mu > 0 ? int(Math.ceil(x.rop)) : '—'}</td><td class="r"><b>${x.sugg ? int(x.sugg) + ' un.' : '—'}</b>${x.ch.on && (x.sugg || x.ch.send) ? `<div class="hint">${x.ch.send ? 'enviar ao Full ' + int(x.ch.send) + ' · ' : ''}${x.sugg ? 'p/ Full ' + int(x.ch.buyFull) + ' · p/ Flex ' + int(x.ch.buyCasa) : ''}</div>` : ''}</td><td class="r">${x.sugg ? brl(x.cost) : '—'}</td>
    <td><span class="chip ${cl}">${lb}</span></td></tr>`; }).join('')}
  </tbody></table></div>
  <div class="body"><p class="hint" style="margin:0">Como ler: <b>Ponto de pedido</b> = Flex: venda/dia × ${S.cfg.alertFlex || 5} dias (aviso quando restam ${S.cfg.alertFlex || 5} dias de estoque); Full: metade do mês de saída do Full + ${S.cfg.alertFull == null ? 5 : S.cfg.alertFull} dias de saída do Full, e cada reposição do Full é essa metade do mês. <b>Sugestão</b> = quanto comprar para cobrir prazo + ${S.cfg.cover} dias, descontado o saldo${list.some(x => x.p.every) ? ' (arredondada ao lote de recompra do produto)' : ''}. <b>ABC</b>: A gera 80% do lucro, B os 15% seguintes, C o resto. <b>XYZ</b>: X vende de forma estável, Y varia, Z é irregular (variação semanal).</p></div></section>`;
  if (sel) {
    const x = sel, a = E.anchor, W = x.W, labs = []; for (let i = 0; i < W; i++) labs.push(dbr(dadd(a, -(W - 1 - i))));
    const ma = x.ser.map((_, i) => mean(x.ser.slice(Math.max(0, i - 6), i + 1)));
    charts.sdaily = w => plot(w, { h: 220, bars: { vals: x.ser, col: 'var(--accent-soft)' }, lines: [{ vals: ma, col: 'var(--accent)' }], hl: [{ v: x.mu, label: 'média ' + nf2.format(x.mu) + '/dia', col: 'var(--warn)' }], labels: labs, fmt: v => nf0.format(v), tip: i => [dbry(dadd(a, -(W - 1 - i))) + ' (' + wd(dadd(a, -(W - 1 - i))) + ')', x.ser[i] + ' un. vendidas', 'média móvel 7 dias: ' + nf2.format(ma[i])] });
    const H = Math.min(120, Math.max(30, x.L + x.C + 10)), proj = [], pl = []; for (let d = 0; d <= H; d++) { proj.push(Math.max(0, x.sk.stock - x.mu * d)); pl.push(dbr(dadd(a, d))); }
    charts.sproj = w => plot(w, { h: 220, lines: [{ vals: proj, col: 'var(--accent)' }], hl: [{ v: x.rop, label: 'ponto de pedido ' + int(Math.ceil(x.rop)), col: 'var(--bad)' }, { v: x.ss, label: 'segurança ' + int(Math.ceil(x.ss)), col: 'var(--warn)' }], labels: pl, fmt: v => nf0.format(v), tip: i => [dbry(dadd(a, i)) + ' (daqui ' + i + ' dias)', 'estoque previsto: ' + int(proj[i]) + ' un.', x.mu > 0 ? 'sem repor, o estoque dura até ' + dbry(x.out || a) : ''] });
    const wl = x.wkd; charts.swk = w => plot(w, { h: 190, bars: { vals: wl, col: 'var(--accent)' }, labels: WD, fmt: v => nf2.format(v), tip: i => [WD[i], 'média ' + nf2.format(wl[i]) + ' un. neste dia da semana'] });
    const wkv = x.wk.slice().reverse(), wkl = wkv.map((_, i) => 'sem ' + (i + 1)); charts.sweek = w => wkv.length ? plot(w, { h: 190, bars: { vals: wkv, col: 'var(--accent)' }, lines: [{ vals: wkv.map(() => mean(wkv)), col: 'var(--warn)', dash: 1, sw: 1.5 }], labels: wkl, fmt: v => nf0.format(v), tip: i => [wkl[i] + ' (mais antiga → mais recente)', wkv[i] + ' un. na semana'] }) : '<div class="empty">Menos de 3 semanas de histórico.</div>';
    o += `<section class="card"><header><h3>${ico('search')}Análise: ${esc(x.p.name)}</h3>
      <label class="hint" style="display:flex;gap:6px;align-items:center">Prazo próprio (dias)<input type="number" min="0" class="small-in" style="width:64px" value="${x.p.lead || ''}" placeholder="${S.cfg.lead}" data-bind="plead" data-id="${x.p.id}"></label>
      <label class="hint" style="display:flex;gap:6px;align-items:center">Cobertura própria (dias)<input type="number" min="0" class="small-in" style="width:64px" value="${x.p.cover || ''}" placeholder="${S.cfg.cover}" data-bind="pcover" data-id="${x.p.id}"></label></header><div class="body stack">
      <div class="stats"><div><small>Saldo atual</small><b class="num">${int(x.sk.stock)} un.</b></div><div><small>Venda média / dia</small><b class="num">${nf2.format(x.mu)}</b></div><div><small>Variação diária (desvio)</small><b class="num">${nf2.format(x.sd)}</b></div><div><small>Estoque de segurança</small><b class="num">${int(Math.ceil(x.ss))} un.</b></div></div>
      <div class="stats"><div><small>Ponto de pedido</small><b class="num">${int(Math.ceil(x.rop))} un.</b></div><div><small>Vai acabar em</small><b class="num">${x.daysLeft == null ? '—' : x.sk.stock <= 0 ? 'já acabou' : int(x.daysLeft) + ' dias'}</b></div><div><small>Sugestão de compra</small><b class="num">${x.sugg ? int(x.sugg) + ' un.' : 'nenhuma'}</b></div><div><small>Custo da sugestão</small><b class="num">${x.sugg ? brl(x.cost) : '—'}</b></div></div>
      ${x.ch.on ? fullCasaBlock(x) : ''}
      ${x.status === 'comprar' || x.status === 'ruptura' ? `<div class="alert bad">${ico('warn')}<div><b>${x.status === 'ruptura' ? 'Sem estoque.' : 'Hora de comprar.'}</b> ${x.mu > 0 ? `Com a venda atual (${nf2.format(x.mu)}/dia) e prazo de ${x.L} dias, ${x.sk.stock > 0 ? `o estoque acaba antes da reposição chegar se o pedido não sair agora.` : 'cada dia parado é venda perdida.'}` : ''} Sugestão: <b>${int(x.sugg)} un.</b> (${brl(x.cost)}).</div></div>` : ''}
      <div><h4 style="margin:0 0 6px;font-size:13px">Saídas por dia (barras) e média móvel de 7 dias</h4><div class="chart" data-chart="sdaily"></div></div>
      <div><h4 style="margin:0 0 6px;font-size:13px">Projeção do estoque se você não repor</h4><div class="chart" data-chart="sproj"></div><p class="hint" style="margin:6px 0 0">A linha vermelha é o ponto de pedido: quando o estoque cruzar essa linha, o pedido precisa sair para não faltar durante o prazo do fornecedor.</p></div>
      <div class="g11"><div><h4 style="margin:0 0 6px;font-size:13px">Venda média por dia da semana</h4><div class="chart" data-chart="swk"></div></div><div><h4 style="margin:0 0 6px;font-size:13px">Unidades por semana</h4><div class="chart" data-chart="sweek"></div></div></div></div></section>`;
  }
  // Pareto ABC
  const pa = st.list.slice().sort((a, b) => b.profit - a.profit).filter(x => x.profit > 0);
  if (pa.length) {
    charts.spareto = w => plot(w, { h: 200, bars: { vals: pa.map(x => x.share * 100), colors: pa.map(x => x.abc === 'A' ? 'var(--accent)' : x.abc === 'B' ? 'var(--blue)' : 'var(--fg-3)') }, lines: [{ vals: pa.map(x => x.cum * 100), col: 'var(--warn)', sw: 2 }], hl: [{ v: 80, label: '80%', col: 'var(--bad)' }], labels: pa.map(x => shortName(x.p.name).slice(0, 12)), fmt: v => nf0.format(v) + '%', tip: i => [pa[i].p.name, 'lucro na janela: ' + brl(pa[i].profit), nf2.format(pa[i].share * 100) + '% do lucro · acumulado ' + nf2.format(pa[i].cum * 100) + '%', 'classe ' + pa[i].abc] });
    const mx = {}; st.list.forEach(x => { const k = x.abc + (x.xyz === '—' ? '' : x.xyz); mx[k] = (mx[k] || 0) + 1; });
    o += `<section class="card"><header><h3>${ico('pie')}Curva ABC: quais produtos sustentam o lucro</h3></header><div class="body stack"><div class="chart" data-chart="spareto"></div>
      <div class="pills">${['A', 'B', 'C'].map(c => `<span class="chip ${c === 'A' ? 'good' : c === 'B' ? 'acc' : ''}">Classe ${c}: ${st.list.filter(x => x.abc === c).length} produto(s)</span>`).join('')}</div>
      <p class="hint" style="margin:0">Os produtos A merecem estoque de segurança maior e atenção diária. Os C, estoque enxuto e compras sob demanda.</p></div></section>`;
  }
  return o;
}

/* ====================== Importar ====================== */
function vImportar() {
  const pv = S.ui.preview, pc_ = S.ui.catPreview;
  const dayz = S.lines.map(l => l.day).sort(), first = dayz[0], last = dayz[dayz.length - 1];
  return `<div class="g11">
  <section class="card"><header><h3>${ico('up')}Relatório de vendas do Mercado Livre</h3></header><div class="body stack">
    <label class="drop" id="drop1"><b>Arraste a planilha de vendas (.xlsx) para cá</b><span>ou clique para escolher o arquivo. É o mesmo formato que você já baixa do Mercado Livre. Importar de novo atualiza as vendas existentes e acrescenta as novas.</span><input type="file" id="f1" accept=".xlsx,.xls,.csv" hidden></label>
    ${S.ui.err ? `<div class="alert bad">${ico('warn')}<div>${esc(S.ui.err)}</div></div>` : ''}
    ${pv ? `<div class="alert ok">${ico('check')}<div><b>Arquivo lido:</b> ${esc(pv.name)}<br>${int(pv.lines.length)} linhas de venda · ${dbry(pv.first)} a ${dbry(pv.last)} · ${int(pv.novas)} novas · ${int(pv.mudou)} com mudança · ${int(pv.igual)} iguais${pv.packs ? ` · ${pv.packs} pacote(s) separados por item` : ''}<br><span class="hint">Dados pessoais dos compradores (nome, CPF, endereço) não são lidos nem guardados.</span></div></div>
    <div style="display:flex;gap:8px"><button class="btn pri" data-act="doimport">Importar ${int(pv.novas + pv.mudou)} linha(s)</button><button class="btn" data-act="cancelimport">Descartar</button></div>` : ''}
    ${S.ui.msg1 ? `<div class="alert ok">${ico('check')}<div>${esc(S.ui.msg1)}</div></div>` : ''}
  </div></section>
  <section class="card"><header><h3>${ico('cash')}Recebimentos (Entrada de Valores)</h3><span class="chip">opcional</span></header><div class="body stack">
    <label class="drop" id="drop2"><b>Arraste o relatório de Liberações do Mercado Pago (.xlsx)</b><span>Mercado Pago › Relatórios › Liberações. Cada venda com dinheiro já liberado vira "lucro realizado". A ligação é pelo ID do envio (ou do pedido). Pode subir um relatório por vez.</span><input type="file" id="f2" accept=".xlsx,.xls,.csv" hidden></label>
    ${S.ui.msg2 ? `<div class="alert ok">${ico('check')}<div>${esc(S.ui.msg2).replace(/\n/g, '<br>')}</div></div>` : ''}
    <p class="hint" style="margin:0">Vendas confirmadas hoje: ${int(Object.keys(S.recv).length)} por recebimentos · ${int(Object.keys(S.ok).length)} por OK manual.</p>
  </div></section></div>
  <section class="card"><header><h3>${ico('cash')}Custo de publicidade (ADS)</h3><span class="chip">sem API</span></header><div class="body stack">
    <label class="drop" id="drop4"><b>Arraste o relatório "Faturamento do Mercado Livre" (.xlsx)</b><span>Faturamento › fatura › Relatórios. A tarifa de Product Ads de cada dia é repartida entre os anúncios que venderam por publicidade naquele dia e entra no lucro final, ACOS e TACOS.</span><input type="file" id="f4" accept=".xlsx,.xls,.csv" hidden></label>
    ${S.ui.msg4 ? `<div class="alert ok">${ico('check')}<div>${esc(S.ui.msg4).replace(/\n/g, '<br>')}</div></div>` : ''}
    <p class="hint" style="margin:0">Linhas de ADS na planilha: ${int((S.ads || []).length)}. Importar de novo o mesmo período só atualiza os valores.</p>
  </div></section>
  <section class="card"><header><h3>${ico('tag')}Lista de produtos</h3><span class="chip">opcional</span></header><div class="body stack">
    <label class="drop" id="drop3"><b>Arraste a lista de produtos (.xlsx) aqui</b><span>Procura colunas de nome, custo de compra, estoque e IDs de anúncio (MLB…). Atualiza produtos que já existem e cria os novos.</span><input type="file" id="f3" accept=".xlsx,.xls,.csv" hidden></label>
    ${S.ui.err3 ? `<div class="alert bad">${ico('warn')}<div>${esc(S.ui.err3)}</div></div>` : ''}
    ${pc_ ? `<div class="alert ok">${ico('check')}<div><b>${esc(pc_.name)}:</b> ${pc_.items.length} produto(s) · ${pc_.items.filter(i => i.p).length} serão atualizados · ${pc_.items.filter(i => !i.p).length} novos</div></div><div style="display:flex;gap:8px"><button class="btn pri" data-act="docat">Aplicar</button><button class="btn" data-act="cancelcat">Descartar</button></div>` : ''}
    ${S.ui.msg3 ? `<div class="alert ok">${ico('check')}<div>${esc(S.ui.msg3)}</div></div>` : ''}
  </div></section>
  <section class="card"><header><h3>${ico('grid')}Base e configurações</h3></header><div class="body stack">
    <div class="stats"><div><small>Linhas de venda</small><b class="num">${int(S.lines.length)}</b></div><div><small>Período</small><b class="num">${first ? dbr(first) + ' a ' + dbr(last) : '—'}</b></div><div><small>Origem</small><b>${S.source ? esc(S.source) : '—'}</b></div><div><small>Última importação</small><b>${S.importedAt ? esc(S.importedAt) : '—'}</b></div></div>
    <div class="form"><label>Imposto sobre a receita (%)<input type="number" step="0.1" min="0" value="${S.cfg.tax}" data-bind="cfg_tax"></label>
    <label>Aporte de capital inicial (R$)<input type="number" step="1" min="0" value="${S.cfg.capital}" data-bind="cfg_capital"></label>
    <label>Custo real do envio Flex por venda (R$) · 0 = igual ao bônus que o ML paga<input type="number" step="0.01" min="0" value="${S.cfg.flexCost || 0}" data-bind="cfg_flexCost"></label>
    <label title="Canceladas/devolvidas pelo Mercado Livre usam sempre o Total do relatório (o que o ML de fato descontou). Esta opção vale só para vendas que você estorna à mão antes de o relatório mostrar.">Perda em estorno feito à mão<select data-bind="lossShip"><option value="1" ${S.cfg.lossShip ? 'selected' : ''}>Contar o frete retido</option><option value="0" ${!S.cfg.lossShip ? 'selected' : ''}>Contar só se o total ficou negativo</option></select></label></div>
    <label style="display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--fg-2)">Produtos banidos / ignorados (um por linha: parte do título ou ID do anúncio). Vendas deles somem dos cálculos.<textarea id="banned" data-bind="banned" rows="3" style="background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px;color:var(--fg);font:inherit">${esc(S.cfg.banned.join('\n'))}</textarea></label>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${DEMO ? '<button class="btn" data-act="reset">Restaurar a base de exemplo</button>' : '<button class="btn" data-act="clearcache">Limpar cache deste navegador</button><span class="hint">Os dados continuam salvos na planilha; o painel os baixa de novo.</span>'}</div>
  </div></section>`;
}

/* ====================== Planilha: conexão com o banco de dados ====================== */
function randomToken() { const a = new Uint8Array(18); crypto.getRandomValues(a); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); }
function scriptWithToken() {
  return APPS_SCRIPT.replace("var TOKEN = '__TOKEN__';", "var TOKEN = '" + (S.ui.tok || Cloud.conn.token || '__TOKEN__') + "';")
    .replace("var PORTAL = '__PORTAL__';", "var PORTAL = '" + (S.ui.portal || '__PORTAL__') + "';");
}
// senha do portal -> 'sal:sha256(sal + senha sem espaços)', a mesma conta que o Apps Script faz no login
async function portalHash(pw) {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + String(pw).replace(/\s+/g, '')));
  return salt + ':' + Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('');
}
// Mercado Livre: chaves do aplicativo, autorização e sincronia do custo de publicidade (fica tudo no script da planilha)
function mlSection() {
  if (!Cloud.loaded) return ''; // só depois de entrar e ler a planilha
  const m = S.ml || {}, red = mlRedirect(), old = Cloud.script < 4;
  if (!S.ml && Cloud.loaded && !old) setTimeout(mlLoad, 0);
  const chip = old ? '<span class="chip warn">Script desatualizado</span>' : m.connected ? '<span class="chip good">Conectado</span>' : m.configured ? '<span class="chip warn">Falta autorizar</span>' : '<span class="chip">Não configurado</span>';
  const last = m.lastSync ? new Date(m.lastSync).toLocaleString('pt-BR') : '—';
  return `<section class="card" style="margin-bottom:14px"><header><h3>${ico('trend')}Mercado Livre: custo de publicidade (ADS)</h3>${chip}</header><div class="body stack">
    <p style="margin:0">Traz o custo do Product Ads <b>por anúncio e por dia</b> direto da API do Mercado Livre (grátis) e desconta do lucro: Visão geral e Produtos passam a mostrar o lucro líquido final, ACOS e TACOS. As chaves ficam guardadas só no script da sua planilha; a chave secreta nunca volta para o navegador.</p>
    ${!m.connected && !old ? `<div class="alert">${ico('clock')}<div><b>Conexão pausada por enquanto.</b> Falta o dono da conta (conta mestre) gerar a chave secreta nova e autorizar. Quando for retomar, é só preencher o ID e a chave abaixo e clicar em Conectar: tudo mais já está pronto no script e no painel.</div></div>` : ''}
    ${old ? `<div class="alert bad">${ico('warn')}<div><b>Atualize o script da planilha para a versão 4.</b> Cole o código de “Passo a passo” abaixo <b>mantendo as linhas <code>var TOKEN</code> e <code>var PORTAL</code> que já estão lá</b>, salve, rode uma vez a função <code>instalarSincroniaAds</code> (botão Executar; autorize quando o Google pedir) e faça <b>Implantar › Gerenciar implantações › editar › Nova versão</b>.</div></div>` : ''}
    ${m.callErr ? `<div class="alert bad">${ico('warn')}<div>${esc(m.callErr)}</div></div>` : ''}
    ${m.lastError ? `<div class="alert bad">${ico('warn')}<div><b>Última sincronia com erro:</b> ${esc(m.lastError)}</div></div>` : ''}
    <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
      <li>Em <b>developers.mercadolivre.com.br › Meus aplicativos</b>, no seu aplicativo, deixe a <b>URI de redirect</b> exatamente assim: <code>${esc(red)}</code> e marque a permissão de <b>Publicidade</b> (Ads), além de leitura e <i>offline access</i>.</li>
      <li>Informe o ID e a chave secreta do aplicativo e salve.</li>
      <li>Clique em <b>Conectar Mercado Livre</b> e autorize com a conta que tem a campanha.</li></ol>
    <div class="form" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));align-items:end">
      <label class="hint" style="display:flex;flex-direction:column;gap:5px">ID do aplicativo (Client ID)<input type="text" id="mlcid" inputmode="numeric" autocomplete="off" value="${esc(m.clientId || '')}" placeholder="só números"></label>
      <label class="hint" style="display:flex;flex-direction:column;gap:5px">Chave secreta (Client Secret)<input type="password" id="mlsec" autocomplete="new-password" placeholder="${m.configured ? 'já guardada (preencha só para trocar)' : 'cole a chave secreta'}"></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="mlsave" ${old ? 'disabled' : ''}>Salvar chaves</button><button class="btn pri" data-act="mlconnect" ${!m.configured || old ? 'disabled' : ''}>${m.connected ? 'Reconectar' : 'Conectar'} Mercado Livre</button></div>
    </div>
    ${m.connected ? `<div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))"><div><small>Conta do Mercado Livre</small><b class="num">${esc(m.user || '—')}</b></div><div><small>Última sincronia</small><b>${last}</b></div><div><small>Histórico buscado até</small><b class="num">${m.doneTo ? dbry(m.doneTo) : '—'}</b></div><div><small>Linhas de ADS na planilha</small><b class="num">${int((S.ads || []).length)}</b></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" data-act="mlsync" ${m.syncing ? 'disabled' : ''}>${m.syncing ? 'Sincronizando… (pode levar 1 a 3 minutos)' : 'Sincronizar ADS agora'}</button><button class="btn" data-act="mlsync" data-v="full" ${m.syncing ? 'disabled' : ''} title="Busca de novo os últimos 90 dias">Buscar 90 dias de novo</button><button class="btn" data-act="mldisc">Desconectar</button></div>
    ${m.trigger ? '<p class="hint" style="margin:0">Sincronia automática ligada: todo dia por volta das 11h (o Mercado Livre fecha os números do dia anterior às 10h).</p>' : '<div class="alert">' + ico('warn') + '<div><b>Sincronia automática desligada.</b> No editor do Apps Script, selecione a função <code>instalarSincroniaAds</code> e clique em <b>Executar</b> uma vez (o Google pede autorização). Até lá, use “Sincronizar ADS agora”.</div></div>'}` : ''}
  </div></section>`;
}
function vPlanilha() {
  if (DEMO) return `<div class="alert">${ico('warn')}<div><b>Esta é a versão de demonstração.</b> Os dados de exemplo ficam só neste navegador. Na versão publicada na Vercel, esta tela conecta o painel ao seu banco de dados no Google Sheets.</div></div>`;
  const tok = S.ui.tok || Cloud.conn.token, c = Cloud.conn, pend = hasConn() ? pendingCount() : 0;
  const stl = { ok: ['Conectado e salvo', 'good'], syncing: ['Sincronizando…', 'acc'], pending: ['Salvando…', 'warn'], error: ['Com erro', 'bad'], off: ['Não conectado', ''], demo: ['Demonstração', ''] }[Cloud.status];
  const oldScript = Cloud.loaded && Cloud.script < 3 ? `<div class="alert bad" style="margin-bottom:14px">${ico('warn')}<div><b>Atualize o script da planilha (versão 3: senha do portal e trava contra sobrescrita).</b> No Apps Script, cole o código de “Passo a passo” abaixo <b>mantendo a linha <code>var TOKEN = '…'</code> que já está lá</b>, salve e faça <b>Implantar › Gerenciar implantações › editar › Nova versão</b>.</div></div>` : '';
  const senha = `<section class="card" style="margin-bottom:14px"><header><h3>${ico('bolt')}Senha do portal</h3>${Cloud.sess ? '<span class="chip good">Em uso neste navegador</span>' : ''}</header><div class="body stack">
    <p style="margin:0">Qualquer navegador ou computador abre o painel só com a senha do portal e já lê a versão mais nova da planilha. A senha fica guardada no script da planilha apenas como código (hash); o token nunca sai de lá.</p>
    <p class="hint" style="margin:0">Para <b>trocar a senha</b>: digite a nova, clique em “Gerar script”, copie o script em “Passo a passo” e cole no Apps Script (mantendo a linha <code>var TOKEN</code>), depois <b>Implantar › Gerenciar implantações › editar › Nova versão</b>. Na Vercel basta a variável <code>PAINEL_WEBAPP_URL</code> com a URL do Web App.</p>
    <div style="display:flex;gap:8px"><input type="password" id="npw" style="flex:1" placeholder="Nova senha do portal" autocomplete="new-password"><button class="btn" data-act="genportal">Gerar script com esta senha</button></div>
    ${S.ui.portal ? '<div class="alert ok">' + ico('check') + '<div>Script gerado com a nova senha. Copie em “Passo a passo” abaixo.</div></div>' : ''}
  </div></section>`;
  return oldScript + senha + mlSection() + `<div class="g11"><section class="card"><header><h3>${ico('grid')}Estado da conexão</h3><span class="chip ${stl[1]}">${stl[0]}</span></header><div class="body stack">
    ${Cloud.err ? `<div class="alert bad">${ico('warn')}<div>${esc(Cloud.err)}</div></div>` : ''}
    <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><small>Última gravação/leitura</small><b>${Cloud.lastOk ? Cloud.lastOk.toLocaleString('pt-BR') : '—'}</b></div><div><small>Alterações aguardando envio</small><b class="num ${pend ? 'wn' : ''}">${pend}</b></div><div><small>Versão da planilha</small><b class="num">${Cloud.rev}</b></div><div><small>Dados neste navegador</small><b class="num">${int(S.lines.length)} vendas · ${S.products.length} produtos</b></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" data-act="ctest">Testar conexão</button><button class="btn" data-act="csync">Sincronizar agora</button><button class="btn" data-act="cupload" title="Grava na planilha tudo o que está neste navegador (só insere e atualiza, nunca apaga)">Enviar dados deste navegador</button></div>
    ${S.ui.ctest ? `<div class="alert ${S.ui.ctest.ok ? 'ok' : 'bad'}">${ico(S.ui.ctest.ok ? 'check' : 'warn')}<div>${S.ui.ctest.msg.map(esc).join('<br>')}</div></div>` : ''}
  </div></section>
  <section class="card"><header><h3>${ico('bolt')}Conectar</h3></header><div class="body stack">
    ${c.token ? `<div class="alert ok">${ico('check')}<div style="display:flex;flex-direction:column;gap:8px"><b>Usar em outro navegador ou computador</b><span>Copie o link e abra-o no outro navegador (Opera, Edge, celular, outra máquina). Ele já entra conectado à planilha e descarta qualquer cópia antiga que existia lá.</span><div style="display:flex;gap:8px"><input type="text" id="alink" readonly value="${esc(accessLink())}" style="flex:1;min-width:0"><button class="btn pri" data-act="copylink">Copiar link de acesso</button></div><span class="hint">O link contém a senha de acesso à planilha: não publique nem envie para quem não deve ver os dados.</span></div></div>` : ''}
    <label class="hint" style="display:flex;flex-direction:column;gap:5px">Token de conexão (a senha entre o painel e a planilha)<div style="display:flex;gap:8px"><input type="text" id="ctok" value="${esc(tok)}" style="flex:1" data-bind="ctok" placeholder="clique em Gerar"><button class="btn" data-act="gentoken">Gerar</button></div></label>
    <label class="hint" style="display:flex;flex-direction:column;gap:5px">URL do Web App (termina em /exec)<input type="text" id="curl" value="${esc(c.url)}" data-bind="curl" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <div style="display:flex;gap:8px"><button class="btn pri" data-act="csave">Salvar e conectar</button>${hasConn() ? '<button class="btn" data-act="cforget">Desconectar este navegador</button>' : ''}</div>
    <p class="hint" style="margin:0">Se a URL estiver configurada na Vercel (variável PAINEL_WEBAPP_URL), pode deixar o campo da URL em branco. O token é sempre necessário.</p>
  </div></section></div>
  <section class="card"><header><h3>${ico('list')}Passo a passo (uma vez só)</h3></header><div class="body stack">
    <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px"><li>Crie uma planilha nova no Google Sheets (ex.: "Painel ML - Banco de dados").</li><li>Abra <b>Extensões &gt; Apps Script</b>, apague o código que vier e cole o script abaixo. O token já está preenchido.</li><li>Clique em <b>Implantar &gt; Nova implantação &gt; App da Web</b>. Em "Executar como" escolha <b>Eu</b> e em "Quem pode acessar" escolha <b>Qualquer pessoa</b>. Autorize quando o Google pedir.</li><li>Copie a URL que termina em <b>/exec</b>, cole acima e clique em <b>Salvar e conectar</b>.</li><li>Ao mudar o script no futuro, use <b>Implantar &gt; Gerenciar implantações &gt; Editar &gt; Nova versão</b>.</li></ol>
    <div style="display:flex;gap:8px;align-items:center"><button class="btn" data-act="copyscript">Copiar script</button><span class="hint">As abas Vendas, Produtos, Movimentos, Confirmacoes, Config, Importacoes e Ads são criadas sozinhas.</span></div>
    <textarea readonly rows="8" id="gs" style="width:100%;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px;color:var(--fg);font:12px ui-monospace,Menlo,Consolas,monospace">${esc(scriptWithToken())}</textarea>
  </div></section>`;
}

/* ====================== Modais ====================== */
const dlg = (title, body, wide) => `<div class="ov" data-act="closemodal"><div class="dlg" style="max-width:${wide ? 760 : 560}px"><div class="dh"><b>${title}</b><button class="btn sm" data-act="closemodal">Fechar</button></div><div class="db">${body}</div></div></div>`;
function modalHtml() {
  const m = S.ui.modal; if (!m) return '';
  if (m.type === 'sale') {
    const x = E.find(v => v.id === m.id); if (!x) return '';
    const R = (l, v, cl) => `<div><span>${l}</span><b class="${cl || ''}">${v}</b></div>`;
    return dlg('Memória de cálculo · venda ' + esc(x.id), `<div class="stack">
      <div class="hint">${dbry(x.day)} ${esc(x.ts || '')} · ${esc(x.pname)} · ${x.units} un. ${x.manual ? '· <span class="chip">venda manual</span>' : ''} ${chipStatus(x)}</div>
      <div class="hint">${esc(x.title)}</div>
      <div class="res">${R('Receita de produtos', brl(x.rev))}${R('(−) Tarifa de venda do Mercado Livre', brl(-x.fee), 'neg')}${R('(−) Tarifas de envio', brl(-x.shf), 'neg')}${R('(+) Receita de envio', brl(x.shr))}${R('(±) Outros (acréscimo, descontos, estornos)', brl(x.outros))}${x.bonus ? R('(+) Bônus de frete Flex pago pelo ML', brl(x.bonus)) : ''}${R('= A receber do ML (Total)', brl(x.tot))}${x.flexPay ? R('(−) Frete Flex a pagar a quem entrega (o bônus de ' + brl(x.bonus) + ' do ML não é lucro)', brl(-x.flexPay), 'neg') + R('= Fica para você', brl(x.liq)) : ''}
      ${x.ign ? R('Ignorada: o anúncio não tem produto no Controle de estoque', 'não entra em faturamento nem lucro') : x.refunded ? R(x.cancel ? 'Estornada à mão: perda' : 'Cancelada / devolvida: resultado (Total do ML' + (/descartamos|descartad/.test(norm(x.st)) ? ' − produto descartado' : '') + ')', brl(x.profit), x.profit < 0 ? 'neg' : '') + (x.lossExtra ? R('inclui prejuízo extra (' + esc(x.lossReason || 'sem motivo') + ')', brl(-x.lossExtra), 'neg') : '') : R('(−) CMV (' + x.units + ' × ' + brl(x.cost) + ')', brl(-x.cmv), 'neg') + R('(−) Imposto ' + nf2.format(S.cfg.tax) + '%', brl(-x.tax), 'neg')}
      ${R('= Lucro', brl(x.profit), x.profit < 0 ? 'neg' : 'pos')}${x.refunded ? '' : R('Margem sobre custo · sobre venda', pc(x.mc) + ' · ' + pc(x.mv))}${R('Dinheiro libera em', dbry(x.rel) + (x.bucket === 'prev' ? ' (' + x.left + ' dias)' : ''))}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${x.refunded && x.cancel ? `<button class="btn" data-act="unrefund" data-id="${x.id}">Desfazer estorno</button>` : ''}${!x.refunded ? `<button class="btn" data-act="mrefund" data-id="${x.id}">Estornar / cancelar</button>` : ''}${x.refunded && !x.cancel ? `<button class="btn" data-act="mrefund" data-id="${x.id}">Registrar prejuízo extra</button>` : ''}${x.manual ? `<button class="btn" data-act="mmanual" data-id="${x.id}">Editar</button><button class="btn" data-act="mdelete" data-id="${x.id}">Excluir</button>` : ''}</div>
      ${x.note ? `<div class="hint">Observação: ${esc(x.note)}</div>` : ''}</div>`);
  }
  if (m.type === 'refund') {
    const x = E.find(v => v.id === m.id); if (!x) return '';
    return dlg('Estornar / cancelar venda', `<div class="stack"><div class="hint">${esc(x.pname)} · ${dbry(x.day)} · ${brl(x.rev)}</div>
      <p style="margin:0">A venda deixa de contar como faturamento e lucro. Se o relatório do ML ainda não mostra o cancelamento, o frete retido entra como perda (conforme a configuração em Importe › Base e configurações). Informe se houve outro prejuízo.</p>
      <div class="form"><label>Prejuízo extra (R$)<input type="number" step="0.01" min="0" id="rx" value="${x.lossExtra || ''}" placeholder="0,00"></label><label>Motivo<input type="text" id="rr" value="${esc(x.lossReason)}" placeholder="ex.: produto danificado na devolução"></label></div>
      <div style="display:flex;gap:8px"><button class="btn pri" data-act="dorefund" data-id="${x.id}">Confirmar estorno</button><button class="btn" data-act="closemodal">Voltar</button></div></div>`);
  }
  if (m.type === 'pdel') {
    const p = PBY[m.id]; if (!p) return '';
    const nm = S.moves.filter(v => v.pid === p.id).length, nv = E.filter(x => x.pid === p.id).length;
    return dlg('Excluir produto', `<div class="stack"><p style="margin:0">Excluir <b>${esc(p.name)}</b> do cadastro?</p>
      <ul class="hint" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px"><li>Sai da aba Produtos da planilha${nm ? ', junto com ' + nm + ' movimento(s) de estoque' : ''}.</li><li>As ${int(nv)} venda(s) continuam no histórico, marcadas como <b>ignoradas</b> (não contam em faturamento nem lucro).</li><li>${p.listings.length ? 'O(s) anúncio(s) ' + p.listings.map(esc).join(', ') + ' não serão recadastrados nas próximas importações. Para voltar a controlar, vincule em "Anúncios vinculados a produtos".' : 'Não há anúncio vinculado.'}</li></ul>
      <p class="hint" style="margin:0">Se só quer tirar da lista, use <b>Arquivar</b>. A exclusão não pode ser desfeita.</p>
      <div style="display:flex;gap:8px"><button class="btn pri" data-act="dopdel" data-id="${p.id}">Excluir definitivamente</button><button class="btn" data-act="closemodal">Voltar</button></div></div>`);
  }
  if (m.type === 'delete') return dlg('Excluir venda manual', `<div class="stack"><p style="margin:0">Excluir esta venda registrada à mão? Isso a remove da planilha e não pode ser desfeito.</p><div style="display:flex;gap:8px"><button class="btn pri" data-act="dodelete" data-id="${m.id}">Excluir definitivamente</button><button class="btn" data-act="closemodal">Voltar</button></div></div>`);
  if (m.type === 'manual') {
    const x = m.id ? E.find(v => v.id === m.id) : null, p0 = x ? x.p : S.products[0];
    return dlg(x ? 'Editar venda manual' : 'Registrar venda manual', `<div class="stack"><div class="form">
      <label>Data<input type="date" id="md" value="${x ? x.day : TODAY}"></label><label>Hora<input type="time" id="mt" value="${x ? x.ts : '12:00'}"></label>
      <label>Produto<select id="mp">${S.products.filter(p => !isArch(p)).map(p => `<option value="${p.id}" ${p0 && p.id === p0.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label>Quantidade<input type="number" id="mq" min="1" step="1" value="${x ? x.units : 1}"></label>
      <label>Preço unitário (R$)<input type="number" id="mpr" min="0" step="0.01" value="${x ? x.price : (p0 ? '' : '')}"></label>
      <label>Tipo de anúncio<select id="mft">${[['classic', 'Clássico (12%)'], ['premium', 'Premium (17%)'], ['custom', 'Personalizado'], ['none', 'Sem tarifa (0%)']].map(([k, l]) => `<option value="${k}" ${(x ? 'custom' : 'classic') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Comissão ML (%)<input type="number" id="mfp" min="0" step="0.1" value="${x ? r2(safeDiv(x.fee, x.rev) * 100) : 12}"></label>
      <label>Taxa fixa total (R$)<input type="number" id="mfx" min="0" step="0.01" value="0" title="Clássico/Premium abaixo de R$ 79: R$ ${nf2.format(FEE_FIX)} por unidade"></label>
      <label>Frete pago (R$)<input type="number" id="msh" min="0" step="0.01" value="${x ? x.shf : 0}"></label>
      <label>Receita de envio (R$)<input type="number" id="msr" min="0" step="0.01" value="${x ? x.shr : 0}"></label></div>
      <label class="hint" style="display:flex;flex-direction:column;gap:4px">Observação<input type="text" id="mn" value="${x ? esc(x.note) : ''}"></label>
      <div class="res" id="mprev"></div>
      <div style="display:flex;gap:8px"><button class="btn pri" data-act="savemanual" data-id="${x ? x.id : ''}">${x ? 'Salvar alterações' : 'Registrar venda'}</button><button class="btn" data-act="closemodal">Cancelar</button></div></div>`, true);
  }
  if (m.type === 'move') {
    const p = PBY[m.pid]; if (!p) return '';
    const s = stockOf(p), k = m.kind || 'compra', isF = k.indexOf('f_') === 0;
    const CK = [['compra', 'Compra'], ['contagem', 'Contagem (inventário)'], ['perda', 'Perda / avaria'], ['devolucao', 'Devolução ao estoque'], ['ajuste', 'Ajuste manual']];
    const FK = [['f_envio', 'Enviar ao Full'], ['f_retorno', 'Retirar do Full'], ['f_compra', 'Compra direto ao Full'], ['f_contagem', 'Contagem do Full'], ['f_perda', 'Perda no Full']];
    const pills = a => a.map(([kk, l]) => `<button data-act="mvt" data-k="${kk}" class="${k === kk ? 'on' : ''}">${l}</button>`).join('');
    const lbl = { contagem: 'Quantidade contada agora (em casa)', ajuste: 'Quantidade (+ entra, − sai)', f_contagem: 'Quantidade contada agora no Full', f_envio: 'Unidades enviadas ao Full', f_retorno: 'Unidades retiradas do Full', f_compra: 'Unidades compradas', f_perda: 'Unidades perdidas no Full' }[k] || 'Quantidade';
    const hint = { f_envio: `Sai do estoque da casa (saldo atual ${int(s.casa)}) e entra no Full.`, f_retorno: `Sai do Full (saldo atual ${int(s.full)}) e volta para a casa.`, f_compra: 'Compra que o fornecedor entrega direto ao Full: entra só no Full e conta como compra no caixa.', f_perda: 'Baixa de unidades danificadas ou extraviadas no Full.' }[k] || '';
    return dlg('Movimento de estoque · ' + esc(p.name), `<div class="stack"><div class="hint">Saldo atual: <b>${int(s.stock)} un.</b>${s.usesFull ? ` (casa ${int(s.casa)} · Full ${int(s.full)})` : ''} · CMV ${brl(p.cost)}</div>
      <div class="hint" style="margin-bottom:-6px">Casa</div><div class="pills" id="mvtype">${pills(CK)}</div>
      <div class="hint" style="margin-bottom:-6px">Full (armazém do Mercado Livre)</div><div class="pills">${pills(FK)}</div>
      <div class="form"><label>Data<input type="date" id="vd" value="${TODAY}"></label>
      <label>${lbl}<input type="number" id="vq" step="1" ${k === 'ajuste' ? '' : 'min="0"'}></label>
      ${k === 'compra' || k === 'f_compra' ? `<label>Custo unitário (R$)<input type="number" id="vc" min="0" step="0.01" value="${p.cost || ''}"></label>` : ''}
      <label>Observação<input type="text" id="vn" placeholder="${k === 'compra' || k === 'f_compra' ? 'ex.: fornecedor, nota fiscal' : k === 'f_envio' ? 'ex.: nº do agendamento de envio' : ''}"></label></div>
      ${hint ? `<p class="hint" style="margin:0">${hint}</p>` : ''}
      ${k === 'contagem' ? '<p class="hint" style="margin:0">O painel lança a diferença entre a contagem e o saldo da casa como ajuste, e o Kardex guarda o registro.</p>' : ''}
      ${k === 'f_contagem' && s.usesFull ? `<p class="hint" style="margin:0">O painel lança a diferença entre a contagem e o saldo do Full (${int(s.full)}) como ajuste.</p>` : ''}
      ${k === 'f_contagem' && !s.usesFull ? `<div class="alert">${ico('box')}<div><b>Primeira contagem do Full deste produto.</b> As vendas pelo Full passam a baixar do Full a partir da data informada. Essas unidades:<br>
        <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="radio" name="fsrc" value="casa" checked> já estavam no meu estoque atual (tirar da casa; saldo da casa ${int(s.casa)})</label>
        <label class="hint" style="display:flex;gap:6px;align-items:center"><input type="radio" name="fsrc" value="extra"> são unidades à parte, ainda não contadas em lugar nenhum</label></div></div>` : ''}
      ${k === 'compra' || k === 'f_compra' ? '<label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="vu" checked> atualizar o CMV do produto para este custo</label>' : ''}
      <div style="display:flex;gap:8px"><button class="btn pri" data-act="savemove" data-id="${p.id}">Registrar</button><button class="btn" data-act="closemodal">Cancelar</button></div></div>`);
  }
  return '';
}
// tarifa padrão da venda manual (o relatório do ML já traz a tarifa real das vendas importadas)
const FEE_PCT = { classic: 12, premium: 17, none: 0 }, FEE_FIX = 6, FEE_FIX_MAX = 79;
function manualPreview() {
  const g = id => { const e = document.getElementById(id); return e ? Number(e.value) || 0 : 0; };
  const ft = (document.getElementById('mft') || {}).value;
  if (ft && ft !== 'custom') {
    const fp = document.getElementById('mfp'), fx = document.getElementById('mfx');
    if (fp) fp.value = FEE_PCT[ft];
    if (fx) fx.value = ft !== 'none' && g('mpr') > 0 && g('mpr') < FEE_FIX_MAX ? r2(FEE_FIX * g('mq')) : 0;
  }
  const p = PBY[(document.getElementById('mp') || {}).value]; if (!p) return;
  const q = g('mq'), rev = q * g('mpr'), fee = rev * g('mfp') / 100 + g('mfx'), tot = rev - fee - g('msh') + g('msr'), cmv = p.cost * q, tx = rev * S.cfg.tax / 100, pf = tot - cmv - tx;
  const el = document.getElementById('mprev'); if (!el) return;
  el.innerHTML = `<div><span>Receita</span><b>${brl(rev)}</b></div><div><span>(−) Tarifas e frete (+ receita de envio)</span><b class="neg">${brl(tot - rev)}</b></div><div><span>= A receber</span><b>${brl(tot)}</b></div><div><span>(−) CMV ${brl(cmv)} · imposto ${brl(tx)}</span><b class="neg">${brl(-(cmv + tx))}</b></div><div><span><b>= Lucro</b></span><b class="${pf < 0 ? 'neg' : 'pos'}">${brl(pf)}</b></div>`;
}
