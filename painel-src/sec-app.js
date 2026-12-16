/* ====================== estrutura da página ====================== */
const ROUTES = {
  visao: ['Visão geral', 'grid', vVisao], produtos: ['Lucro por produto', 'tag', vProdutos], vendas: ['Histórico de vendas', 'list', vVendas], estoque: ['Controle de estoque', 'box', vEstoque],
  estatistica: ['Estatística e reposição', 'trend', vEstatistica], ads: ['Consultor de ADS', 'pie', vAds], importar: ['Importe do Mercado Livre', 'up', vImportar], planilha: ['Planilha (banco de dados)', 'cash', vPlanilha], calculadora: ['Calculadora ML', 'calc', vCalc]
};
const HASH = { 'visao-geral': 'visao', produtos: 'produtos', vendas: 'vendas', estoque: 'estoque', estatistica: 'estatistica', ads: 'ads', importar: 'importar', planilha: 'planilha', calculadora: 'calculadora' };
const HREV = { visao: 'visao-geral' };
function route() { const h = location.hash.replace('#', ''); return HASH[h] || S.ui.route || 'visao'; }
// Portão de entrada: sem sessão, pede a senha; com sessão, só mostra os números depois de ler a planilha.
// Nunca há "cópia antiga" na tela: os dados vêm sempre da planilha, em qualquer navegador ou máquina.
function gateHtml() {
  const u = S.ui;
  if (!hasConn()) {
    const semCfg = u.modo === false;
    return `<section class="card" style="max-width:460px;margin:8vh auto 0"><header><h3>${ico('bolt')}Entrar no Painel ML</h3></header><div class="body stack">
      <p style="margin:0" class="hint">Digite a senha do portal. Os dados vêm direto da planilha, sempre na versão mais nova.</p>
      <form onsubmit="return false" style="display:flex;gap:8px"><input type="password" id="psenha" style="flex:1" placeholder="Senha" autocomplete="current-password" ${u.loginBusy ? 'disabled' : ''}><button class="btn pri" data-act="login" ${u.loginBusy ? 'disabled' : ''}>${u.loginBusy ? 'Entrando…' : 'Entrar'}</button></form>
      ${u.loginErr ? `<div class="alert bad">${ico('warn')}<div>${esc(u.loginErr)}</div></div>` : ''}
      ${semCfg ? `<div class="alert">${ico('warn')}<div>A entrada por senha ainda não foi ativada no servidor. Em um navegador já conectado, abra <b>Planilha (banco de dados)</b> e siga “Entrar com senha em qualquer navegador”.</div></div>` : ''}
      <p class="hint" style="margin:0"><a class="link" href="#planilha">Configuração avançada (token e URL)</a></p>
    </div></section>`;
  }
  if (Cloud.status === 'error') {
    return `<section class="card" style="max-width:560px;margin:8vh auto 0"><header><h3>${ico('warn')}Não consegui ler a planilha</h3></header><div class="body stack">
      <div class="alert bad">${ico('warn')}<div>${esc(Cloud.err || 'Erro desconhecido.')}</div></div>
      <p class="hint" style="margin:0">Nenhum número é mostrado sem a leitura da planilha, para não haver dado desatualizado na tela.</p>
      <div style="display:flex;gap:8px"><button class="btn pri" data-act="retryload">Tentar de novo</button><button class="btn" data-act="logout">Sair</button></div>
    </div></section>`;
  }
  return `<section class="card" style="max-width:460px;margin:8vh auto 0"><div class="body stack" style="align-items:center;text-align:center;padding:28px">
    <b>Carregando os dados da planilha…</b><span class="hint">Leva alguns segundos. Os números aparecem já na versão mais nova.</span></div></section>`;
}
function statusHtml() {
  const t = Cloud.lastOk ? Cloud.lastOk.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const n = hasConn() ? pendingCount() : 0;
  const m = { demo: ['Demonstração', ''], off: ['Sem planilha conectada', 'warn'], syncing: ['Sincronizando…', 'acc'], pending: ['Salvando ' + n + ' alteração(ões)…', 'warn'], ok: ['Salvo na planilha' + (t ? ' · ' + t : ''), 'good'], error: ['Erro ao sincronizar' + (n ? ' · ' + n + ' pendente(s)' : ''), 'bad'] }[Cloud.status] || ['', ''];
  return `<a class="chip ${m[1]}" href="#planilha" title="${esc(Cloud.err || 'Estado da conexão com a planilha')}">${m[0]}</a>`;
}
function renderStatus() { $$('.cstat').forEach(e => { e.innerHTML = statusHtml(); }); }
function renderSide() {
  const item = k => `<a class="nav ${S.ui.route === k ? 'on' : ''}" href="#${HREV[k] || k}">${ico(ROUTES[k][1])}<span>${ROUTES[k][0]}</span>${k === 'estatistica' && statsAll().list.some(x => x.status === 'comprar' || x.status === 'ruptura') ? '<span class="badge">!</span>' : ''}</a>`;
  const dayz = S.lines.map(l => l.day).sort(), withCost = S.products.filter(p => p.cost > 0).length;
  $('#side').innerHTML = `<div class="brand"><i>${ico('bolt', 15)}</i><span>Painel ML</span></div>
  <div class="grp"><h6>Gestão</h6>${['visao', 'produtos', 'vendas', 'estoque', 'estatistica', 'ads'].map(item).join('')}</div>
  <div class="grp"><h6>Dados</h6>${['importar', 'planilha', 'calculadora'].map(item).join('')}</div>
  <div class="base"><b>${int(S.lines.length)} linhas de venda</b><span>${dayz.length ? dbr(dayz[0]) + ' a ' + dbr(dayz[dayz.length - 1]) : 'sem vendas ainda'}</span>
  <div class="cstat">${statusHtml()}</div>
  <div class="bar"><i style="width:${Math.round(100 * withCost / Math.max(1, S.products.length))}%"></i></div><span>${withCost} de ${S.products.length} produtos com custo</span><span class="hint" title="Versão do painel: atualiza sozinha quando sai uma nova">versão ${esc(BUILD)}</span>${!DEMO && hasConn() ? '<a class="link hint" href="javascript:void 0" data-act="logout">Sair</a>' : ''}</div>`;
}
const inRange = x => inR(x, range());
function renderTop() {
  const u = S.ui, rt = ROUTES[u.route];
  const P = [['hoje', 'Hoje'], ['7d', '7 dias'], ['30d', '30 dias'], ['60d', '60 dias'], ['90d', '90 dias'], ['tudo', 'Tudo'], ['custom', 'Período']];
  const showP = ['visao', 'produtos', 'vendas', 'ads'].includes(u.route);
  $('#top').innerHTML = `<h1>${ico(rt[1], 18)}${rt[0]}</h1>
  ${u.route === 'vendas' ? `<div class="search">${ico('search', 15)}<input id="q" type="text" placeholder="Buscar venda, produto ou estado…" value="${esc(u.q)}" data-bind="q"></div>` : ''}
  ${showP ? `<div class="seg">${P.map(([k, l]) => `<button data-act="ui" data-k="period" data-v="${k}" class="${u.period === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="dates ${u.period === 'custom' ? 'show' : ''}"><input type="date" id="df" data-bind="from" value="${u.from}"><span class="hint">até</span><input type="date" id="dt" data-bind="to" value="${u.to}"></div>` : ''}
  <span class="cstat">${statusHtml()}</span>
  <button class="btn" data-act="theme" title="Alternar tema">${ico('sun', 15)}</button>
  <a class="btn pri" href="#importar">${ico('up', 15)}Importar</a>`;
}
let lastRoute = null;
// tabelas largas: encolhe para caber na tela (nunca esconde coluna atrás da barra de rolagem; abaixo de 72% volta a rolar)
function fitTables(){document.querySelectorAll('.tw').forEach(w=>{const t=w.querySelector('table');if(!t)return;t.style.zoom='';const a=w.clientWidth,b=w.scrollWidth;if(a>0&&b>a+2)t.style.zoom=String(Math.max(.72,Math.floor(a/b*1000)/1000-.01))})}
function render(keepScroll) {
  compute();
  S.ui.route = route();
  const sy = window.scrollY, ae = document.activeElement, aid = ae && ae.id;
  renderSide(); renderTop();
  const newVer = S.newBuild ? `<div class="alert" style="margin-bottom:14px">${ico('bolt')}<div><b>Versão nova do painel:</b> atualizando assim que terminar de salvar… <button class="btn sm" data-act="reload">Atualizar agora</button></div></div>` : '';
  const msg = S.syncMsg ? `<div class="alert bad" style="margin-bottom:14px">${ico('warn')}<div>${esc(S.syncMsg)} <button class="btn sm" data-act="dismissmsg">Entendi</button></div></div>` : '';
  const gate = !DEMO && !Cloud.loaded && S.ui.route !== 'planilha';
  $('#page').innerHTML = gate ? gateHtml() : newVer + msg + ROUTES[S.ui.route][2]();
  $('#modal').innerHTML = modalHtml();
  if (S.ui.modal && S.ui.modal.type === 'manual') manualPreview();
  document.title = 'Painel ML · ' + ROUTES[S.ui.route][0];
  drawCharts(); bindDrops(); fitTables();
  if (keepScroll || lastRoute === S.ui.route) window.scrollTo(0, sy); else window.scrollTo(0, 0);
  lastRoute = S.ui.route;
  if (aid && $('#' + aid) && aid !== 'q') { try { $('#' + aid).focus(); } catch (e) { /* ignora */ } }
}

/* ====================== importação ====================== */
function readFile(file) {
  return new Promise((res, rej) => {
    if (typeof XLSX === 'undefined') { rej(new Error('A biblioteca de leitura de Excel não carregou. Verifique a conexão e recarregue a página.')); return; }
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('Não consegui abrir o arquivo.'));
    fr.onload = () => { try { const wb = XLSX.read(fr.result, { type: 'array' }); res(wb.SheetNames.map(n => ({ name: n, m: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) }))); } catch (e) { rej(new Error('Arquivo ilegível: ' + e.message)); } };
    fr.readAsArrayBuffer(file);
  });
}
const SAME_F = ['ship', 'st', 'units', 'rev', 'fee', 'shr', 'shf', 'tot', 'disc', 'ref', 'sur', 'inst', 'lid', 'title'];
async function onSales(file) {
  S.ui.err = ''; S.ui.preview = null; S.ui.msg1 = '';
  try {
    const sheets = await readFile(file); let lines = null, err;
    for (const sh of sheets) { try { lines = parseMatrix(sh.m); if (lines.length) break; } catch (e) { err = e; } }
    if (!lines || !lines.length) throw err || new Error('Nenhuma venda encontrada no arquivo.');
    const have = new Map(S.lines.map(l => [l.id, l])), days = lines.map(l => l.day).sort();
    let novas = 0, mudou = 0, igual = 0;
    lines.forEach(l => { const o = have.get(l.id); if (!o) novas++; else if (SAME_F.some(k => String(o[k]) !== String(l[k]))) mudou++; else igual++; });
    S.ui.preview = { name: file.name, lines, first: days[0], last: days[days.length - 1], novas, mudou, igual, packs: lines.packs || 0 };
  } catch (e) { S.ui.err = e.message; }
  render(true);
}
// Relatório de Liberações do Mercado Pago: cada venda com "Pagamento" liberado vira recebida (lucro realizado).
// Ligação: ID DO ENVIO (= "Identificador do envio" do relatório de vendas); se faltar, ID DO PEDIDO / PACOTE = N.º de venda.
function parseRelease(m) {
  const h = m.findIndex((r, i) => i < 12 && (r || []).some(c => norm(c) === 'id do pedido') && (r || []).some(c => norm(c) === 'descricao'));
  if (h < 0) return null;
  const H = m[h].map(norm), ix = n => H.indexOf(n);
  const c = { rel: ix('data de liberacao'), desc: ix('descricao'), cr: ix('valor liquido creditado'), db: ix('valor liquido debitado'), ped: ix('id do pedido'), env: ix('id do envio'), pac: ix('id do pacote') };
  const dig = v => String(v == null ? '' : v).replace(/\D/g, '');
  const G = {};
  for (const r of m.slice(h + 1)) {
    const ped = dig(r[c.ped]), env = c.env >= 0 ? dig(r[c.env]) : '', pac = c.pac >= 0 ? dig(r[c.pac]) : '';
    if (!ped && !env) continue;
    const key = env || ped, d = norm(r[c.desc]);
    const g = G[key] || (G[key] = { key, env, ped, pac, pays: 0, rel: '', net: 0 });
    if (d === 'pagamento' || d === 'frete' || d === 'devolucao de dinheiro' || d === 'mediacao') g.net += num(r[c.cr]) - num(r[c.db]);
    if (d === 'pagamento' && num(r[c.cr]) > 0) { g.pays++; const pd = parseDate(r[c.rel]), dt = pd ? pd.day : ''; if (dt > g.rel) g.rel = dt; }
  }
  return Object.values(G);
}
async function onRecv(file) {
  S.ui.msg2 = '';
  try {
    const sheets = await readFile(file); let grp = null;
    for (const sh of sheets) { grp = parseRelease(sh.m); if (grp) break; }
    if (!grp) throw new Error('Esse arquivo não parece ser o relatório de Liberações do Mercado Pago (não achei as colunas "ID DO PEDIDO" e "DESCRIÇÃO"). Em Mercado Pago › Relatórios › Liberações, gere e baixe o relatório.');
    const byShip = {}, byId = {}, ex = new Map(E.map(x => [x.id, x]));
    S.lines.forEach(l => { if (l.ship) (byShip[l.ship] = byShip[l.ship] || []).push(l); (byId[l.id] = byId[l.id] || []).push(l); });
    let ok = 0, ja = 0, estorno = 0, semVenda = 0, conf = 0, valor = 0; const dif = [];
    for (const g of grp) {
      const ls = (g.env && byShip[g.env]) || byId[g.ped] || (g.pac && byId[g.pac]) || null;
      if (!ls) { if (g.pays) semVenda++; continue; }
      if (!g.pays) continue;
      if (g.net <= 0.01) { estorno++; continue; } // o dinheiro foi devolvido ao comprador: não conta como recebido
      const ids = ls.map(l => l.id), esp = ids.reduce((s, i) => s + ((ex.get(i) || {}).tot || 0), 0);
      if (ids.some(i => (ex.get(i) || {}).refunded)) { conf++; continue; }
      let novo = false; ids.forEach(i => { if (!S.recv[i]) { S.recv[i] = g.rel || 1; pushConfirm(i, 'recv', true, g.rel); novo = true; } });
      if (novo) ok++; else ja++;
      valor += g.net;
      if (Math.abs(esp - g.net) > 0.05) dif.push(Math.abs(esp - g.net));
    }
    const dr = grp.map(g => g.rel).filter(Boolean).sort();
    const rs = [`Relatório lido: ${grp.length} venda(s) com movimento${dr.length ? ' · liberações de ' + dbry(dr[0]) + ' a ' + dbry(dr[dr.length - 1]) : ''}.`,
      `${ok} venda(s) liberada(s) marcadas agora como recebidas (${ja} já estavam), total líquido ${brl(valor)}.`];
    if (estorno) rs.push(`${estorno} com o dinheiro devolvido ao comprador: não contam como recebidas.`);
    if (conf) rs.push(`${conf} aparecem como canceladas/devolvidas no painel, mas o Mercado Pago liberou o dinheiro: confira.`);
    if (dif.length) rs.push(`${dif.length} com valor liberado diferente do total do relatório de vendas, em geral mediação ou devolução parcial (soma das diferenças ${brl(dif.reduce((a, b) => a + b, 0))}).`);
    if (semVenda) rs.push(`${semVenda} liberação(ões) sem venda no painel (vendas anteriores a 29/06 ou ID do envio ainda não gravado: importe de novo o relatório de vendas).`);
    S.ui.msg2 = rs.join('\n');
    cacheSave();
  } catch (e) { S.ui.msg2 = e.message; }
  render(true);
}
// Custo de publicidade a partir do relatório "Faturamento do Mercado Livre" (Tarifas › Relatórios), sem API.
// O relatório traz a tarifa de Product Ads por dia e campanha (não por anúncio). O painel reparte o custo do dia
// entre os anúncios que tiveram venda por publicidade naquele dia (coluna "Venda por publicidade"), na proporção da receita.
function parseAdsFee(m) {
  const h = m.findIndex((r, i) => i < 15 && (r || []).some(c => norm(c) === 'detalhe') && (r || []).some(c => norm(c) === 'valor da tarifa'));
  if (h < 0) return null;
  const H = m[h].map(norm), cd = H.indexOf('data da tarifa'), cdet = H.indexOf('detalhe'), cv = H.indexOf('valor da tarifa');
  const out = {};
  for (const r of m.slice(h + 1)) {
    const det = norm(r[cdet]); if (!/(campanha de publicidade|product ads)/.test(det)) continue;
    const dt = parseDate(r[cd]); if (!dt) continue;
    const v = Math.abs(num(r[cv])) * (/^cancelamento/.test(det) ? -1 : 1);
    out[dt.day] = r2((out[dt.day] || 0) + v);
  }
  return out;
}
const adsRowId = a => a.day + '|' + (a.lid || 'grp:' + (a.grp || 'fatura'));
const adsIsApi = a => !!a.camp && a.camp !== 'fatura' && a.camp !== 'ajuste';
/* Fatura × API. A fatura lança a tarifa no dia SEGUINTE ao consumo (a API do dia D bate com a fatura do dia D+1), então o custo do dia D
   é a tarifa lançada em D+1. Nos dias em que a API trouxe o custo por anúncio, ele fica como está e só entra uma linha "ajuste" (grp:ajuste, sem produto)
   com a diferença para a fatura, para o total do dia bater com a fatura no centavo. Onde a API não tem dados (antes do histórico dela), o custo do dia é
   rateado entre os anúncios com venda por publicidade, como antes. */
async function onAdsFee(file) {
  S.ui.msg4 = '';
  try {
    const sheets = await readFile(file); let fee = null;
    for (const sh of sheets) { fee = parseAdsFee(sh.m); if (fee) break; }
    if (!fee) throw new Error('Esse arquivo não parece ser o relatório "Faturamento do Mercado Livre" (não achei as colunas "Detalhe" e "Valor da tarifa"). Em Faturamento › fatura › Relatórios, baixe "Faturamento do Mercado Livre".');
    const cost = {}; Object.keys(fee).forEach(f => { const d = dadd(f, -1); cost[d] = r2((cost[d] || 0) + fee[f]); });
    const days = Object.keys(cost).sort(); if (!days.length) throw new Error('O relatório não tem tarifa de publicidade (Product Ads) no período.');
    const apiSum = {}; (S.ads || []).forEach(a => { if (adsIsApi(a)) apiSum[a.day] = r2((apiSum[a.day] || 0) + a.cost); });
    const items = []; let total = 0, viaApi = 0, viaRateio = 0, sem = 0, ajTot = 0, ajMax = 0, ajDia = '';
    const zero = (id, day, lid, grp, camp) => ({ id, day, lid, cost: 0, clicks: 0, prints: 0, damt: 0, iamt: 0, dun: 0, iun: 0, camp, grp });
    days.forEach(d => {
      total += cost[d];
      if (apiSum[d] > 0) {   // a API cobre o dia: só o ajuste para a fatura
        const aj = r2(cost[d] - apiSum[d]); viaApi += cost[d]; ajTot += aj; if (Math.abs(aj) > Math.abs(ajMax)) { ajMax = aj; ajDia = d; }
        items.push([d + '|grp:ajuste', { ...zero(d + '|grp:ajuste', d, '', 'ajuste', 'ajuste'), cost: aj }]);
        return;
      }
      const adv = S.lines.filter(l => l.day === d && l.ads && !l.cancel && num(l.tot) > 0 && l.lid);
      const by = {}; adv.forEach(l => { const k = String(l.lid).toUpperCase(); const o = by[k] || (by[k] = { rev: 0, un: 0 }); o.rev += num(l.rev); o.un += num(l.units); });
      const ks = Object.keys(by), tr = ks.reduce((s, k) => s + by[k].rev, 0);
      viaRateio += cost[d];
      if (!ks.length || tr <= 0) { sem += cost[d]; items.push([d + '|grp:fatura', { ...zero(d + '|grp:fatura', d, '', 'fatura', 'fatura'), cost: cost[d] }]); return; }
      ks.forEach(k => { const c = r2(cost[d] * by[k].rev / tr); items.push([d + '|' + k, { ...zero(d + '|' + k, d, k, '', 'fatura'), cost: c, damt: r2(by[k].rev), dun: by[k].un }]); });
    });
    // reimportar muda a divisão (e corrige a importação antiga, que usava o dia do lançamento): linhas de fatura/ajuste que não existem mais viram custo 0 (nunca apaga)
    const novas = new Set(items.map(([id]) => id)), lo = days[0], hi = dadd(days[days.length - 1], 1);
    (S.ads || []).forEach(a => { if ((a.camp === 'fatura' || a.camp === 'ajuste') && a.day >= lo && a.day <= hi && (a.cost || a.damt) && !novas.has(adsRowId(a))) items.push([adsRowId(a), zero(adsRowId(a), a.day, a.lid || '', a.grp || '', a.camp)]); });
    const keep = new Map((S.ads || []).map(a => [adsRowId(a), a]));
    items.forEach(([id, row]) => { keep.set(id, rowToAds(row)); });
    S.ads = [...keep.values()];
    qUpMany('Ads', items);
    const rec = S.lines.filter(l => l.ads && days.includes(l.day) && num(l.tot) > 0).reduce((s, l) => s + num(l.rev), 0);
    S.ui.msg4 = `Fatura lida: ${days.length} dia(s) de consumo (${dbry(days[0])} a ${dbry(days[days.length - 1])}), total ${brl(total)} (a tarifa é lançada no dia seguinte ao consumo).\n`
      + (viaApi ? `${brl(viaApi)} em dias que a API cobre: custo por anúncio mantido da API; ajuste total de ${brl(ajTot)} para bater com a fatura${ajMax ? ` (maior em ${dbry(ajDia)}: ${brl(ajMax)})` : ''}.\n` : '')
      + (viaRateio ? `${brl(viaRateio)} em dias sem dados da API: repartido nos anúncios com venda por publicidade (receita atribuída ${brl(rec)}, ACOS ${rec > 0 ? pc(viaRateio / rec) : '—'}).` : '') + (sem ? `\n${brl(sem)} em dias sem venda por publicidade ficaram como custo sem anúncio.` : '');
    cacheSave();
  } catch (e) { S.ui.msg4 = e.message; }
  render(true);
}
async function onCatalog(file) {
  S.ui.err3 = ''; S.ui.catPreview = null; S.ui.msg3 = '';
  try {
    const sheets = await readFile(file), items = [];
    for (const sh of sheets) {
      const h = sh.m.findIndex((r, i) => i < 12 && (r || []).some(c => /nome|produto|titulo|descri/.test(norm(c))));
      if (h < 0) continue;
      const H = sh.m[h].map(norm), ix = re => H.findIndex(c => re.test(c));
      const cn = ix(/nome|produto|titulo|descri/), cc = ix(/custo|compra|cmv/), cs = ix(/estoque|qtd|quantidade/);
      for (const r of sh.m.slice(h + 1)) {
        const name = String(r[cn] || '').trim(); if (!name) continue;
        const ids = (r.map(String).join(' ').match(/MLB[U]?\d+/gi) || []).map(s => s.toUpperCase());
        const it = { name, cost: cc >= 0 ? num(r[cc]) : null, stock: cs >= 0 ? num(r[cs]) : null, ids };
        it.p = S.products.find(p => ids.some(i => p.listings.includes(i)) || norm(p.name) === norm(name)) || null; items.push(it);
      }
    }
    if (!items.length) throw new Error('Não encontrei uma coluna de nome/produto nessa planilha.');
    S.ui.catPreview = { name: file.name, items };
  } catch (e) { S.ui.err3 = e.message; }
  render(true);
}
function bindDrops() {
  [['drop1', 'f1', onSales], ['drop2', 'f2', onRecv], ['drop3', 'f3', onCatalog], ['drop4', 'f4', onAdsFee]].forEach(([d, f, fn]) => {
    const dz = document.getElementById(d), fi = document.getElementById(f); if (!dz) return;
    fi.addEventListener('change', () => { if (fi.files[0]) fn(fi.files[0]); });
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => { const f0 = e.dataTransfer && e.dataTransfer.files[0]; if (f0) fn(f0); });
  });
}

/* ====================== exportar para Excel ====================== */
// planilha .xlsx com números de verdade (somáveis no Excel), datas dd/mm/aaaa e colunas com largura ajustada
function xlsxSheet(head, rows) {
  const ws = XLSX.utils.aoa_to_sheet([head].concat(rows));
  ws['!cols'] = head.map((h, i) => ({ wch: Math.min(48, Math.max(String(h).length, ...rows.slice(0, 400).map(r => String(r[i] == null ? '' : r[i]).length)) + 2) }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: head.length - 1 } }) };
  // formato de número: colunas em R$ com 2 casas e milhar; margens/ACOS/TACOS em porcentagem
  head.forEach((h, c) => {
    const z = /\(R\$\)/.test(h) ? '#,##0.00' : /margem|acos|tacos|%/i.test(h) ? '0.0%' : '';
    if (!z) return;
    for (let r = 1; r <= rows.length; r++) { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === 'n') cell.z = z; }
  });
  return ws;
}
function xlsxSave(name, sheets) {
  if (typeof XLSX === 'undefined') { alert_('A biblioteca de Excel não carregou. Verifique a conexão e recarregue a página.'); return; }
  const wb = XLSX.utils.book_new(); sheets.forEach(([nm, ws]) => XLSX.utils.book_append_sheet(wb, ws, nm));
  XLSX.writeFile(wb, name, { compression: true });
}
const sitText = x => x.bucket === 'ign' ? 'Ignorada (sem produto)' : x.bucket === 'perda' ? 'Cancelada/devolvida' : x.bucket === 'real' ? (x.isRecv ? 'Dinheiro liberado' : x.okd ? 'Concluída (OK)' : 'Concluída (30 dias)') : 'Prevista';
const fileTag = () => { const r = range(); return r[0] === r[1] ? r[0] : r[0] + '_a_' + r[1]; };
const pct4 = v => (v == null || !isFinite(v) ? '' : Math.round(v * 10000) / 10000);
function exportVendas() {
  const arr = filteredSales().slice().sort((a, b) => (a.day + (a.ts || '')).localeCompare(b.day + (b.ts || '')));
  const head = ['Data', 'Hora', 'N.º de venda', 'Produto', 'Anúncio', 'Título do anúncio', 'Forma de envio', 'Unidades', 'Receita (R$)', 'Tarifa ML (R$)', 'Frete líquido (R$)', 'Outros (R$)', 'Total do ML (R$)', 'Frete Flex a pagar (R$)', 'CMV (R$)', 'Imposto (R$)', 'Lucro (R$)', 'Margem s/ custo', 'Margem s/ venda', 'Situação', 'Libera em', 'Status no ML', 'Venda por publicidade', 'Atenção'];
  const rows = arr.map(x => [dbry(x.day), x.ts || '', x.id, x.pname, x.lid, x.title, x.modo, x.units, r2(x.rev), r2(-x.fee), r2(-(x.shp - x.shr)), r2(x.outros), r2(x.tot), x.flexPay ? r2(-x.flexPay) : 0, x.refunded ? 0 : r2(-x.cmv), x.refunded ? 0 : r2(-x.tax), r2(x.profit), x.refunded ? '' : pct4(x.mc), x.refunded ? '' : pct4(x.mv), sitText(x), dbry(x.rel), x.st, x.ads ? 'Sim' : 'Não', x.risk ? 'Sim' : '']);
  // resumo por dia, com o ADS do dia (mesma conta do Histórico)
  const HA = hasAds(), pad = HA ? adsByDay(range(), S.ui.vprod || undefined) : {}, g = {};
  arr.forEach(x => { (g[x.day] = g[x.day] || []).push(x); });
  if (HA && S.ui.vstatus === 'todos' && !S.ui.venv && !S.ui.q) Object.keys(pad).forEach(k => { if (!g[k]) g[k] = []; });
  const dh = ['Data', 'Dia', 'Vendas', 'Unidades', 'Faturamento (R$)', 'Lucro antes do ADS (R$)'].concat(HA ? ['ADS do dia (R$)', 'ADS % do faturamento', 'ADS % do lucro', 'Lucro final (R$)'] : []).concat(['Prejuízos (R$)']);
  const drows = Object.keys(g).sort().map(k => { const a = agg(g[k]), ad = r2(pad[k] || 0); return [dbry(k), wd(k), a.n, a.units, r2(a.rev), r2(a.net)].concat(HA ? [r2(-ad), a.rev > 0 ? pct4(ad / a.rev) : '', a.net > 0 ? pct4(ad / a.net) : '', r2(a.net - ad)] : []).concat([r2(-a.prej)]); });
  const A = agg(arr), ad = r2(sum(Object.keys(g), k => pad[k] || 0));
  drows.push(['Total', '', A.n, A.units, r2(A.rev), r2(A.net)].concat(HA ? [r2(-ad), A.rev > 0 ? pct4(ad / A.rev) : '', A.net > 0 ? pct4(ad / A.net) : '', r2(A.net - ad)] : []).concat([r2(-A.prej)]));
  xlsxSave('vendas_' + fileTag() + '.xlsx', [['Vendas', xlsxSheet(head, rows)], ['Por dia', xlsxSheet(dh, drows)]]);
  alert_(int(rows.length) + ' venda(s) exportada(s).');
}
function exportProdutos() {
  const r = range(), pm = {}, HA = hasAds(), apid = HA ? adsByPid(r) : {};
  E.filter(x => inR(x, r)).forEach(x => { const k = x.pid || '-'; (pm[k] = pm[k] || []).push(x); });
  Object.keys(apid).forEach(k => { if (!pm[k]) pm[k] = []; });
  const head = ['Produto', 'Anúncios', 'Vendas', 'Unidades', 'Faturamento (R$)', 'Tarifa ML (R$)', 'Frete líquido (R$)', 'CMV (R$)', 'Imposto (R$)', 'Lucro realizado (R$)', 'Lucro previsto (R$)', 'Perdas (R$)', 'Lucro líquido (R$)'].concat(HA ? ['ADS (R$)', 'Lucro final (R$)', 'ACOS', 'TACOS'] : []).concat(['Margem s/ custo', 'Margem s/ venda', 'Lucro por unidade (R$)', 'Custo unitário (R$)']);
  const rows = Object.entries(pm).map(([k, v]) => { const p = PBY[k], a = withAds(agg(v), HA ? adsAgg(r, k === '-' ? '' : k) : null); return { a, row: [p ? p.name : 'Sem produto', p ? p.listings.join(' ') : '', a.n, a.units, r2(a.rev), r2(-a.fee), r2(-a.ship), r2(-a.cmv), r2(-a.tax), r2(a.real), r2(a.prev), r2(-a.loss), r2(a.net)].concat(HA ? [r2(-a.ads), r2(a.final), pct4(a.acos), a.ads ? pct4(a.tacos) : ''] : []).concat([pct4(a.mc), pct4(a.mv), a.units ? r2(a.net / a.units) : '', p ? p.cost : '']) }; })
    .sort((x, y) => y.a.final - x.a.final).map(x => x.row);
  xlsxSave('lucro-por-produto_' + fileTag() + '.xlsx', [['Lucro por produto', xlsxSheet(head, rows)]]);
}

/* ====================== ações ====================== */
const findLine = id => S.lines.find(l => l.id === id);
const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
function saveManual(id) {
  const p = PBY[val('mp')], q = Math.max(1, Math.round(Number(val('mq')) || 1)), price = Number(val('mpr')) || 0, day = val('md');
  if (!p || !day || price <= 0) { S.ui.mErr = 'Informe produto, data e preço.'; alert_('Informe produto, data e preço unitário.'); return false; }
  const rev = r2(q * price), fee = r2(rev * (Number(val('mfp')) || 0) / 100 + (Number(val('mfx')) || 0)), shf = r2(Number(val('msh')) || 0), shr = r2(Number(val('msr')) || 0);
  const old = id && findLine(id);
  const l = Object.assign(old || { sku: '', uf: '', env: '', ads: 0, clm: 0, pack: 0, sur: 0, inst: 0, disc: 0, ref: 0, cancel: 0, lossExtra: 0, lossReason: '' },
    { id: id || 'M' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase(), day, ts: val('mt') || '', st: 'Venda manual', units: q, rev, fee, shr, shf, tot: r2(rev - fee - shf + shr), lid: p.listings[0] || '(manual)', title: p.name, price, manual: 1, note: val('mn') });
  if (!old) S.lines.push(l);
  pushLine(l); return true;
}
function alert_(msg) { S.ui.toast = msg; clearTimeout(alert_.t); alert_.t = setTimeout(() => { S.ui.toast = ''; const t = $('#toast'); if (t) t.hidden = true; }, 4000); const t = $('#toast'); if (t) { t.textContent = msg; t.hidden = false; } }
function copyText(txt, el) {
  const done = () => alert_('Copiado.');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => { if (el) { el.select(); } alert_('Selecione o texto e copie com Ctrl+C.'); });
  else { if (el) el.select(); alert_('Selecione o texto e copie com Ctrl+C.'); }
}
function setMoveKind(k) { S.ui.modal = Object.assign({}, S.ui.modal, { kind: k }); }
async function act(a, t) {
  const u = S.ui, id = t.dataset.id;
  switch (a) {
    case 'ui': u[t.dataset.k] = t.dataset.v; if (t.dataset.k === 'period' && t.dataset.v === 'custom' && !u.from) { u.from = dadd(E.anchor, -29); u.to = E.anchor; } break;
    case 'ok': { const on = !S.ok[id]; if (on) S.ok[id] = 1; else delete S.ok[id]; pushConfirm(id, 'ok', on); break; }
    case 'fullscreen': { const el = $('.rz'); if (document.fullscreenElement) document.exitFullscreen(); else if (el && el.requestFullscreen) el.requestFullscreen(); return; }
    case 'okday': E.filter(x => x.day === t.dataset.k && x.bucket === 'prev').forEach(x => { S.ok[x.id] = 1; pushConfirm(x.id, 'ok', true); }); break;
    case 'more': u.more[t.dataset.k] = 1; break;
    case 'day': u.open[t.dataset.k] = u.open[t.dataset.k] ? 0 : 1; break;
    case 'pday': u.openP[t.dataset.k] = u.openP[t.dataset.k] ? 0 : 1; break;
    case 'hidep': u.hid = Object.assign({}, u.hid, { [id]: 1 }); break;
    case 'showp': { const h = Object.assign({}, u.hid); delete h[id]; u.hid = h; break; }
    case 'showall': u.hid = {}; break;
    case 'pick': u.prod = u.prod === id ? '' : id; break;
    case 'spick': u.sprod = id; break;
    case 'goprod': u.prod = id; break;
    case 'vloss': u.vstatus = 'perda'; break;
    case 'theme': { const cur = document.documentElement.getAttribute('data-theme'); const dark = cur ? cur === 'dark' : !matchMedia('(prefers-color-scheme: light)').matches; document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark'); try { localStorage.setItem('pml.theme', dark ? 'light' : 'dark'); } catch (_) { /* ignora */ } drawCharts(); return; }
    case 'newprod': { const p = Object.assign(newProduct('Novo produto'), { archived: 3 }); S.products.push(p); pushProduct(p); break; }
    case 'archive': { const p = PBY[id]; if (p) { p.archived = isArch(p) ? 3 : 1; pushProduct(p); } break; }
    case 'pdel': u.modal = { type: 'pdel', id }; break;
    case 'dopdel': {
      const p = PBY[id]; if (!p) { u.modal = null; break; }
      S.moves.filter(m => m.pid === id).forEach(m => qDel('Movimentos', m.id));
      S.moves = S.moves.filter(m => m.pid !== id);
      const ign = new Set(S.cfg.ignoreL || []); p.listings.filter(realListing).forEach(l => ign.add(l)); S.cfg.ignoreL = [...ign]; pushCfg();
      S.products = S.products.filter(q => q.id !== id); qDel('Produtos', id);
      if (u.kprod === id) u.kprod = ''; if (u.sprod === id) u.sprod = '';
      u.modal = null; alert_('Produto excluído.'); break;
    }
    case 'kardex': u.kprod = u.kprod === id || !id ? '' : id; break;
    case 'move': u.modal = { type: 'move', pid: id, kind: 'compra' }; break;
    case 'mvt': setMoveKind(t.dataset.k); break;
    case 'fmove': u.modal = { type: 'move', pid: id, kind: t.dataset.k || 'f_envio' }; break;
    case 'savemove': {
      const p = PBY[id], k = (u.modal && u.modal.kind) || 'compra', q = Number(val('vq')), d = val('vd') || TODAY;
      const anyQty = k === 'ajuste', zeroOk = k === 'contagem' || k === 'f_contagem';
      if (!p || !isFinite(q) || val('vq') === '' || (!anyQty && !zeroOk && q <= 0) || (zeroOk && q < 0)) { alert_('Informe uma quantidade válida.'); return; }
      const s0 = stockOf(p), vn = val('vn'), out = [];
      const mk = (type, qty, cost, note) => ({ id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), pid: id, date: d, type, qty, cost: cost || 0, note: note || '' });
      const cost = k === 'compra' || k === 'f_compra' ? Number(val('vc')) || 0 : 0;
      if (k === 'contagem') {
        const qty = q - s0.casa; if (qty === 0) { alert_('A contagem já bate com o saldo da casa. Nada a ajustar.'); return; }
        out.push(mk('ajuste', qty, 0, 'contagem física de ' + q + ' un.' + (vn ? ' · ' + vn : '')));
      } else if (k === 'f_contagem') {
        if (!s0.usesFull) { // primeira contagem do Full: ou as unidades já estavam contadas na casa (vira envio) ou são extras
          const src = ((document.querySelector('input[name="fsrc"]:checked') || {}).value) || 'casa';
          const note = 'início do controle do Full: ' + q + ' un.' + (src === 'casa' ? ' (já contadas na casa)' : ' (unidades à parte)') + (vn ? ' · ' + vn : '');
          out.push(src === 'casa' && q > 0 ? mk('full_envio', q, 0, note) : mk('full_ajuste', q, 0, note));
        } else {
          const qty = q - s0.full; if (qty === 0) { alert_('A contagem já bate com o saldo do Full. Nada a ajustar.'); return; }
          out.push(mk('full_ajuste', qty, 0, 'contagem física de ' + q + ' un. no Full' + (vn ? ' · ' + vn : '')));
        }
      } else if (k === 'f_envio') {
        if (q > s0.casa && !confirm('A casa tem só ' + int(s0.casa) + ' un. no saldo. Enviar ' + int(q) + ' mesmo assim? (o saldo da casa ficará negativo)')) return;
        out.push(mk('full_envio', q, 0, vn));
      } else if (k === 'f_retorno') out.push(mk('full_retorno', q, 0, vn));
      else if (k === 'f_compra') out.push(mk('full_compra', q, cost, vn));
      else if (k === 'f_perda') out.push(mk('full_perda', -Math.abs(q), 0, vn));
      else if (k === 'perda') out.push(mk('perda', -Math.abs(q), 0, vn));
      else out.push(mk(k, q, cost, vn));
      out.forEach(m => { S.moves.push(m); pushMove(m); });
      if ((k === 'compra' || k === 'f_compra') && cost > 0 && $('#vu') && $('#vu').checked && p.cost !== cost) { p.cost = cost; pushProduct(p); }
      u.modal = null; break;
    }
    case 'delmove': S.moves = S.moves.filter(m => m.id !== id); qDel('Movimentos', id); break;
    case 'usecmp': { const p = PBY[id], s = stockOf(p); const w = sum(s.buys, m => m.qty * m.cost) / (sum(s.buys, m => m.qty) || 1); if (w > 0) { p.cost = r2(w); pushProduct(p); } break; }
    case 'sale': u.modal = { type: 'sale', id }; break;
    case 'newmanual': u.modal = { type: 'manual', id: '' }; break;
    case 'mmanual': u.modal = { type: 'manual', id }; break;
    case 'savemanual': if (!saveManual(id)) return; u.modal = null; break;
    case 'mrefund': u.modal = { type: 'refund', id }; break;
    case 'dorefund': { const l = findLine(id); if (l) { l.cancel = 1; l.lossExtra = Math.max(0, Number(val('rx')) || 0); l.lossReason = val('rr'); pushLine(l); } u.modal = null; break; }
    case 'unrefund': { const l = findLine(id); if (l) { l.cancel = 0; l.lossExtra = 0; l.lossReason = ''; pushLine(l); } u.modal = null; break; }
    case 'mdelete': u.modal = { type: 'delete', id }; break;
    case 'dodelete': { const l = findLine(id); if (l && l.manual) { S.lines = S.lines.filter(v => v.id !== id); qDel('Vendas', id); } u.modal = null; break; }
    case 'closemodal': u.modal = null; break;
    case 'doimport': {
      const pv = u.preview; if (!pv) return;
      const m = new Map(S.lines.map(l => [l.id, l])), changed = [];
      pv.lines.forEach(n => { const o = m.get(n.id); const row = Object.assign({}, n, o ? { manual: o.manual, cancel: o.cancel, lossExtra: o.lossExtra, lossReason: o.lossReason, note: o.note, _u: o._u } : { manual: 0, cancel: 0, lossExtra: 0, lossReason: '', note: '' });
        if (!o || SAME_F.some(k => String(o[k]) !== String(row[k]))) { m.set(n.id, row); changed.push(row); } });
      S.lines = [...m.values()]; S.source = pv.name; S.importedAt = new Date().toLocaleString('pt-BR');
      qUpMany('Vendas', changed.map(l => [l.id, lineToRow(l)]));
      const impAt = new Date().toISOString();
      qUp('Importacoes', impAt, { at: impAt, file: pv.name, novas: pv.novas, atualizadas: pv.mudou, linhas: pv.lines.length });
      u.msg1 = `Importação concluída: ${pv.novas} nova(s) e ${pv.mudou} atualizada(s).` + (hasConn() ? ' Salvando na planilha…' : ''); u.preview = null; break;
    }
    case 'cancelimport': u.preview = null; break;
    case 'docat': {
      const pv = u.catPreview; if (!pv) return; let nw = 0, up = 0;
      pv.items.forEach(it => {
        let p = it.p;
        if (!p) { p = newProduct(it.name); S.products.push(p); nw++; } else up++;
        if (it.cost != null && it.cost > 0) p.cost = it.cost; if (it.stock != null) p.stock = it.stock;
        it.ids.forEach(i => { if (!p.listings.includes(i)) { S.products.forEach(q => { q.listings = q.listings.filter(x => x !== i); }); p.listings.push(i); } S.cfg.ignoreL = (S.cfg.ignoreL || []).filter(x => x !== i); });
        pushProduct(p);
      });
      S.products.forEach(pushProduct); pushCfg(); u.msg3 = `${nw} produto(s) criado(s) e ${up} atualizado(s).`; u.catPreview = null; break;
    }
    case 'cancelcat': u.catPreview = null; break;
    case 'reset': if (DEMO) { try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* ignora */ } location.reload(); return; } break;
    case 'clearcache': try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* ignora */ } location.reload(); return;
    case 'calcmode': u.calc.mode = t.dataset.v; break;
    case 'fix6': u.calc.fixed = 6; break;
    /* conexão com a planilha */
    case 'gentoken': u.tok = randomToken(); { const e = $('#ctok'); if (e) e.value = u.tok; } break;
    case 'csave': {
      const tok = (val('ctok') || '').trim(), url = (val('curl') || '').trim();
      if (!tok) { alert_('Gere ou informe o token.'); return; }
      Cloud.conn = { url, token: tok }; lsSet('pml.conn', Cloud.conn); u.tok = ''; u.ctest = null; Cloud.loaded = false;
      render(true); await runTest(true); return;
    }
    case 'cforget': Cloud.conn = { url: '', token: '' }; lsSet('pml.conn', Cloud.conn); Cloud.loaded = false; Cloud.status = 'off'; Cloud.err = ''; break;
    case 'ctest': render(true); await runTest(false); return;
    case 'csync': if (hasConn()) { setStatus('syncing'); if (Cloud.loaded) await cloudFlush(true); if (await cloudLoad({ force: false })) alert_('Sincronizado.'); } render(true); return;
    case 'cupload': {
      // nunca envia sem ter lido a planilha antes: senão uma cópia antiga deste navegador sobrescreveria a planilha
      if (!hasConn()) { alert_('Conecte a planilha primeiro (token e URL).'); return; }
      if (!Cloud.loaded) { const r = await cloudLoadFirst(); if (!Cloud.loaded) { alert_(r); return; } }
      qUpMany('Vendas', S.lines.map(l => [l.id, lineToRow(l)])); S.products.forEach(pushProduct); S.moves.forEach(pushMove); Object.keys(S.ok).forEach(i => pushConfirm(i, 'ok', true)); Object.keys(S.recv).forEach(i => pushConfirm(i, 'recv', true)); Object.keys(S.auto).forEach(i => { if (!S.ok[i] && !S.recv[i]) pushConfirm(i, 'auto', true); }); pushCfg();
      await cloudFlush(true); render(true); return;
    }
    case 'copylink': copyText(accessLink(), $('#alink')); return;
    case 'pastelink': {
      const v = ($('#plink') || {}).value || '';
      if (!useAccessLink(v)) { alert_('Esse não parece um link de acesso. Copie de novo em um navegador já conectado: Planilha → "Copiar link de acesso".'); return; }
      location.hash = '#visao-geral'; location.reload(); return;
    }
    case 'login': {
      const pw = ($('#psenha') || {}).value || ''; if (!pw || u.loginBusy) return;
      u.loginErr = ''; u.loginBusy = true; render(true);
      try {
        const j = await apiLogin(pw); lsSet('pml.sess', { s: j.session, exp: j.exp }); Cloud.sess = j.session;
        u.loginBusy = false; setStatus('syncing'); render(true);
        await cloudLoadFirst(); render(true); mlFinish(); mlLoad();
      } catch (e) { u.loginBusy = false; u.loginErr = e.message; render(true); setTimeout(() => { const i = $('#psenha'); if (i) i.focus(); }, 0); }
      return;
    }
    case 'logout': dropSession(); Cloud.conn = { url: '', token: '' }; try { localStorage.removeItem('pml.conn'); } catch (e) { /* ignora */ } location.hash = '#visao-geral'; location.reload(); return;
    case 'retryload': setStatus('syncing'); render(true); await cloudLoadFirst(); render(true); return;
    case 'dismissmsg': S.syncMsg = ''; break;
    case 'genportal': { const pw = (($('#npw') || {}).value || '').trim(); if (pw.length < 6) { alert_('Use uma senha com pelo menos 6 caracteres.'); return; } u.portal = await portalHash(pw); break; }
    /* Mercado Livre: publicidade (ADS) */
    case 'mlsave': {
      const cid = (val('mlcid') || '').trim(), sec = (val('mlsec') || '').trim();
      if (!/^\d{6,20}$/.test(cid)) { alert_('O ID do aplicativo tem só números (veja em developers.mercadolivre.com.br › Meus aplicativos).'); return; }
      await mlCall({ action: 'mlSetup', clientId: cid, secret: sec, redirect: mlRedirect() }, 'Chaves salvas no script da planilha.'); { const e = $('#mlsec'); if (e) e.value = ''; } return;
    }
    case 'mlconnect': {
      const j = await mlCall({ action: 'mlAuthUrl' }); if (j && j.url) location.href = j.url; return;
    }
    case 'mlsync': {
      S.ml = Object.assign({}, S.ml, { syncing: true }); render(true);
      const j = await mlCall({ action: 'adsSync', full: t.dataset.v === 'full' });
      if (S.ml) S.ml.syncing = false;
      if (j) { await cloudLoad({ force: false }); alert_(`ADS sincronizado: ${j.days} dia(s), ${j.rows} linha(s)` + (j.partial ? '. Falta parte do histórico: clique de novo para continuar.' : '.')); }
      render(true); return;
    }
    case 'mldisc': await mlCall({ action: 'mlDisconnect' }, 'Mercado Livre desconectado. Os custos de ADS já sincronizados continuam na planilha.'); return;
    case 'reload': location.reload(); return;
    case 'xlsvendas': exportVendas(); return;
    case 'xlsprod': exportProdutos(); return;
    case 'copyscript': copyText(scriptWithToken(), $('#gs')); return;
    default: return;
  }
  cacheSave(); render(true);
}
// chamadas da integração com o Mercado Livre (vão ao script da planilha, que guarda as chaves)
const mlRedirect = () => location.origin + '/painel/';
async function mlCall(body, okMsg) {
  try {
    const j = await api('', body);
    if (j.status) S.ml = j.status; else if ('configured' in j) S.ml = j;
    if (okMsg) alert_(okMsg);
    render(true); return j;
  } catch (e) {
    S.ml = Object.assign({}, S.ml || {}, { syncing: false, callErr: e.message }); alert_(e.message); render(true); return null;
  }
}
async function mlLoad() { if (mlLoad.busy || DEMO || !Cloud.loaded) return; mlLoad.busy = true; try { const j = await api('', { action: 'mlStatus' }); S.ml = j; } catch (e) { S.ml = { callErr: e.message }; } mlLoad.busy = false; render(true); }
// volta da tela de autorização do Mercado Livre: /painel/?code=...&state=...
const ML_RET = (() => {
  const q = new URLSearchParams(location.search); if (!q.has('code') && !q.has('error')) return null;
  const r = { code: q.get('code') || '', state: q.get('state') || '', error: q.get('error_description') || q.get('error') || '' };
  history.replaceState(null, '', location.pathname + '#planilha'); return r;
})();
async function mlFinish() {
  if (!ML_RET || ML_RET.done || !Cloud.loaded) return; ML_RET.done = true;
  if (ML_RET.error || !ML_RET.code) { alert_('O Mercado Livre não autorizou: ' + (ML_RET.error || 'sem código')); return; }
  const j = await mlCall({ action: 'mlCode', code: ML_RET.code, state: ML_RET.state }, 'Mercado Livre conectado! Buscando o custo de ADS…');
  if (j && j.connected) await act('mlsync', { dataset: {} });
}
async function runTest(thenLoad) {
  const msg = []; let ok = true;
  try {
    const p = await api('ping'); msg.push('Conexão com o Apps Script: ok (versão ' + p.version + ').');
    const s = await api('selftest'); msg.push(s.ok ? 'Gravar, ler e apagar na planilha: ok.' : 'Autoteste falhou: ' + JSON.stringify(s)); ok = !!s.ok;
    if (ok && thenLoad) { const had = S.lines.length; const r = await cloudLoadFirst(); msg.push(r); }
  } catch (e) { ok = false; msg.push(e.message); setStatus('error', e.message); }
  S.ui.ctest = { ok, msg }; render(true);
}
async function cloudLoadFirst() {
  const local = { lines: S.lines.length, products: S.products.length };
  const ok = await cloudLoad({ force: true });
  if (!ok) return 'Não consegui ler os dados da planilha: ' + Cloud.err;
  startPolling();
  return S.lines.length || S.products.length ? `Dados carregados da planilha: ${S.lines.length} vendas, ${S.products.length} produtos.` + (Cloud.unsynced ? ' Os dados que estavam só neste navegador foram mantidos; use "Enviar dados deste navegador" para gravá-los.' : '') : (local.lines ? 'Planilha vazia. Use "Enviar dados deste navegador" para gravar o que você já tem aqui.' : 'Planilha vazia e pronta para receber a primeira importação.');
}

/* ====================== eventos ====================== */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  if (t.dataset.act === 'closemodal' && t.classList.contains('ov') && e.target !== t) return;
  if (t.tagName === 'INPUT' && t.type !== 'checkbox') return;
  act(t.dataset.act, t);
});
document.addEventListener('change', e => {
  const t = e.target.closest('[data-bind]'); if (!t) return;
  const b = t.dataset.bind, v = t.value, u = S.ui, p = t.dataset.id && PBY[t.dataset.id];
  switch (b) {
    case 'vprod': u.vprod = v; break;
    case 'venv': u.venv = v; break;
    case 'adsin': { u.adsIn = u.adsIn || {}; u.adsIn[t.dataset.id] = Math.max(0, +v || 0); break; }
    case 'adsx': u.adsX = v === '' ? '' : Math.max(0, +v || 0); break;
    case 'adsm': u.adsM = v === '' ? '' : Math.max(1, +v || 1); break;
    case 'from': u.from = v; break;
    case 'to': u.to = v; break;
    case 'showArch': u.showArch = t.checked; break;
    case 'pname': if (p) { p.name = v.trim() || p.name; pushProduct(p); } break;
    case 'pcost': if (p) { p.cost = Math.max(0, +v || 0); pushProduct(p); } break;
    case 'pstock': if (p) { p.stock = +v || 0; pushProduct(p); } break;
    case 'pflex': if (p && v !== '' && isFinite(+v) && +v >= 0) { // contagem do Flex (casa) digitada direto na tabela
      const q = Math.round(+v), diff = q - stockOf(p).casa;
      if (diff) { const m = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), pid: p.id, date: TODAY, type: 'ajuste', qty: diff, cost: 0, note: 'contagem do Flex (casa): ' + q + ' un.' }; S.moves.push(m); pushMove(m); }
    } break;
    case 'pflexon': case 'pfullon': if (p) { const k = b === 'pflexon' ? 'noFlex' : 'noFull', set = new Set(S.cfg[k] || []); if (t.checked) set.delete(p.id); else set.add(p.id); S.cfg[k] = [...set]; pushCfg(); } break;
    case 'pmin': if (p) { p.min = Math.max(0, +v || 0); pushProduct(p); } break;
    case 'pevery': if (p) { p.every = Math.max(0, +v || 0); pushProduct(p); } break;
    case 'plead': if (p) { p.lead = Math.max(0, +v || 0); pushProduct(p); } break;
    case 'pcover': if (p) { p.cover = Math.max(0, +v || 0); pushProduct(p); } break;
    case 'relink': { const l = t.dataset.l, to = PBY[v], touched = new Set(); S.products.forEach(q => { if (q.listings.includes(l)) { q.listings = q.listings.filter(x => x !== l); touched.add(q); } }); if (to) { to.listings.push(l); touched.add(to); } touched.forEach(pushProduct);
      const ign = new Set(S.cfg.ignoreL || []); if (to) ign.delete(l); else if (realListing(l)) ign.add(l); S.cfg.ignoreL = [...ign]; pushCfg(); break; }
    case 'calc': u.calc[t.dataset.k] = t.type === 'number' ? (v === '' ? '' : +v) : v; break;
    case 'calcprod': { const q = PBY[v]; if (q) { const L = E.filter(x => x.pid === q.id && !x.refunded), au = sum(L, x => x.units) || 1; u.calc.buy = q.cost; u.calc.ship = r2(sum(L, x => x.shf - x.shr) / au); u.calc.sale = r2(sum(L, x => x.rev) / au); } break; }
    case 'cfg_tax': S.cfg.tax = Math.max(0, +v || 0); pushCfg(); break;
    case 'cfg_flexCost': S.cfg.flexCost = Math.max(0, +v || 0); pushCfg(); break;
    case 'cfg_capital': S.cfg.capital = Math.max(0, +v || 0); pushCfg(); break;
    case 'cfg_win': S.cfg.win = +v || 30; pushCfg(); break;
    case 'cfg_lead': S.cfg.lead = Math.max(1, +v || 15); pushCfg(); break;
    case 'cfg_leadFull': S.cfg.leadFull = Math.max(1, +v || 10); pushCfg(); break;
    case 'cfg_alertFlex': S.cfg.alertFlex = Math.max(1, +v || 5); pushCfg(); break;
    case 'cfg_alertFull': S.cfg.alertFull = Math.max(0, +v || 0); pushCfg(); break;
    case 'cfg_coverFull': S.cfg.coverFull = Math.max(1, +v || 21); pushCfg(); break;
    case 'cfg_cover': S.cfg.cover = Math.max(1, +v || 30); pushCfg(); break;
    case 'cfg_service': S.cfg.service = +v || 95; pushCfg(); break;
    case 'lossShip': S.cfg.lossShip = v === '1'; pushCfg(); break;
    case 'banned': S.cfg.banned = v.split('\n').map(s => s.trim()).filter(Boolean); pushCfg(); break;
    case 'ctok': u.tok = v.trim(); return;
    case 'curl': return;
    default: return;
  }
  cacheSave(); render(true);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset && t.dataset.bind === 'q') { S.ui.q = t.value; clearTimeout(window.__qt); window.__qt = setTimeout(() => { const pos = t.selectionStart; cacheSave(); render(true); const n = $('#q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 220); }
  if (t.closest && t.closest('#modal') && S.ui.modal && S.ui.modal.type === 'manual') {
    if ((t.id === 'mfp' || t.id === 'mfx') && $('#mft')) $('#mft').value = 'custom';
    manualPreview();
  }
});
addEventListener('hashchange', () => { if (/^#acesso=/.test(location.hash)) { takeAccessLink(); location.reload(); return; } render(); });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { drawCharts(); fitTables(); }, 120); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { cacheSave(); if (pendingCount()) cloudFlush(); } });
addEventListener('pagehide', () => cacheSave());
addEventListener('beforeunload', e => { if (hasConn() && pendingCount()) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.ui.modal) { S.ui.modal = null; render(true); } });
try { const th = localStorage.getItem('pml.theme'); if (th) document.documentElement.setAttribute('data-theme', th); } catch (e) { /* ignora */ }

/* ====================== partida ====================== */
function accessLink() { return location.origin + location.pathname + '#acesso=' + btoa(unescape(encodeURIComponent(JSON.stringify({ u: Cloud.conn.url, t: Cloud.conn.token })))); }
// abre o painel já conectado: o link (gerado em um navegador conectado) traz URL e token no fragmento (#), que não vai para o servidor
function useAccessLink(text) {
  const m = String(text || '').match(/#acesso=([A-Za-z0-9+/=]+)/); if (!m) return false;
  try {
    const o = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    if (!o || !o.t) return false;
    Cloud.conn = { url: String(o.u || ''), token: String(o.t) }; lsSet('pml.conn', Cloud.conn);
    try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* ignora */ } // a cópia local antiga é descartada: a planilha é a fonte da verdade
    cacheSave.off = true; // e não volta a ser gravada ao recarregar a página (pagehide)
    return true;
  } catch (e) { return false; }
}
function takeAccessLink() {
  if (!/^#acesso=/.test(location.hash)) return false;
  const ok = useAccessLink(location.hash);
  history.replaceState(null, '', location.pathname + '#visao-geral');
  return ok;
}
// versão nova publicada: a página se atualiza sozinha (depois de gravar o que está pendente e sem atrapalhar uma digitação)
async function checkBuild() {
  if (DEMO) return;
  if (S.newBuild) { autoUpdate(); return; }
  try {
    const t = await (await fetch(location.pathname, { cache: 'no-store' })).text(), m = t.match(/const BUILD = "([^"]+)"/);
    if (m && m[1] !== BUILD) { S.newBuild = m[1]; render(true); autoUpdate(); }
  } catch (e) { /* sem rede: tenta depois */ }
}
function autoUpdate() {
  const ae = document.activeElement, typing = !document.hidden && ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.id !== 'q';
  if (pendingCount() || Cloud.busy || Cloud.loading || S.ui.modal || S.ui.preview || typing) { if (pendingCount()) cloudFlush(); clearTimeout(autoUpdate.t); autoUpdate.t = setTimeout(autoUpdate, 4000); return; }
  location.reload();
}
setInterval(checkBuild, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkBuild(); checkRemote(); } });
addEventListener('focus', () => { checkBuild(); checkRemote(); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'psenha') { e.preventDefault(); act('login', e.target); } });
(async function boot() {
  const linked = !DEMO && takeAccessLink();
  const had = linked ? false : cacheLoad();
  if (DEMO && !had) {
    S.lines = parseMatrix([RAW.header, ...RAW.rows]).map(l => Object.assign(l, { manual: 0, cancel: 0, lossExtra: 0, lossReason: '', note: '' }));
    S.products = SEED.products.map(p => Object.assign({ lead: 0, cover: 0, archived: 0 }, p)); S.cfg.tax = SEED.tax; S.source = 'exemplo (planilha de 01/12)';
  }
  S.lines.forEach(l => { NUMF.forEach(k => { if (typeof l[k] !== 'number') l[k] = 0; }); STRF.forEach(k => { if (typeof l[k] !== 'string') l[k] = l[k] == null ? '' : String(l[k]); }); });
  if (!DEMO && hasConn()) setStatus('syncing');
  render();
  if (!DEMO && !hasConn()) { S.ui.modo = await apiModo(); render(true); const i = $('#psenha'); if (i) i.focus(); }
  if (hasConn()) { await cloudLoadFirst(); startPolling(); render(true); if (Cloud.loaded) { cloudFlush(); mlFinish(); mlLoad(); } }
})();
