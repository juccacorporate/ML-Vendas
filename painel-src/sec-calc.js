/* ====================== produtos: cadastro fixo (aba Produtos) ======================
   Regra: o cadastro só cresce. Cada anúncio novo que aparece nas vendas vira um produto (cada variação/cor é
   um produto próprio). Importar uma planilha nunca apaga nem junta produtos. Anúncios com o mesmo título
   exato (o mesmo produto anunciado duas vezes) entram no mesmo produto. */
const titleKey = t => norm(t).replace(/[^a-z0-9 .\-]/g, ' ').split(' ').filter(Boolean).slice(0, 4).join(' ');
function shortName(t) { return t.replace(/\s+/g, ' ').split(' ').slice(0, 6).join(' '); }
const titleNorm = t => norm(t || '').replace(/[^a-z0-9]+/g, ' ').trim();
const nameFromTitle = t => String(t || 'Produto sem título').replace(/\s+/g, ' ').trim().slice(0, 90);
// nome curto que distingue variações do mesmo anúncio-base: "Kit Exemplo · Preto Liso"
function smartName(t, titles) {
  const w = String(t || '').replace(/\s+/g, ' ').trim().split(' '), wn = w.map(norm);
  let common = 0;
  (titles || []).forEach(o => { const on = String(o || '').replace(/\s+/g, ' ').trim().split(' ').map(norm); if (on.join(' ') === wn.join(' ')) return; let i = 0; while (i < on.length && i < wn.length && on[i] === wn[i]) i++; if (i >= 4 && i > common) common = i; });
  if (!common || common >= w.length) return nameFromTitle(t);
  return nameFromTitle(w.slice(0, 4).join(' ') + ' · ' + w.slice(common).join(' '));
}
const NOLISTING = '(sem anúncio)';
const ARCH_DAYS = 20;
const newProduct = name => ({ id: uid(), key: '', name, cost: 0, stock: 0, min: 5, every: 0, lead: 0, cover: 0, listings: [], archived: 0 });
const realListing = lid => !!lid && lid !== NOLISTING && lid !== '(manual)';
// canais por produto (Controle de estoque): produto sem Flex ou sem Full não tem saldo nem aviso de reposição nesse canal
const hasFlex = p => !(S.cfg.noFlex || []).includes(p.id);
const hasFull = p => !(S.cfg.noFull || []).includes(p.id);
function listingTitles() {
  const m = {};
  for (const l of S.lines) { const k = l.lid || NOLISTING; if (!m[k] || l.day >= m[k].day) m[k] = { t: l.title, day: l.day }; }
  return m;
}
// anúncio novo que é variação (cor, tamanho) de um produto já com custo: herda custo e parâmetros de reposição.
// Variação = título começa igual (5+ palavras), a mesma regra do smartName. Sem isso a venda entra com CMV 0 e lucro inflado.
function inheritCost(p, title, LT) {
  const wn = String(title || '').replace(/\s+/g, ' ').trim().split(' ').map(norm);
  let best = null, bi = 4;
  S.products.forEach(q => {
    if (!(q.cost > 0)) return;
    q.listings.forEach(l => {
      if (!LT[l]) return;
      const on = String(LT[l].t || '').replace(/\s+/g, ' ').trim().split(' ').map(norm);
      let i = 0; while (i < on.length && i < wn.length && on[i] === wn[i]) i++;
      if (i > bi) { bi = i; best = q; }
    });
  });
  if (best) Object.assign(p, { cost: best.cost, min: best.min, every: best.every, lead: best.lead, cover: best.cover });
}
function ensureProducts() { return asAuto(ensureProducts0); }
function ensureProducts0() {
  if (!canWrite()) return false;
  const LT = listingTitles(), ign = new Set(S.cfg.ignoreL || []), byL = {}, byT = {}, touched = new Set();
  S.products.forEach(p => p.listings.forEach(l => { byL[l] = p; const t = LT[l] && titleNorm(LT[l].t); if (t && !byT[t]) byT[t] = p; }));
  for (const lid of Object.keys(LT)) {
    if (byL[lid] || ign.has(lid) || !realListing(lid)) continue;
    const tn = titleNorm(LT[lid].t);
    let p = tn && byT[tn];
    // id derivado do anúncio: se duas telas cadastrarem o mesmo anúncio ao mesmo tempo, a planilha recusa o segundo (sem duplicar)
    if (!p) { p = Object.assign(newProduct(smartName(LT[lid].t, Object.values(LT).map(x => x.t))), { id: 'p-' + String(lid).toLowerCase().replace(/[^a-z0-9]/g, '') }); if (S.products.some(q => q.id === p.id)) p.id = uid(); inheritCost(p, LT[lid].t, LT); S.products.push(p); if (tn) byT[tn] = p; }
    p.listings.push(lid); byL[lid] = p; touched.add(p);
  }
  touched.forEach(pushProduct);
  return touched.size > 0;
}
// uma vez só: o agrupamento antigo juntava variações (ex.: xuxinha marrom, preta e colorida) num produto só.
// Separa por título exato; o produto original fica com a variação que mais vendeu (e com estoque e movimentos).
function migrateProducts() {
  if ((S.cfg.pmodel || 0) >= 2 || !S.lines.length || !canWrite()) return;
  const LT = listingTitles(), units = {}, changed = new Set(), TT = Object.values(LT).map(x => x.t), nm = l => smartName(LT[l].t, TT);
  S.lines.forEach(l => { const k = l.lid || NOLISTING; units[k] = (units[k] || 0) + (l.units || 0); });
  const add = [];
  S.products.slice().forEach(p => {
    if (p.listings.some(l => LT[l] && p.name === shortName(LT[l].t))) { p.name = nm(p.listings.find(l => LT[l] && p.name === shortName(LT[l].t))); changed.add(p); }
    if (p.listings.length < 2) return;
    const g = {}, loose = [];
    p.listings.forEach(l => { const t = LT[l] ? titleNorm(LT[l].t) : ''; if (!t) loose.push(l); else (g[t] = g[t] || []).push(l); });
    const groups = Object.values(g); if (groups.length < 2) return;
    groups.sort((a, b) => sum(b, l => units[l] || 0) - sum(a, l => units[l] || 0));
    p.listings = groups[0].concat(loose); changed.add(p);
    p.name = nm(groups[0][0]);
    groups.slice(1).forEach(ls => add.push(Object.assign(newProduct(nm(ls[0])), { cost: p.cost, min: p.min, every: p.every, lead: p.lead, cover: p.cover, listings: ls })));
  });
  add.forEach(q => { S.products.push(q); changed.add(q); });
  changed.forEach(pushProduct);
  S.cfg.pmodel = 2; pushCfg();
}
// produto sem venda há mais de ARCH_DAYS dias vai para o arquivo (e volta sozinho se vender de novo)
function autoArchive() { asAuto(autoArchive0); }
function autoArchive0() {
  if (!canWrite()) return;
  const last = {};
  E.forEach(x => { if (x.pid && !x.refunded && (!last[x.pid] || x.day > last[x.pid])) last[x.pid] = x.day; });
  S.products.forEach(p => {
    p.lastSale = last[p.id] || '';
    if (!p.lastSale) return;
    const idle = ddiff(E.anchor, p.lastSale) > ARCH_DAYS;
    let to = p.archived;
    if (idle && p.archived === 0) to = 2;
    else if (!idle && (p.archived === 2 || p.archived === 3)) to = 0;
    if (to !== p.archived) { p.archived = to; pushProduct(p); }
  });
}
// baixa automática: 30 dias depois da venda (janela de reembolso do ML) sem confirmação nem recebimento,
// a venda é concluída e o registro fica gravado na aba Confirmacoes (tipo "auto").
function autoSettle() { asAuto(autoSettle0); }
function autoSettle0() {
  if (!canWrite()) return;
  const at = TODAY, add = [];
  E.forEach(x => { if (x.aged && !x.refunded && !x.ign && !S.ok[x.id] && !S.recv[x.id] && !S.auto[x.id]) { S.auto[x.id] = 1; add.push([x.id, { id: x.id, kind: 'auto', at }]); } });
  qUpMany('Confirmacoes', add);
}

