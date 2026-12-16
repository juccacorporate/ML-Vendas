/* ====================== estado, cache local e banco de dados (Google Sheets) ====================== */
const DEMO = RAW != null; // build de demonstração: dados de exemplo embutidos e sem planilha
const CACHE_KEY = DEMO ? 'pml.demo.v2' : 'pml.cache.v2';
const NUMF = ['units', 'rev', 'sur', 'inst', 'fee', 'shr', 'shf', 'disc', 'ref', 'tot', 'price', 'ads', 'clm', 'pack', 'manual', 'cancel', 'lossExtra'];
const STRF = ['id', 'day', 'ts', 'st', 'sku', 'lid', 'title', 'uf', 'env', 'ship', 'lossReason', 'note'];
const defaultCfg = () => ({ tax: 4, lossShip: true, capital: 500, lead: 15, cover: 30, service: 95, win: 30, banned: [], ignoreL: [], noFlex: [], noFull: [], pmodel: 0, flexCost: 0, leadFull: 10, coverFull: 21, alertFlex: 5, alertFull: 5 });
// archived: 0 ativo · 1 arquivado por você · 2 arquivado automático (sem venda há mais de ARCH_DAYS dias) · 3 reativado por você
const isArch = p => p.archived === 1 || p.archived === 2;
let S = {
  lines: [], products: [], moves: [], ok: {}, recv: {}, auto: {}, cfg: defaultCfg(), importedAt: null, source: '', ads: [], ml: null,
  ui: { route: 'visao', period: '30d', from: '', to: '', margin: 'custo', metric: 'lucro', chart: 'dia', prod: '', q: '', vstatus: 'todos', vprod: '', venv: '',
    open: {}, openP: {}, hid: {}, more: {}, kprod: '', sprod: '', modal: null, showArch: false, srt: 'urgencia', stab: 'geral' }
};
const PERSIST_UI = ['route', 'period', 'from', 'to', 'margin', 'metric', 'chart', 'vstatus', 'srt', 'showArch', 'stab', 'hid'];

