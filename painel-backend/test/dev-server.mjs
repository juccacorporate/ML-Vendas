// Servidor de desenvolvimento: serve /painel e emula /api/painel usando o Code.gs de verdade sobre uma planilha em memória.
//   node painel-backend/test/dev-server.mjs [porta] [arquivo.xlsx de teste]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { painelRequest } from '../../api/_lib/painelProxy.js';
const require = createRequire(import.meta.url);
const { createEnv } = require('./mock-sheets.cjs');
const { fakeMl } = require('./fake-ml.cjs'); // API do Mercado Livre simulada (chave secreta: segredo-de-teste-1234567890, código: TG-code-ok)
const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 3940), testXlsx = process.argv[3];
const TOKEN = 'tok-e2e';
// PAINEL_DEV_SENHA=... liga a entrada por senha (senha no script, URL "na Vercel")
const DEV_PW = process.env.PAINEL_DEV_SENHA;
const sheet = createEnv(TOKEN, DEV_PW ? 'dev:' + crypto.createHash('sha256').update('dev' + DEV_PW.replace(/\s+/g, '')).digest('hex') : null, { ml: fakeMl().handler });
const ENV = DEV_PW ? { PAINEL_WEBAPP_URL: 'https://script.google.com/macros/s/AKfycbxMOCK123/exec' } : {};
const log = [];
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); if (u.hostname !== 'script.google.com') throw new Error('host inesperado');
  if (globalThis.__FAIL) { throw new Error('ECONNRESET simulado'); }
  const txt = init.method === 'POST' ? JSON.stringify(sheet.post(init.body)) : JSON.stringify(sheet.get(Object.fromEntries(u.searchParams)));
  log.push((init.method || 'GET') + ' ' + (u.searchParams.get('action') || 'write')); return { ok: true, status: 200, text: async () => txt };
};
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/painel') {
    let body = ''; for await (const c of req) body += c;
    const r = await painelRequest({ method: req.method, query: Object.fromEntries(u.searchParams), headers: req.headers, body: body ? body : undefined, env: ENV });
    res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(r.body));
  }
  if (u.pathname === '/__dev/post') { let b = ''; for await (const c of req) b += c; const o = JSON.parse(b); o.token = TOKEN; res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(sheet.post(JSON.stringify(o)))); } // "outro navegador" gravando direto
  if (u.pathname === '/__dev/fail') { globalThis.__FAIL = u.searchParams.get('on') === '1'; res.end('ok'); return; }
  if (u.pathname === '/__dev/log') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(log)); }
  if (u.pathname === '/__dev/sheet') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(sheet.get({ action: 'read', token: TOKEN }))); }
  if (u.pathname === '/__dev/vendas.xlsx' && testXlsx) { res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(fs.readFileSync(testXlsx)); }
  if (u.pathname === '/painel' || u.pathname === '/painel/') {
    const f = path.join(here, '..', '..', u.searchParams.get('demo') ? 'painel-src/demo.html' : 'public/painel/index.html');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + fs.readFileSync(f, 'utf8'));
  }
  res.writeHead(404); res.end('nao encontrado');
}).listen(port, '127.0.0.1', () => console.log('dev em http://127.0.0.1:' + port + '/painel/ (token ' + TOKEN + ')'));