/* ====================== cálculo (regras herdadas do painel atual) ====================== */
// forma de envio (coluna "Forma de entrega" do relatório do ML)
const MODES = ['Full', 'Flex', 'Agência', 'Coleta', 'Manual', 'Outro'];
function modeOf(l) {
  if (l.manual) return 'Manual';
  const e = norm(l.env);
  if (/full/.test(e)) return 'Full';
  if (/flex/.test(e)) return 'Flex';
  if (/correio|ponto|agencia|postagem/.test(e)) return 'Agência';
  if (/coleta/.test(e)) return 'Coleta';
  return 'Outro';
}
const REFUND_RE = /cancelad|devolvid|devolucao (a caminho|finalizada|revisada)|reembols|nao entregue|pacote cancelado/;
let E = [], PBY = {}, LBY = {};
function compute() {
  _stc = null;
  migrateProducts();
  if (ensureProducts() && !hasConn()) cacheSave();
  PBY = {}; LBY = {}; S.products.forEach(p => { PBY[p.id] = p; p.listings.forEach(l => { LBY[l] = p; }); });
  const tax = S.cfg.tax, banned = S.cfg.banned.map(norm).filter(Boolean);
  const anchor = S.lines.reduce((m, l) => (l.day > m ? l.day : m), TODAY);
  /* Venda recém-exportada: o ML ainda não calculou tarifa e frete (fee 0, frete 0 e Total = receita + bônus). Sem isso o lucro sai inflado.
     Estima com a mediana das vendas já fechadas do mesmo produto e do mesmo envio; a linha guardada não muda (reimportar depois corrige). */
  const refQ = {}, med = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const pendOf = l => !l.cancel && !l.manual && l.rev > 0 && l.fee === 0 && l.shf === 0 && l.tot >= l.rev - 0.005 && !REFUND_RE.test(norm(l.st)) && ddiff(anchor, l.day) <= 3;
  S.lines.forEach(l => { if (l.fee > 0 && !l.cancel && l.rev > 0 && l.units > 0) { const pp = LBY[l.lid || NOLISTING]; const k = (pp ? pp.id : l.lid) + '|' + modeOf(l); (refQ[k] = refQ[k] || []).push({ d: l.day, f: l.fee / l.rev, s: l.shf / l.units }); } });
  const estOf = l => {
    const pp = LBY[l.lid || NOLISTING], k = (pp ? pp.id : l.lid) + '|' + modeOf(l), r = (refQ[k] || []).filter(x => ddiff(l.day, x.d) >= 0 && ddiff(l.day, x.d) <= 45).slice(-40);
    if (r.length < 3) return null;
    const fee = r2(l.rev * med(r.map(x => x.f))), shf = r2(l.units * med(r.map(x => x.s)));
    return { ...l, fee, shf, tot: r2(l.tot - fee - shf), est: 1 };
  };
  E = S.lines.filter(l => !banned.length || !banned.some(b => norm(l.title + ' ' + l.lid).includes(b))).map(l0 => {
    const l = (pendOf(l0) && estOf(l0)) || l0;
    const p = LBY[l.lid || NOLISTING] || null;
    const cost = p ? p.cost : 0;
    const st = norm(l.st);
    // troca concluída: a venda continua valendo (o comprador ficou com outra unidade)
    const refunded = !!l.cancel || (REFUND_RE.test(st) && !/^troca entregue/.test(st) && !(l.tot > 0 && !/cancel|devol/.test(st)));
    // atenção só para o que ainda está em aberto: reclamação/mediação encerrada ("devolvemos o dinheiro", "te demos o dinheiro") já está resolvida
    const risk = !refunded && (!!l.clm || (/reclamacao|mediacao|nao entregue|atrasad/.test(st) && !/encerrad|finalizad/.test(st) && !(l.tot > 0 && /nao entregue/.test(st))));
    // venda sem produto no Controle de estoque (ex.: produto excluído) não entra em faturamento nem lucro
    const ign = !p;
    const cmv = refunded || ign ? 0 : r2(cost * l.units);
    const taxv = refunded || ign ? 0 : r2(l.rev * tax / 100);
    // Flex: o frete que o ML repassa ("Descontos e bônus" e/ou "Receita por envio" líquida da tarifa de envio, que é o frete pago pelo comprador
    // em itens baratos) é da entrega, repassado a quem entrega -> é valor a pagar, não lucro
    const modo = modeOf(l);
    const bonus = !refunded && modo === 'Flex' && l.disc > 0 ? l.disc : 0;
    const shipFlex = !refunded && modo === 'Flex' ? Math.max(0, r2(l.shr - l.shf)) : 0;
    const flexRec = r2(bonus + shipFlex);
    const flexPay = flexRec ? (S.cfg.flexCost > 0 ? S.cfg.flexCost : flexRec) : 0;
    const shp = r2(l.shf + flexPay - bonus);
    const liq = r2(l.tot - flexPay);
    const outros = r2(l.tot - (l.rev - l.fee + l.shr - l.shf) - bonus);
    let loss = 0, refRes = 0;
    if (refunded && !ign) {
      if (l.cancel) {
        // estorno marcado à mão (o relatório do ML ainda não mostra): frete retido (se configurado) ou Total negativo, o maior + prejuízo extra
        refRes = -r2(Math.max(S.cfg.lossShip ? l.shf : 0, l.tot < 0 ? -l.tot : 0) + (l.lossExtra || 0));
      } else {
        // cancelada/devolvida pelo ML: o Total (BRL) do relatório já é o resultado em dinheiro (0 = tudo estornado; negativo = perda;
        // positivo = o ML pagou algo). Produto descartado na devolução também é perdido (CMV).
        const lost = /descartamos|descartad/.test(st) ? r2(cost * l.units) : 0;
        refRes = r2(l.tot - lost - (l.lossExtra || 0));
      }
      loss = refRes < 0 ? -refRes : 0;
    }
    const profit = ign ? 0 : refunded ? refRes : r2(liq - cmv - taxv);
    const rel = dadd(l.day, 30);
    const manual = !!S.ok[l.id] || !!S.recv[l.id];
    const aged = ddiff(anchor, l.day) >= 30;
    const bucket = ign ? 'ign' : refunded ? 'perda' : (manual || aged) ? 'real' : 'prev';
    const left = Math.max(0, ddiff(rel, anchor));
    return { ...l, p, pid: p ? p.id : '', pname: p ? p.name : 'Sem produto', cost, cmv, tax: taxv, outros, refunded, risk, loss, profit, rel, left, okd: manual, recvAt: (typeof S.recv[l.id] === 'string' ? S.recv[l.id] : ''), isRecv: !!S.recv[l.id], aged, bucket, ign, modo, bonus, flexRec, flexPay, shp, liq,
      noCost: !p || p.cost <= 0, mc: cmv > 0 ? profit / cmv : null, mv: l.rev > 0 ? profit / l.rev : null };
  }).sort((a, b) => (b.day + (b.ts || '')).localeCompare(a.day + (a.ts || '')));
  E.anchor = anchor;
  E.first = S.lines.reduce((m, l) => (!m || l.day < m ? l.day : m), '') || anchor;
  autoArchive(); autoSettle();
  indexAds();
}
function range() {
  const u = S.ui, a = E.anchor;
  if (u.period === 'hoje') return [a, a];
  if (u.period === '7d') return [dadd(a, -6), a];
  if (u.period === '30d') return [dadd(a, -29), a];
  if (u.period === '60d') return [dadd(a, -59), a];
  if (u.period === '90d') return [dadd(a, -89), a];
  if (u.period === 'custom' && (u.from || u.to)) { const f = u.from || E.first || a, t = u.to || a; return f <= t ? [f, t] : [t, f]; }
  return [E.first || a, a];
}
const inR = (x, r) => x.day >= r[0] && x.day <= r[1];
function prevRange(r) { const n = ddiff(r[1], r[0]) + 1; return [dadd(r[0], -n), dadd(r[0], -1)]; }
function agg(arr) {
  const ign = arr.filter(x => x.ign); arr = arr.filter(x => !x.ign);
  const ok = arr.filter(x => !x.refunded), neg = ok.filter(x => x.profit < 0), real = arr.filter(x => x.bucket === 'real');
  const a = { n: ok.length, units: sum(ok, x => x.units), rev: sum(ok, x => x.rev), fee: sum(ok, x => x.fee), ship: sum(ok, x => x.shp - x.shr), outros: sum(ok, x => x.outros),
    cmv: sum(ok, x => x.cmv), tax: sum(ok, x => x.tax), total: sum(ok, x => x.liq), flexPay: sum(ok, x => x.flexPay),
    real: sum(arr.filter(x => x.bucket === 'real'), x => x.profit), prev: sum(arr.filter(x => x.bucket === 'prev'), x => x.profit),
    cashReal: sum(arr.filter(x => x.bucket === 'real'), x => x.liq), cashPrev: sum(arr.filter(x => x.bucket === 'prev'), x => x.liq),
    loss: sum(arr, x => x.loss), lossN: arr.filter(x => x.refunded).length, negN: neg.length, negV: -sum(neg, x => x.profit), ignN: ign.length, revReal: sum(real, x => x.rev), riskN: arr.filter(x => x.risk).length, riskV: sum(arr.filter(x => x.risk), x => x.rev) };
  a.profit = a.real + a.prev; a.net = a.real + a.prev + sum(arr.filter(x => x.bucket === 'perda'), x => x.profit);
  a.prej = a.loss + a.negV; a.mReal = a.revReal > 0 ? a.real / a.revReal : null;
  a.ticket = safeDiv(a.rev, a.n); a.mc = a.cmv > 0 ? a.profit / a.cmv : null; a.mv = a.rev > 0 ? a.profit / a.rev : null;
  return a;
}
/* ---------- publicidade (Product Ads) ----------
   Custo de ADS por anúncio e dia (aba Ads). Entra no lucro do dia em que foi gasto, mesmo sem venda naquele dia.
   Custo que o ML não liga a um anúncio, ou de anúncio sem produto cadastrado, fica como "sem produto" e conta no total. */