/* ---------- normalização de linhas vindas da planilha ---------- */
function rowToLine(r) {
  const o = {};
  STRF.forEach(k => { o[k] = r[k] == null ? '' : String(r[k]); });
  NUMF.forEach(k => { const n = typeof r[k] === 'number' ? r[k] : parseFloat(String(r[k] == null ? '' : r[k]).replace(',', '.')); o[k] = isFinite(n) ? n : 0; });
  o._u = String(r.updatedAt || ''); // versão da linha na planilha (trava de conflito)
  return o;
}
const lineToRow = l => { const o = {}; STRF.concat(NUMF).forEach(k => { o[k] = l[k] == null ? (NUMF.includes(k) ? 0 : '') : l[k]; }); return o; };
const numv = (v, d = 0) => { const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : d; };
function rowToProduct(r) {
  return { id: String(r.id), key: String(r.key || ''), name: String(r.name || 'Produto'), cost: numv(r.cost), stock: numv(r.stock), min: numv(r.min, 5), every: numv(r.every),
    lead: numv(r.lead), cover: numv(r.cover), listings: String(r.listings || '').split('|').map(s => s.trim()).filter(Boolean), archived: Math.max(0, Math.min(3, Math.round(numv(r.archived)))), _u: String(r.updatedAt || '') };
}
const productToRow = p => ({ id: p.id, key: p.key || '', name: p.name, cost: p.cost, stock: p.stock, min: p.min, every: p.every || 0, lead: p.lead || 0, cover: p.cover || 0, listings: p.listings.join('|'), archived: p.archived || 0 });
const rowToMove = r => ({ id: String(r.id), pid: String(r.pid), date: String(r.date || '').slice(0, 10), type: String(r.type || 'compra'), qty: numv(r.qty), cost: numv(r.cost), note: String(r.note || ''), _u: String(r.updatedAt || '') });
// publicidade (aba Ads, preenchida só pela sincronia do Mercado Livre no script): custo por anúncio e dia
const rowToAds = r => ({ day: String(r.day || '').slice(0, 10), lid: String(r.lid || '').toUpperCase(), cost: numv(r.cost), clicks: numv(r.clicks), prints: numv(r.prints), damt: numv(r.damt), iamt: numv(r.iamt), dun: numv(r.dun), iun: numv(r.iun), camp: String(r.camp || ''), grp: String(r.grp || '') });
const moveToRow = m => ({ id: m.id, pid: m.pid, date: m.date, type: m.type, qty: m.qty, cost: m.cost, note: m.note || '' });
function rowsToCfg(rows) {
  const c = defaultCfg();
  rows.forEach(({ key, value }) => {
    if (['tax', 'capital', 'lead', 'cover', 'service', 'win', 'pmodel', 'flexCost', 'leadFull', 'coverFull', 'alertFlex', 'alertFull'].includes(key)) c[key] = numv(value, c[key]);
    else if (key === 'ignoreL') { try { const a = JSON.parse(value); if (Array.isArray(a)) c.ignoreL = a.map(String); } catch (e) { /* ignora */ } }
    else if (key === 'noFlex' || key === 'noFull') { try { const a = JSON.parse(value); if (Array.isArray(a)) c[key] = a.map(String); } catch (e) { /* ignora */ } }
    else if (key === 'lossShip') c.lossShip = !(String(value) === '0' || String(value) === 'false');
    else if (key === 'banned') { try { const a = JSON.parse(value); if (Array.isArray(a)) c.banned = a.map(String); } catch (e) { /* ignora */ } }
  });
  return c;
}
const cfgToKv = c => ({ tax: c.tax, capital: c.capital, lead: c.lead, cover: c.cover, service: c.service, win: c.win, lossShip: c.lossShip ? 1 : 0, banned: JSON.stringify(c.banned), ignoreL: JSON.stringify(c.ignoreL || []), noFlex: JSON.stringify(c.noFlex || []), noFull: JSON.stringify(c.noFull || []), pmodel: c.pmodel || 0, flexCost: c.flexCost || 0, leadFull: c.leadFull || 10, coverFull: c.coverFull || 21, alertFlex: c.alertFlex || 5, alertFull: c.alertFull || 5 });

/* ---------- cache local: só na demonstração ----------
   Na versão publicada, vendas/produtos/movimentos NUNCA ficam guardados no navegador: toda abertura lê a planilha,
   então não existe "cópia antiga" para mostrar números errados ou sobrescrever o banco. Só as preferências de tela
   (período, filtros) ficam em pml.ui. */
// Na fila, vendas/produtos/movimentos são guardados só pela chave: a linha é refeita a partir do estado ao abrir
// (senão o cache dobra de tamanho e estoura o limite do navegador em planilhas grandes).
const REF_T = { Vendas: () => S.lines, Produtos: () => S.products, Movimentos: () => S.moves };
function packQueue(q) { const o = {}; Object.entries(q).forEach(([k, e]) => { o[k] = e.op === 'upsert' && REF_T[e.t] ? { t: e.t, op: e.op, key: e.key, ref: 1 } : e; }); return o; }
function unpackQueue(q) {
  const o = {}, idx = {};
  Object.entries(q || {}).forEach(([k, e]) => {
    if (!e.ref) { o[k] = e; return; }
    const m = idx[e.t] || (idx[e.t] = new Map(REF_T[e.t]().map(x => [String(x.id), x])));
    const x = m.get(String(e.key)); if (!x) return;
    o[k] = { t: e.t, op: 'upsert', key: e.key, row: e.t === 'Vendas' ? lineToRow(x) : e.t === 'Produtos' ? productToRow(x) : x };
  });
  return o;
}
function cacheSave() {
  clearTimeout(cacheSave.t); cacheSave.t = null;
  if (cacheSave.off) return false;
  const ui = {}; PERSIST_UI.forEach(k => { ui[k] = S.ui[k]; });
  if (!DEMO) return lsSet('pml.ui', ui);
  return lsSet(CACHE_KEY, { v: 2, lines: S.lines, products: S.products, moves: S.moves, ok: S.ok, recv: S.recv, auto: S.auto, cfg: S.cfg, importedAt: S.importedAt, source: S.source, ui,
    rev: Cloud.rev, loaded: Cloud.loaded, queue: packQueue(Cloud.queue), cfgQ: Cloud.cfgQ });
}
// várias alterações seguidas (importação, baixa automática) gravam o cache uma vez só
function cacheSaveSoon() { if (!cacheSave.t) cacheSave.t = setTimeout(cacheSave, 300); }
function cacheLoad() {
  if (!DEMO) { Object.assign(S.ui, lsGet('pml.ui', {})); try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* ignora */ } return false; }
  const c = lsGet(CACHE_KEY, null);
  if (!c || c.v !== 2) return false;
  S.lines = c.lines || []; S.products = c.products || []; S.moves = c.moves || []; S.ok = c.ok || {}; S.recv = c.recv || {}; S.auto = c.auto || {};
  S.cfg = Object.assign(defaultCfg(), c.cfg || {}); S.importedAt = c.importedAt || null; S.source = c.source || '';
  Object.assign(S.ui, c.ui || {});
  Cloud.rev = c.rev || 0; Cloud.loaded = !!c.loaded; Cloud.queue = unpackQueue(c.queue); Cloud.cfgQ = c.cfgQ || {};
  return true;
}

