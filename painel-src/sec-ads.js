/* ====================== Consultor de ADS ======================
   Lê o custo de ADS por anúncio e dia (aba Ads), cruza com as vendas, a margem e o estoque de cada produto e diz onde investir mais, onde segurar e onde parar.
   Régua: ACOS de equilíbrio = margem de lucro antes do ADS (se o ACOS passar disso, a venda feita pelo anúncio dá prejuízo).
   Todas as projeções são estimativas com premissas à vista (ACOS marginal, folga de segurança); o ADS extra quase sempre rende menos que o já existente. */
const ADS_BUF = 0.7;   // folga de segurança: o ACOS do dinheiro extra deve ficar abaixo de 70% do equilíbrio
function adsStudy(r) {
  const rows = {}, mk = pid => rows[pid] = rows[pid] || { pid, cost: 0, amt: 0, un: 0, clicks: 0, prints: 0, alloc: 0 };
  // custo sem anúncio vinculado (ex.: anúncio apagado no ML): rateado, dia a dia, entre os produtos que venderam por publicidade naquele dia
  const w = {}; E.forEach(x => { if (x.ads && !x.refunded && !x.ign && x.pid && x.day >= r[0] && x.day <= r[1]) { const o = w[x.day] = w[x.day] || {}; o[x.pid] = (o[x.pid] || 0) + x.rev; } });
  let orphan = 0;
  ADS.forEach(a => {
    if (a.day < r[0] || a.day > r[1]) return;
    const d = a.pid ? null : w[a.day], tot = d ? Object.values(d).reduce((s, v) => s + v, 0) : 0;
    if (!a.pid && !tot) { orphan += a.cost; return; }
    (a.pid ? [[a.pid, 1]] : Object.keys(d).map(k => [k, d[k] / tot])).forEach(([pid, f]) => {
      const o = mk(pid); o.cost += a.cost * f; o.amt += (a.damt + a.iamt) * f; o.un += (a.dun + a.iun) * f; o.clicks += a.clicks * f; o.prints += a.prints * f; if (!a.pid) o.alloc += a.cost * f;
    });
  });
  const days = ddiff(r[1], r[0]) + 1, anchor = E.anchor, d7 = dadd(anchor, -6);
  const cur = E.filter(x => !x.refunded && !x.ign && x.day >= r[0] && x.day <= r[1]);
  const by = {}; cur.forEach(x => { const o = by[x.pid] = by[x.pid] || { rev: 0, net: 0, units: 0 }; o.rev += x.rev; o.net += x.profit; o.units += x.units; });
  const pace = {}; E.forEach(x => { if (!x.refunded && !x.ign && x.day >= d7 && x.day <= anchor) pace[x.pid] = (pace[x.pid] || 0) + x.units / 7; });
  const list = Object.keys(rows).map(pid => {
    const o = rows[pid], p = PBY[pid], s = by[pid] || { rev: 0, net: 0, units: 0 }, st = p ? stockOf(p) : { stock: 0 };
    const margin = safeDiv(s.net, s.rev), acos = o.amt > 0 ? o.cost / o.amt : null, pr = pace[pid] || 0;
    return { ...o, p, rev: s.rev, net: s.net, units: s.units, margin, acos, be: margin, stock: st.stock || 0, pace: pr, cover: pr > 0 ? (st.stock || 0) / pr : null,
      price: safeDiv(s.rev, s.units), cpd: o.cost / days, final: s.net - o.cost, ratio: margin > 0 && acos != null ? acos / margin : null, conv: o.clicks > 0 ? o.un / o.clicks : null, cpc: o.clicks > 0 ? o.cost / o.clicks : null };
  }).sort((a, b) => b.cost - a.cost);
  return { list, orphan: r2(orphan), days };
}
// recomendações por produto (ordenadas por impacto estimado em R$/mês)
function adsAdvice(st) {
  const out = [], noAds = new Set(st.list.map(x => x.pid));
  st.list.forEach(x => {
    const nm = x.p ? x.p.name : 'Produto', enough = x.clicks >= 60 || x.un >= 8;
    if (x.cost >= 15 && x.amt <= 0) { out.push({ k: 'pause', x, gain: x.cpd * 30, title: 'Pausar: gasta sem vender', text: `${nm} gastou ${brl(x.cost)} em ADS no período e não teve venda atribuída. Pausar economiza cerca de ${brl(x.cpd * 30)} por mês.` }); return; }
    if (!x.p || x.ratio == null || !enough) return;
    if (x.ratio > 1) { const loss = x.cost - x.amt * x.be; out.push({ k: 'down', x, gain: loss / st.days * 30, title: 'Reduzir ou pausar: o ADS passa do equilíbrio', text: `${nm}: ACOS ${pc(x.acos)} contra equilíbrio de ${pc(x.be)}. Cada venda feita pelo anúncio sai com prejuízo. Baixar o ACOS-alvo ou pausar recupera cerca de ${brl(loss / st.days * 30)} por mês.` }); return; }
    if (x.ratio > 0.75) { out.push({ k: 'watch', x, gain: 0, title: 'Atenção: pouca folga', text: `${nm}: ACOS ${pc(x.acos)} já usa ${pc(x.ratio)} da margem (equilíbrio ${pc(x.be)}). Não aumentar o investimento; se piorar, baixar o ACOS-alvo.` }); return; }
    // há folga: dá para investir mais, se o estoque aguentar
    const m = Math.min(x.be * 0.9, Math.max(x.acos * 1.2, Math.min(x.acos * 1.8, x.be * ADS_BUF)));
    const S = Math.max(5, x.cpd * 0.4), extraSales = S / m, extraUn = x.price > 0 ? extraSales / x.price : 0, net = S * (x.be / m - 1);
    const after = x.pace + extraUn > 0 ? x.stock / (x.pace + extraUn) : null;
    if (net * 30 < 20) return;
    if (after != null && after < 12) out.push({ k: 'stock', x, gain: 0, title: 'Reponha antes de aumentar o ADS', text: `${nm}: ACOS ${pc(x.acos)} (equilíbrio ${pc(x.be)}), bem abaixo do limite, mas o estoque dura ~${int(x.cover || 0)} dias no ritmo atual. Com mais ADS cairia para ~${int(after)} dias. Garanta a reposição (o painel não conta o que já está a caminho do Full) e depois suba o investimento.` });
    else out.push({ k: 'up', x, gain: net * 30, title: 'Aumentar o investimento', text: `${nm}: ACOS ${pc(x.acos)} contra equilíbrio de ${pc(x.be)}. Suba o ACOS-alvo aos poucos (mirando um ACOS de ${pc(m)} no dinheiro extra) e o orçamento em ~${brl(S)}/dia. Estimativa: +${int(extraUn)} un./dia e cerca de ${brl(net * 30)} a mais de lucro líquido por mês${after != null ? `; o estoque passaria a durar ~${int(after)} dias` : ''}.` });
  });
  // produtos que vendem bem, com margem e estoque, e ainda sem ADS
  const cur = {}; E.forEach(x => { if (!x.refunded && !x.ign && x.pid && x.day >= dadd(E.anchor, -29)) { const o = cur[x.pid] = cur[x.pid] || { rev: 0, net: 0, units: 0 }; o.rev += x.rev; o.net += x.profit; o.units += x.units; } });
  Object.keys(cur).forEach(pid => {
    if (noAds.has(pid)) return; const o = cur[pid], p = PBY[pid]; if (!p || o.units < 20 || safeDiv(o.net, o.rev) < 0.2) return;
    const s = stockOf(p), pr = o.units / 30, cov = pr > 0 ? s.stock / pr : 0; if (cov < 15) return;
    out.push({ k: 'test', x: { p }, gain: 0, title: 'Testar ADS', text: `${p.name}: ${int(o.units)} un. em 30 dias, margem de ${pc(safeDiv(o.net, o.rev))} e estoque para ~${int(cov)} dias, sem anúncio patrocinado. Vale um teste pequeno, com ACOS-alvo abaixo de ${pc(safeDiv(o.net, o.rev) * ADS_BUF)}.` });
  });
  const ord = { pause: 0, down: 1, up: 2, stock: 3, watch: 4, test: 5 };
  return out.sort((a, b) => (ord[a.k] - ord[b.k]) || (b.gain - a.gain));
}

