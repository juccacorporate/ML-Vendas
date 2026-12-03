// Monta o painel em um único HTML.
//   node painel-src/build.cjs                      -> public/painel/index.html (versão publicada: SEM dados, só conecta à planilha)
//   node painel-src/build.cjs --demo <vendas.xlsx> -> painel-src/demo.html (dados de exemplo embutidos; NUNCA publicar em repositório público)
const fs = require('fs'), path = require('path');
const dir = __dirname, rd = f => fs.readFileSync(path.join(dir, f), 'utf8').split(String.fromCharCode(13)).join('');
const demoIdx = process.argv.indexOf('--demo');
let html = rd('base-v1.html');
const cut = (src, from, to) => { const a = src.indexOf(from), b = to ? src.indexOf(to, a) : src.length; if (a < 0 || b < 0) throw new Error('marcador não encontrado: ' + from + ' / ' + to); return [src.slice(0, a), src.slice(b)]; };
const rep = (s, a, b, all) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return all ? s.split(a).join(b) : s.replace(a, b); };

// 1) estado/cálculo antigos -> novos
let [head, rest] = cut(html, '/* ====================== estado e persistência', '/* ====================== gráficos');
html = head + rd('sec-state.js') + '\n' + rd('sec-calc.js') + '\n' + rest;
// 2) estoque/importar antigos -> removidos (os novos entram depois do vCalc)
[head, rest] = cut(html, 'function stockOf(p){', 'function vCalc(){');
html = head + rest;
// patches nos trechos reaproveitados
html = html.split('x.manual').join('x.okd');
html = rep(html, 'S.tax', 'S.cfg.tax', true);
html = rep(html, 'S.lossShip', 'S.cfg.lossShip', true);
html = rep(html, '<th>OK</th></tr></thead>', '<th>OK</th><th></th></tr></thead>');
html = rep(html, "</td>\n  </tr>`).join('');\n  const more=", "</td>\n    <td><button class=\"btn sm\" data-act=\"sale\" data-id=\"${x.id}\">Detalhes</button></td>\n  </tr>`).join('');\n  const more=");
html = rep(html, '<td colspan="2"></td></tr></tfoot>', '<td colspan="3"></td></tr></tfoot>');
html = rep(html, 'function vVisao(){\n', 'function vVisao(){\n  if(!S.lines.length)return welcomeCard();\n');
html = rep(html, '  <div class="g21">\n    <section class="card"><header><h3>${ico(\'trend\')}Fluxo de lucro', '  ${extraCards(A)}\n  <div class="g21">\n    <section class="card"><header><h3>${ico(\'trend\')}Fluxo de lucro');
html = rep(html, "<select id=\"vprod\" data-bind=\"vprod\" style=\"margin-left:auto\">", "<button class=\"btn\" data-act=\"newmanual\" style=\"margin-left:auto\">+ Venda manual</button><select id=\"vprod\" data-bind=\"vprod\">");
// vCalc: preenchimento inicial depende de produtos existentes
html = rep(html, "const top=S.products.map(", "const top=!S.products.length?null:S.products.map(");

// 3) estrutura/eventos antigos -> novos
[head, rest] = cut(html, '/* ====================== estrutura da página', '</script>');
html = head + rd('sec-views.js') + '\n' + rd('sec-app.js') + '\n' + rest;

