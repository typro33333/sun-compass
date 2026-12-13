import { randomUUID } from 'node:crypto';
const COOKIE = 'sol_device_id';
const YEAR = 31536000;
const RECORD = `
if redis.call('SET',KEYS[1],'1','NX','EX',ARGV[1]) then
  local added=redis.pcall('XADD',KEYS[2],'MAXLEN','~',10000,'*','event',ARGV[2])
  if type(added)=='table' and added.err then redis.call('DEL',KEYS[1]); return redis.error_reply(added.err) end
  return 1
end
return 0`;
export function deviceInfo(ua = '') {
  const agent = ua.slice(0, 1024);
  const device = /bot|crawler|spider|headless/i.test(agent) ? 'bot' : /ipad|tablet/i.test(agent) ? 'tablet' : /mobile|iphone|android/i.test(agent) ? 'mobile' : 'desktop_or_unknown';
  const os = /iphone|ipad|ipod/i.test(agent) ? 'iOS' : /android/i.test(agent) ? 'Android' : /windows/i.test(agent) ? 'Windows' : /macintosh|mac os/i.test(agent) ? 'macOS' : /linux/i.test(agent) ? 'Linux' : 'unknown';
  const browser = /Edg(?:e|A|iOS)?\//i.test(agent) ? 'Edge' : /OPR\/|Opera/i.test(agent) ? 'Opera' : /Firefox\/|FxiOS\//i.test(agent) ? 'Firefox' : /Chrome\/|CriOS\//i.test(agent) ? 'Chrome' : /Safari\//i.test(agent) ? 'Safari' : 'unknown';
  return { device, os, browser };
}
export function createVisitorLogger({ redis, log = line => console.log(line), warn = line => console.warn(line), secureCookie = false, timeoutMs = 1000, now = Date.now } = {}) {
  let lastWarning = -Infinity;
  function prepare(request, context = {}) {
    const cookies = (request.headers.get('cookie') || '').split(';');
    const value = cookies.map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
    const known = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '');
    const id = known ? value : randomUUID();
    const event = { event: 'new_device', level: 'info', service: 'sol-sun-compass', request_id: context.request_id, timestamp: new Date(now()).toISOString(), device_id: id, ...deviceInfo(request.headers.get('user-agent') || ''), route: new URL(request.url).pathname === '/index.html' ? '/index.html' : '/' };
    const completion = (async () => {
    let timer;
    try {
      const result = await Promise.race([
        redis.send('EVAL', [RECORD, '2', `sol:{visitors}:seen:${id}`, 'sol:{visitors}:events', String(YEAR), JSON.stringify(event)]),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Visitor store timeout')), timeoutMs); }),
      ]);
      if (Number(result) === 1) log(JSON.stringify(event));
    } catch {
      // Serving the page never depends on availability of the logging store.
      if (!known) log(JSON.stringify({ ...event, storage: 'console_only', deduplication: 'cookie_only' }));
      if (now() - lastWarning >= 60000) {
        warn(JSON.stringify({ event: 'visitor_log_unavailable', level: 'warn', service: 'sol-sun-compass', request_id: context.request_id, timestamp: new Date(now()).toISOString() }));
        lastWarning = now();
      }
    } finally { clearTimeout(timer); }
    })();
    const secure = secureCookie || new URL(request.url).protocol === 'https:';
    const cookie = known ? null : `${COOKIE}=${id}; Max-Age=${YEAR}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
    return { cookie, completion };
  }
  async function visit(request, context) {
    const result = prepare(request, context);
    await result.completion;
    return result.cookie;
  }
  async function activity(request, requestId) {
    if (!['POST','DELETE'].includes(request.method)) return new Response(null, { status:405, headers:{Allow:'POST, DELETE'} });
    if (request.method==='POST' && request.headers.get('content-type')?.split(';')[0] !== 'application/json') return new Response(null, {status:415});
    if (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin') return new Response(null, {status:403});
    const id = request.headers.get('cookie')?.match(/(?:^|;\s*)sol_device_id=([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:;|$)/i)?.[1];
    if(request.method==='DELETE'){
      if(request.headers.get('origin')!==new URL(request.url).origin && request.headers.get('sec-fetch-site')!=='same-origin')return new Response(null,{status:403});
      if(!id)return new Response(null,{status:204});
      try {
        // The stream is capped at about 10,000 events. Remove only this cookie's records atomically.
        await redis.send('EVAL', [`
          for _,entry in ipairs(redis.call('XRANGE',KEYS[1],'-','+')) do
            local ok,event=pcall(cjson.decode,entry[2][2])
            if ok and event.device_id==ARGV[1] then redis.call('XDEL',KEYS[1],entry[1]) end
          end
          return 1`, '1','sol:{visitors}:activity',id]);
        return new Response(null,{status:204});
      }catch{return new Response(null,{status:503});}
    }
    if (!id) return new Response(null, {status:400});
    const body = await request.json().catch(() => null);
    const event = body?.event;
    if (!['gps_ready','compass_ready'].includes(event)) return new Response(null, {status:400});
    const record = { event, device_id:id, request_id:requestId, timestamp:new Date(now()).toISOString() };
    if (event === 'gps_ready') {
      for (const [key, limit] of [['latitude',90], ['longitude',180]]) {
        if (!Number.isFinite(body[key]) || Math.abs(body[key]) > limit) return new Response(null, {status:400});
        record[key] = Number(body[key].toFixed(2));
      }
    }
    try {
      await redis.send('XADD', ['sol:{visitors}:activity','MAXLEN','~','10000','*','event',JSON.stringify(record)]);
      return new Response(null, {status:204});
    } catch { return new Response(null, {status:503}); }
  }
  return { visit, prepare, activity };
}