// plano de impulso: onde e quanto subir o ADS, com a condição de estoque (considera o que está a caminho, digitado na tela)
function adsPlan(st) {
  const inc = S.ui.adsIn || {}, COVER = 21, out = [];
  st.list.forEach(x => {
    if (!x.p || x.ratio == null || x.ratio > 0.6 || !(x.clicks >= 60 || x.un >= 8) || x.cpd <= 0) return;
    const be = x.be, acos = x.acos, add = Math.max(3, x.cpd * 0.5), m = Math.min(be * 0.7, Math.max(acos * 1.2, Math.min(acos * 1.8, be * 0.7)));
    const tgt = Math.min(be * 0.5, Math.max(acos * 1.4, acos + 0.03)), sales = add / m, un = x.price > 0 ? sales / x.price : 0, net = add * (be / m - 1);
    const have = x.stock + (+inc[x.pid] || 0), need = (x.pace + un) * COVER, short = Math.max(0, Math.ceil(need - have)), dAfter = x.pace + un > 0 ? have / (x.pace + un) : null;
    out.push({ x, acos, be, tgt, add, m, sales, un, net: net * 30, have, short, dAfter, now: short === 0 || (dAfter != null && dAfter >= 14), stop: be * 0.8 });
  });
  return out.sort((a, b) => b.net - a.net);
}
/* ====================== Simulador de curva (clique no gráfico) ======================
   Modelo: vendas por ADS V(s) = V0·(s/s0)^β, onde s = gasto por dia, (s0, V0) = o ponto de hoje e β (0 a 1) = quanto o dinheiro extra ainda rende
   (1 = rende igual ao de hoje; 0,5 = para dobrar as vendas é preciso quadruplicar o gasto). Com isso: ACOS médio = s/V, ACOS do próximo real = s/(β·V),
   lucro no bolso = 30·(V·margem − s). O topo do lucro é onde o ACOS do próximo real encosta no equilíbrio. O β não dá para tirar do histórico diário (custo e venda sobem juntos com o tráfego do dia): é uma premissa (0,6), ajustável no deslizante e a calibrar com testes reais. */