/* ---------- conexão com a planilha ---------- */
// sessão da entrada por senha (assinada pelo servidor; token e URL da planilha ficam só na Vercel)
const readSess = () => { const s = lsGet('pml.sess', null); return s && s.s && s.exp > Date.now() ? s.s : ''; };
const Cloud = {
  conn: lsGet('pml.conn', { url: '', token: '' }), sess: readSess(), status: DEMO ? 'demo' : 'off', loaded: false, rev: 0, err: '', lastOk: null,
  queue: {}, cfgQ: {}, busy: false, timer: null, retry: 0, poller: null, loading: false, script: 0, conflicts: 0
};
const hasConn = () => !DEMO && (!!Cloud.sess || !!Cloud.conn.token);
function dropSession() { Cloud.sess = ''; try { localStorage.removeItem('pml.sess'); } catch (e) { /* ignora */ } }
async function apiLogin(pw) {
  let res, j = null;
  try { res = await fetch('/api/painel?action=login', { headers: { 'x-painel-senha': pw }, cache: 'no-store' }); } catch (e) { throw new Error('Sem conexão com o servidor do painel.'); }
  try { j = await res.json(); } catch (e) { /* corpo não-JSON */ }
  if (!j || !j.ok) throw new Error((j && j.error) || 'Falha ao entrar (HTTP ' + res.status + ').');
  return j;
}
async function apiModo() { try { const j = await (await fetch('/api/painel?action=modo', { cache: 'no-store' })).json(); return !!(j && j.senha); } catch (e) { return null; } }
const pendingCount = () => Object.keys(Cloud.queue).length + Object.keys(Cloud.cfgQ).length;

async function api(action, body) {
  const headers = Cloud.sess ? { 'x-painel-sessao': Cloud.sess } : { 'x-painel-token': Cloud.conn.token };
  if (!Cloud.sess && Cloud.conn.url) headers['x-painel-url'] = Cloud.conn.url;
  let res;
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 58000);
  try {
    if (body) { headers['Content-Type'] = 'application/json'; res = await fetch('/api/painel', { method: 'POST', headers, body: JSON.stringify(body), signal: ctl.signal, cache: 'no-store' }); }
    else res = await fetch('/api/painel?action=' + encodeURIComponent(action), { headers, signal: ctl.signal, cache: 'no-store' });
  } catch (e) { throw new Error(e && e.name === 'AbortError' ? 'A planilha demorou demais para responder.' : 'Sem conexão com o servidor do painel.'); }
  finally { clearTimeout(to); }
  let j = null; try { j = await res.json(); } catch (e) { /* corpo não-JSON */ }
  if (!j) throw new Error('Resposta inesperada do servidor (HTTP ' + res.status + ').');
  if (j.ok === false || !res.ok) {
    const er = new Error(j.error || 'Falha (HTTP ' + res.status + ').'); er.code = j.code;
    if (j.code === 'sessao') { dropSession(); Cloud.loaded = false; S.ui.loginErr = j.error; setTimeout(() => render(true), 0); }
    throw er;
  }
  return j;
}

