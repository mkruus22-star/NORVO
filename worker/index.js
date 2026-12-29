// NORVO veebileht: staatilised failid + /api/pakkumine (hinnapakkumise saatmine) + /api/sundmus (Meta CAPI ja GA4)
import {onRequestPost} from './pakkumine.js';
import {getConfig, postEvent} from './sundmus.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // üks põhiaadress otsingumootoritele: http → https ja www.norvo.ee → norvo.ee (301)
    if (url.hostname.endsWith('norvo.ee') && (url.protocol === 'http:' || url.hostname !== 'norvo.ee')) {
      return Response.redirect(`https://norvo.ee${url.pathname}${url.search}`, 301);
    }
    if (url.pathname === '/api/pakkumine') {
      if (request.method === 'POST') return onRequestPost({request, env});
      return new Response(JSON.stringify({ok: false, error: 'method'}), {status: 405, headers: {'Content-Type': 'application/json'}});
    }
    if (url.pathname === '/api/sundmus') {
      if (request.method === 'GET') return getConfig(env);
      if (request.method === 'POST') return postEvent({request, env, ctx});
      return new Response(null, {status: 405});
    }
    const res = await env.ASSETS.fetch(request);
    const text = url.pathname === '/robots.txt' || url.pathname === '/llms.txt', preview = url.hostname !== 'norvo.ee';
    if (!text && !preview) return res;
    const out = new Response(res.body, res);
    if (text) out.headers.set('Content-Type', 'text/plain; charset=utf-8');     // muidu lähevad täpitähed robotitel katki
    if (preview) out.headers.set('X-Robots-Tag', 'noindex');                    // workers.dev eelvaated ei tohi Google'isse sattuda
    return out;
  }
};