const ADSC = { x: null, m: null, s: 0, smax: 1, beta: 0.6, have: 0 };
function adscModel(x, beta, have) {
  const s0 = x.cpd, a0 = x.acos, V0 = s0 / a0, be = x.be, pr = x.price > 0 ? x.price : 1, p0 = x.pace;
  const V = s => V0 * Math.pow(Math.max(s, 1e-6) / s0, beta);
  const m = { s0, a0, V0, be, beta, price: pr, have, V, avg: s => s / V(s), marg: s => s / (beta * V(s)), profit: s => 30 * (V(s) * be - s),
    cover: s => have / Math.max(0.01, p0 + (V(s) - V0) / pr), pace: s => Math.max(0.01, p0 + (V(s) - V0) / pr) };
  const at = k => s0 * Math.pow(k * be * beta / a0, 1 / (1 - beta));
  m.opt = at(1); m.buf = at(ADS_BUF);
  m.stockMax = s0 * 8; for (let s = s0 * 0.05; s <= s0 * 8; s += s0 * 0.01) if (m.cover(s) < 14) { m.stockMax = s; break; }
  m.hold = m.stockMax <= s0 * 1.02; m.rec = Math.max(s0, Math.min(m.buf, m.stockMax));
  return m;
}
function adscSetup(x) {
  const u = S.ui; u.adsCS = u.adsCS || {}; ADSC.x = x; if (!x) { ADSC.m = null; return; }
  ADSC.beta = u.adsCB != null && u.adsCB !== '' ? +u.adsCB : 0.6;
  ADSC.have = x.stock + (+(u.adsIn || {})[x.pid] || 0); ADSC.m = adscModel(x, ADSC.beta, ADSC.have);
  ADSC.smax = Math.max(ADSC.m.s0 * 4, ADSC.m.opt * 1.25);
  const cur = u.adsCS[x.pid]; ADSC.s = cur > 0 ? Math.min(Math.max(cur, ADSC.smax * 0.02), ADSC.smax) : ADSC.m.rec;
}
function adscSvg(w) {
  const m = ADSC.m; if (!m) return '';
  const ml = 74, mr = 14, pw = w - ml - mr, smax = ADSC.smax, X = s => ml + s / smax * pw, N = 90, xs = Array.from({ length: N + 1 }, (_, i) => smax * (0.02 + 0.98 * i / N)), s = ADSC.s;
  const coverCap = Math.max(40, m.cover(m.s0) * 2.2), acHi = Math.max(m.be * 1.6, m.a0 * 1.3);
  const panels = [
    { t: 'Lucro no bolso por mês (depois de pagar o ADS)', y0: 20, h: 140, lines: [{ f: m.profit, c: 'var(--accent)' }], tk: niceTicks(Math.min(0, ...xs.map(m.profit)), Math.max(1, ...xs.map(m.profit)), 4), fmt: v => brl(v) },
    { t: 'ACOS: quanto custa cada R$ 1,00 vendido (médio × do próximo real)', y0: 196, h: 100, lines: [{ f: m.avg, c: 'var(--accent)' }, { f: m.marg, c: 'var(--warn)' }], tk: niceTicks(0, acHi, 4), fmt: v => pc(v), hl: { v: m.be, c: 'var(--bad)', l: 'equilíbrio ' + pc(m.be) } },
    { t: 'Dias de estoque no ritmo de venda dessa simulação', y0: 332, h: 80, lines: [{ f: m.cover, c: 'var(--good)' }], tk: niceTicks(0, coverCap, 3), fmt: v => nf0.format(v) + ' d', hl: { v: 14, c: 'var(--warn)', l: '14 dias' } }
  ], H = 440;
  let o = `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" style="touch-action:none">`;
  panels.forEach(p => {
    const lo = p.tk[0], hi = p.tk[p.tk.length - 1], Y = v => p.y0 + p.h - (Math.min(Math.max(v, lo), hi) - lo) / (hi - lo) * p.h;
    o += `<text x="${ml}" y="${p.y0 - 7}" style="font-weight:600">${p.t}</text>`;
    p.tk.forEach(v => { o += `<line class="gl" x1="${ml}" x2="${w - mr}" y1="${Y(v)}" y2="${Y(v)}" ${v === 0 ? 'stroke-width="1.5"' : 'stroke-dasharray="3 4"'}/><text x="${ml - 7}" y="${Y(v) + 4}" text-anchor="end">${p.fmt(v)}</text>`; });
    if (m.stockMax < smax) o += `<rect x="${X(m.stockMax)}" y="${p.y0}" width="${w - mr - X(m.stockMax)}" height="${p.h}" fill="var(--bad)" opacity=".08"/>`;
    if (p.hl) o += `<line x1="${ml}" x2="${w - mr}" y1="${Y(p.hl.v)}" y2="${Y(p.hl.v)}" stroke="${p.hl.c}" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${w - mr - 2}" y="${Y(p.hl.v) - 5}" text-anchor="end" style="fill:${p.hl.c}">${p.hl.l}</text>`;
    [[m.s0, 'var(--fg-3)', 'hoje'], [m.rec, 'var(--good)', 'recomendado']].forEach(([v, c, l]) => { if (v > smax * 0.02 && v < smax) o += `<line x1="${X(v)}" x2="${X(v)}" y1="${p.y0}" y2="${p.y0 + p.h}" stroke="${c}" stroke-width="1.3" stroke-dasharray="4 4"/>` + (p === panels[0] ? `<text x="${X(v) + 4}" y="${p.y0 + 11}" style="fill:${c}">${l}</text>` : ''); });
    p.lines.forEach(l => { o += `<polyline points="${xs.map(v => X(v).toFixed(1) + ',' + Y(l.f(v)).toFixed(1)).join(' ')}" fill="none" stroke="${l.c}" stroke-width="2.4"/>`; });
    o += `<line x1="${X(s)}" x2="${X(s)}" y1="${p.y0}" y2="${p.y0 + p.h}" stroke="var(--fg)" stroke-width="1.6"/>`;
    p.lines.forEach(l => { o += `<circle cx="${X(s)}" cy="${Y(l.f(s))}" r="5" fill="${l.c}" stroke="var(--fg)" stroke-width="1.5"/>`; });
  });
  if (m.stockMax < smax) o += `<text x="${Math.min(w - mr - 4, X(m.stockMax) + 6)}" y="${panels[2].y0 + panels[2].h - 6}" style="fill:var(--bad)">estoque curto →</text>`;
  niceTicks(0, smax, 6).forEach(v => { if (v <= smax) o += `<text x="${X(v)}" y="${H - 8}" text-anchor="middle">R$ ${nf0.format(v)}</text>`; });
  return o + `<rect class="adsc-hit" x="${ml}" y="0" width="${pw}" height="${H - 30}" fill="transparent" style="cursor:crosshair"/></svg>`;
}
function adscOut() {
  const m = ADSC.m; if (!m) return '';
  const s = ADSC.s, V = m.V(s), un = V / m.price, avg = s / V, mg = m.marg(s), pf = m.profit(s), pf0 = m.profit(m.s0), cov = m.cover(s), st5 = m.V(s + 5) - V, acStep = st5 > 0 ? 5 / st5 : null;
  const dU = (V - m.V0) / m.price, dPf = pf - pf0, over = mg >= m.be, low = cov < 14;
  const tone = over ? 'bad' : low ? 'warn' : '', ico2 = over ? 'warn' : low ? 'box' : 'check';
  const msg = over ? `Passou do ponto: a partir daqui o último real gasto traz menos de R$ 1,00 de lucro de volta (ACOS do próximo real ${pc(mg)} contra equilíbrio de ${pc(m.be)}). Voltar para ~${brl(Math.min(m.opt, s))} por dia é o teto teórico.`
    : low ? `A conta fecha, mas o estoque não segura: ~${int(cov)} dias no ritmo simulado. Reponha (campo "A caminho" acima) ou fique abaixo de ${brl(m.stockMax)} por dia.`
    : Math.abs(s - m.s0) < 0.5 ? 'Este é o ponto de hoje. Clique no gráfico ou arraste para ver o que acontece se gastar mais ou menos.'
    : `Dentro da zona segura: o último real ainda custa ${pc(mg)} de ACOS (equilíbrio ${pc(m.be)}) e o estoque dura ~${int(cov)} dias.`;
  const d = (v, f) => (v >= 0 ? '+' : '−') + f(Math.abs(v));
  return `<div class="rz-rec ${tone}">${ico(ico2, 18)}<div>${msg}</div></div>
    <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      <div><small>Gasto com ADS por dia</small><b class="num">${brl(s)}</b><small>${d(s - m.s0, brl)} em relação a hoje</small></div>
      <div><small>Vendas por ADS por dia</small><b class="num">${brl(V)}</b><small>${nf2.format(un)} un./dia (${d(dU, nf2.format)})</small></div>
      <div><small>ACOS médio</small><b class="num">${pc(avg)}</b><small>hoje ${pc(m.a0)} · equilíbrio ${pc(m.be)}</small></div>
      <div><small>ACOS dos próximos R$ 5/dia</small><b class="num ${over ? 'neg' : ''}">${acStep == null ? '—' : pc(acStep)}</b><small>+${brl(st5)} de vendas por dia</small></div>
      <div><small>Lucro no bolso por mês</small><b class="num ${pf < 0 ? 'neg' : 'pos'}">${brl(pf)}</b><small>${d(dPf, brl)} vs. hoje</small></div>
      <div><small>Estoque dura</small><b class="num ${low ? 'neg' : ''}">${int(cov)} dias</b><small>${int(ADSC.have)} un. · ${nf2.format(m.pace(s))} un./dia</small></div>
    </div>`;
}

