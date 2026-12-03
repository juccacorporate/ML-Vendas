/**
 * Proxy do Painel ML (novo painel em /painel) com o banco de dados em Google Sheets (Apps Script).
 *
 * - Reusa as proteções do núcleo antigo: só aceita URL de Web App do Google (anti-SSRF), tempo limite e leitura segura.
 * - O navegador envia a URL do Web App (cabeçalho x-painel-url) e o token (x-painel-token), OU o servidor usa as
 *   variáveis de ambiente PAINEL_WEBAPP_URL / PAINEL_TOKEN da Vercel. Mesmo com a URL em variável de ambiente, o
 *   navegador precisa enviar o token certo, então a rota nunca fica aberta para qualquer visitante.
 * - O token também é conferido pelo próprio Apps Script (segunda trava).
 * - Entrada por senha (recomendado): com PAINEL_WEBAPP_URL na Vercel, o navegador só informa a senha do portal
 *   (?action=login). Quem confere a senha é o próprio Apps Script (guarda só o hash) e devolve uma sessão assinada
 *   com o TOKEN, que o navegador manda em x-painel-sessao. O TOKEN nunca sai da planilha.
 */
import { isAllowedWebAppUrl, fetchText, describeHttpError, describeThrown, looksLikeHtml } from './sheetsProxy.js';

const LOGIN_MAX_FAILS = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginFails = new Map(); // ip -> { n, t } (por instância: freio contra tentativa e erro; o script tem outro)

const READ_ACTIONS = new Set(['ping', 'read', 'rev', 'selftest']);
const MAX_BODY_CHARS = 3_800_000;
const AUTH_CODES = new Set(['token', 'sem_token', 'sessao', 'senha']);
// ações da integração com o Mercado Livre (custo de publicidade); só estes campos são repassados ao script
const ML_ACTIONS = { mlStatus: [], mlSetup: ['clientId', 'secret', 'redirect'], mlAuthUrl: [], mlCode: ['code', 'state'], mlDisconnect: [], adsSync: ['full'] };

function fail(status, message, code) {
  return { status, body: { ok: false, code: code || 'proxy', error: message } };
}

function pick(headers, name) {
  const v = headers && (headers[name] || headers[name.toLowerCase()]);
  return Array.isArray(v) ? v[0] : v;
}

function clientIp(headers) { return String(pick(headers, 'x-forwarded-for') || pick(headers, 'x-real-ip') || 'local').split(',')[0].trim(); }
const serverUrl = env => { const u = String(env.PAINEL_WEBAPP_URL || '').trim(); return u && isAllowedWebAppUrl(u) ? u : ''; };

async function callScript(url, init, kind) {
  try {
    const { response, text } = await fetchText(url, init);
    if (!response.ok) return fail(502, describeHttpError(response.status, kind), 'http');
    if (looksLikeHtml(text)) {
      return fail(502, 'O Google devolveu uma página em vez de dados. No Apps Script, a implantação precisa estar com "Executar como: Eu" e "Quem pode acessar: Qualquer pessoa", e a URL deve terminar em /exec.', 'html');
    }
    let json;
    try { json = JSON.parse(text); } catch (e) { return fail(502, 'Resposta inesperada do Apps Script (não é JSON).', 'resposta'); }
    if (json && json.ok === false) {
      const st = AUTH_CODES.has(json.code) ? 401 : json.code === 'tentativas' ? 429 : json.code === 'sem_config' ? 503 : 422;
      return { status: st, body: json };
    }
    return { status: 200, body: json };
  } catch (error) {
    return fail(504, describeThrown(error, kind), 'rede');
  }
}

