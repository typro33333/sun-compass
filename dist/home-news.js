(async()=>{
  const list=document.getElementById('energy-news-list');
  if(!list)return;
  const select=document.getElementById('news-topic');
  const prev=document.getElementById('news-prev');
  const next=document.getElementById('news-next');
  const pageSize=2;
  let page=0,cards=[];
  let formatter;
  function articleCard(entry){
    if(entry.card)return entry.card;
    const row=entry.row;
    const card=document.createElement('article');
    const source=document.createElement('small'),date=document.createElement('time');
    date.dateTime=row.published_at;
    formatter??=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
    date.textContent=formatter.format(new Date(row.published_at));
    source.append(row.source_name,' · ',date);
    const heading=document.createElement('h3'),a=document.createElement('a'),summary=document.createElement('p');
    a.href=row.source_url;a.textContent=row.title;
    heading.append(a);summary.textContent=row.summary;card.append(source,heading,summary);
    entry.card=card;
    return card;
  }
  function renderPage(){
    const matches=cards.filter(card=>!select.value||card.topics?.split(' ').includes(select.value));
    const pages=Math.ceil(matches.length/pageSize);
    page=Math.min(page,Math.max(0,pages-1));
    list.replaceChildren(...matches.slice(page*pageSize,(page+1)*pageSize).map(articleCard));
    document.getElementById('news-empty').hidden=matches.length>0;
    document.getElementById('news-pages').hidden=pages===0;
    document.getElementById('news-page').textContent=pages?(page+1)+' / '+pages:'';
    prev.disabled=page===0;
    next.disabled=page+1>=pages;
  }
  select.addEventListener('change',()=>{page=0;renderPage();});
  prev.addEventListener('click',()=>{page--;renderPage();});
  next.addEventListener('click',()=>{page++;renderPage();});
  const topics={'Điện mặt trời mái nhà':'solar','Điện mặt trời':'solar','Lưu trữ năng lượng':'storage','Điện gió':'renewable','Chính sách điện':'policy','Công nghệ':'renewable','Trạm sạc':'renewable','Năng lượng tái tạo':'renewable'};
  const now=Date.now();
  for(const card of [...list.children]){
    const stamp=Date.parse(card.querySelector('time').dateTime);
    if(stamp<=now-7*86400000||stamp>now)card.remove();
  }
  cards=[...list.children].map(card=>({card,topics:card.dataset.topics,hasImage:false,stamp:Date.parse(card.querySelector('time').dateTime)}));
  renderPage();
  try{
    const response=await fetch('/api/news');
    if(!response.ok)return;
    const rows=await response.json();
    const existing=new Map(cards.map(entry=>[entry.card.querySelector('a').href,entry]));
    for(const row of rows){
      const link=new URL(row.source_url);
      if(!['https:','http:'].includes(link.protocol))continue;
      existing.set(link.href,{row,topics:topics[row.category]||'renewable',hasImage:Boolean(row.has_image),stamp:Date.parse(row.published_at)});
    }
    if(!rows.length)return;
    cards=[...existing.values()].sort((a,b)=>Number(b.hasImage)-Number(a.hasImage)||b.stamp-a.stamp);
    renderPage();
  }catch{/* The editorial links in the HTML remain available offline. */}
})();