function vAds() {
  if (!hasAds()) return `<section class="card"><header><h3>${ico('pie')}Consultor de ADS</h3></header><div class="body"><p class="hint" style="margin:0">Ainda não há custo de publicidade. Conecte o Mercado Livre em Planilha › Mercado Livre (ADS) ou importe a fatura, e este painel passa a analisar o seu ADS.</p></div></section>`;
  // o ADS de hoje só entra amanhã: o período termina no último dia com custo, para não diluir a média
  const r0 = range(), lastAd = ADS.reduce((m, a) => (a.cost > 0 && a.day > m ? a.day : m), ''), r = [r0[0], lastAd && lastAd < r0[1] ? lastAd : r0[1]], u = S.ui, cur = E.filter(x => inR(x, r)), A = withAds(agg(cur), adsAgg(r)), AD = adsAgg(r), st = adsStudy(r), adv = adsAdvice(st);
  const days = st.days, cpd = AD.cost / days;
  // margem e equilíbrio geral (média ponderada pelas vendas por ADS de cada produto)
  const wA = sum(st.list, x => x.amt), be = wA > 0 ? sum(st.list, x => (x.margin > 0 ? x.margin : 0) * x.amt) / wA : safeDiv(A.net, A.rev);
  const acos = AD.acos, ratio = acos != null && be > 0 ? acos / be : null, lucroConsumido = A.net > 0 ? AD.cost / A.net : null;
  const adsRev = sum(cur.filter(x => x.ads && !x.refunded && !x.ign), x => x.rev), dep = safeDiv(adsRev, A.rev);
  // última quinzena × anterior (ritmo recente)
  const e = r[1], k14 = [dadd(e, -13), e], p14 = [dadd(e, -27), dadd(e, -14)], a14 = adsAgg(k14), b14 = adsAgg(p14);
  // veredito
  let tone = 'good', head;
  if (ratio == null) { tone = 'warn'; head = 'Ainda não dá para julgar: faltam vendas atribuídas aos anúncios no período.'; }
  else if (ratio > 1) { tone = 'bad'; head = `O ADS está acima do equilíbrio: ACOS ${pc(acos)} contra ${pc(be)}. Em média, cada venda por anúncio perde dinheiro.`; }
  else if (ratio > 0.75) { tone = 'warn'; head = `O ADS dá lucro, mas com pouca folga: ACOS ${pc(acos)} usa ${pc(ratio)} da margem (equilíbrio ${pc(be)}).`; }
  else head = `O ADS está saudável: ACOS ${pc(acos)} contra equilíbrio de ${pc(be)}. Cada R$ 1,00 de ADS devolve R$ ${nf2.format(AD.roas || 0)} em vendas e sobra margem para investir mais, desde que o estoque acompanhe.`;
  const sub = `No período (${dbry(r[0])} a ${dbry(r[1])}; o ADS de hoje só entra amanhã) o ADS consumiu ${pc(lucroConsumido)} do lucro antes dos anúncios; o lucro líquido no seu bolso, depois do ADS, foi de ${brl(A.final)}. Cerca de ${pc(dep)} do faturamento vem de venda feita por publicidade.`;
  // semanas (todo o histórico, últimas 12)
  const wk = {}, kw = d => dadd(d, -((dparse(d).getDay() + 6) % 7));
  ADS.forEach(a => { const k = kw(a.day), o = wk[k] = wk[k] || { c: 0, a: 0, u: 0, rev: 0, net: 0 }; o.c += a.cost; o.a += a.damt + a.iamt; o.u += a.dun + a.iun; });
  E.forEach(x => { if (x.refunded || x.ign) return; const k = kw(x.day); if (wk[k]) { wk[k].rev += x.rev; wk[k].net += x.profit; } });
  const weeks = Object.keys(wk).sort().slice(-12);
  charts.ads2 = w => barsChart(w, weeks.map(k => { const o = wk[k]; return { a: o.a, b: 0, c: o.c, lab: dbr(k), tip: ['Semana de ' + dbry(k), 'Vendas por ADS: ' + brl(o.a), 'Gasto com ADS: ' + brl(-o.c), 'ACOS: ' + (o.a > 0 ? pc(o.c / o.a) : '—'), 'Lucro final: ' + brl(o.net - o.c)] }; }), { h: 190 });
  // simulador
  const defX = Math.max(5, Math.round(cpd * 0.3 / 5) * 5), defM = Math.max(1, Math.round(Math.min((acos || 0.1) * 1.8, be * ADS_BUF) * 100));
  const X = u.adsX != null && u.adsX !== '' ? +u.adsX : defX, M = u.adsM != null && u.adsM !== '' ? +u.adsM : defM;
  const avgPrice = safeDiv(A.rev, A.units), sAdd = M > 0 ? X / (M / 100) : 0, netB = sAdd * be, simNet = netB - X, simUn = avgPrice > 0 ? sAdd / avgPrice : 0;
  const totUn = sum(st.list, x => x.pace), totStock = sum(st.list, x => x.stock), covNow = totUn > 0 ? totStock / totUn : null, covAfter = totUn + simUn > 0 ? totStock / (totUn + simUn) : null;
  const R = { pause: ['bad', 'x'], down: ['bad', 'warn'], watch: ['warn', 'warn'], up: ['', 'trend'], stock: ['warn', 'box'], test: ['', 'bolt'] };
  const plan = adsPlan(st), pNow = plan.filter(q => q.now), pWait = plan.filter(q => !q.now), addNow = sum(pNow, q => q.add), netNow = sum(pNow, q => q.net), netWait = sum(pWait, q => q.net);
  const planCard = q => { const nm = esc(q.x.p.name), inc = (S.ui.adsIn || {})[q.x.pid] || '';
    return `<div class="rz-rec ${q.now ? '' : 'warn'}">${ico(q.now ? 'trend' : 'box', 18)}<div style="flex:1"><b>${nm}</b> · ${q.now ? 'pode subir agora' : 'suba depois de repor ' + int(q.short) + ' un.'}<br>
      Hoje: ACOS ${pc(q.acos)} (equilíbrio ${pc(q.be)}), gasto de ${brl(q.x.cpd)} por dia e ${q.x.pace ? nf2.format(q.x.pace) : '0'} un./dia.<br>
      <b>Eu faria:</b> subir o ACOS-alvo para ~${pc(q.tgt)} e o orçamento em ~${brl(q.add)}/dia (total ~${brl(q.x.cpd + q.add)}/dia). Esperado: +${nf2.format(q.un)} un./dia e ~${brl(q.net)} a mais de lucro líquido por mês, com o dinheiro extra a ~${pc(q.m)} de ACOS.<br>
      Estoque: ${int(q.x.stock)} un. em mãos${inc ? ' + ' + int(+inc) + ' a caminho' : ''}; com o ADS extra dura ~${q.dAfter == null ? '—' : int(q.dAfter)} dias${q.short ? ` e faltam ${int(q.short)} un. para fechar ${21} dias de cobertura` : ''}.
      <br><span class="hint">Se o ACOS dessa semana passar de ${pc(q.stop)}, volto o alvo ao passo anterior. <label>A caminho (un.) <input type="number" min="0" step="1" value="${inc}" data-bind="adsin" data-id="${q.x.pid}" style="width:84px"></label></span></div></div>`; };
  const planHead = !plan.length ? 'Nenhum produto tem folga e dados suficientes para eu recomendar subir o ADS agora.' : `Minha recomendação: ${pNow.length ? `subir já o ADS de ${pNow.map(q => esc(q.x.p.name.replace(/^Kit 144 Xuxinha Rabicó · /, ''))).join(', ')} (+${brl(addNow)}/dia no total, ~${brl(netNow)} a mais de lucro líquido por mês)` : 'ainda não subir o ADS'}${pWait.length ? `${pNow.length ? '; e ' : ': '}preparar ${pWait.map(q => esc(q.x.p.name.replace(/^Kit 144 Xuxinha Rabicó · /, ''))).join(', ')} (reposição primeiro; depois ~${brl(netWait)} por mês)` : ''}.`;
  const cands = st.list.filter(x => x.p && x.acos != null && x.be > 0 && x.cpd > 0 && x.amt > 0), selId = cands.some(x => x.pid === u.adsCP) ? u.adsCP : (plan[0] ? plan[0].x.pid : (cands[0] || {}).pid), cx = cands.find(x => x.pid === selId) || null;
  adscSetup(cx); charts.adsc = w => adscSvg(w);
  const rec = adv.map(a => `<div class="rz-rec ${R[a.k][0]}">${ico(R[a.k][1] === 'x' ? 'warn' : R[a.k][1], 18)}<div><b>${a.title}</b><br>${esc(a.text)}</div></div>`).join('');
  const totGain = sum(adv.filter(a => a.k === 'up' || a.k === 'down' || a.k === 'pause'), a => a.gain);
  const rowsT = st.list.map(x => {
    const chip = x.ratio == null ? '<span class="chip">sem venda por ADS</span>' : x.ratio > 1 ? '<span class="chip bad">acima do equilíbrio</span>' : x.ratio > 0.75 ? '<span class="chip warn">pouca folga</span>' : '<span class="chip good">folga</span>';
    return `<tr><td><b>${esc(x.p ? x.p.name : 'Sem produto')}</b>${x.alloc > 0.5 ? `<div class="hint">inclui ${brl(x.alloc)} de custo rateado (anúncio já apagado no ML)</div>` : ''}</td><td class="r neg">${brl(-x.cost)}</td><td class="r">${brl(x.amt)}</td><td class="r">${int(x.clicks)}</td><td class="r">${x.cpc == null ? '—' : brl(x.cpc)}</td><td class="r">${x.conv == null ? '—' : pc(x.conv)}</td><td class="r"><b>${pc(x.acos)}</b></td><td class="r">${pc(x.be)}</td><td class="r">${chip}</td><td class="r">${brl(x.net)}</td><td class="r ${x.final < 0 ? 'neg' : 'pos'}"><b>${brl(x.final)}</b></td><td class="r">${x.cover == null ? '—' : int(x.cover) + ' d'}</td></tr>`;
  }).join('');
  return `<div class="stack">
  <section class="card"><header><h3>${ico('pie')}Diagnóstico geral</h3><span class="hint">${dbry(r[0])} a ${dbry(r[1])}</span></header><div class="body stack">
    <div class="rz-rec ${tone === 'good' ? '' : tone}">${ico(tone === 'good' ? 'check' : 'warn', 20)}<div><b>${head}</b><br>${sub}</div></div>
    <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      <div><small>Gasto com ADS</small><b class="num neg">${brl(-AD.cost)}</b><small>${brl(cpd)} por dia</small></div>
      <div><small>Vendas que vieram do ADS</small><b class="num">${brl(AD.amt)}</b><small>${int(AD.un)} un. · ${int(AD.clicks)} cliques</small></div>
      <div><small title="Custo de ADS ÷ vendas atribuídas">ACOS atual</small><b class="num">${pc(acos)}</b><small>ROAS ${AD.roas == null ? '—' : nf2.format(AD.roas) + 'x'}</small></div>
      <div><small title="Margem de lucro antes do ADS nas vendas dos anúncios: acima disso o ADS dá prejuízo">ACOS de equilíbrio</small><b class="num">${pc(be)}</b><small>${ratio == null ? '' : 'usa ' + pc(ratio) + ' da folga'}</small></div>
      <div><small>Lucro antes do ADS</small><b class="num">${brl(A.net)}</b></div>
      <div><small>Lucro líquido no bolso (− ADS)</small><b class="num ${A.final < 0 ? 'neg' : 'pos'}">${brl(A.final)}</b><small>TACOS ${pc(A.tacos)}</small></div>
    </div>
    <p class="hint" style="margin:0">Últimos 14 dias: ADS ${brl(a14.cost)} · ACOS ${pc(a14.acos)} · vendas por ADS ${brl(a14.amt)}. Quinzena anterior: ADS ${brl(b14.cost)} · ACOS ${pc(b14.acos)} · vendas por ADS ${brl(b14.amt)}.</p>
  </div></section>
  <section class="card"><header><h3>${ico('trend')}Minha recomendação para impulsionar</h3><span class="hint">com base nos últimos dados reais e no estoque</span></header><div class="body stack">
    <div class="rz-rec">${ico('bolt', 20)}<div><b>${planHead}</b><br>${plan.length ? 'A régua: o ACOS-alvo sobe em degraus, o dinheiro extra rende menos que o já investido, e eu só empurro o que o estoque aguenta. O ganho abaixo é uma estimativa com ACOS marginal de ' + pc(plan[0].m) + '.' : ''}</div></div>
    ${plan.map(planCard).join('')}
    <div class="hint" style="line-height:1.55"><b>Como aplicar (no Mercado Livre › Publicidade › Product Ads):</b> 1) mexa só no ACOS-alvo da campanha, em degraus de 3 a 4 pontos, um produto por vez; 2) se o gasto diário já fica bem abaixo do orçamento e o ACOS fica colado no alvo, o freio é o alvo, não o orçamento; 3) espere 7 dias inteiros antes de decidir; 4) não pause campanha que está dando lucro (ela perde o aprendizado); 5) volte o degrau se o ACOS da semana passar do limite acima. Informe em "A caminho" o que está chegando ao Full para eu contar na cobertura.</div>
  </div></section>
  <section class="card"><header><h3>${ico('calc')}Simulador de curva: clique no gráfico e veja o resultado</h3><span class="hint">${cx ? esc(cx.p.name) : ''}</span></header><div class="body stack">
    ${cx ? `<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:end">
      <label>Produto<select data-adsc="prod">${cands.map(c => `<option value="${c.pid}" ${c.pid === cx.pid ? 'selected' : ''}>${esc(c.p.name)}</option>`).join('')}</select></label>
      <label style="min-width:220px">Gasto com ADS por dia<input id="adsc-s" type="range" data-adsc="s" min="${Math.round(ADSC.smax * 0.02)}" max="${Math.round(ADSC.smax)}" step="0.5" value="${ADSC.s}" style="width:100%"></label>
      <label style="min-width:200px" title="Quanto o dinheiro extra ainda rende. 1 = rende igual ao de hoje; 0,5 = para dobrar as vendas é preciso quadruplicar o gasto.">Retorno do dinheiro extra: <b id="adsc-bl">${nf2.format(ADSC.beta)}</b><input id="adsc-b" type="range" data-adsc="beta" min="20" max="90" step="1" value="${Math.round(ADSC.beta * 100)}" style="width:100%"></label>
      <span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-adscb="m5">− R$ 5</button><button class="btn" data-adscb="p5">+ R$ 5</button><button class="btn" data-adscb="hoje">Hoje</button><button class="btn" data-adscb="rec">Recomendado</button><button class="btn" data-adscb="opt">Máx. teórico</button></span>
    </div>
    <div class="legend"><span><i style="background:var(--accent)"></i>ACOS médio / lucro</span><span><i style="background:var(--warn)"></i>ACOS do próximo real</span><span><i style="background:var(--bad)"></i>equilíbrio</span><span><i style="background:var(--good,#22c55e)"></i>dias de estoque</span></div>
    <div class="chart" data-chart="adsc"></div>
    <div id="adsc-out" class="stack">${adscOut()}</div>
    <p class="hint" style="margin:0;line-height:1.55"><b>Como ler:</b> o eixo de baixo é o gasto com ADS por dia (em R$); a linha branca é onde você clicou (arraste para andar pela curva); o tracejado cinza é o gasto de hoje e o verde é o que eu recomendo (ACOS do próximo real com folga de 30% sobre o equilíbrio e estoque para pelo menos 14 dias). Mais ADS traz mais venda, mas cada real extra rende menos, então o lucro sobe, chega a um topo e depois cai: o topo é onde a linha laranja encosta na vermelha. A faixa vermelha à direita é onde o estoque não aguenta. O retorno do dinheiro extra (deslizante) é a premissa que mais pesa: 0,60 é prudente e o histórico diário não consegue medir isso (custo e venda sobem juntos com o tráfego do dia). Faça um degrau real no Mercado Livre, espere 7 dias e mexa no deslizante até a curva bater com o ACOS que você viu: aí ela passa a refletir o seu produto. É uma estimativa: ignora vendas orgânicas que o ADS puxa, sazonalidade e concorrência.</p>` : '<p class="hint" style="margin:0">Ainda não há produto com custo e venda de ADS suficientes para simular.</p>'}
  </div></section>
  <section class="card"><header><h3>${ico('bolt')}O que eu faria agora</h3><span class="hint">${adv.length ? adv.length + ' recomendação(ões)' : ''}${totGain > 0 ? ' · impacto estimado de ' + brl(totGain) + '/mês no lucro líquido' : ''}</span></header><div class="body stack">
    ${rec || '<p class="hint" style="margin:0">Nenhuma recomendação forte para o período: o ADS está estável. Amplie o período para ver mais dados.</p>'}
    <p class="hint" style="margin:0">Estimativas, não garantias: o dinheiro extra de ADS costuma render menos que o já investido. Mude uma coisa por vez, espere uma semana inteira e compare o ACOS e o lucro líquido. As ações (ACOS-alvo e orçamento) são feitas no Mercado Livre, em Publicidade › Product Ads.</p>
  </div></section>
  <section class="card"><header><h3>${ico('calc')}Simulador: vale a pena gastar mais?</h3></header><div class="body stack">
    <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:end">
      <label>ADS extra por dia (R$)<input type="number" min="0" step="5" value="${X}" data-bind="adsx" style="width:110px"></label>
      <label title="Quanto cada R$ de vendas extras vai custar em ADS. O ACOS do dinheiro extra costuma ser maior que o atual.">ACOS do dinheiro extra (%)<input type="number" min="1" step="1" value="${M}" data-bind="adsm" style="width:110px"></label>
      <span class="hint">Sugestão: ${defX} R$/dia a ${defM}%. Equilíbrio: ${nf2.format(be * 100)}%.</span>
    </div>
    <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      <div><small>Vendas extras por dia</small><b class="num">${brl(sAdd)}</b><small>~${nf2.format(simUn)} un./dia</small></div>
      <div><small>Lucro extra antes do ADS</small><b class="num">${brl(netB)}</b></div>
      <div><small>Lucro líquido extra por dia</small><b class="num ${simNet < 0 ? 'neg' : 'pos'}">${brl(simNet)}</b></div>
      <div><small>Em 30 dias</small><b class="num ${simNet < 0 ? 'neg' : 'pos'}">${brl(simNet * 30)}</b></div>
      <div><small>Estoque (todos os produtos com ADS)</small><b class="num">${covNow == null ? '—' : int(covNow) + ' d'}${covAfter == null ? '' : ' → ' + int(covAfter) + ' d'}</b></div>
    </div>
    <p class="hint" style="margin:0">${M / 100 >= be ? 'Com esse ACOS o dinheiro extra perde dinheiro: ele passa do equilíbrio.' : 'Ganha enquanto o ACOS do dinheiro extra ficar abaixo de ' + pc(be) + '. Para ter folga, mire abaixo de ' + pc(be * ADS_BUF) + '.'}</p>
  </div></section>
  <section class="card"><header><h3>${ico('trend')}Evolução por semana</h3><span class="hint">últimas ${weeks.length} semanas</span></header><div class="body stack">
    <div class="legend"><span><i style="background:var(--accent)"></i>Vendas atribuídas ao ADS</span><span><i style="background:var(--bad)"></i>Gasto com ADS</span></div>
    <div class="chart" data-chart="ads2"></div>
    <div class="tw"><table><thead><tr><th>Semana de</th><th class="r">ADS</th><th class="r">Vendas por ADS</th><th class="r">ACOS</th><th class="r">Faturamento</th><th class="r">TACOS</th><th class="r">Lucro antes</th><th class="r">Lucro no bolso</th></tr></thead><tbody>${weeks.slice().reverse().map(k => { const o = wk[k]; return `<tr><td>${dbry(k)}</td><td class="r neg">${brl(-o.c)}</td><td class="r">${brl(o.a)}</td><td class="r">${o.a > 0 ? pc(o.c / o.a) : '—'}</td><td class="r">${brl(o.rev)}</td><td class="r">${o.rev > 0 ? pc(o.c / o.rev) : '—'}</td><td class="r">${brl(o.net)}</td><td class="r ${o.net - o.c < 0 ? 'neg' : 'pos'}"><b>${brl(o.net - o.c)}</b></td></tr>`; }).join('')}</tbody></table></div>
  </div></section>
  <section class="card"><header><h3>${ico('tag')}Por produto</h3><span class="hint">${periodLabel()} · ACOS de equilíbrio = margem antes do ADS</span></header><div class="tw"><table><thead><tr><th>Produto</th><th class="r">ADS</th><th class="r">Vendas por ADS</th><th class="r">Cliques</th><th class="r">CPC</th><th class="r" title="Unidades por clique">Conversão</th><th class="r">ACOS</th><th class="r">Equilíbrio</th><th class="r">Situação</th><th class="r">Lucro antes</th><th class="r">Lucro no bolso</th><th class="r" title="Dias de estoque no ritmo dos últimos 7 dias">Estoque</th></tr></thead><tbody>${rowsT}</tbody></table></div>
  ${st.orphan > 0.5 ? `<div class="body"><p class="hint" style="margin:0">${brl(st.orphan)} de ADS no período não tem anúncio nem venda por publicidade no dia para ratear; conta no total acima, mas não aparece em nenhum produto.</p></div>` : ''}</section>
  </div>`;
}

