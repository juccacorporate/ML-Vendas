/**
 * Painel ML — banco de dados no Google Sheets (Apps Script, Web App).
 *
 * Como usar (o painel mostra estes passos na tela "Planilha"):
 *  1. Crie uma planilha nova no Google Sheets (ex.: "Painel ML - Banco de dados").
 *  2. Extensões > Apps Script. Apague o código que vier e cole ESTE arquivo inteiro.
 *  3. Troque o valor de TOKEN logo abaixo pela senha de conexão (o painel gera uma para você).
 *  4. Implantar > Nova implantação > tipo "App da Web" > Executar como: Eu > Quem pode acessar: Qualquer pessoa.
 *  5. Copie a URL que termina em /exec e cole no painel.
 *
 * Segurança: toda chamada precisa do TOKEN. Sem ele (ou com TOKEN não configurado) nada é lido nem gravado.
 * Proteção de dados: as gravações são por operação (inserir/atualizar/apagar linhas). Nunca existe um
 * "regravar tudo", então uma falha de rede ou um app desatualizado não apaga a planilha.
 * Trava de conflito (versão 2): cada linha enviada traz _base = o updatedAt que o painel leu. Se a linha da
 * planilha mudou depois disso (outro navegador gravou), a gravação daquela linha é recusada e o painel relê a
 * planilha. No cadastro de Produtos a trava é obrigatória: um painel antigo, que não manda _base, nunca
 * sobrescreve um produto que já existe.
 * Publicidade (versão 4): a aba Ads recebe o custo de Product Ads por anúncio e por dia direto da API do
 * Mercado Livre. Depois de colar esta versão, rode uma vez a função instalarSincroniaAds no editor (autoriza o
 * acesso à internet e instala a sincronia diária) e implante uma Nova versão.
 */
var TOKEN = '__TOKEN__';
// Senha do portal (versão 3): guardada só como 'sal:hash' (SHA-256). O painel gera esta linha na tela "Planilha".
// Quem entra com a senha recebe uma sessão assinada com o TOKEN; o TOKEN nunca sai daqui.
var PORTAL = '__PORTAL__';
var SESSION_DAYS = 30;
var VERSION = 4;
var STRICT = { Produtos: 1, Movimentos: 1 }; // tabelas em que atualizar sem _base é recusado

var TABLES = {
  Vendas: ['id', 'day', 'ts', 'st', 'units', 'rev', 'sur', 'inst', 'fee', 'shr', 'shf', 'disc', 'ref', 'tot', 'sku', 'lid', 'title', 'price', 'uf', 'env', 'ship', 'ads', 'clm', 'pack', 'manual', 'cancel', 'lossExtra', 'lossReason', 'note', 'updatedAt'],
  Produtos: ['id', 'key', 'name', 'cost', 'stock', 'min', 'every', 'lead', 'cover', 'listings', 'archived', 'updatedAt'],
  Movimentos: ['id', 'pid', 'date', 'type', 'qty', 'cost', 'note', 'updatedAt'],
  Confirmacoes: ['id', 'kind', 'at'],
  Config: ['key', 'value', 'updatedAt'],
  Importacoes: ['at', 'file', 'novas', 'atualizadas', 'linhas'],
  // custo de publicidade por anúncio e dia, preenchido só pela sincronia do Mercado Livre (versão 4)
  Ads: ['id', 'day', 'lid', 'cost', 'clicks', 'prints', 'damt', 'iamt', 'dun', 'iun', 'camp', 'grp', 'updatedAt']
};
var KEYS = { Vendas: 'id', Produtos: 'id', Movimentos: 'id', Confirmacoes: 'id', Config: 'key', Importacoes: 'at', Ads: 'id' };
var TEXT_COLS = { id: 1, day: 1, ts: 1, st: 1, sku: 1, lid: 1, title: 1, uf: 1, env: 1, ship: 1, key: 1, name: 1, listings: 1, date: 1, type: 1, note: 1, pid: 1, kind: 1, at: 1, file: 1, value: 1, lossReason: 1, updatedAt: 1, camp: 1, grp: 1 };
var MAX_OPS = 60;

