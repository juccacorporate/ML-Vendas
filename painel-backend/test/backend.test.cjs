const assert = require('assert');
const { createEnv } = require('./mock-sheets.cjs');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ok -', name); };
const T = 'tok-123';

// 1. sem token configurado: recusa tudo
{ const e = createEnv(null);
  ok('token não configurado recusa leitura e escrita', () => {
    assert.strictEqual(e.get({ action: 'read', token: 'x' }).code, 'sem_token');
    assert.strictEqual(e.post({ token: 'x', ops: [{ t: 'Config', op: 'set', kv: { a: 1 } }] }).code, 'sem_token');
  }); }

const e = createEnv(T);
ok('token errado é recusado', () => { assert.strictEqual(e.get({ action: 'read', token: 'nope' }).code, 'token'); assert.strictEqual(e.post({ token: 'nope', ops: [] }).code, 'token'); });
ok('ping cria/lista tabelas', () => { const r = e.get({ action: 'ping', token: T }); assert.ok(r.ok); assert.ok(r.tables.includes('Vendas')); });
ok('leitura inicial vem vazia e cria abas', () => { const r = e.get({ action: 'read', token: T }); assert.ok(r.ok); assert.strictEqual(r.tables.Vendas.length, 0); assert.ok(e.sheets.Vendas && e.sheets.Produtos && e.sheets.Movimentos); });

