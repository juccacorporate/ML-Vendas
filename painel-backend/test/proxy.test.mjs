import assert from 'node:assert';
import { createRequire } from 'node:module';
import { painelRequest } from '../../api/_lib/painelProxy.js';
const require = createRequire(import.meta.url);
const { createEnv } = require('./mock-sheets.cjs');
const T = 'tok-abc';
const sheet = createEnv(T);
const URL_OK = 'https://script.google.com/macros/s/AKfycbxTESTE123/exec';
let calls = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method });
  const u = new URL(url);
  if (u.hostname !== 'script.google.com') throw new Error('host inesperado ' + u.hostname);
  const txt = init.method === 'POST' ? JSON.stringify(sheet.post(init.body)) : JSON.stringify(sheet.get(Object.fromEntries(u.searchParams)));
  return { ok: true, status: 200, text: async () => txt };
};
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('  ok -', name); };
const h = (o = {}) => ({ 'x-painel-url': URL_OK, 'x-painel-token': T, ...o });

await ok('lê pela ponte com URL e token do navegador', async () => { const r = await painelRequest({ method: 'GET', query: { action: 'read' }, headers: h(), env: {} }); assert.strictEqual(r.status, 200); assert.ok(r.body.ok); });
await ok('grava pela ponte e a planilha recebe', async () => { const r = await painelRequest({ method: 'POST', headers: h(), body: { ops: [{ t: 'Config', op: 'set', kv: { tax: 4 } }] }, env: {} }); assert.strictEqual(r.status, 200, JSON.stringify(r)); assert.ok(sheet.get({ action: 'read', token: T }).tables.Config.find(c => c.key === 'tax')); });
await ok('sem token: 401, sem chamar o Google', async () => { calls = []; const r = await painelRequest({ method: 'GET', query: {}, headers: { 'x-painel-url': URL_OK }, env: {} }); assert.strictEqual(r.status, 401); assert.strictEqual(calls.length, 0); });
await ok('URL fora do Google é recusada (anti-SSRF)', async () => { calls = []; for (const bad of ['http://169.254.169.254/latest', 'https://evil.com/macros/s/x/exec', 'https://script.google.com.evil.com/macros/s/x/exec']) { const r = await painelRequest({ method: 'GET', query: {}, headers: h({ 'x-painel-url': bad }), env: {} }); assert.strictEqual(r.status, 400, bad); } assert.strictEqual(calls.length, 0); });
await ok('token errado no Apps Script vira 401', async () => { const r = await painelRequest({ method: 'GET', query: { action: 'read' }, headers: h({ 'x-painel-token': 'errado' }), env: {} }); assert.strictEqual(r.status, 401); });
await ok('com variáveis de ambiente: URL do servidor, mas token do navegador continua obrigatório', async () => {
  const env = { PAINEL_WEBAPP_URL: URL_OK, PAINEL_TOKEN: T };
  let r = await painelRequest({ method: 'GET', query: { action: 'ping' }, headers: { 'x-painel-token': T }, env }); assert.strictEqual(r.status, 200);
  r = await painelRequest({ method: 'GET', query: { action: 'ping' }, headers: {}, env }); assert.strictEqual(r.status, 401);
  r = await painelRequest({ method: 'GET', query: { action: 'ping' }, headers: { 'x-painel-token': 'x' }, env }); assert.strictEqual(r.status, 401);
});
await ok('ação desconhecida, POST sem operações e método inválido', async () => {
  assert.strictEqual((await painelRequest({ method: 'GET', query: { action: 'apagar' }, headers: h(), env: {} })).status, 400);
  assert.strictEqual((await painelRequest({ method: 'POST', headers: h(), body: { ops: [] }, env: {} })).status, 400);
  assert.strictEqual((await painelRequest({ method: 'DELETE', headers: h(), env: {} })).status, 405);
});
await ok('Google devolve página de login: mensagem clara sobre acesso', async () => {
  const keep = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '<!DOCTYPE html><html>login</html>' });
  const r = await painelRequest({ method: 'GET', query: { action: 'read' }, headers: h(), env: {} }); globalThis.fetch = keep;
  assert.strictEqual(r.status, 502); assert.ok(/Qualquer pessoa/.test(r.body.error));
});
await ok('falha de rede vira erro 504 legível (sem derrubar a função)', async () => {
  const keep = globalThis.fetch; globalThis.fetch = async () => { throw new Error('ECONNRESET'); };
  const r = await painelRequest({ method: 'POST', headers: h(), body: { ops: [{ t: 'Config', op: 'set', kv: { a: 1 } }] }, env: {} }); globalThis.fetch = keep;
  assert.strictEqual(r.status, 504);
});
// entrada por senha (sessão assinada no servidor)
{
  const env = { PAINEL_WEBAPP_URL: URL_OK, PAINEL_TOKEN: T, PAINEL_SENHA: 'Senha-de-Teste1' };
  await ok('modo informa se a entrada por senha está configurada', async () => {
    assert.strictEqual((await painelRequest({ method: 'GET', query: { action: 'modo' }, headers: {}, env })).body.senha, true);
    assert.strictEqual((await painelRequest({ method: 'GET', query: { action: 'modo' }, headers: {}, env: {} })).body.senha, false);
  });
  await ok('login sem configuração no servidor: 503 claro', async () => {
    const r = await painelRequest({ method: 'GET', query: { action: 'login' }, headers: { 'x-painel-senha': 'x' }, env: { PAINEL_TOKEN: T } });
    assert.strictEqual(r.status, 503); assert.strictEqual(r.body.code, 'sem_config');
  });
  let sess;
  await ok('senha certa devolve sessão; com ela lê e grava sem token no navegador', async () => {
    const r = await painelRequest({ method: 'GET', query: { action: 'login' }, headers: { 'x-painel-senha': 'Senha-de-Teste1', 'x-forwarded-for': '1.1.1.1' }, env });
    assert.strictEqual(r.status, 200); sess = r.body.session; assert.ok(sess && !sess.includes(T));
    const rd = await painelRequest({ method: 'GET', query: { action: 'read' }, headers: { 'x-painel-sessao': sess }, env }); assert.strictEqual(rd.status, 200, JSON.stringify(rd));
    const w = await painelRequest({ method: 'POST', headers: { 'x-painel-sessao': sess }, body: { ops: [{ t: 'Config', op: 'set', kv: { s: 1 } }] }, env }); assert.strictEqual(w.status, 200);
  });
  await ok('senha errada: 401, e muitas tentativas bloqueiam o IP', async () => {
    for (let i = 0; i < 8; i++) assert.strictEqual((await painelRequest({ method: 'GET', query: { action: 'login' }, headers: { 'x-painel-senha': 'errada', 'x-forwarded-for': '9.9.9.9' }, env })).status, 401);
    const r = await painelRequest({ method: 'GET', query: { action: 'login' }, headers: { 'x-painel-senha': 'Senha-de-Teste1', 'x-forwarded-for': '9.9.9.9' }, env });
    assert.strictEqual(r.status, 429);
  });
  await ok('sessão adulterada, expirada ou de outra senha é recusada', async () => {
    calls = [];
    const bad = sess.slice(0, -2) + (sess.endsWith('AA') ? 'BB' : 'AA');
    assert.strictEqual((await painelRequest({ method: 'GET', query: { action: 'read' }, headers: { 'x-painel-sessao': bad }, env })).body.code, 'sessao');
    const later = Date.now() + 31 * 864e5;
    assert.strictEqual((await painelRequest({ method: 'GET', query: { action: 'read' }, headers: { 'x-painel-sessao': sess }, env, now: later })).body.code, 'sessao');
    assert.strictEqual((await painelRequest({ method: 'GET', query: { action: 'read' }, headers: { 'x-painel-sessao': sess }, env: { ...env, PAINEL_SENHA: 'nova' } })).body.code, 'sessao');
    assert.strictEqual(calls.length, 0);
  });
}
console.log(`\n${n} testes do proxy passaram`);