function doGet(e) {
  return respond_(e && e.parameter ? e.parameter : {}, null);
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ ok: false, code: 'json', error: 'Corpo da requisição não é um JSON válido.' });
  }
  return respond_(e.parameter || {}, body);
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function respond_(query, body) {
  try {
    var p = body || query;
    if (!TOKEN || TOKEN === '__TOKEN__') {
      return out_({ ok: false, code: 'sem_token', error: 'O TOKEN ainda não foi configurado no script. Troque __TOKEN__ pelo token que o painel gerou e implante uma Nova versão.' });
    }
    var action = String(p.action || (body ? 'write' : 'read'));
    if (action === 'login') return out_(login_(p.senha));
    var viaToken = !!p.token && String(p.token) === TOKEN;
    if (!viaToken && p.session) {
      if (!sessionOk_(p.session)) return out_({ ok: false, code: 'sessao', error: 'Sessão expirada. Entre de novo com a senha.' });
    } else if (!viaToken) {
      return out_({ ok: false, code: 'token', error: 'Token inválido. Confira se o token do painel é o mesmo do script.' });
    }
    if (action === 'ping') return out_({ ok: true, version: VERSION, rev: getRev_(), tables: Object.keys(TABLES) });
    if (action === 'rev') return out_({ ok: true, rev: getRev_() });
    if (action === 'read') return out_(readAll_());
    if (action === 'write') return out_(write_(p.ops));
    if (action === 'selftest') return out_(selftest_());
    var ml = mlAction_(action, p);
    if (ml) return out_(ml);
    return out_({ ok: false, code: 'acao', error: 'Ação desconhecida: ' + action });
  } catch (err) {
    return out_({ ok: false, code: 'erro', error: String(err && err.message ? err.message : err) });
  }
}

/* ---------- senha do portal e sessão ---------- */

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function portalOn_() {
  return !!PORTAL && PORTAL !== '__PORTAL__' && PORTAL.indexOf(':') > 0;
}

function passwordOk_(pw) {
  var i = PORTAL.indexOf(':');
  var salt = PORTAL.slice(0, i);
  var got = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + String(pw || '').replace(/\s+/g, ''), Utilities.Charset.UTF_8));
  return got === PORTAL.slice(i + 1);
}

function sign_(exp) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature('sessao|' + exp + '|' + PORTAL, TOKEN)).replace(/=+$/, '');
}

function login_(pw) {
  if (!portalOn_()) return { ok: false, code: 'sem_config', error: 'A senha do portal ainda não foi configurada no script da planilha.' };
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('loginFails') || 0);
  if (fails >= 30) return { ok: false, code: 'tentativas', error: 'Muitas tentativas erradas. Espere 15 minutos.' };
  if (!passwordOk_(pw)) {
    cache.put('loginFails', String(fails + 1), 900);
    return { ok: false, code: 'senha', error: 'Senha incorreta.' };
  }
  var exp = Date.now() + SESSION_DAYS * 864e5;
  return { ok: true, session: exp + '.' + sign_(exp), exp: exp };
}

function sessionOk_(s) {
  if (!portalOn_()) return false;
  var m = String(s || '').match(/^(\d{10,16})\.([A-Za-z0-9_-]{20,})$/);
  if (!m || Number(m[1]) <= Date.now()) return false;
  return m[2] === sign_(m[1]);
}

/* ---------- planilha ---------- */

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name) {
  var ss = ss_();
  var cols = TABLES[name];
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, cols.length).setFontWeight('bold');
  }
  // Evolução: se faltarem colunas no cabeçalho, acrescenta à direita (nunca remove nem reordena).
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var missing = cols.filter(function (c) { return head.indexOf(c) === -1; });
  if (head.join('') === '') {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    head = cols.slice();
  } else if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]);
    head = head.concat(missing);
  }
  // Colunas de texto (IDs de 16 dígitos, datas) não podem ser convertidas pelo Sheets.
  for (var i = 0; i < head.length; i++) {
    if (TEXT_COLS[head[i]]) {
      var r = sh.getRange(2, i + 1, Math.max(sh.getMaxRows() - 1, 1), 1);
      if (r.getNumberFormat() !== '@') r.setNumberFormat('@');
    }
  }
  return { sh: sh, head: head };
}

function cell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return v;
}

function readTable_(name) {
  var s = sheet_(name);
  var last = s.sh.getLastRow();
  if (last < 2) return [];
  var vals = s.sh.getRange(2, 1, last - 1, s.head.length).getValues();
  var key = KEYS[name];
  var ki = s.head.indexOf(key);
  var out = [];
  for (var r = 0; r < vals.length; r++) {
    if (String(vals[r][ki]) === '') continue;
    var o = {};
    for (var c = 0; c < s.head.length; c++) o[s.head[c]] = cell_(vals[r][c]);
    out.push(o);
  }
  return out;
}

function readAll_() {
  var tables = {};
  Object.keys(TABLES).forEach(function (n) { tables[n] = readTable_(n); });
  return { ok: true, version: VERSION, rev: getRev_(), serverTime: new Date().toISOString(), tables: tables };
}

function getRev_() {
  var v = PropertiesService.getScriptProperties().getProperty('rev');
  return v ? Number(v) : 0;
}