function setStatus(st, err) { Cloud.status = st; Cloud.err = err || ''; if (typeof renderStatus === 'function') renderStatus(); }

async function cloudLoad(opts = {}) {
  if (!hasConn() || Cloud.loading) return false;
  Cloud.loading = true; setStatus('syncing');
  try {
    if (pendingCount() && Cloud.loaded) { await cloudFlush(true); if (pendingCount()) throw new Error('Há alterações ainda não salvas; tente de novo.'); }
    const j = await api('read');
    if (pendingCount() && !opts.force) throw new Error('Alterações novas durante a leitura; leitura descartada.');
    const t = j.tables || {};
    const cl = { lines: (t.Vendas || []).map(rowToLine).filter(l => l.id && l.day), products: (t.Produtos || []).map(rowToProduct), moves: (t.Movimentos || []).map(rowToMove), ok: {}, recv: {}, auto: {}, cfg: rowsToCfg(t.Config || []) };
    cl.cfgU = {}; (t.Config || []).forEach(r => { cl.cfgU[String(r.key)] = String(r.updatedAt || ''); });
    (t.Confirmacoes || []).forEach(c => { if (c.kind === 'recv') cl.recv[String(c.id)] = String(c.at || '') || 1; else if (c.kind === 'auto') cl.auto[String(c.id)] = 1; else cl.ok[String(c.id)] = 1; });
    const firstRead = !Cloud.loaded, extra = { lines: [], products: [], moves: [], conf: [] };
    if (firstRead) { // primeira leitura neste navegador: o que só existe aqui é mantido e enviado (nunca descartado)
      const has = (arr, id) => arr.some(x => x.id === id);
      const ids = { lines: new Set(cl.lines.map(x => x.id)), products: new Set(cl.products.map(x => x.id)), moves: new Set(cl.moves.map(x => x.id)) };
      S.lines.forEach(l => { if (!ids.lines.has(l.id)) { cl.lines.push(l); extra.lines.push(l); } });
      // a planilha já tem o cadastro de produtos: a cópia local (de outro momento) não é misturada a ele
      // (os anúncios novos são cadastrados de novo por ensureProducts a partir das vendas)
      if (!cl.products.length) S.products.forEach(p => { if (!ids.products.has(p.id)) { cl.products.push(p); extra.products.push(p); } });
      const pids = new Set(cl.products.map(p => p.id));
      S.moves.forEach(m => { if (!ids.moves.has(m.id) && pids.has(m.pid)) { cl.moves.push(m); extra.moves.push(m); } });
      Object.keys(S.ok).forEach(i => { if (!cl.ok[i]) { cl.ok[i] = 1; extra.conf.push([i, 'ok']); } });
      Object.keys(S.recv).forEach(i => { if (!cl.recv[i]) { cl.recv[i] = 1; extra.conf.push([i, 'recv']); } });
      Object.keys(S.auto).forEach(i => { if (!cl.auto[i] && !cl.ok[i] && !cl.recv[i]) { cl.auto[i] = 1; extra.conf.push([i, 'auto']); } });
      if (!(t.Config || []).length) cl.cfg = S.cfg;
    }
    S.lines = cl.lines; S.products = cl.products; S.moves = cl.moves; S.ok = cl.ok; S.recv = cl.recv; S.auto = cl.auto; S.cfg = cl.cfg; S.cfgU = cl.cfgU;
    S.ads = (t.Ads || []).map(rowToAds).filter(a => /^\d{4}-\d{2}-\d{2}$/.test(a.day));
    Cloud.script = Number(j.version) || 1;
    const imp = (t.Importacoes || []).slice(-1)[0];
    S.importedAt = imp ? String(imp.at).replace('T', ' ').slice(0, 16) : S.importedAt; S.source = imp ? String(imp.file) : (S.source || (S.lines.length ? 'planilha' : ''));
    Cloud.unsynced = extra.lines.length + extra.products.length + extra.moves.length + extra.conf.length;
    Cloud.rev = j.rev || 0; Cloud.loaded = true; Cloud.lastOk = new Date(); Cloud.retry = 0;
    // primeira leitura: a fila acumulada antes de ler a planilha (cópia local antiga) é descartada; a planilha vence.
    // O que só existia neste navegador já está em "extra" e é reenviado abaixo.
    if (firstRead) { Cloud.queue = {}; Cloud.cfgQ = {}; }
    if (firstRead) { extra.lines.forEach(pushLine); extra.products.forEach(pushProduct); extra.moves.forEach(pushMove); extra.conf.forEach(([i, k]) => pushConfirm(i, k, true)); if (!(t.Config || []).length) pushCfg(); }
    setStatus(pendingCount() ? 'pending' : 'ok'); cacheSave();
    return true;
  } catch (e) { setStatus('error', e.message); return false; }
  finally { Cloud.loading = false; }
}