// eventos do simulador de curva (clique/arraste no gráfico, deslizantes e botões); atualizam só o gráfico e os números, sem redesenhar a página
(function () {
  const redraw = () => {
    const c = document.querySelector('[data-chart="adsc"]'); if (!c || !ADSC.m) return;
    c.innerHTML = adscSvg(Math.max(260, Math.floor(c.clientWidth)));
    const o = document.getElementById('adsc-out'); if (o) o.innerHTML = adscOut();
    const r = document.getElementById('adsc-s'); if (r && document.activeElement !== r) r.value = ADSC.s;
    const bl = document.getElementById('adsc-bl'); if (bl) bl.textContent = nf2.format(ADSC.beta);
  };
  const setS = s => { if (!ADSC.m) return; ADSC.s = Math.min(Math.max(Math.round(s * 2) / 2, ADSC.smax * 0.02), ADSC.smax); S.ui.adsCS = S.ui.adsCS || {}; S.ui.adsCS[ADSC.x.pid] = ADSC.s; redraw(); };
  const setB = b => { if (!ADSC.m) return; ADSC.beta = b; S.ui.adsCB = b; ADSC.m = adscModel(ADSC.x, b, ADSC.have); ADSC.smax = Math.max(ADSC.m.s0 * 4, ADSC.m.opt * 1.25); setS(ADSC.s); const sl = document.getElementById('adsc-s'); if (sl) { sl.max = ADSC.smax; sl.value = ADSC.s; } };
  let drag = null;
  const fromX = e => { const svg = document.querySelector('[data-chart="adsc"] svg'); if (!svg) return ADSC.s; const r = svg.getBoundingClientRect(), w = svg.width.baseVal.value, px = (e.clientX - r.left) * (w / r.width); return (px - 74) / (w - 74 - 14) * ADSC.smax; };
  document.addEventListener('pointerdown', e => { const h = e.target.closest && e.target.closest('.adsc-hit'); if (!h || !ADSC.m) return; drag = true; e.preventDefault(); setS(fromX(e)); });
  document.addEventListener('pointermove', e => { if (drag) setS(fromX(e)); });
  const end = () => { if (drag) { drag = null; cacheSave(); } };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  document.addEventListener('input', e => {
    const t = e.target; if (!t.dataset || !t.dataset.adsc) return;
    if (t.dataset.adsc === 's') setS(+t.value); else if (t.dataset.adsc === 'beta') setB(+t.value / 100);
  });
  document.addEventListener('change', e => {
    const t = e.target; if (!t.dataset || t.dataset.adsc !== 'prod') return; S.ui.adsCP = t.value; S.ui.adsCB = null; cacheSave(); render(true);
  });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-adscb]'); if (!b || !ADSC.m) return; const m = ADSC.m, k = b.dataset.adscb;
    if (k === 'hoje') setS(m.s0); else if (k === 'rec') setS(m.rec); else if (k === 'opt') setS(m.opt); else if (k === 'm5') setS(ADSC.s - 5); else if (k === 'p5') setS(ADSC.s + 5);
    cacheSave();
  });
})();