function bumpRev_() {
  var props = PropertiesService.getScriptProperties();
  var n = (Number(props.getProperty('rev')) || 0) + 1;
  props.setProperty('rev', String(n));
  return n;
}

/* ---------- gravação ---------- */

function write_(ops) {
  if (!Array.isArray(ops) || !ops.length) return { ok: false, code: 'ops', error: 'Nenhuma operação enviada.' };
  if (ops.length > MAX_OPS) return { ok: false, code: 'ops', error: 'Operações demais em uma chamada (máx. ' + MAX_OPS + ').' };
  for (var i = 0; i < ops.length; i++) {
    var op = ops[i];
    if (!op || !TABLES[op.t]) return { ok: false, code: 'tabela', error: 'Tabela desconhecida: ' + (op && op.t) };
    if (['upsert', 'delete', 'replace', 'set'].indexOf(op.op) === -1) return { ok: false, code: 'op', error: 'Operação desconhecida: ' + op.op };
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(28000)) return { ok: false, code: 'ocupado', error: 'A planilha está ocupada com outra gravação. Tente de novo em instantes.' };
  try {
    var applied = 0;
    var now = new Date().toISOString();
    var conflicts = [];
    for (var k = 0; k < ops.length; k++) {
      var o = ops[k];
      if (o.op === 'upsert') applied += upsert_(o.t, o.rows || [], now, conflicts);
      else if (o.op === 'delete') applied += remove_(o.t, o.keys || []);
      else if (o.op === 'replace') applied += replace_(o.t, o.rows || [], !!o.force, now);
      else if (o.op === 'set') applied += setConfig_(o.kv || {}, now, o.base, conflicts);
    }
    SpreadsheetApp.flush();
    return { ok: true, applied: applied, rev: bumpRev_(), now: now, conflicts: conflicts };
  } finally {
    lock.releaseLock();
  }
}

function toRow_(head, obj, base) {
  var row = base ? base.slice() : new Array(head.length).fill('');
  for (var c = 0; c < head.length; c++) {
    if (Object.prototype.hasOwnProperty.call(obj, head[c])) {
      var v = obj[head[c]];
      row[c] = v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : v);
    }
  }
  return row;
}

function upsert_(name, rows, now, conflicts) {
  if (!rows.length) return 0;
  conflicts = conflicts || [];
  var s = sheet_(name);
  var key = KEYS[name];
  var ki = s.head.indexOf(key);
  var ui = s.head.indexOf('updatedAt');
  var last = s.sh.getLastRow();
  var data = last >= 2 ? s.sh.getRange(2, 1, last - 1, s.head.length).getValues() : [];
  var index = {};
  for (var r = 0; r < data.length; r++) index[String(data[r][ki])] = r;
  var appended = [];
  var dirty = false;
  var done = 0;
  rows.forEach(function (obj) {
    var k = String(obj[key] === undefined || obj[key] === null ? '' : obj[key]);
    if (!k) return;
    var known = Object.prototype.hasOwnProperty.call(index, k);
    if (known && index[k] >= data.length) { // a mesma chave repetida nesta chamada: atualiza a linha recém-incluída
      var ai = index[k] - data.length;
      appended[ai] = toRow_(s.head, obj, appended[ai]);
      if (ui >= 0) appended[ai][ui] = now;
      done++;
      return;
    }
    var exists = known;
    var hasBase = Object.prototype.hasOwnProperty.call(obj, '_base');
    if (ui >= 0 && hasBase) {
      var base = String(obj._base === null || obj._base === undefined ? '' : obj._base);
      var cur = exists ? String(data[index[k]][ui] === null || data[index[k]][ui] === undefined ? '' : data[index[k]][ui]) : '';
      // a linha mudou na planilha depois que o painel leu (ou foi apagada / criada por outro navegador)
      if (exists ? cur !== base : base !== '') { conflicts.push({ t: name, key: k }); return; }
    } else if (exists && STRICT[name]) { conflicts.push({ t: name, key: k }); return; }
    done++;
    if (exists) {
      var row = toRow_(s.head, obj, data[index[k]]);
      if (ui >= 0) row[ui] = now;
      data[index[k]] = row;
      dirty = true;
    } else {
      var nr = toRow_(s.head, obj, null);
      if (ui >= 0) nr[ui] = now;
      index[k] = data.length + appended.length;
      appended.push(nr);
    }
  });
  if (dirty && data.length) s.sh.getRange(2, 1, data.length, s.head.length).setValues(data);
  if (appended.length) {
    var start = Math.max(s.sh.getLastRow(), 1) + 1;
    s.sh.getRange(start, 1, appended.length, s.head.length).setValues(appended);
  }
  return done;
}

