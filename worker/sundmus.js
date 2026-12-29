// /api/sundmus – serveripoolne analüütika: Meta Conversions API + GA4 Measurement Protocol
// Seaded Cloudflare → Workers & Pages → norvo → Settings → Variables and Secrets:
//   META_PIXEL_ID    (Text)    – Meta Pixeli / andmestiku ID
//   META_CAPI_TOKEN  (Secret)  – Events Manager → Settings → Conversions API → Generate access token
//   META_TEST_CODE   (Text, ajutine) – Events Manager → Test events kood; pärast testi kustuta
//   GA4_ID           (Text)    – G-XXXXXXXXXX
//   GA4_API_SECRET   (Secret)  – GA4 → Admin → Data streams → Measurement Protocol API secrets
// Brauser saadab siia andmeid ainult siis, kui külastaja on andnud nõusoleku (js/analuutika.js).

const GRAPH = 'https://graph.facebook.com/v25.0';
const GA_MP = 'https://region1.google-analytics.com/mp/collect';       // EL-i lõpp-punkt
const META_EVENTS = new Set(['PageView', 'Lead', 'Contact']);
const GA_EVENTS = new Set(['generate_lead', 'contact_click']);

const json = (d, status = 200, h = {}) => new Response(JSON.stringify(d), {status, headers: {'Content-Type': 'application/json', ...h}});
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const pixelId = (env) => /^\d{8,20}$/.test(env.META_PIXEL_ID || '') ? env.META_PIXEL_ID : '';
const gaId = (env) => /^G-[A-Z0-9]{4,15}$/.test(env.GA4_ID || '') ? env.GA4_ID : '';

export const getConfig = (env) => json({
  px: pixelId(env), ga: gaId(env), capi: !!(pixelId(env) && env.META_CAPI_TOKEN), mp: !!(gaId(env) && env.GA4_API_SECRET)
}, 200, {'Cache-Control': 'public, max-age=300'});

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export function normPhone(p) {
  const raw = str(p, 40), d = raw.replace(/\D/g, '').replace(/^00/, '');
  if (d.length < 7) return '';
  return !/^\s*(\+|00)/.test(raw) && d.length <= 8 ? '372' + d : d;      // Eesti number ilma riigikoodita
}
async function userData(u = {}) {
  const parts = str(u.name, 120).toLowerCase().split(/\s+/).filter(Boolean);
  const plain = {
    em: str(u.em, 200).toLowerCase(), ph: normPhone(u.ph),
    fn: parts[0] || '', ln: parts.length > 1 ? parts[parts.length - 1] : '',
    ct: str(u.city, 80).toLowerCase().replace(/[^\p{L}]/gu, '')
  };
  const out = {};
  for (const [k, v] of Object.entries(plain)) if (v) out[k] = [await sha256(v)];
  return out;
}
function cleanParams(p = {}) {
  const o = {};
  for (const k of ['form', 'model', 'size', 'method']) if (p[k]) o[k] = str(p[k], 60);
  const v = Number(p.value);
  if (v > 0 && v < 1e6) { o.value = Math.round(v * 100) / 100; o.currency = 'EUR'; }
  return o;
}
async function post(url, body, label) {
  try {
    const r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    if (!r.ok) console.error(label, r.status, (await r.text()).slice(0, 300));
  } catch (e) { console.error(label, 'fetch'); }                          // URL-i ei logita: seal on võti
}

export async function postEvent({request, env, ctx}) {
  const own = new URL(request.url).origin;
  if (request.headers.get('Origin') !== own) return json({ok: false, error: 'origin'}, 403);
  const raw = await request.text();
  if (raw.length > 8000) return json({ok: false, error: 'size'}, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ok: false, error: 'bad-json'}, 400); }
  const id = str(b && b.id, 64), url = str(b && b.url, 300);
  if (!id || !url.startsWith(own + '/')) return json({ok: false, error: 'event'}, 400);
  const params = cleanParams(b.params), ua = request.headers.get('User-Agent') || '';
  const jobs = [];

  if (b.meta && META_EVENTS.has(b.meta.name) && pixelId(env) && env.META_CAPI_TOKEN) {
    const custom = {};
    if (params.value) { custom.value = params.value; custom.currency = 'EUR'; }
    if (params.model) custom.content_name = `NORVO ${params.model}`;
    if (params.form) custom.content_category = params.form;
    const user_data = {...await userData(b.meta.user), client_user_agent: ua};
    const ip = request.headers.get('CF-Connecting-IP'); if (ip) user_data.client_ip_address = ip;
    if (/^fb\.\d\.\d+\./.test(b.meta.fbp || '')) user_data.fbp = str(b.meta.fbp, 100);
    if (/^fb\.\d\.\d+\./.test(b.meta.fbc || '')) user_data.fbc = str(b.meta.fbc, 600);
    const body = {data: [{event_name: b.meta.name, event_time: Math.floor(Date.now() / 1000), event_id: id, action_source: 'website', event_source_url: url.split(/[?#]/)[0], user_data, custom_data: custom}]};
    if (env.META_TEST_CODE) body.test_event_code = env.META_TEST_CODE;
    jobs.push(post(`${GRAPH}/${pixelId(env)}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`, body, 'capi'));
  }
  if (b.ga && GA_EVENTS.has(b.ga.name) && gaId(env) && env.GA4_API_SECRET && /^[\w.-]{3,100}$/.test(b.ga.cid || '')) {
    const ads = b.ga.ads === true ? 'GRANTED' : 'DENIED';
    const p = {...params, engagement_time_msec: 1};
    if (/^\d+$/.test(b.ga.sid || '')) p.session_id = b.ga.sid;
    jobs.push(post(`${GA_MP}?measurement_id=${gaId(env)}&api_secret=${encodeURIComponent(env.GA4_API_SECRET)}`,
      {client_id: b.ga.cid, consent: {ad_user_data: ads, ad_personalization: ads}, events: [{name: b.ga.name, params: p}]}, 'ga4'));
  }
  ctx.waitUntil(Promise.all(jobs));                                       // külastaja ei pea ootama
  return json({ok: true});
}