// HTML/CSS extras
html = rep(html, '<div class="tip" id="tip"></div>', '<div class="tip" id="tip"></div>\n<div id="modal"></div>\n<div class="toast" id="toast" hidden></div>');
html = rep(html, '@media (prefers-reduced-motion', `.ov{position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.55);display:grid;place-items:center;padding:16px}
.dlg{width:100%;background:var(--surface);border:1px solid var(--line-2);border-radius:16px;max-height:92vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.45)}
.dh{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--surface)}
.db{padding:16px 18px 20px}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(20px + env(safe-area-inset-bottom,0px));z-index:90;background:var(--fg);color:var(--bg);padding:9px 16px;border-radius:99px;font-weight:550;box-shadow:0 8px 30px rgba(0,0,0,.35)}
textarea{max-width:100%}
/* listas zebradas (linha escura / linha cinza), como no Excel */
:root{--row-a:#0d0e10;--row-b:#1e2025;--row-h:#262932}
@media (prefers-color-scheme: light){:root:not([data-theme="dark"]){--row-a:#ffffff;--row-b:#eef0f4;--row-h:#e3e6ee}}
:root[data-theme="light"]{--row-a:#ffffff;--row-b:#eef0f4;--row-h:#e3e6ee}
tbody tr:nth-child(odd) td{background:var(--row-a)}
tbody tr:nth-child(even) td{background:var(--row-b)}
tbody tr:hover td{background:var(--row-h)}
tbody tr.loss td{background:var(--bad-bg)}
tbody tr.pick.on td{background:var(--accent-soft)}
td{border-bottom-color:transparent}
@media (prefers-reduced-motion`);

// dados
let raw = 'null', seed = 'null';
let out = path.join(dir, '..', 'public', 'painel', 'index.html');
if (demoIdx > 0) {
  const XLSX = require(path.join(dir, '..', 'node_modules', 'xlsx'));
  const wb = XLSX.readFile(process.argv[demoIdx + 1]);
  const m = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  const H = m[0], find = (n, f = 0) => H.findIndex((x, i) => i >= f && String(x).trim() === n);
  const want = ['N.º de venda', 'Data de venda', 'Estado', 'Descrição do status', 'Unidades', 'Receita por produtos (BRL)', 'Receita por acréscimo no preço (pago pelo comprador)', 'Taxa de parcelamento equivalente ao acréscimo', 'Tarifa de venda e impostos (BRL)', 'Receita por envio (BRL)', 'Tarifas de envio (BRL)', 'Custo de envio com base nas medidas e peso declarados', 'Custo por diferenças nas medidas e no peso do pacote', 'Descontos e bônus', 'Cancelamentos e reembolsos (BRL)', 'Total (BRL)', 'SKU', '# de anúncio', 'Título do anúncio', 'Preço unitário de venda do anúncio (BRL)', 'Estado#UF', 'Forma de entrega', 'Venda por publicidade', 'Reclamação aberta'];
  const idx = want.map(n => (n === 'Estado#UF' ? H.lastIndexOf('Estado') : find(n)));
  if (idx.some(i => i < 0)) throw new Error('coluna ausente na planilha de exemplo');
  raw = JSON.stringify({ header: want.map(n => (n === 'Estado#UF' ? 'Estado' : n)), rows: m.slice(1).filter(r => String(r[0]).trim()).map(r => idx.map(i => { const v = r[i]; return typeof v === 'string' ? v.trim() : v; })) });
  seed = JSON.stringify(JSON.parse(rd('seed.json')));
  out = path.join(dir, 'demo.html');
}
html = rep(html, 'const RAW = /*__RAW__*/null;', 'const RAW = ' + raw.replace(/\$/g, '$$$$') + ';');
html = rep(html, 'const SEED = /*__SEED__*/null;', 'const SEED = ' + seed.replace(/\$/g, '$$$$') + ';');
const gs = fs.readFileSync(path.join(dir, '..', 'painel-backend', 'Code.gs'), 'utf8').split(String.fromCharCode(13)).join('');
html = html.replace('const SEED = ', () => 'const APPS_SCRIPT = ' + JSON.stringify(gs).replace(/<\/script/gi, '<\\/script') + ';\nconst SEED = ');
html = html.replace(/<title>[^<]*<\/title>/, '<title>Painel ML</title>');
if (demoIdx <= 0) html = html.replace('<title>Painel ML</title>', '<title>Painel ML</title>\n<meta name="robots" content="noindex,nofollow">');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('gerado', path.relative(process.cwd(), out), (html.length / 1024).toFixed(0) + 'KB', demoIdx > 0 ? '(demonstração, com dados)' : '(publicável, sem dados)');