function remove_(name, keys) {
  if (!keys.length) return 0;
  var s = sheet_(name);
  var ki = s.head.indexOf(KEYS[name]);
  var last = s.sh.getLastRow();
  if (last < 2) return 0;
  var data = s.sh.getRange(2, 1, last - 1, s.head.length).getValues();
  var drop = {};
  keys.forEach(function (k) { drop[String(k)] = 1; });
  var keep = data.filter(function (row) { return !drop[String(row[ki])]; });
  var removed = data.length - keep.length;
  if (removed > 0) {
    s.sh.getRange(2, 1, data.length, s.head.length).clearContent();
    if (keep.length) s.sh.getRange(2, 1, keep.length, s.head.length).setValues(keep);
  }
  return removed;
}

function replace_(name, rows, force, now) {
  var s = sheet_(name);
  var last = s.sh.getLastRow();
  if (!rows.length && last >= 2 && !force) {
    throw new Error('Recusado: substituir "' + name + '" por uma lista vazia apagaria os dados. Use force para confirmar.');
  }
  if (last >= 2) s.sh.getRange(2, 1, last - 1, s.head.length).clearContent();
  if (!rows.length) return 0;
  var ui = s.head.indexOf('updatedAt');
  var out = rows.map(function (o) { var r = toRow_(s.head, o, null); if (ui >= 0) r[ui] = now; return r; });
  s.sh.getRange(2, 1, out.length, s.head.length).setValues(out);
  return out.length;
}

function setConfig_(kv, now, base, conflicts) {
  var rows = Object.keys(kv).map(function (k) {
    var r = { key: k, value: typeof kv[k] === 'object' ? JSON.stringify(kv[k]) : String(kv[k]) };
    if (base && Object.prototype.hasOwnProperty.call(base, k)) r._base = base[k];
    return r;
  });
  return upsert_('Config', rows, now, conflicts);
}

/* ---------- autoteste (botão "Testar conexão" do painel) ---------- */

function selftest_() {
  var id = '_selftest';
  var w1 = write_([{ t: 'Config', op: 'set', kv: { _selftest: 'ok-' + Date.now() } }]);
  if (!w1.ok) return w1;
  var found = readTable_('Config').filter(function (r) { return r.key === id; });
  var w2 = write_([{ t: 'Config', op: 'delete', keys: [id] }]);
  return { ok: !!found.length && w2.ok, wrote: w1.ok, read: found.length === 1, deleted: w2.ok, rev: getRev_() };
}

/* ---------- Mercado Livre: custo de publicidade (Product Ads) por anúncio e por dia (versão 4) ----------
 * As chaves do app do Mercado Livre ficam só nas Propriedades do script (nunca na planilha, no painel ou no GitHub).
 * O painel informa o ID e a chave secreta uma vez; a chave secreta nunca é devolvida.
 * A sincronia roda sozinha todo dia (gatilho instalado por instalarSincroniaAds) e pelo botão "Sincronizar agora".
 */
var ML_API = 'https://api.mercadolibre.com';
var ML_AUTH = 'https://auth.mercadolivre.com.br/authorization';
var ADS_DAYS = 89;          // a API guarda 90 dias de métricas
var ADS_REFRESH_DAYS = 3;   // dias recentes sempre buscados de novo (o ML ainda ajusta os números)
var ADS_TIME_MS = 270000;   // para antes do limite de 6 minutos do Apps Script e continua na próxima rodada
var ADS_METRICS = 'clicks,prints,cost,direct_amount,indirect_amount,direct_units_quantity,indirect_units_quantity';

function mlProps_() { return PropertiesService.getScriptProperties(); }

function mlStatus_() {
  var pr = mlProps_();
  return {
    ok: true,
    configured: !!(pr.getProperty('ml_cid') && pr.getProperty('ml_secret')),
    clientId: pr.getProperty('ml_cid') || '',
    redirect: pr.getProperty('ml_redirect') || '',
    connected: !!pr.getProperty('ml_refresh'),
    user: pr.getProperty('ml_user') || '',
    advertiser: pr.getProperty('ml_adv') || '',
    lastSync: pr.getProperty('ads_last') || '',
    lastError: pr.getProperty('ads_err') || '',
    doneTo: pr.getProperty('ads_doneTo') || '',
    trigger: mlHasTrigger_()
  };
}

function mlHasTrigger_() {
  try {
    return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'adsSyncDiario'; });
  } catch (e) { return false; }
}

function mlRedirectOk_(u) {
  return /^https:\/\/[a-z0-9.-]+\/painel\/$/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/painel\/$/i.test(u);
}

