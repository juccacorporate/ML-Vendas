// Simula o ambiente do Google Apps Script (planilha em memória) para rodar o Code.gs de verdade em testes e no desenvolvimento local.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const toBytes = buf => Array.from(buf).map(b => (b > 127 ? b - 256 : b)); // o Apps Script devolve bytes com sinal

// opts.ml(url, req) simula a API do Mercado Livre: devolve { code, body } (body vira JSON)
function createEnv(token, portal, opts = {}) {
  const fetches = [];
  const triggers = [];
  const fetch1 = (url, req = {}) => {
    fetches.push({ url, req });
    const r = opts.ml ? opts.ml(url, req) : { code: 404, body: { message: 'sem simulação' } };
    const text = typeof r.body === 'string' ? r.body : JSON.stringify(r.body || {});
    return { getResponseCode: () => r.code || 200, getContentText: () => text };
  };
  const cache = {};
  const sheets = {};            // nome -> { cells: Map, formats: {col: fmt}, frozen }
  const props = {};
  let lockHeld = false;

  function mkSheet(name) {
    const st = { name, rows: [], fmt: {}, maxRows: 1000 };
    const sheet = {
      getLastRow: () => { let n = 0; st.rows.forEach((r, i) => { if (r && r.some(v => v !== '' && v != null)) n = i + 1; }); return n; },
      getLastColumn: () => st.rows.reduce((m, r) => Math.max(m, r ? r.length : 0), 0),
      getMaxRows: () => st.maxRows,
      setFrozenRows() {},
      getRange(r, c, nr = 1, nc = 1) {
        return {
          getValues: () => { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (st.rows[r - 1 + i] || [])[c - 1 + j]; row.push(v === undefined ? '' : v); } o.push(row); } return o; },
          setValues: (vals) => { vals.forEach((rowVals, i) => { const rr = (st.rows[r - 1 + i] = st.rows[r - 1 + i] || []); rowVals.forEach((v, j) => { const isText = st.fmt[c + j] === '@'; rr[c - 1 + j] = isText && v !== '' && v != null ? String(v) : v; }); }); return this; },
          clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (st.rows[r - 1 + i]) st.rows[r - 1 + i][c - 1 + j] = ''; },
          getNumberFormat: () => st.fmt[c] || 'General',
          setNumberFormat: (f) => { for (let j = 0; j < nc; j++) st.fmt[c + j] = f; },
          setFontWeight() {}
        };
      }
    };
    sheet._st = st; return sheet;
  }
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = mkSheet(n))
  };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (lockHeld) return false; lockHeld = true; return true; }, releaseLock: () => { lockHeld = false; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
    UrlFetchApp: { fetch: (url, req) => fetch1(url, req), fetchAll: (reqs) => reqs.map(r => fetch1(r.url, r)) },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => { triggers.splice(triggers.indexOf(t), 1); },
      newTrigger: (fn) => { const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, inTimezone: () => b, create: () => { const t = { getHandlerFunction: () => fn }; triggers.push(t); return t; } }; return b; }
    },
    Utilities: {
      formatDate: (d) => d.toISOString().slice(0, 10),
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => toBytes(crypto.createHash(alg).update(String(s), 'utf8').digest()),
      computeHmacSha256Signature: (v, k) => toBytes(crypto.createHmac('sha256', String(k)).update(String(v)).digest()),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes.map(b => b & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    },
    CacheService: { getScriptCache: () => ({ get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = String(v); }, remove: (k) => { delete cache[k]; } }) },
    Session: { getScriptTimeZone: () => 'America/Sao_Paulo' },
    console
  };
  vm.createContext(ctx);
  let code = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
  if (token) code = code.replace("var TOKEN = '__TOKEN__';", `var TOKEN = '${token}';`);
  if (portal) code = code.replace("var PORTAL = '__PORTAL__';", `var PORTAL = '${portal}';`);
  vm.runInContext(code, ctx);
  return {
    sheets, props, ctx, fetches, triggers,
    get: (params) => JSON.parse(ctx.doGet({ parameter: params }).text),
    post: (body, params = {}) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) }, parameter: params }).text),
    setLock: (v) => { lockHeld = v; },
    clearCache: () => { Object.keys(cache).forEach(k => delete cache[k]); }
  };
}
module.exports = { createEnv };
