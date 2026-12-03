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
 */
var TOKEN = '__TOKEN__';
// Senha do portal (versão 3): guardada só como 'sal:hash' (SHA-256). O painel gera esta linha na tela "Planilha".
// Quem entra com a senha recebe uma sessão assinada com o TOKEN; o TOKEN nunca sai daqui.
var PORTAL = '__PORTAL__';
var SESSION_DAYS = 30;
var VERSION = 3;
var STRICT = { Produtos: 1, Movimentos: 1 }; // tabelas em que atualizar sem _base é recusado

var TABLES = {
  Vendas: ['id', 'day', 'ts', 'st', 'units', 'rev', 'sur', 'inst', 'fee', 'shr', 'shf', 'disc', 'ref', 'tot', 'sku', 'lid', 'title', 'price', 'uf', 'env', 'ads', 'clm', 'pack', 'manual', 'cancel', 'lossExtra', 'lossReason', 'note', 'updatedAt'],
  Produtos: ['id', 'key', 'name', 'cost', 'stock', 'min', 'every', 'lead', 'cover', 'listings', 'archived', 'updatedAt'],
  Movimentos: ['id', 'pid', 'date', 'type', 'qty', 'cost', 'note', 'updatedAt'],
  Confirmacoes: ['id', 'kind', 'at'],
  Config: ['key', 'value', 'updatedAt'],
  Importacoes: ['at', 'file', 'novas', 'atualizadas', 'linhas']
};
var KEYS = { Vendas: 'id', Produtos: 'id', Movimentos: 'id', Confirmacoes: 'id', Config: 'key', Importacoes: 'at' };
var TEXT_COLS = { id: 1, day: 1, ts: 1, st: 1, sku: 1, lid: 1, title: 1, uf: 1, env: 1, key: 1, name: 1, listings: 1, date: 1, type: 1, note: 1, pid: 1, kind: 1, at: 1, file: 1, value: 1, lossReason: 1, updatedAt: 1 };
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
