(async()=>{
  const list=document.getElementById('energy-news-list');
  if(!list)return;
  try{
    const response=await fetch('/api/news');
    if(!response.ok)return;
    const rows=await response.json();
    const existing=new Map(Array.from(list.children,card=>[card.querySelector('a').href,card]));
    for(const row of rows){
      const link=new URL(row.source_url);
      if(!['https:','http:'].includes(link.protocol))continue;
      const card=document.createElement('article');
      const source=document.createElement('small'),date=document.createElement('time');
      date.dateTime=row.published_at;
      date.textContent=new Date(row.published_at).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
      source.append(row.source_name,' · ',date);
      const heading=document.createElement('h3'),a=document.createElement('a'),summary=document.createElement('p');
      a.href=link.href;a.textContent=row.title;
      heading.append(a);summary.textContent=row.summary;card.append(source,heading,summary);
      existing.set(link.href,card);
    }
    const cards=[...existing.values()].sort((a,b)=>Date.parse(b.querySelector('time').dateTime)-Date.parse(a.querySelector('time').dateTime));
    list.replaceChildren(...cards.slice(0,6));
  }catch{/* The editorial links in the HTML remain available offline. */}
})();
