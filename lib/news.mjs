import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';

const ct='https://congthuong.vn/rss/';
const sources=[
  ['Báo Công Thương',ct+'go-kho-nang-luong-tai-tao.rss'],
  ['Năng lượng Việt Nam','https://nangluongvietnam.vn/rss_feed/'],
  ['Báo Công Thương',ct+'nang-luong.rss'],
  ['Báo Công Thương',ct+'tru-cot-an-ninh-nang-luong-quoc-gia.rss'],
  ['PetroTimes','https://petrotimes.vn/?feed=rss2'],
  ['pv magazine','https://www.pv-magazine.com/feed/'],
  ['Energy-Storage.news','https://www.energy-storage.news/feed/'],
];
for(const [query,lang] of [['solar energy Vietnam','vi'],['điện mặt trời Việt Nam','vi'],['renewable energy Vietnam','en'],['BESS battery energy storage Vietnam','en']]){
  const region=lang==='vi'?'VN':'US';
  sources.push(['Google News','https://news.google.com/rss/search?'+new URLSearchParams({q:query,hl:lang,gl:region,ceid:region+':'+lang})]);
}
const topics={
  'Điện mặt trời mái nhà':['rooftop solar','điện mặt trời mái nhà','điện mặt trời áp mái','tự sản tự tiêu'],
  'Lưu trữ năng lượng':['BESS','battery storage','energy storage','pin lưu trữ','lưu trữ năng lượng','ESS'],
  'Điện gió':['wind power','wind energy','offshore wind','điện gió'],
  'Chính sách điện':['DPPA','FIT','Quy hoạch điện VIII','Luật Điện lực'],
  'Điện mặt trời':['solar energy','solar power','photovoltaic','PV','điện mặt trời','solar panel','tấm pin mặt trời'],
  'Công nghệ':['inverter','solar cell','TOPCon','HJT','N-type'],
  'Trạm sạc':['EV charging','trạm sạc'],
  'Năng lượng tái tạo':['renewable energy','năng lượng tái tạo','net zero'],
};
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,processEntities:false});
const hash=value=>createHash('sha256').update(value).digest('hex');
const list=value=>value==null?[]:Array.isArray(value)?value:[value];
function plain(value){
  return String(typeof value==='object'?value?.['#text']??'':value??'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
}
export function articleUrl(value){
  try{
    const url=new URL(value);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return '';
    url.hash='';
    for(const key of [...url.searchParams.keys()])if(/^utm_|^(fbclid|gclid)$/i.test(key))url.searchParams.delete(key);
    return url.href;
  }catch{return '';}
}
export const weekMs=7*24*60*60*1000;
export function recentNews(timestamp,now=Date.now()){
  return timestamp>now-weekMs && timestamp<=now;
}
function feedImage(item){
  const media=[...list(item['media:thumbnail']),...list(item['media:content']),...list(item.enclosure),...list(item.link).filter(link=>link?.['@_rel']==='enclosure')];
  for(const file of media){
    const url=articleUrl(file?.['@_url']??file?.['@_href']);
    const type=file?.['@_type']||file?.['@_medium'];
    if(url&&(type?/^image(?:\/|$)/i.test(type):file===item['media:thumbnail']||/\.(jpe?g|webp|avif|png|gif)(?:[?#]|$)/i.test(url)))return url;
  }
  const html=String(item.description??item.summary??'');
  return articleUrl(plain(html.match(/<img\b[^>]*?\ssrc=["']([^"']+)/i)?.[1]));
}
export function parseNews(xml,name,now=Date.now()){
  if(/<!DOCTYPE/i.test(xml))throw Error('Unexpected XML document type');
  const root=parser.parse(xml);
  const channel=root.rss?.channel??root.feed;
  if(!channel)throw Error('Expected RSS or Atom');
  const rows=[];
  for(const item of list(channel.item??channel.entry).slice(0,150)){
    const title=plain(item.title).slice(0,350),summary=plain(item.description??item.summary).slice(0,320);
    const link=list(item.link).find(l=>typeof l==='string'||!l['@_rel']||l['@_rel']==='alternate');
    const url=articleUrl(plain(link?.['@_href']??link));
    const time=Date.parse(plain(item.pubDate??item.published??item.updated));
    if(!title||!url||!recentNews(time,now))continue;
    const content=(title+' '+summary).normalize('NFC');
    const keywords=[],categories=[];
    for(const [category,terms] of Object.entries(topics)){
      const hits=terms.filter(term=>new RegExp('(?<![\\p{L}\\d])'+term+'(?![\\p{L}\\d])',term==='FIT'?'u':'iu').test(content));
      if(hits.length){keywords.push(...hits);categories.push(category);}
    }
    if(!categories.length)continue;
    rows.push({title,source_name:name==='Google News'?plain(item.source)||name:name,source_url:url,summary,
      thumbnail:feedImage(item),published_at:new Date(time).toISOString(),category:categories[0],
      keywords,guid:plain(item.guid??item.id)||url,status:'pending'});
  }
  return rows;
}
export const prefix='sol:{energy-news}:';
async function discover(redis,name,url){
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('HTTP '+response.status);
  const chunks=[];let bytes=0;
  for await(const chunk of response.body){
    bytes+=chunk.length;if(bytes>4_000_000)throw Error('Feed too large');chunks.push(chunk);
  }
  for(const row of parseNews(Buffer.concat(chunks).toString(),name)){
    const id=hash(row.source_url),guid=hash(name+'\n'+row.guid);
    await redis.send('EVAL',[`
      if redis.call('HEXISTS',KEYS[1],ARGV[1])==1 or redis.call('HEXISTS',KEYS[2],ARGV[2])==1 then return 0 end
      redis.call('HSET',KEYS[1],ARGV[1],ARGV[3])
      redis.call('HSET',KEYS[2],ARGV[2],ARGV[1])
      return redis.call('ZADD',KEYS[3],ARGV[4],ARGV[1])`,'3',prefix+'rows',prefix+'guids',prefix+'pending',id,guid,JSON.stringify(row),String(Date.parse(row.published_at))]);
  }
}
// Scan existing hashes too, so records created before retention was enabled expire.
async function pruneNews(redis,now){
  const cutoff=String(now-weekMs);
  await redis.send('ZREMRANGEBYSCORE',[prefix+'published','-inf',cutoff]);
  let cursor='0';
  do{
    const [next,entries]=await redis.send('HSCAN',[prefix+'rows',cursor,'COUNT','200']);
    cursor=String(next);
    for(let i=0;i<entries.length;i+=2){
      const row=JSON.parse(entries[i+1]);
      if(Date.parse(row.published_at)>Number(cutoff))continue;
      await redis.send('EVAL',[`
        if redis.call('HGET',KEYS[1],ARGV[1])~=ARGV[2] then return end
        redis.call('HDEL',KEYS[1],ARGV[1])
        redis.call('ZREM',KEYS[2],ARGV[1])
        if redis.call('HGET',KEYS[3],ARGV[3])==ARGV[1] then redis.call('HDEL',KEYS[3],ARGV[3]) end
      `,'3',prefix+'rows',prefix+'pending',prefix+'urls',entries[i],entries[i+1],row.source_url]);
    }
  }while(cursor!=='0');
  do{
    const [next,entries]=await redis.send('HSCAN',[prefix+'guids',cursor,'COUNT','200']);
    cursor=String(next);
    await redis.send('EVAL',[`
      for i=1,#ARGV,2 do
        if redis.call('HEXISTS',KEYS[1],ARGV[i+1])==0 and redis.call('HGET',KEYS[2],ARGV[i])==ARGV[i+1] then
          redis.call('HDEL',KEYS[2],ARGV[i])
        end
      end`,'2',prefix+'rows',prefix+'guids',...entries]);
  }while(cursor!=='0');
}
// 07:00 in Vietnam (UTC+7) is midnight UTC. Skip the local hours before 07:00.
export function newsRunDate(now){
  return now.getUTCHours() < 17 ? now.toISOString().slice(0,10) : null;
}
export function startNews(redis){
  const refresh=async()=>{
    try{
      if(await redis.send('SET',[prefix+'prune','1','NX','EX','600']))await pruneNews(redis,Date.now());
      const day=newsRunDate(new Date());
      if(!day||!await redis.send('SET',[prefix+'poll:'+day,'1','NX','EX','172800']))return;
      const enabled=sources.filter(([,url])=>!url.startsWith(ct)||process.env.NEWS_CONGTHUONG_RSS==='1');
      await Promise.all(enabled.map(async([name,url])=>{
        try{await discover(redis,name,url);}catch(error){console.warn('RSS:',name,url,error.message);}
      }));
    }catch{/* Redis reconnects on the next poll. */}
  };
  void refresh();
  const timer=setInterval(refresh,60000);timer.unref();
  return ()=>clearInterval(timer);
}
export async function publishedNews(redis){
  const now=Date.now();
  const entries=await redis.send('ZREVRANGEBYSCORE',[prefix+'published',String(now),'('+String(now-weekMs)]);
  const articles=entries.map(JSON.parse);
  if(articles.length){
    const ids=await redis.send('HMGET',[prefix+'urls',...articles.map(row=>row.source_url)]);
    const records=await redis.send('HMGET',[prefix+'rows',...ids.map(id=>id||'-')]);
    articles.forEach((row,i)=>{row.has_image=Boolean(records[i]&&JSON.parse(records[i]).thumbnail);});
    articles.sort((a,b)=>Number(b.has_image)-Number(a.has_image));
  }
  return Response.json(articles,{headers:{'Cache-Control':'no-store'}});
}
