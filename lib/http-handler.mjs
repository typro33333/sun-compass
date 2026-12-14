import { plannerPage } from './planner-page.mjs';
import { renderSizingPage } from './sizing-page.mjs';
import { randomUUID } from 'node:crypto';
const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; script-src-elem 'self' https://static.cloudflareinsights.com/beacon.min.js https://static.cloudflareinsights.com/beacon.min.js/; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), camera=(), microphone=(), payment=(), usb=()',
};

const publicPages = ['/', '/sun-compass', '/solar-calculator', '/panel-dimensions', '/system-sizing', '/privacy'];

export function createHttpHandler({ siteUrl, news, assets, calculator, forecast, visitors, fileResponse, logger, clock = () => performance.now() }) {
  const siteOrigin = siteUrl ? new URL(siteUrl).origin : null;
  return async function handle(request) {
    const requestId = randomUUID(), started = clock();
    const { pathname, search, origin } = new URL(request.url);
    const crawlerFile = pathname === '/robots.txt' || pathname === '/sitemap.xml';
    const route = pathname === '/api/activity' || pathname === '/api/forecast' || crawlerFile || assets.has(pathname) ? pathname : 'unmatched';
    let response;
    try {
      if (pathname === '/api/activity') response = await visitors.activity(request, requestId);
      else if (pathname.startsWith('/api/calc/') && calculator) response = await calculator.handle(request,pathname.slice('/api/calc/'.length));
      else if (!['GET','HEAD'].includes(request.method)) response = new Response('Method not allowed', { status:405, headers:{ Allow:'GET, HEAD' } });
      else if (crawlerFile) {
        const base = siteOrigin || origin;
        const robots = pathname === '/robots.txt';
        const body = robots
          ? `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`
          : ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
             ...publicPages.map(path => `  <url><loc>${(base + path).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</loc></url>`),
             '</urlset>', ''].join('\n');
        response = new Response(request.method === 'HEAD' ? null : body, {headers:{
          'Content-Type': (robots ? 'text/plain' : 'application/xml') + '; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        }});
      }
      else if (['/system-preview','/system-preview/','/system-preview.html'].includes(pathname)) {
        response=new Response(null,{status:308,headers:{Location:'/solar-calculator'+search+'#energy-dialog'}});
      }
      else if (/^\/sol-(?:calculator|calculartor)\/?$/.test(pathname)) {
        response = new Response(null, { status: 308, headers: { Location: '/solar-calculator' + search } });
      }
      else if (pathname === '/api/news' && news && request.method==='GET') response=await news();
      else if (pathname === '/api/forecast') response = request.method === 'GET' ? await forecast.handle(request.url, { request_id: requestId }) : new Response(null, { status:405, headers:{ Allow:'GET' } });
      else {
        const asset = assets.get(pathname);
        if (!asset) response = new Response(request.method === 'HEAD' ? null : 'Not found', { status:404 });
        else {
          const isPage = asset.endsWith('.html');
          let cookie = null;
          if (isPage && request.method === 'GET') {
            if (visitors.prepare) {
              const visit = visitors.prepare(request, { request_id: requestId });
              cookie = visit.cookie;
              void visit.completion.catch(() => logger.warn('visitor_log_unavailable', { request_id: requestId }));
            } else cookie = await visitors.visit(request, { request_id: requestId });
          }
          const immutable = /\.[a-f0-9]{12}\.(?:js|css|svg)$/.test(asset) && pathname === '/' + asset;
          const sizingPage=asset==='system-sizing.html' && calculator && request.method==='GET';
          const plannerSource=asset==='compass.html' && /^\/solar-calculator\/?$/.test(pathname);
          const sourceRequest=(plannerSource || sizingPage)?new Request(request.url,{headers:{'accept-encoding':'identity'}}):request;
          response = await fileResponse(asset, plannerSource ? 'GET' : request.method, {
            'Cache-Control': isPage ? 'private, no-store' : immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
            ...(cookie ? { 'Set-Cookie': cookie } : {}),
          }, sourceRequest);
          if(plannerSource && response.ok){
            const html=plannerPage(await response.text());
            const headers=new Headers(response.headers);
            headers.set('Content-Length',String(new TextEncoder().encode(html).length));
            response=new Response(request.method==='HEAD'?null:html,{headers});
          }
          if(sizingPage)response=await renderSizingPage(response,request.url,calculator);
        }
      }
    } catch (error) {
      logger.error('request_failed', { request_id:requestId, route, error_name:error?.name || 'Error' });
      response = Response.json({ error:'Internal server error' }, { status:500, headers:{ 'Cache-Control':'no-store' } });
    }
    for (const [name, value] of Object.entries(securityHeaders)) response.headers.set(name, value);
    response.headers.set('X-Request-ID', requestId);
    const level = response.status >= 500 ? 'error' : response.status >= 400 ? 'warn' : 'info';
    logger[level]('http_request', { request_id:requestId, method:request.method, route, status:response.status, duration_ms:Math.round((clock()-started)*100)/100, cache_status:response.headers.get('X-Forecast-Cache') });
    return response;
  };
}
