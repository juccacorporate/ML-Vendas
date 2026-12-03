import { painelRequest } from './_lib/painelProxy.js';

/**
 * Função serverless da Vercel: ponte entre o Painel ML (/painel) e o banco de dados no Google Sheets.
 * Sem CORS aberto de propósito: o painel chama esta rota no mesmo domínio.
 */
export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const result = await painelRequest({ method: req.method, query: req.query || {}, headers: req.headers || {}, body: req.body });
  res.status(result.status).json(result.body);
}