async function login(headers, env, now) {
  const url = serverUrl(env);
  if (!url) return fail(503, 'A entrada por senha ainda não foi ativada no servidor (variável PAINEL_WEBAPP_URL na Vercel).', 'sem_config');
  const ip = clientIp(headers), f = loginFails.get(ip);
  if (f && now - f.t < LOGIN_WINDOW_MS && f.n >= LOGIN_MAX_FAILS) return fail(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.', 'tentativas');
  const senha = String(pick(headers, 'x-painel-senha') || '');
  if (!senha) return fail(401, 'Digite a senha.', 'senha');
  const r = await callScript(url, { method: 'POST', retries: 0, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'login', senha }) }, 'read');
  if (r.body && r.body.code === 'senha') {
    const cur = f && now - f.t < LOGIN_WINDOW_MS ? f : { n: 0, t: now };
    cur.n++; loginFails.set(ip, cur);
  } else if (r.status === 200) loginFails.delete(ip);
  return r;
}

export async function painelRequest({ method, query, headers, body, env = process.env, now = Date.now() }) {
  const action0 = String((query && query.action) || '');
  if (action0 === 'modo') return { status: 200, body: { ok: true, senha: !!serverUrl(env) } };
  if (action0 === 'login') return login(headers, env, now);
  const sess = String(pick(headers, 'x-painel-sessao') || '').trim();
  const clientToken = String(pick(headers, 'x-painel-token') || '').trim();
  const webAppUrl = String(env.PAINEL_WEBAPP_URL || pick(headers, 'x-painel-url') || '').trim();

  if (!sess && env.PAINEL_TOKEN && clientToken !== env.PAINEL_TOKEN) {
    return fail(401, 'Token do painel incorreto.', 'token');
  }
  if (!sess && !clientToken) return fail(401, 'Informe o token de conexão na tela "Planilha".', 'token');
  if (sess && !/^\d{10,16}\.[A-Za-z0-9_-]{20,}$/.test(sess)) return fail(401, 'Sessão expirada. Entre de novo com a senha.', 'sessao');
  const cred = sess ? { session: sess } : { token: clientToken };
  if (!webAppUrl) return fail(400, 'A URL do Web App do Google Apps Script ainda não foi informada. Abra a tela "Planilha" do painel.', 'sem_url');
  if (!isAllowedWebAppUrl(webAppUrl)) {
    return fail(400, "A URL informada não é um Web App válido do Google Apps Script. Use a URL que começa com 'https://script.google.com/macros/s/' e termina com '/exec'.", 'url');
  }

  const isPost = method === 'POST';
  if (!isPost && method !== 'GET') return fail(405, 'Método não permitido.', 'metodo');

  let url = webAppUrl;
  const init = { method, retries: 0, headers: {} };
  if (isPost) {
    let payload = body;
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch (e) { return fail(400, 'Corpo inválido (JSON).', 'json'); }
    }
    const mlAction = payload && typeof payload.action === 'string' && Object.prototype.hasOwnProperty.call(ML_ACTIONS, payload.action) ? payload.action : '';
    let text;
    if (mlAction) {
      const fields = {};
      ML_ACTIONS[mlAction].forEach(k => { if (payload[k] !== undefined) fields[k] = typeof payload[k] === 'boolean' ? payload[k] : String(payload[k]).slice(0, 400); });
      text = JSON.stringify({ action: mlAction, ...fields, ...cred });
    } else {
      if (!payload || !Array.isArray(payload.ops) || !payload.ops.length) return fail(400, 'Nenhuma operação para gravar.', 'ops');
      text = JSON.stringify({ action: 'write', ops: payload.ops, ...cred });
    }
    if (text.length > MAX_BODY_CHARS) return fail(413, 'Envio grande demais. O painel divide em partes menores automaticamente; tente de novo.', 'tamanho');
    init.body = text;
    init.headers['Content-Type'] = 'text/plain;charset=utf-8'; // evita preflight do Apps Script
  } else {
    const action = String((query && query.action) || 'read');
    if (!READ_ACTIONS.has(action)) return fail(400, 'Ação desconhecida.', 'acao');
    url += `?action=${encodeURIComponent(action)}&${sess ? 'session' : 'token'}=${encodeURIComponent(sess || clientToken)}`;
    init.retries = action === 'selftest' ? 0 : 1;
  }

  return callScript(url, init, isPost ? 'write' : 'read');
}
