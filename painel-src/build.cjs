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
html = rep(html, "</td>\n  </tr>`).join('');\n  const more=", "</td>\n    <td><button class=\"btn sm\" data-act=\"sale\" data-id=\"${x.id}\" title=\"Memória de cálculo e ações (estornar, prejuízo extra)\">Ver</button></td>\n  </tr>`).join('');\n  const more=");
html = rep(html, '<td colspan="2"></td></tr></tfoot>', '<td colspan="3"></td></tr></tfoot>');
html = rep(html, 'function vVisao(){\n', 'function vVisao(){\n  if(!S.lines.length)return welcomeCard();\n');
html = rep(html, '  <div class="g21">\n    <section class="card"><header><h3>${ico(\'trend\')}Fluxo de lucro', '  ${extraCards(A)}\n  ${bonusCard(A)}\n  ${adsCard(A,P,AD,showD)}\n  <div class="g21">\n    <section class="card"><header><h3>${ico(\'trend\')}Fluxo de lucro');
html = rep(html, "<select id=\"vprod\" data-bind=\"vprod\" style=\"margin-left:auto\">", "<button class=\"btn\" data-act=\"newmanual\" style=\"margin-left:auto\">+ Venda manual</button><select id=\"vprod\" data-bind=\"vprod\">");
// vCalc: preenchimento inicial depende de produtos existentes
html = rep(html, "const top=S.products.map(", "const top=!S.products.length?null:S.products.map(");