function mlSetup_(p) {
  var cid = String(p.clientId || '').trim();
  var secret = String(p.secret || '').trim();
  var redirect = String(p.redirect || '').trim();
  if (!/^\d{6,20}$/.test(cid)) return { ok: false, code: 'ml_cid', error: 'O ID do aplicativo do Mercado Livre deve ter só números.' };
  if (secret && !/^[A-Za-z0-9_-]{16,80}$/.test(secret)) return { ok: false, code: 'ml_secret', error: 'A chave secreta não parece válida.' };
  if (!mlRedirectOk_(redirect)) return { ok: false, code: 'ml_redirect', error: 'Endereço de retorno inválido (deve terminar em /painel/).' };
  var pr = mlProps_();
  if (!secret && !pr.getProperty('ml_secret')) return { ok: false, code: 'ml_secret', error: 'Informe a chave secreta do aplicativo.' };
  if (pr.getProperty('ml_cid') && pr.getProperty('ml_cid') !== cid) mlForget_(); // outro aplicativo: a autorização antiga não vale
  pr.setProperty('ml_cid', cid);
  pr.setProperty('ml_redirect', redirect);
  if (secret) pr.setProperty('ml_secret', secret);
  return mlStatus_();
}

function mlForget_() {
  var pr = mlProps_();
  ['ml_refresh', 'ml_access', 'ml_access_exp', 'ml_user', 'ml_adv'].forEach(function (k) { pr.deleteProperty(k); });
}

function mlAuthUrl_() {
  var pr = mlProps_();
  var cid = pr.getProperty('ml_cid'), redirect = pr.getProperty('ml_redirect');
  if (!cid || !pr.getProperty('ml_secret')) return { ok: false, code: 'ml_setup', error: 'Cadastre antes o ID e a chave secreta do aplicativo.' };
  var state = Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('mlstate_' + state, '1', 900);
  return { ok: true, url: ML_AUTH + '?response_type=code&client_id=' + encodeURIComponent(cid) + '&redirect_uri=' + encodeURIComponent(redirect) + '&state=' + state };
}

function mlToken_(form) {
  var r = UrlFetchApp.fetch(ML_API + '/oauth/token', {
    method: 'post', muteHttpExceptions: true, contentType: 'application/x-www-form-urlencoded',
    headers: { Accept: 'application/json' }, payload: form
  });
  var j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
  if (r.getResponseCode() !== 200 || !j.access_token) {
    throw new Error('Mercado Livre recusou a autorização (' + r.getResponseCode() + (j.error ? ': ' + j.error : '') + (j.message ? ' - ' + j.message : '') + ').');
  }
  var pr = mlProps_();
  pr.setProperty('ml_access', j.access_token);
  pr.setProperty('ml_access_exp', String(Date.now() + (Number(j.expires_in) || 21600) * 1000 - 300000));
  if (j.refresh_token) pr.setProperty('ml_refresh', j.refresh_token);
  if (j.user_id) pr.setProperty('ml_user', String(j.user_id));
  return j.access_token;
}

function mlCode_(p) {
  var code = String(p.code || ''), state = String(p.state || '');
  if (!/^[A-Za-z0-9_-]{6,200}$/.test(code)) return { ok: false, code: 'ml_code', error: 'Código de autorização inválido.' };
  var cache = CacheService.getScriptCache();
  if (!/^[a-f0-9]{32}$/.test(state) || !cache.get('mlstate_' + state)) return { ok: false, code: 'ml_state', error: 'A autorização expirou ou não foi pedida por este painel. Clique de novo em "Conectar Mercado Livre".' };
  cache.remove('mlstate_' + state);
  var pr = mlProps_();
  mlToken_({ grant_type: 'authorization_code', client_id: pr.getProperty('ml_cid'), client_secret: pr.getProperty('ml_secret'), code: code, redirect_uri: pr.getProperty('ml_redirect') });
  pr.deleteProperty('ml_adv'); // conta nova: busca o anunciante de novo
  return mlStatus_();
}

function mlAccess_() {
  var pr = mlProps_();
  var tok = pr.getProperty('ml_access');
  if (tok && Number(pr.getProperty('ml_access_exp') || 0) > Date.now()) return tok;
  var refresh = pr.getProperty('ml_refresh');
  if (!refresh) throw new Error('Mercado Livre não conectado. Abra a tela Planilha do painel e clique em "Conectar Mercado Livre".');
  try {
    return mlToken_({ grant_type: 'refresh_token', client_id: pr.getProperty('ml_cid'), client_secret: pr.getProperty('ml_secret'), refresh_token: refresh });
  } catch (e) {
    if (/invalid_grant/.test(String(e.message))) { mlForget_(); throw new Error('A autorização do Mercado Livre venceu ou foi revogada. Conecte de novo na tela Planilha.'); }
    throw e;
  }
}

