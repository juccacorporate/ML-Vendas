// API do Mercado Livre simulada (OAuth + Product Ads), só com dados inventados. Usada nos testes e no servidor de desenvolvimento.
function fakeMl(o = {}) {
  const st = { refresh: 'TG-refresh-1', revoked: false, calls: [], noAds: !!o.noAds };
  const day = u => (u.match(/date_from=(\d{4}-\d{2}-\d{2})/) || [])[1];
  // custo por grupo e dia (dias com número par de dia do mês têm o dobro); grupo G2 tem dois anúncios e R$ 1 sem anúncio
  const gcost = (g, d) => { const k = Number(d.slice(8)) % 2 ? 1 : 2; return g === 'G1' ? 5.5 * k : g === 'G2' ? 10 * k : 0; };
  const handler = (url, req) => {
    st.calls.push(url);
    const H = (req && req.headers) || {};
    if (url.endsWith('/oauth/token')) {
      const f = req.payload || {};
      if (f.client_secret !== (o.secret || 'segredo-de-teste-1234567890')) return { code: 401, body: { error: 'invalid_client' } };
      if (f.grant_type === 'authorization_code') {
        if (f.code !== 'TG-code-ok') return { code: 400, body: { error: 'invalid_grant', message: 'code expired' } };
        st.refresh = 'TG-refresh-1'; return { code: 200, body: { access_token: 'APP_USR-acc-1', expires_in: 21600, refresh_token: st.refresh, user_id: 123456 } };
      }
      if (f.grant_type === 'refresh_token') {
        if (st.revoked || f.refresh_token !== st.refresh) return { code: 400, body: { error: 'invalid_grant' } };
        st.refresh = st.refresh + 'x'; return { code: 200, body: { access_token: 'APP_USR-acc-2', expires_in: 21600, refresh_token: st.refresh, user_id: 123456 } };
      }
      return { code: 400, body: { error: 'unsupported_grant_type' } };
    }
    if (!/^Bearer APP_USR-acc-/.test(H.Authorization || '')) return { code: 401, body: { message: 'invalid access token' } };
    if (url.includes('/advertising/advertisers?product_id=PADS')) {
      if (st.noAds) return { code: 404, body: { message: 'No permissions found for user_id' } };
      return { code: 200, body: { advertisers: [{ advertiser_id: 777, site_id: 'MLB', advertiser_name: 'Teste' }] } };
    }
    if (/\/advertisers\/777\/product_ads\/campaigns\/search/.test(url)) return { code: 200, body: { paging: { total: 2, offset: 0, limit: 50 }, results: [{ id: 'C1' }, { id: 'C2' }] } };
    let m = url.match(/\/product_ads\/campaigns\/(C\d)\/ad_groups\/metrics/);
    if (m) {
      const d = day(url);
      const res = m[1] === 'C1' ? [{ ad_group_id: 'G1', metrics: { cost: gcost('G1', d), clicks: 3, prints: 100, direct_amount: 40, indirect_amount: 5, direct_units_quantity: 1, indirect_units_quantity: 0 } },
        { ad_group_id: 'G9', metrics: { cost: 0, clicks: 0 } }]
        : [{ ad_group_id: 'G2', metrics: { cost: gcost('G2', d), clicks: 7, prints: 300, direct_amount: 0, indirect_amount: 0 } }];
      return { code: 200, body: [{ date: d, results: res }] }; // formato real: lista de blocos por dia
    }
    m = url.match(/\/product_ads\/ad_groups\/(G\d)\/ads\?/);
    if (m) {
      const d = day(url), k = gcost('G2', d) / 10;
      return { code: 200, body: { results: [{ item_id: 'MLB222', metrics: { cost: 6 * k, clicks: 4 } }, { item_id: 'MLB333', metrics: { cost: 3 * k, clicks: 3 } }, { item_id: 'MLB444', metrics: { cost: 0 } }] } };
    }
    m = url.match(/\/product_ads\/ad_groups\/(G\d)$/);
    if (m) return { code: 200, body: m[1] === 'G1' ? { ad_group_id: 'G1', ad_group_type: 'ITEM', ad_group_external_id: 'MLB111' } : { ad_group_id: m[1], ad_group_type: 'FAMILY', ad_group_external_id: 'FAM1' } };
    return { code: 404, body: { message: 'não simulado: ' + url } };
  };
  return { handler, st };
}
module.exports = { fakeMl };