let ADS = [];
function indexAds() {
  ADS = (S.ads || []).filter(a => a.cost || a.damt || a.iamt).map(a => { const p = LBY[a.lid] || null; return { ...a, pid: p ? p.id : '' }; });
}
const hasAds = () => ADS.length > 0;
function adsAgg(r, pid) {
  const o = { cost: 0, clicks: 0, prints: 0, amt: 0, un: 0 };
  ADS.forEach(a => {
    if (a.day < r[0] || a.day > r[1] || (pid !== undefined && a.pid !== pid)) return;
    o.cost += a.cost; o.clicks += a.clicks; o.prints += a.prints; o.amt += a.damt + a.iamt; o.un += a.dun + a.iun;
  });
  o.cost = r2(o.cost); o.amt = r2(o.amt);
  o.acos = o.amt > 0 ? o.cost / o.amt : null;   // ACOS: custo de ADS ÷ vendas atribuídas à publicidade
  o.roas = o.cost > 0 ? o.amt / o.cost : null;
  return o;
}
// custo de ADS por dia (opcionalmente de um produto) e por produto, no período
function adsByDay(r, pid) { const m = {}; ADS.forEach(a => { if (a.day >= r[0] && a.day <= r[1] && (pid === undefined || a.pid === pid)) m[a.day] = (m[a.day] || 0) + a.cost; }); return m; }
function adsByLid(r, pid) { const m = {}; ADS.forEach(a => { if (a.day >= r[0] && a.day <= r[1] && (pid === undefined || a.pid === pid)) { const k = a.lid || ''; m[k] = (m[k] || 0) + a.cost; } }); return m; }
function adsByPid(r) { const m = {}; ADS.forEach(a => { if (a.day >= r[0] && a.day <= r[1]) { const k = a.pid || '-'; m[k] = (m[k] || 0) + a.cost; } }); return m; }
// soma o ADS ao resumo de vendas: lucro final, ACOS e TACOS (custo de ADS ÷ faturamento total)
function withAds(a, ad) {
  a.ads = ad ? ad.cost : 0; a.adsAmt = ad ? ad.amt : 0; a.acos = ad ? ad.acos : null;
  a.tacos = a.rev > 0 && a.ads > 0 ? a.ads / a.rev : (a.ads > 0 ? null : 0);
  a.final = r2(a.net - a.ads);
  return a;
}
const marg = x => (S.ui.margin === 'custo' ? x.mc : x.mv);
const modeChip = x => `<span class="chip${x.modo === 'Flex' ? ' acc' : ''}" title="${esc(x.env || 'Venda registrada à mão')}${x.flexPay ? ' · frete de ' + brl(x.flexRec) + ' repassado a quem entrega' : ''}">${x.modo}</span>`;
// lucro por forma de envio (Full, Flex, Agência...)
function modeTable(arr) {
  const g = {}; arr.filter(x => !x.ign).forEach(x => { (g[x.modo] = g[x.modo] || []).push(x); });
  const rows = MODES.filter(k => g[k]).map(k => ({ k, a: agg(g[k]) })), tn = sum(rows, r => r.a.n) || 1;
  if (!rows.length) return '';
  return `<div class="tw"><table><thead><tr><th>Forma de envio</th><th class="r">Vendas</th><th class="r">% das vendas</th><th class="r">Un.</th><th class="r">Faturamento</th><th class="r">Taxa ML</th><th class="r">Frete líq.</th><th class="r">Frete Flex a pagar</th><th class="r">Lucro líq.</th><th class="r">Lucro/un.</th><th class="r">Margem s/ custo</th><th class="r">Margem s/ venda</th></tr></thead><tbody>
    ${rows.map(({ k, a }) => `<tr><td><b>${k}</b></td><td class="r">${int(a.n)}</td><td class="r">${pc(a.n / tn)}</td><td class="r">${int(a.units)}</td><td class="r">${brl(a.rev)}</td><td class="r neg">${brl(-a.fee)}</td><td class="r ${a.ship > 0 ? 'neg' : ''}">${brl(-a.ship)}</td><td class="r">${a.flexPay ? brl(-a.flexPay) : '—'}</td><td class="r ${a.net < 0 ? 'neg' : 'pos'}"><b>${brl(a.net)}</b></td><td class="r">${brl(safeDiv(a.net, a.units))}</td><td class="r">${pc(a.mc)}</td><td class="r">${pc(a.mv)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

/* ====================== estoque: saldo = base + movimentos − vendas ====================== */
const MOVE_TYPES = { compra: 'Compra (entrada)', ajuste: 'Ajuste de inventário', perda: 'Perda / avaria', devolucao: 'Devolução ao estoque',
  full_envio: 'Envio ao Full (casa → Full)', full_retorno: 'Retirada do Full (Full → casa)', full_compra: 'Compra enviada direto ao Full', full_ajuste: 'Contagem / ajuste do Full', full_perda: 'Perda / avaria no Full' };
/* Dois locais de estoque por produto: CASA (o que você entrega por Flex, agência, coleta) e FULL (armazém do Mercado Livre).
   Movimentos do Full usam tipos "full_*" (sem coluna nova na planilha). O Full só passa a existir para o produto na data do
   primeiro movimento do Full: dali em diante as vendas pelo Full baixam do Full; antes disso tudo baixava da casa, como sempre. */
const isFullMove = t => String(t).indexOf('full_') === 0;
// efeito de um movimento em [casa, Full]
function moveFx(m) {
  switch (m.type) {
    case 'full_envio': return [-m.qty, m.qty];
    case 'full_retorno': return [m.qty, -m.qty];
    case 'full_compra': case 'full_ajuste': case 'full_perda': return [0, m.qty];
    default: return [m.qty, 0];
  }
}
const fullFromOf = pid => S.moves.reduce((m, x) => (x.pid === pid && isFullMove(x.type) && (!m || x.date < m) ? x.date : m), '');
const soldViaFull = (x, ff) => !!ff && x.modo === 'Full' && x.day >= ff;
/* FLEX (casa) = o número que o usuário digita na caixinha. Depois da contagem, só as vendas que não saem do Full descontam,
   uma a uma, e o saldo nunca fica abaixo de zero (venda sem saldo não gera negativo). Nenhum outro movimento mexe na casa.
   A contagem vale a partir do momento em que foi digitada (o id do movimento guarda o horário), então vendas do mesmo dia
   anteriores à contagem não descontam de novo. Antes da primeira contagem vale o estoque inicial do cadastro. */
const COUNT_RE = /contagem do flex \(casa\):\s*(-?\d+)/i;
const flexCountOf = m => { if (m.type !== 'ajuste') return null; const r = COUNT_RE.exec(m.note || ''); return r ? Math.max(0, +r[1]) : null; };
function moveStamp(m) {
  const t = parseInt(String(m.id || '').slice(1, 9), 36), d = new Date(t);
  if (t > 1.6e12 && t < 4e12) { const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); if (k === m.date) return k + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  return m.date + ' 23:59';
}
function casaLedger(p, ff) {
  const ev = [];
  S.moves.forEach(m => { if (m.pid !== p.id) return; const c = flexCountOf(m); if (c != null) ev.push({ k: moveStamp(m), set: c, mid: m.id, date: m.date }); });
  E.forEach(x => { if (x.pid === p.id && !x.refunded && !soldViaFull(x, ff)) ev.push({ k: x.day + ' ' + (x.ts || '12:00'), out: x.units, date: x.day }); });
  ev.sort((a, b) => a.k.localeCompare(b.k) || (a.set != null ? -1 : 1));
  let bal = Math.max(0, +p.stock || 0);
  ev.forEach(e => { if (e.set != null) bal = e.set; else bal = Math.max(0, bal - e.out); e.bal = bal; });
  return { bal, ev };
}
function stockOf(p) {
  const L = E.filter(x => x.pid === p.id && !x.refunded);
  const mv = S.moves.filter(m => m.pid === p.id), ff = fullFromOf(p.id);
  const soldF = sum(L.filter(x => soldViaFull(x, ff)), x => x.units), sold = sum(L, x => x.units), soldC = sold - soldF;
  let dF = 0; mv.forEach(m => { dF += moveFx(m)[1]; });
  const bought = sum(mv.filter(m => m.type === 'compra'), m => m.qty), boughtFull = sum(mv.filter(m => m.type === 'full_compra'), m => m.qty);
  const adj = sum(mv.filter(m => !isFullMove(m.type) && m.type !== 'compra'), m => m.qty);
  const offFlex = !hasFlex(p), offFull = !hasFull(p), casa = offFlex ? 0 : casaLedger(p, ff).bal, full = offFull ? 0 : dF - soldF, stock = casa + full;
  const a = E.anchor, last = dadd(a, -13), u14 = sum(L.filter(x => x.day >= last), x => x.units) / 14;
  const buys = mv.filter(m => m.type === 'compra' || m.type === 'full_compra');
  const lastBuy = buys.reduce((m, c) => (c.date > m ? c.date : m), ''), since = sum(L.filter(x => !lastBuy || x.day >= lastBuy), x => x.units);
  const lastCost = buys.length ? buys.slice().sort((x, y) => y.date.localeCompare(x.date))[0].cost : 0;
  return { sold, soldF, soldC, bought, boughtFull, adj, stock, casa, full, usesFull: !!ff && !offFull, offFlex, offFull, fullFrom: ff, u14, cover: u14 > 0 && stock > 0 ? stock / u14 : null, since, lastBuy, buys, mv,
    value: Math.max(0, stock) * p.cost, valueFull: Math.max(0, full) * p.cost, valueCasa: Math.max(0, casa) * p.cost, lastCost };
}
// razão do ledger (kardex): saldo dia a dia, em total e por local
function kardex(p) {
  // Flex (casa) segue a mesma regra do casaLedger: a contagem digitada define o saldo, vendas não-Full descontam, nunca abaixo de zero.
  const ff = fullFromOf(p.id), base = Math.max(0, +p.stock || 0), rows = [{ k: '', date: '', type: 'base', desc: 'Estoque inicial cadastrado' + (ff ? ' (Flex)' : ''), dC: 0, dF: 0 }];
  S.moves.filter(m => m.pid === p.id).forEach(m => {
    const c = flexCountOf(m), f = moveFx(m), noFlex = c == null && f[0] !== 0;
    rows.push({ k: moveStamp(m), date: m.date, type: m.type, set: c, dC: 0, dF: f[1], mid: m.id,
      desc: c != null ? 'Contagem do Flex: ' + int(c) + ' un.' : (MOVE_TYPES[m.type] || m.type) + (m.type === 'full_envio' || m.type === 'full_retorno' ? ' · ' + int(m.qty) + ' un.' : '') + (m.note ? ' · ' + m.note : '') + (m.cost ? ' · ' + brl(m.cost) + '/un.' : '') + (noFlex ? ' (não muda o Flex)' : '') });
  });
  const byF = {};
  E.filter(x => x.pid === p.id && !x.refunded).forEach(x => {
    if (soldViaFull(x, ff)) byF[x.day] = (byF[x.day] || 0) + x.units;
    else rows.push({ k: x.day + ' ' + (x.ts || '12:00'), date: x.day, type: 'venda', desc: ff ? 'Vendas do dia (Flex, agência e outras)' : 'Vendas do dia', out: x.units, dC: 0, dF: 0 });
  });
  Object.entries(byF).forEach(([d, u]) => rows.push({ k: d + ' 23:59:59', date: d, type: 'venda', desc: 'Vendas do dia pelo Full', dC: 0, dF: -u }));
  rows.sort((a, b) => a.k.localeCompare(b.k) || (a.set != null ? -1 : b.set != null ? 1 : 0));
  let bc = 0, bf = 0;
  rows.forEach(r => {
    const prev = bc;
    if (r.type === 'base') bc = base; else if (r.set != null) bc = r.set; else if (r.out) bc = Math.max(0, bc - r.out);
    r.dC = bc - prev; bf += r.dF; r.balC = bc; r.balF = bf; r.bal = bc + bf;
  });
  // vendas do Flex do mesmo dia (sem contagem no meio) viram uma linha só no razão
  const res = [];
  rows.forEach(r => { const o = res[res.length - 1]; if (r.out && o && o.out && o.date === r.date) { o.out += r.out; o.dC += r.dC; o.balC = r.balC; o.balF = r.balF; o.bal = r.bal; } else res.push(r); });
  res.forEach(r => { const n = r.dC + r.dF; r.qin = n > 0 ? n : 0; r.qout = n < 0 ? -n : 0; });
  return res;
}

/* ====================== estatística de saídas e reposição ====================== */
const Z = { 90: 1.28, 95: 1.65, 98: 2.05 };
const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const stdev = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)); };
function daily(pid, days, endKey, pick) {
  const end = endKey || E.anchor, out = new Array(days).fill(0), idx = {};
  for (let i = 0; i < days; i++) idx[dadd(end, -(days - 1 - i))] = i;
  E.forEach(x => { if (x.pid === pid && !x.refunded && x.day in idx && (!pick || pick(x))) out[idx[x.day]] += x.units; });
  return out;
}
/* Plano por canal (Full × casa). Full: ponto de envio = venda/dia do Full × prazo até o Full receber + folga; alvo = cobrir o prazo + dias de cobertura do Full.
   Casa: o que sobra depois de mandar ao Full precisa cobrir as vendas Flex/agência durante o prazo do fornecedor.
   Compra ao fornecedor = alvo da casa + alvo do Full no horizonte (prazo + cobertura) − tudo que já existe (casa + Full). */