function mlReq_(path, ver, tok) {
  return { url: ML_API + path, method: 'get', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tok, 'api-version': String(ver), Accept: 'application/json' } };
}

function mlJson_(resp, what) {
  var code = resp.getResponseCode(), txt = resp.getContentText();
  var j = null;
  try { j = JSON.parse(txt); } catch (e) { j = null; }
  if (code === 200) return j;
  var msg = j && (j.message || j.error) ? (j.message || j.error) : txt.slice(0, 160);
  if (code === 404 && /permission/i.test(msg)) throw new Error('Esta conta ainda não tem Product Ads liberado na API (' + msg + ').');
  if (code === 401 || code === 403) throw new Error('O Mercado Livre negou acesso a ' + what + ' (' + code + '). Confira se o aplicativo tem a permissão de Publicidade e conecte de novo.');
  throw new Error('Erro do Mercado Livre em ' + what + ' (' + code + '): ' + msg);
}

function mlFetch_(path, ver, tok, what) {
  return mlJson_(UrlFetchApp.fetch(ML_API + path, mlReq_(path, ver, tok)), what);
}

function mlFetchAll_(paths, ver, tok, what, soft) {
  var out = [];
  for (var i = 0; i < paths.length; i += 20) {
    var chunk = paths.slice(i, i + 20);
    var rs = UrlFetchApp.fetchAll(chunk.map(function (p) { return mlReq_(p, ver, tok); }));
    // soft: grupo apagado no ML (404) vira null em vez de derrubar a sincronia inteira
    rs.forEach(function (r) { out.push(soft && r.getResponseCode() === 404 ? null : mlJson_(r, what)); });
  }
  return out;
}

function mlAdvertiser_(tok) {
  var pr = mlProps_();
  var adv = pr.getProperty('ml_adv');
  if (adv) return adv;
  var j = mlFetch_('/advertising/advertisers?product_id=PADS', 1, tok, 'anunciante');
  var list = (j && j.advertisers) || [];
  var a = list.filter(function (x) { return String(x.site_id || 'MLB') === 'MLB'; })[0] || list[0];
  if (!a || !a.advertiser_id) throw new Error('Nenhum anunciante de Product Ads encontrado nesta conta do Mercado Livre.');
  pr.setProperty('ml_adv', String(a.advertiser_id));
  return String(a.advertiser_id);
}

function adsList_(j) {
  if (!j) return [];
  // a API real devolve as métricas por dia como lista de blocos [{ date, results: [...] }]: junta os results
  if (Array.isArray(j)) { var all = []; j.forEach(function (x) { if (x && Array.isArray(x.results)) all = all.concat(x.results); else all.push(x); }); return all; }
  return j.results || j.campaigns || j.ad_groups || j.ads || [];
}

function adsMetric_(o, k) {
  var m = (o && o.metrics) || o || {};
  var v = Number(m[k]);
  return isFinite(v) ? v : 0;
}

function mlCampaigns_(tok, adv) {
  var ids = [], off = 0;
  for (var guard = 0; guard < 20; guard++) {
    var j = mlFetch_('/advertising/MLB/advertisers/' + adv + '/product_ads/campaigns/search?limit=50&offset=' + off, 2, tok, 'campanhas');
    var list = adsList_(j);
    list.forEach(function (c) { var id = c.id || c.campaign_id; if (id) ids.push(String(id)); });
    var total = j && j.paging ? Number(j.paging.total) : list.length;
    off += 50;
    if (!list.length || off >= total) break;
  }
  return ids;
}