const venda = (id, extra = {}) => Object.assign({ id, day: '2026-12-01', ts: '07:02', st: 'Entregue', units: 1, rev: 25.19, fee: 3.53, shf: 6.95, tot: 14.71, lid: 'MLB0000000001', title: 'Kit', uf: 'SP' }, extra);
ok('upsert insere vendas e preserva IDs de 16 dígitos como texto', () => {
  const w = e.post({ token: T, ops: [{ t: 'Vendas', op: 'upsert', rows: [venda('2000019910964628'), venda('2000016378719281', { units: 2 })] }] });
  assert.ok(w.ok, JSON.stringify(w)); assert.strictEqual(w.rev, 1);
  const r = e.get({ action: 'read', token: T }).tables.Vendas;
  assert.strictEqual(r.length, 2); assert.strictEqual(r[0].id, '2000019910964628'); assert.strictEqual(typeof r[0].rev, 'number');
});
ok('upsert atualiza sem duplicar e mescla só os campos enviados', () => {
  e.post({ token: T, ops: [{ t: 'Vendas', op: 'upsert', rows: [{ id: '2000019910964628', st: 'Cancelada', cancel: 1, lossExtra: 5 }] }] });
  const r = e.get({ action: 'read', token: T }).tables.Vendas;
  assert.strictEqual(r.length, 2); const a = r.find(x => x.id === '2000019910964628');
  assert.strictEqual(a.st, 'Cancelada'); assert.strictEqual(a.cancel, 1); assert.strictEqual(a.tot, 14.71); assert.strictEqual(a.title, 'Kit');
});
ok('upsert em lote (1500 linhas) em uma chamada', () => {
  const rows = []; for (let i = 0; i < 1500; i++) rows.push(venda('2000011000000' + String(100000 + i)));
  const w = e.post({ token: T, ops: [{ t: 'Vendas', op: 'upsert', rows }] }); assert.ok(w.ok);
  assert.strictEqual(e.get({ action: 'read', token: T }).tables.Vendas.length, 1502);
  const w2 = e.post({ token: T, ops: [{ t: 'Vendas', op: 'upsert', rows }] }); assert.ok(w2.ok);
  assert.strictEqual(e.get({ action: 'read', token: T }).tables.Vendas.length, 1502);
});
ok('delete remove só as chaves pedidas', () => {
  const w = e.post({ token: T, ops: [{ t: 'Vendas', op: 'delete', keys: ['2000016378719281', 'inexistente'] }] }); assert.ok(w.ok); assert.strictEqual(w.applied, 1);
  const r = e.get({ action: 'read', token: T }).tables.Vendas; assert.strictEqual(r.length, 1501); assert.ok(!r.find(x => x.id === '2000016378719281'));
});
ok('produtos, movimentos, confirmações e config', () => {
  const w = e.post({ token: T, ops: [
    { t: 'Produtos', op: 'upsert', rows: [{ id: 'p1', key: 'kit', name: 'Kit 144', cost: 6, stock: 510, min: 5, every: 400, listings: 'MLB1|MLB2' }] },
    { t: 'Movimentos', op: 'upsert', rows: [{ id: 'm1', pid: 'p1', date: '2026-12-01', type: 'compra', qty: 800, cost: 6.2, note: '' }] },
    { t: 'Confirmacoes', op: 'upsert', rows: [{ id: '2000019910964628', kind: 'ok', at: '2026-12-01' }] },
    { t: 'Config', op: 'set', kv: { tax: 4, capital: 500, banned: ['x', 'y'] } } ] });
  assert.ok(w.ok, JSON.stringify(w));
  const t = e.get({ action: 'read', token: T }).tables;
  assert.strictEqual(t.Produtos[0].listings, 'MLB1|MLB2'); assert.strictEqual(t.Movimentos[0].qty, 800);
  assert.strictEqual(t.Confirmacoes[0].kind, 'ok'); assert.strictEqual(t.Config.find(c => c.key === 'capital').value, '500');
  assert.strictEqual(t.Config.find(c => c.key === 'banned').value, '["x","y"]');
});
ok('replace com lista vazia é recusado (proteção contra apagar tudo)', () => {
  const r = e.post({ token: T, ops: [{ t: 'Produtos', op: 'replace', rows: [] }] });
  assert.strictEqual(r.ok, false); assert.ok(/apagaria/.test(r.error));
  assert.strictEqual(e.get({ action: 'read', token: T }).tables.Produtos.length, 1);
});
ok('operação inválida / tabela inválida não grava nada', () => {
  const before = e.get({ action: 'rev', token: T }).rev;
  assert.strictEqual(e.post({ token: T, ops: [{ t: 'Config', op: 'set', kv: { z: 1 } }, { t: 'Lixo', op: 'upsert', rows: [] }] }).ok, false);
  assert.strictEqual(e.get({ action: 'rev', token: T }).rev, before);
  assert.ok(!e.get({ action: 'read', token: T }).tables.Config.find(c => c.key === 'z'));
});
ok('lock ocupado devolve erro claro e não grava', () => {
  e.setLock(true); const r = e.post({ token: T, ops: [{ t: 'Config', op: 'set', kv: { q: 1 } }] }); e.setLock(false);
  assert.strictEqual(r.code, 'ocupado');
});
ok('JSON inválido e ação desconhecida', () => {
  assert.strictEqual(e.post('{quebrado').code, 'json'); assert.strictEqual(e.get({ action: 'xyz', token: T }).code, 'acao');
});
ok('rev só aumenta em gravações bem-sucedidas', () => { const a = e.get({ action: 'rev', token: T }).rev; e.post({ token: T, ops: [{ t: 'Config', op: 'set', kv: { w: 1 } }] }); assert.strictEqual(e.get({ action: 'rev', token: T }).rev, a + 1); });
ok('selftest faz escrever, ler e apagar', () => { const r = e.get({ action: 'selftest', token: T }); assert.ok(r.ok && r.wrote && r.read && r.deleted, JSON.stringify(r)); });
ok('evolução de colunas: cabeçalho antigo ganha colunas novas sem perder dados', () => {
  const s = e.sheets.Movimentos._st; s.rows[0] = ['id', 'pid', 'date', 'type', 'qty', 'cost', 'note']; // sem updatedAt
  const t = e.get({ action: 'read', token: T }).tables.Movimentos; assert.strictEqual(t[0].qty, 800); assert.ok('updatedAt' in t[0]);
});
console.log(`\n${n} testes do Apps Script passaram`);