const FULL_LABEL = { off: ['Full desligado', ''], ruptura: ['Full sem estoque', 'bad'], comprar: ['Enviar ao Full', 'bad'], planejar: ['Planejar envio', 'warn'], ok: ['Full ok', 'good'], semgiro: ['Sem giro no Full', ''] };
const CASA_LABEL = { off: ['Flex desligado', ''], ruptura: ['Flex sem estoque', 'bad'], comprar: ['Comprar p/ Flex', 'bad'], planejar: ['Planejar compra', 'warn'], ok: ['Flex ok', 'good'], semgiro: ['Sem giro no Flex', ''] };
function channelPlan(p, sk, W, L, C, z) {
  const serF = daily(p.id, W, null, x => x.modo === 'Full'), serC = daily(p.id, W, null, x => x.modo !== 'Full');
  const Lf = S.cfg.leadFull || 10, Cf = S.cfg.coverFull || 21, aFlex = S.cfg.alertFlex || 5, aFull = S.cfg.alertFull == null ? 5 : S.cfg.alertFull;
  const muF = mean(serF), sdF = stdev(serF), muC = mean(serC), sdC = stdev(serC);
  // Gatilhos: Flex avisa quando faltam aFlex dias de estoque no ritmo do Flex; Full repõe a METADE do mês de saída do próprio Full
  // e avisa quando faltam aFull dias (no ritmo do Full) para o estoque do Full chegar a essa metade. Mês = 30 dias de saída do Full.
  const lotF = Math.ceil(muF * 15), ssF = z * sdF * Math.sqrt(Lf), ropF = lotF + muF * aFull, targetF = muF * 30;
  const offC = !!sk.offFlex; // Flex desligado neste produto: sem ponto de pedido nem compra para a casa
  const ssC = offC ? 0 : z * sdC * Math.sqrt(L), ropC = offC ? 0 : muC * aFlex, targetC = offC ? 0 : muC * (L + C) + ssC;
  const on = sk.usesFull;
  const needF = on && muF > 0 && sk.full <= ropF ? lotF : 0;
  const sendMax = offC ? 0 : Math.max(0, Math.floor(sk.casa - Math.ceil(muC * Lf))); // não deixa o Flex sem produto enquanto o envio viaja
  const send = Math.min(needF, sendMax), casaAfter = sk.casa - send;
  const horizon = muF * (L + C) + ssF;
  const buy = on ? Math.max(0, Math.ceil(targetC + horizon - sk.casa - sk.full)) : 0;
  const buyFull = offC ? buy : Math.min(buy, Math.max(0, needF - send)), buyCasa = buy - buyFull;
  const dlF = muF > 0 ? Math.max(0, sk.full) / muF : null, dlC = !offC && muC > 0 ? Math.max(0, casaAfter) / muC : null;
  let stF = on ? 'ok' : 'off'; if (!on) { /* Full desligado ou não usado */ } else if (muF <= 0) stF = 'semgiro'; else if (sk.full <= 0) stF = 'ruptura'; else if (sk.full <= ropF) stF = 'comprar';
  let stC = offC ? 'off' : 'ok'; if (offC) { /* Flex desligado */ } else if (muC <= 0) stC = 'semgiro'; else if (casaAfter <= 0) stC = 'ruptura'; else if (casaAfter <= ropC) stC = 'comprar';
  return { on, offC, Lf, Cf, aFlex, aFull, lotF, muF, sdF, muC, sdC, ssF, ssC, ropF, ropC, targetF, targetC, needF, send, sendMax, buy, buyFull, buyCasa, dlF, dlC, stF, stC, casaAfter };
}
let _stc = null;
function statsAll() { return _stc || (_stc = statsCompute()); }
function statsCompute() {
  const span = Math.max(1, ddiff(E.anchor, E.first) + 1);
  const W = Math.max(7, Math.min(S.cfg.win, span)), z = Z[S.cfg.service] || 1.65;
  const list = S.products.filter(p => !isArch(p) && (p.listings.length)).map(p => {
    const ser = daily(p.id, W), mu = mean(ser), sd = stdev(ser);
    const sk = stockOf(p), L = p.lead || S.cfg.lead, C = p.cover || S.cfg.cover;
    const ss = z * sd * Math.sqrt(L);
    const t14 = mean(ser.slice(-14)), p14 = ser.length >= 28 ? mean(ser.slice(-28, -14)) : null;
    const trend = p14 && p14 > 0 ? t14 / p14 - 1 : null;
    const daysLeft = mu > 0 ? Math.max(0, sk.stock) / mu : null;
    const target = mu * (L + C) + ss;
    let sugg = mu > 0 ? Math.max(0, Math.ceil(target - sk.stock)) : 0;
    const ch = channelPlan(p, sk, W, L, C, z);
    const rop = ch.on ? ch.ropC + ch.ropF : mu * ch.aFlex; // sem Full: avisa quando faltam N dias de estoque
    if (ch.on) sugg = ch.buy; else if (ch.offC) sugg = 0; // com Full ativo, a compra é a soma das necessidades da casa e do Full
    if (sugg > 0 && p.every > 0) sugg = Math.ceil(sugg / p.every) * p.every;
    const profit = sum(E.filter(x => x.pid === p.id && x.day > dadd(E.anchor, -W)), x => x.profit);
    const weeks = Math.min(8, Math.floor(span / 7)); const wk = [];
    for (let i = 0; i < weeks; i++) wk.push(sum(daily(p.id, 7, dadd(E.anchor, -7 * i)), x => x));
    const cvw = wk.length >= 3 && mean(wk) > 0 ? stdev(wk) / mean(wk) : null;
    let status = 'ok';
    if (ch.offC && !ch.on) status = 'off'; // sem Flex e sem Full: não há o que repor
    else if (mu <= 0) status = 'semgiro';
    else if (ch.on) status = [ch.stF, ch.stC].filter(s => s !== 'semgiro' && s !== 'off').sort((a, b) => URG[a] - URG[b])[0] || 'ok';
    else if (sk.stock <= 0) status = 'ruptura';
    else if (sk.stock <= rop) status = 'comprar';
    return { p, ch, ser, W, mu, sd, mu7: mean(ser.slice(-7)), t14, p14, trend, sk, L, C, ss, rop, daysLeft, out: daysLeft != null ? dadd(E.anchor, Math.floor(daysLeft)) : null, target, sugg, cost: sugg * p.cost, profit, wk, cvw, status, wkd: weekdayProfile(p.id) };
  });
  const tp = sum(list.filter(x => x.profit > 0), x => x.profit) || 1;
  let cum = 0;
  list.slice().sort((a, b) => b.profit - a.profit).forEach(x => { cum += Math.max(0, x.profit); const sh = cum / tp; x.abc = x.profit <= 0 ? 'C' : sh <= .8 ? 'A' : sh <= .95 ? 'B' : 'C'; x.share = Math.max(0, x.profit) / tp; x.cum = sh; });
  list.forEach(x => { x.xyz = x.cvw == null ? '—' : x.cvw < .25 ? 'X' : x.cvw < .5 ? 'Y' : 'Z'; });
  return { list, W, z, span };
}
function weekdayProfile(pid) {
  const span = Math.max(1, ddiff(E.anchor, E.first) + 1), days = Math.min(56, span), tot = [0, 0, 0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0, 0, 0];
  const ser = daily(pid, days);
  ser.forEach((u, i) => { const d = dparse(dadd(E.anchor, -(days - 1 - i))).getDay(); tot[d] += u; cnt[d]++; });
  return tot.map((t, i) => (cnt[i] ? t / cnt[i] : 0));
}
const STAT_LABEL = { off: ['Sem reposição', ''], ruptura: ['Sem estoque', 'bad'], comprar: ['Comprar agora', 'bad'], planejar: ['Planejar compra', 'warn'], ok: ['Estoque ok', 'good'], semgiro: ['Sem giro no período', ''] };
const URG = { ruptura: 0, comprar: 1, planejar: 2, ok: 3, semgiro: 4, off: 5 };

/* ====================== caixa e patrimônio (do painel original) ====================== */
function caixa() {
  const invest = sum(S.products, p => Math.max(0, p.stock) * p.cost) + sum(S.moves.filter(m => m.type === 'compra' || m.type === 'full_compra'), m => m.qty * m.cost);
  const real = E.filter(x => x.bucket === 'real'), prev = E.filter(x => x.bucket === 'prev');
  // cancelada/devolvida em que o ML ainda pagou algo (Total positivo) também é dinheiro que entrou
  const entradas = sum(real, x => x.liq - x.tax) + sum(E.filter(x => x.refunded && !x.ign && x.profit > 0), x => x.profit), perdas = sum(E, x => x.loss);
  // publicidade: a tarifa do Product Ads é cobrada na fatura do ML, então sai do caixa
  const ads = r2(sum(ADS, a => a.cost));
  const cash = S.cfg.capital - invest + entradas - perdas - ads;
  const stockCost = sum(S.products, p => stockOf(p).value);
  const receber = sum(prev, x => x.liq - x.tax);
  return { invest, entradas, perdas, ads, cash, stockCost, receber, equity: cash + stockCost + receber };
}