function ymd_(d) { return Utilities.formatDate(d, 'America/Sao_Paulo', 'yyyy-MM-dd'); }
function dayAdd_(s, n) { var d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

// grupo de anúncios -> anúncio (grupos do tipo ITEM têm um anúncio só; os outros precisam da lista de anúncios)
function adsGroupMap_() {
  try { return JSON.parse(mlProps_().getProperty('ads_groups') || '{}'); } catch (e) { return {}; }
}

function adsGroupInfo_(tok, ids, map) {
  var miss = ids.filter(function (g) { return !map[g]; });
  if (!miss.length) return;
  var res = mlFetchAll_(miss.map(function (g) { return '/advertising/MLB/product_ads/ad_groups/' + g; }), 2, tok, 'grupos de anúncios', true);
  res.forEach(function (j, i) {
    var t = String((j && (j.ad_group_type || j.type)) || '').toUpperCase();
    var ext = String((j && j.ad_group_external_id) || '');
    map[miss[i]] = t === 'ITEM' && /^MLB/i.test(ext) ? 'I:' + ext.toUpperCase() : 'G';
  });
  mlProps_().setProperty('ads_groups', JSON.stringify(map));
}

function adsRow_(day, lid, o, camp, grp) {
  return {
    id: day + '|' + (lid || 'grp:' + grp), day: day, lid: lid || '', camp: camp, grp: grp,
    cost: adsMetric_(o, 'cost'), clicks: adsMetric_(o, 'clicks'), prints: adsMetric_(o, 'prints'),
    damt: adsMetric_(o, 'direct_amount'), iamt: adsMetric_(o, 'indirect_amount'),
    dun: adsMetric_(o, 'direct_units_quantity'), iun: adsMetric_(o, 'indirect_units_quantity')
  };
}

// busca um dia inteiro: custo por grupo em cada campanha e, quando o grupo tem vários anúncios, custo por anúncio
function adsDay_(tok, camps, day, gmap) {
  var q = '?date_from=' + day + '&date_to=' + day + '&metrics=' + ADS_METRICS;
  var per = mlFetchAll_(camps.map(function (c) { return '/advertising/MLB/product_ads/campaigns/' + c + '/ad_groups/metrics' + q + '&limit=100'; }), 2, tok, 'métricas das campanhas');
  var groups = [];
  per.forEach(function (j, i) {
    adsList_(j).forEach(function (g) {
      var gid = String(g.ad_group_id || g.id || '');
      if (gid && adsMetric_(g, 'cost') > 0) groups.push({ gid: gid, camp: camps[i], m: g });
    });
  });
  if (!groups.length) return [];
  adsGroupInfo_(tok, groups.map(function (g) { return g.gid; }), gmap);
  var rows = [], multi = [];
  groups.forEach(function (g) {
    var t = gmap[g.gid] || 'G';
    if (t.indexOf('I:') === 0) rows.push(adsRow_(day, t.slice(2), g.m, g.camp, g.gid));
    else multi.push(g);
  });
  if (multi.length) {
    var ads = mlFetchAll_(multi.map(function (g) { return '/advertising/MLB/product_ads/ad_groups/' + g.gid + '/ads' + q + '&limit=100'; }), 2, tok, 'anúncios do grupo', true);
    ads.forEach(function (j, i) {
      var g = multi[i], got = 0, lst = adsList_(j);
      lst.forEach(function (a) {
        var lid = String(a.item_id || a.id || '').toUpperCase();
        if (/^MLB/.test(lid) && adsMetric_(a, 'cost') > 0) { rows.push(adsRow_(day, lid, a, g.camp, g.gid)); got += adsMetric_(a, 'cost'); }
      });
      // grupo com um anúncio só (ex.: anúncio já apagado no ML, sem métrica própria): o custo do grupo é desse anúncio
      if (!got && lst.length === 1) {
        var l1 = String(lst[0].item_id || lst[0].id || '').toUpperCase();
        if (/^MLB/.test(l1)) { rows.push(adsRow_(day, l1, g.m, g.camp, g.gid)); return; }
      }
      // o que não deu para ligar a um anúncio continua contando no total (sem produto)
      var rest = Math.round((adsMetric_(g.m, 'cost') - got) * 100) / 100;
      if (rest > 0.01) rows.push(adsRow_(day, '', { cost: rest }, g.camp, g.gid));
    });
  }
  // o mesmo anúncio em mais de um grupo no dia: soma
  var by = {};
  rows.forEach(function (r) {
    var o = by[r.id];
    if (!o) { by[r.id] = r; return; }
    ['cost', 'clicks', 'prints', 'damt', 'iamt', 'dun', 'iun'].forEach(function (k) { o[k] = Math.round((o[k] + r[k]) * 100) / 100; });
  });
  return Object.keys(by).map(function (k) { return by[k]; });
}

function adsSync_(full) {
  var t0 = Date.now(), pr = mlProps_();
  var busy = CacheService.getScriptCache();
  if (busy.get('ads_busy')) return { ok: false, code: 'ocupado', error: 'A sincronia de ADS já está rodando. Espere alguns minutos.' };
  busy.put('ads_busy', '1', 360);
  var days = [], rows = 0, partial = false;
  try {
    var tok = mlAccess_();
    var adv = mlAdvertiser_(tok);
    var camps = mlCampaigns_(tok, adv);
    var yest = dayAdd_(ymd_(new Date()), -1), oldest = dayAdd_(yest, -(ADS_DAYS - 1));
    if (full) { pr.deleteProperty('ads_doneTo'); pr.deleteProperty('ads_top'); }
    var top = pr.getProperty('ads_top') || '', doneTo = pr.getProperty('ads_doneTo') || '';
    // parte 1: dias recentes (os últimos 3 e qualquer dia que ficou para trás desde a última rodada)
    var low = dayAdd_(yest, -(ADS_REFRESH_DAYS - 1));
    if (top && dayAdd_(top, -(ADS_REFRESH_DAYS - 1)) < low) low = dayAdd_(top, -(ADS_REFRESH_DAYS - 1));
    if (low < oldest) low = oldest;
    var recent = [];
    for (var d = yest; d >= low; d = dayAdd_(d, -1)) recent.push(d);
    // parte 2: histórico, continuando de onde parou (do mais novo para o mais antigo)
    var back = [];
    var from = doneTo && doneTo <= low ? dayAdd_(doneTo, -1) : dayAdd_(low, -1);
    for (var b = from; b >= oldest; b = dayAdd_(b, -1)) back.push(b);
    var gmap = adsGroupMap_();
    var todo = recent.concat(back);
    for (var k = 0; k < todo.length; k++) {
      if (Date.now() - t0 > ADS_TIME_MS) { partial = true; break; }
      var day = todo[k];
      var got = camps.length ? adsDay_(tok, camps, day, gmap) : [];
      adsSave_(day, got);
      rows += got.length; days.push(day);
      if (k === recent.length - 1) { pr.setProperty('ads_top', yest); if (!doneTo || low < doneTo) { doneTo = low; pr.setProperty('ads_doneTo', low); } }
      else if (k >= recent.length) { doneTo = day; pr.setProperty('ads_doneTo', day); }
    }
    pr.setProperty('ads_last', new Date().toISOString());
    pr.deleteProperty('ads_err');
    return { ok: true, days: days.length, rows: rows, partial: partial, campaigns: camps.length, status: mlStatus_() };
  } catch (e) {
    pr.setProperty('ads_err', new Date().toISOString().slice(0, 16) + ' ' + String(e && e.message ? e.message : e).slice(0, 300));
    return { ok: false, code: 'ml', error: String(e && e.message ? e.message : e), days: days.length, rows: rows };
  } finally {
    busy.remove('ads_busy');
  }
}

// grava o dia inteiro: o que veio entra/atualiza e o que sumiu daquele dia vira custo zero (nunca apaga linha).
// Linhas da fatura (camp 'fatura', importadas no painel) só são zeradas quando a API trouxe dados reais desse dia;
// se a API veio vazia, a fatura continua valendo. Linhas 'ajuste' (diferença para a fatura, lançada pelo painel) nunca são zeradas pela API.
function adsSave_(day, rows) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(28000)) throw new Error('A planilha ficou ocupada durante a sincronia de ADS. Tente de novo.');
  try {
    var have = {}, hadApi = rows.length > 0;
    rows.forEach(function (r) { have[r.id] = 1; });
    readTable_('Ads').forEach(function (o) {
      if (String(o.day) === day && !have[String(o.id)] && Number(o.cost) !== 0 && String(o.camp) !== 'ajuste' && (hadApi || String(o.camp) !== 'fatura')) {
        rows.push({ id: String(o.id), cost: 0, clicks: 0, prints: 0, damt: 0, iamt: 0, dun: 0, iun: 0 });
      }
    });
    if (!rows.length) return;
    upsert_('Ads', rows, new Date().toISOString(), []);
    SpreadsheetApp.flush();
    bumpRev_();
  } finally {
    lock.releaseLock();
  }
}

