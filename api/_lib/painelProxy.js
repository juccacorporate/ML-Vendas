/**
 * Proxy do Painel ML (novo painel em /painel) com o banco de dados em Google Sheets (Apps Script).
 *
 * - Reusa as proteções do núcleo antigo: só aceita URL de Web App do Google (anti-SSRF), tempo limite e leitura segura.
 * - O navegador envia a URL do Web App (cabeçalho x-painel-url) e o token (x-painel-token), OU o servidor usa as
 *   variáveis de ambiente PAINEL_WEBAPP_URL / PAINEL_TOKEN da Vercel. Mesmo com a URL em variável de ambiente, o
 *   navegador precisa enviar o token certo, então a rota nunca fica aberta para qualquer visitante.
 * - O token também é conferido pelo próprio Apps Script (segunda trava).
 */
import { isAllowedWebAppUrl, fetchText, describeHttpError, describeThrown, looksLikeHtml } from './sheetsProxy.js';

const READ_ACTIONS = new Set(['ping', 'read', 'rev', 'selftest']);
const MAX_BODY_CHARS = 3_800_000;

function fail(status, message, code) {
  return { status, body: { ok: false, code: code || 'proxy', error: message } };
}

function pick(headers, name) {
  const v = headers && (headers[name] || headers[name.toLowerCase()]);
  return Array.isArray(v) ? v[0] : v;
}

export async function painelRequest({ method, query, headers, body, env = process.env }) {
  const clientToken = String(pick(headers, 'x-painel-token') || '').trim();
  const webAppUrl = String(env.PAINEL_WEBAPP_URL || pick(headers, 'x-painel-url') || '').trim();

  if (env.PAINEL_TOKEN && clientToken !== env.PAINEL_TOKEN) {
    return fail(401, 'Token do painel incorreto.', 'token');
  }
  if (!clientToken) return fail(401, 'Informe o token de conexão na tela "Planilha".', 'token');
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
    if (!payload || !Array.isArray(payload.ops) || !payload.ops.length) return fail(400, 'Nenhuma operação para gravar.', 'ops');
    const text = JSON.stringify({ action: 'write', ops: payload.ops, token: clientToken });
    if (text.length > MAX_BODY_CHARS) return fail(413, 'Envio grande demais. O painel divide em partes menores automaticamente; tente de novo.', 'tamanho');
    init.body = text;
    init.headers['Content-Type'] = 'text/plain;charset=utf-8'; // evita preflight do Apps Script
  } else {
    const action = String((query && query.action) || 'read');
    if (!READ_ACTIONS.has(action)) return fail(400, 'Ação desconhecida.', 'acao');
    url += `?action=${encodeURIComponent(action)}&token=${encodeURIComponent(clientToken)}`;
    init.retries = action === 'selftest' ? 0 : 1;
  }

  try {
    const { response, text } = await fetchText(url, init);
    if (!response.ok) return fail(502, describeHttpError(response.status, isPost ? 'write' : 'read'), 'http');
    if (looksLikeHtml(text)) {
      return fail(502, 'O Google devolveu uma página em vez de dados. No Apps Script, a implantação precisa estar com "Executar como: Eu" e "Quem pode acessar: Qualquer pessoa", e a URL deve terminar em /exec.', 'html');
    }
    let json;
    try { json = JSON.parse(text); } catch (e) { return fail(502, 'Resposta inesperada do Apps Script (não é JSON).', 'resposta'); }
    if (json && json.ok === false) {
      return { status: json.code === 'token' || json.code === 'sem_token' ? 401 : 422, body: json };
    }
    return { status: 200, body: json };
  } catch (error) {
    return fail(504, describeThrown(error, isPost ? 'write' : 'read'), 'rede');
  }
}