// 3) estrutura/eventos antigos -> novos
[head, rest] = cut(html, '/* ====================== estrutura da página', '</script>');
html = head + rd('sec-views.js') + '\n' + rd('sec-ads.js') + '\n' + rd('sec-app.js') + '\n' + rest;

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
/* estatística: resumo visual para reunião */
.rz:fullscreen{overflow:auto;background:var(--bg);padding:18px}
.rz-lead{font-size:16px;line-height:1.55;background:var(--accent-soft);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.rz-gantt{display:flex;flex-direction:column;gap:0}
.rz-row{display:grid;grid-template-columns:minmax(180px,280px) minmax(0,1fr);gap:12px;align-items:center;cursor:pointer;min-height:78px;padding:8px 0;border-bottom:1px solid var(--line)}
.rz-row.rz-head{cursor:default;height:18px;min-height:0;padding:0;border:0}
.rz-row:hover .rz-track{background:var(--row-h)}
.rz-name{display:flex;flex-direction:column;justify-content:center;font-size:12.5px;line-height:1.3;min-height:50px;min-width:0}
.rz-name b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.rz-name .hint{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.3em}
.rz-lane{display:flex;flex-direction:column;gap:5px}
.rz-sub{display:flex;flex-direction:column;gap:3px}
.rz-sl{position:relative;height:13px}
.rz-sb{position:absolute;left:0;top:4px;height:5px;border-radius:3px;display:block;min-width:3px}
.rz-sb.f{background:var(--blue)}
.rz-sb.c{background:var(--accent)}
.rz-sl-t{position:absolute;top:0;font-size:10.5px;line-height:13px;white-space:nowrap;font-weight:600}
.rz-sl-t.f{color:var(--blue)}
.rz-sl-t.c{color:var(--accent)}
.tip.rich{white-space:normal;width:max-content;max-width:350px;line-height:1.4;padding:12px 14px}
.tp-t{font-size:11px;color:var(--fg-3);text-transform:uppercase;letter-spacing:.05em}
.tp-h{font-size:15px;font-weight:700;margin:2px 0 1px}
.tp-h.bad{color:var(--bad)}.tp-h.ok{color:var(--good)}
.tp-n{font-size:11.5px;color:var(--fg-3);margin-bottom:8px}
.tp-c{border-top:1px solid var(--line-2);padding:8px 0 2px}
.tp-c b.f{color:var(--blue)}.tp-c b.c{color:var(--accent)}
.tp-flag{float:right;font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:99px;background:var(--bad-bg);color:var(--bad)}
.tp-flag.ok{background:var(--surface);color:var(--fg-3)}
.tp-s{font-size:11.5px;color:var(--fg-2);margin:2px 0 6px}
.tp-g{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.tp-g span{background:var(--surface);border-radius:8px;padding:5px 7px;font-size:10.5px;color:var(--fg-3);display:flex;flex-direction:column}
.tp-g span b{font-size:14px;color:var(--fg);font-weight:700}
.tp-f{border-top:1px solid var(--line-2);margin-top:6px;padding-top:6px;font-size:11px;color:var(--fg-3)}
.tp-f b{color:var(--fg)}
:root{--z:1}
@media (min-width:1780px){:root{--z:1.05}}
@media (min-width:2300px){:root{--z:1.2}}
@media (min-width:2900px){:root{--z:1.45}}
.app,.dlg{zoom:var(--z)}
.dlg{max-height:calc(92vh / var(--z))}
.acts{white-space:nowrap;text-align:right}
.acts .btn{background:transparent;border-color:transparent;color:var(--fg-3);padding:4px 9px;font-size:12px}
.acts .btn:hover{background:var(--surface-2);border-color:var(--line-2);color:var(--fg)}
.acts .btn.del:hover{color:var(--bad);border-color:var(--bad)}
.tw table.est td.acts,.tw table.est th:last-child{position:sticky;right:0;z-index:2;box-shadow:-10px 0 10px -10px rgba(0,0,0,.5)}
.tw table.est th:last-child{background:var(--surface)}
.tw table.est th,.tw table.est td{padding-left:9px;padding-right:9px}
.tw table.est td{padding-top:11px;padding-bottom:11px}
.tw table.est td .small-in{width:72px}
.tw table.est td .flex-in{width:76px}
.tw table.est td [data-bind=pevery]{width:88px}
.flex-in{width:68px}
.tw table.est th,.tw table.est td{padding-left:8px;padding-right:8px}
.flex-in{width:72px;text-align:right;font-weight:700;border-color:var(--accent)!important}
.rz-tg{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin-right:6px;padding:0;border:1px solid var(--line-2);border-radius:5px;background:var(--surface-2);color:var(--fg-3);font:700 13px/1 inherit;cursor:pointer;vertical-align:1px}
.rz-tg:hover{color:var(--fg);border-color:var(--accent)}
.rz-hidbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 0;font-size:12px;color:var(--fg-3);border-bottom:1px solid var(--line)}
.rz-chip{border:1px dashed var(--line-2);background:transparent;color:var(--fg-2);border-radius:999px;padding:2px 10px;font-size:11.5px;cursor:pointer}
.rz-chip:hover{border-color:var(--accent);color:var(--fg)}
.rz-chip.all{border-style:solid;color:var(--accent)}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:0}
.dot.f{background:var(--blue)}
.dot.c{background:var(--accent)}
.rz-track{position:relative;height:30px;background:var(--row-b);border-radius:8px;overflow:visible}
.rz-head .rz-track{background:none;height:18px}
.rz-tick{position:absolute;top:0;transform:translateX(-50%);font-size:11px;color:var(--fg-3);white-space:nowrap}
.rz-grid{position:absolute;top:0;bottom:0;border-left:1px dashed var(--line-2)}
.rz-bar{position:absolute;left:0;top:6px;height:18px;border-radius:6px;opacity:.85;display:flex;align-items:center;justify-content:flex-end;padding-right:6px;font-size:11px;font-weight:650;color:#0b0c0e}
.rz-ord{position:absolute;top:8px;width:13px;height:13px;margin-left:-6.5px;transform:rotate(45deg);background:var(--fg);border:2px solid var(--bg);border-radius:2px}
.rz-ord.first{background:var(--bad);width:15px;height:15px;margin-left:-7.5px;top:7px}
.rz-legend{display:flex;gap:16px;flex-wrap:wrap;font-size:12px;color:var(--fg-2);margin-top:4px}
.rz-legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-2px}
.rz-legend i.rz-dia{transform:rotate(45deg);background:var(--bad);width:10px;height:10px}
.rz-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px}
.rz-card{border:1px solid var(--line);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px;cursor:pointer;background:var(--surface)}
.rz-card:hover{border-color:var(--accent)}
.rz-top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
.rz-title{font-size:14px;line-height:1.3;min-height:2.6em}
.rz-say{font-size:14px;color:var(--fg-2)}
.rz-big{font-size:22px;color:var(--fg)}
.rz-rhythm,.rz-proj{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:8px;align-items:end}
.rz-proj{grid-template-columns:repeat(3,minmax(0,1fr))}
.rz-rhythm>div,.rz-proj>div{display:flex;flex-direction:column;background:var(--row-b);border-radius:10px;padding:7px 9px}
.rz-rhythm small,.rz-proj small{font-size:11px;color:var(--fg-3)}
.rz-rhythm b,.rz-proj b{font-size:19px;font-variant-numeric:tabular-nums}
.rz-rhythm span{font-size:11px;color:var(--fg-3)}
.rz-chan{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.rz-chan>div{display:flex;flex-direction:column;background:var(--row-b);border-radius:10px;padding:7px 9px}
.rz-chan small{font-size:11px;color:var(--fg-3)}
.rz-chan b{font-size:17px;font-variant-numeric:tabular-nums}
.rz-chan span{font-size:11px;color:var(--fg-3)}
.rz-rhythm .rz-spark{background:none;padding:0;align-items:flex-end}
.rz-stock{display:flex;flex-direction:column;gap:6px;font-size:13px}
.rz-rec{margin-top:auto;display:flex;gap:10px;align-items:flex-start;border-radius:10px;padding:10px 12px;font-size:13.5px;line-height:1.45;background:var(--good-bg)}
.rz-rec.bad{background:var(--bad-bg)}
.rz-rec.warn{background:var(--warn-bg, rgba(240,180,60,.14))}
.rz-rec svg{flex:none;margin-top:2px}
@media (max-width:700px){.rz-row{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion`);

// dados
let raw = 'null', seed = 'null';
let out = path.join(dir, '..', 'public', 'painel', 'index.html');
if (demoIdx > 0) {
  const XLSX = require(path.join(dir, '..', 'node_modules', 'xlsx'));
  const wb = XLSX.readFile(process.argv[demoIdx + 1]);
  const m0 = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  // o relatório do ML tem linhas de título antes do cabeçalho: procura a linha com "N.º de venda"
  const nz = v => String(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const hr = m0.findIndex((r, i) => i < 15 && r.some(c => /^n.{0,3} de venda/.test(nz(c)))); if (hr < 0) throw new Error('cabeçalho "N.º de venda" não encontrado');
  const m = m0.slice(hr), H = m[0].map(nz), find = n => H.findIndex(x => x === nz(n) || x.startsWith(nz(n)));
  // só as colunas usadas pelo painel (nada de dados pessoais dos compradores)
  const want = ['N.º de venda', 'Data de venda', 'Estado', 'Descrição do status', 'Unidades', 'Receita por produtos (BRL)', 'Receita por acréscimo no preço (pago pelo comprador)', 'Taxa de parcelamento equivalente ao acréscimo', 'Tarifa de venda e impostos (BRL)', 'Receita por envio (BRL)', 'Tarifas de envio (BRL)', 'Custo de envio com base nas medidas e peso declarados', 'Custo por diferenças nas medidas e no peso do pacote', 'Custo de envio por troca de produto', 'Descontos e bônus', 'Cancelamentos e reembolsos (BRL)', 'Total (BRL)', 'SKU', '# de anúncio', 'Título do anúncio', 'Preço unitário de venda do anúncio (BRL)', 'Estado#UF', 'Forma de entrega', 'Identificador do envio', 'Venda por publicidade', 'Reclamação aberta'];
  const idx = want.map(n => (n === 'Estado#UF' ? H.lastIndexOf('estado') : find(n)));
  const opt = ['Custo de envio com base nas medidas e peso declarados', 'Custo por diferenças nas medidas e no peso do pacote', 'Custo de envio por troca de produto', 'Identificador do envio', 'SKU'];
  if (idx.some((i, k) => i < 0 && !opt.includes(want[k]))) throw new Error('coluna ausente na planilha de exemplo: ' + want.filter((n, k) => idx[k] < 0 && !opt.includes(n)).join(', '));
  raw = JSON.stringify({ header: want.map(n => (n === 'Estado#UF' ? 'Estado' : n)), rows: m.slice(1).filter(r => String(r[0]).trim()).map(r => idx.map(i => { const v = i < 0 ? '' : r[i]; return typeof v === 'string' ? v.trim() : v; })) });
  seed = JSON.stringify(JSON.parse(rd('seed.json')));
  out = path.join(dir, 'demo.html');
}
html = rep(html, 'const RAW = /*__RAW__*/null;', 'const RAW = ' + raw.replace(/\$/g, '$$$$') + ';');
html = rep(html, 'const SEED = /*__SEED__*/null;', 'const SEED = ' + seed.replace(/\$/g, '$$$$') + ';');
const gs = fs.readFileSync(path.join(dir, '..', 'painel-backend', 'Code.gs'), 'utf8').split(String.fromCharCode(13)).join('');
const BUILD = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + (demoIdx > 0 ? ' demo' : '');
html = html.replace('const SEED = ', () => 'const BUILD = ' + JSON.stringify(BUILD) + ';\nconst SEED = ');
html = html.replace('const SEED = ', () => 'const APPS_SCRIPT = ' + JSON.stringify(gs).replace(/<\/script/gi, '<\\/script') + ';\nconst SEED = ');
html = html.replace(/<title>[^<]*<\/title>/, '<title>Painel ML</title>');
if (demoIdx <= 0) html = html.replace('<title>Painel ML</title>', '<title>Painel ML</title>\n<meta name="robots" content="noindex,nofollow">');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('gerado', path.relative(process.cwd(), out), (html.length / 1024).toFixed(0) + 'KB', demoIdx > 0 ? '(demonstração, com dados)' : '(publicável, sem dados)');