/* ---------- fila de gravação (somente o que mudou; nunca "regravar tudo") ---------- */
// AUTO = alteração feita sozinha pelo painel (cadastro de anúncio novo, arquivo automático, baixa automática):
// se conflitar com outra tela, a planilha vence em silêncio (a outra tela já fez a mesma coisa)
let AUTO = false;
function asAuto(fn) { const was = AUTO; AUTO = true; try { return fn(); } finally { AUTO = was; } }
function qUp(t, key, row) { Cloud.queue[t + '|' + key] = { t, op: 'upsert', key, row, auto: AUTO }; afterChange(); }
function qDel(t, key) { Cloud.queue[t + '|' + key] = { t, op: 'delete', key }; afterChange(); }
function qCfg(obj) { Object.assign(Cloud.cfgQ, obj); afterChange(); }
const pushLine = l => qUp('Vendas', l.id, lineToRow(l));
const pushProduct = p => qUp('Produtos', p.id, productToRow(p));
const pushMove = m => qUp('Movimentos', m.id, moveToRow(m));
const pushConfirm = (id, kind, on, at) => on ? qUp('Confirmacoes', id, { id, kind, at: at || new Date().toISOString().slice(0, 10) }) : qDel('Confirmacoes', id);
const pushCfg = () => qCfg(cfgToKv(S.cfg));
// várias linhas de uma vez (ex.: baixa automática de centenas de vendas) sem regravar o cache a cada uma
function qUpMany(t, items) { if (!items.length) return; items.forEach(([key, row]) => { Cloud.queue[t + '|' + key] = { t, op: 'upsert', key, row, auto: AUTO }; }); afterChange(); }
const canWrite = () => DEMO || Cloud.loaded; // nada é gravado (nem em memória) antes de ler a planilha
function afterChange() {
  cacheSaveSoon();
  if (!hasConn()) { renderStatus(); return; }
  setStatus(Cloud.status === 'error' ? 'error' : 'pending', Cloud.err);
  clearTimeout(Cloud.timer); Cloud.timer = setTimeout(() => cloudFlush(), 1500);
}
const CHUNK = 350;
async function cloudFlush(force) {
  if (!hasConn() || Cloud.busy) return;
  if (!Cloud.loaded && !force) return; // nunca grava antes de ter lido a planilha ao menos uma vez
  const entries = Object.entries(Cloud.queue);
  const cfgKeys = Object.keys(Cloud.cfgQ);
  if (!entries.length && !cfgKeys.length) { if (Cloud.status === 'pending') setStatus('ok'); return; }
  Cloud.busy = true; setStatus('syncing');
  let conflicts = 0, userConf = 0;
  try {
    // trava de conflito: cada linha vai com _base = a versão (updatedAt) que este navegador leu da planilha
    const objs = {}, objOf = (t, key) => { if (!REF_T[t]) return null; const m = objs[t] || (objs[t] = new Map(REF_T[t]().map(x => [String(x.id), x]))); return m.get(String(key)) || null; };
    const withBase = e => { if (!REF_T[e.t]) return e.row; const o = objOf(e.t, e.key); return Object.assign({}, e.row, { _base: o && o._u ? o._u : '' }); };
    const by = {};
    entries.forEach(([k, e]) => { const b = (by[e.t] = by[e.t] || { up: [], del: [] }); (e.op === 'upsert' ? b.up : b.del).push([k, e]); });
    const ops = [], meta = []; // meta[i] = entradas da fila cobertas por ops[i]
    Object.entries(by).forEach(([t, b]) => {
      for (let i = 0; i < b.up.length; i += CHUNK) { const part = b.up.slice(i, i + CHUNK); ops.push({ t, op: 'upsert', rows: part.map(x => withBase(x[1])) }); meta.push(part); }
      for (let i = 0; i < b.del.length; i += 200) { const part = b.del.slice(i, i + 200); ops.push({ t, op: 'delete', keys: part.map(x => x[1].key) }); meta.push(part); }
    });
    const kv = {}; cfgKeys.forEach(k => { kv[k] = Cloud.cfgQ[k]; });
    const cbase = {}; cfgKeys.forEach(k => { cbase[k] = (S.cfgU || {})[k] || ''; });
    if (cfgKeys.length) { ops.push({ t: 'Config', op: 'set', kv, base: cbase }); meta.push(null); }
    for (let i = 0; i < ops.length; i += 6) {
      const j = await api('write', { ops: ops.slice(i, i + 6) });
      Cloud.rev = j.rev || Cloud.rev;
      const conf = new Set((j.conflicts || []).map(c => c.t + '|' + c.key)); conflicts += conf.size;
      for (let q = i; q < Math.min(i + 6, ops.length); q++) { // tira da fila só o que foi enviado e não mudou desde então
        if (!meta[q]) {
          cfgKeys.forEach(k => { if (Cloud.cfgQ[k] === kv[k]) delete Cloud.cfgQ[k]; if (conf.has('Config|' + k)) userConf++; else if (j.now) (S.cfgU = S.cfgU || {})[k] = j.now; });
          continue;
        }
        meta[q].forEach(([k, e]) => {
          if (Cloud.queue[k] === e) delete Cloud.queue[k];
          if (conf.has(k) && !e.auto) userConf++;
          const o = j.now && !conf.has(k) && objOf(e.t, e.key); if (o) o._u = j.now; // a próxima alteração parte desta versão
        });
      }
      cacheSave();
    }
    Cloud.lastOk = new Date(); Cloud.retry = 0;
    setStatus(pendingCount() ? 'pending' : 'ok');
    if (pendingCount()) { clearTimeout(Cloud.timer); Cloud.timer = setTimeout(() => cloudFlush(), 800); }
  } catch (e) {
    setStatus('error', e.message); Cloud.retry = Math.min(Cloud.retry + 1, 5);
    if (e.code !== 'token') { clearTimeout(Cloud.timer); Cloud.timer = setTimeout(() => cloudFlush(), Math.min(60000, 5000 * Math.pow(2, Cloud.retry))); }
  } finally { Cloud.busy = false; }
  if (conflicts) { // outro navegador mudou o mesmo item antes: a planilha vence e esta tela é recarregada
    if (userConf) S.syncMsg = userConf + ' alteração(ões) não foram gravadas porque o mesmo item tinha sido mudado em outra tela pouco antes. Os dados foram recarregados da planilha: confira e refaça se precisar.';
    Cloud.conflicts += conflicts;
    if (!pendingCount() && await cloudLoad()) render(true); else if (typeof render === 'function') render(true);
  }
}
async function checkRemote() {
  if (!hasConn() || !Cloud.loaded || Cloud.busy || Cloud.loading || pendingCount()) return;
  try { const j = await api('rev'); if (j.rev !== Cloud.rev && !pendingCount() && !Cloud.busy) { if (await cloudLoad()) render(true); } } catch (e) { /* tenta no próximo ciclo */ }
}
function startPolling() {
  clearInterval(Cloud.poller);
  // sincronia automática: confere a versão da planilha a cada 15 s (e ao voltar para a aba) e relê se mudou
  Cloud.poller = setInterval(() => { if (!document.hidden) checkRemote(); }, 15000);
}