// gatilho diário (instalado por instalarSincroniaAds)
function adsSyncDiario() {
  var r = adsSync_(false);
  if (r.ok && r.partial) adsSync_(false); // histórico grande: mais uma rodada
}

/**
 * RODE ESTA FUNÇÃO UMA VEZ no editor do Apps Script (selecione "instalarSincroniaAds" e clique em Executar).
 * O Google vai pedir sua autorização para o script acessar a internet (API do Mercado Livre) e criar o gatilho.
 * Ela instala a sincronia diária (por volta das 11h, depois que o ML fecha os números do dia anterior).
 */
function instalarSincroniaAds() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'adsSyncDiario') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('adsSyncDiario').timeBased().everyDays(1).atHour(11).inTimezone('America/Sao_Paulo').create();
  UrlFetchApp.fetch(ML_API + '/sites/MLB', { muteHttpExceptions: true });
  return 'Sincronia diária de ADS instalada.';
}

function mlAction_(action, p) {
  if (action === 'mlStatus') return mlStatus_();
  if (action === 'mlSetup') return mlSetup_(p);
  if (action === 'mlAuthUrl') return mlAuthUrl_();
  if (action === 'mlCode') return mlCode_(p);
  if (action === 'mlDisconnect') { mlForget_(); return mlStatus_(); }
  if (action === 'adsSync') return adsSync_(!!p.full);
  return null;
}
