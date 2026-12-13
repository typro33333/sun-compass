// Administrative command: runs inside the deployment, with its existing Redis access.
import { RedisClient } from 'bun';
import { prefix,articleUrl,recentNews,weekMs } from '../lib/news.mjs';
const redis=new RedisClient(process.env.REDIS_URL||'redis://127.0.0.1:6379');
const [action='list',id,file]=process.argv.slice(2);
try{
  if(action==='list'){
    const now=Date.now();
    const keys=await redis.send('ZREVRANGEBYSCORE',[prefix+'pending',String(now),'('+String(now-weekMs)]);
    if(keys.length){
      const records=await redis.send('HMGET',[prefix+'rows',...keys]);
      const rows=records.map((raw,index)=>({raw,id:keys[index]})).filter(entry=>entry.raw);
      rows.sort((a,b)=>Number(Boolean(JSON.parse(b.raw).thumbnail))-Number(Boolean(JSON.parse(a.raw).thumbnail)));
      for(const entry of rows.slice(0,100))console.log(entry.id,entry.raw);
    }
  }else if(['approve','publish','reject'].includes(action)){
    const raw=await redis.send('HGET',[prefix+'rows',id]);
    if(!raw)throw Error('Unknown article');
    const row=JSON.parse(raw);
    if(action!=='reject'&&!recentNews(Date.parse(row.published_at)))throw Error('Article outside seven-day window');
    if(action==='approve'){
      if(row.status!=='pending')throw Error('Expected pending article');
      const edit=JSON.parse(await Bun.file(file).text());
      const url=articleUrl(edit.source_url||row.source_url);
      if(!url||new URL(url).hostname==='news.google.com')throw Error('Supply the original publisher URL');
      if(!edit.title?.trim()||!edit.summary?.trim()||!edit.source_name?.trim())throw Error('Supply editorial title, summary and publisher');
      Object.assign(row,{source_url:url,source_name:edit.source_name.trim(),title:edit.title.trim().slice(0,250),summary:edit.summary.trim().slice(0,320),status:'approved'});
    }else if(action==='publish'){
      if(row.status!=='approved')throw Error('Approve this article first');
      row.status='published';
    }else row.status='rejected';
    const publicRow=JSON.stringify({title:row.title,summary:row.summary,source_name:row.source_name,source_url:row.source_url,published_at:row.published_at,category:row.category});
    await redis.send('EVAL',[`
      if redis.call('HGET',KEYS[1],ARGV[1])~=ARGV[2] then return redis.error_reply('Article changed') end
      if ARGV[4]=='published' then
        if redis.call('HEXISTS',KEYS[4],ARGV[7])==1 then return redis.error_reply('URL already published') end
        redis.call('HSET',KEYS[4],ARGV[7],ARGV[1])
        redis.call('ZADD',KEYS[3],ARGV[5],ARGV[6])
      elseif ARGV[4]=='rejected' and redis.call('HGET',KEYS[4],ARGV[7])==ARGV[1] then
        redis.call('HDEL',KEYS[4],ARGV[7])
        redis.call('ZREM',KEYS[3],ARGV[6])
      end
      redis.call('HSET',KEYS[1],ARGV[1],ARGV[3])
      redis.call('ZREM',KEYS[2],ARGV[1])
      return 1`, '4',prefix+'rows',prefix+'pending',prefix+'published',prefix+'urls',id,raw,JSON.stringify(row),row.status,String(Date.parse(row.published_at)),publicRow,row.source_url]);
    console.log(id,row.status);
  }else throw Error('Use list, approve ID edit.json, publish ID or reject ID');
}finally{redis.close();}
