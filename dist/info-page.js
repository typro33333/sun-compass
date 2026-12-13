(() => {
  const toggle=document.getElementById('header-menu-toggle');
  const actions=document.getElementById('header-actions');
  const close=()=>{actions.classList.remove('is-open');toggle.setAttribute('aria-expanded','false');};
  toggle.addEventListener('click',()=>toggle.setAttribute('aria-expanded',String(actions.classList.toggle('is-open'))));
  document.addEventListener('click',event=>{if(!actions.contains(event.target)&&!toggle.contains(event.target))close();});
  actions.addEventListener('click',event=>{if(event.target.closest('a'))close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){close();toggle.focus();}});
  actions.querySelectorAll('a').forEach(link=>{if(link.pathname===location.pathname.replace(/\/$/,''))link.setAttribute('aria-current','page');});
  document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('share-activity');
    if (!input) return;
    try { input.checked = localStorage.getItem('sol-share-activity') === 'yes'; } catch { input.checked = false; }
    input.addEventListener('change', () => {
      try { localStorage.setItem('sol-share-activity', input.checked ? 'yes' : 'no'); } catch { input.checked = false; }
    });
    const remove=document.getElementById('delete-activity');
    remove.onclick=async()=>{
      input.checked=false;
      input.dispatchEvent(new Event('change'));
      remove.disabled=true;input.disabled=true;
      const status=document.getElementById('delete-activity-status');
      try {
        const response=await fetch('/api/activity',{method:'DELETE'});
        if(!response.ok)throw Error();
        status.textContent='Đã xóa hoạt động gắn với cookie hiện tại.';
      } catch {
        status.textContent='Chưa xóa được dữ liệu. Vui lòng thử lại.';
      } finally {remove.disabled=false;input.disabled=false;}
    };
  });
})();

(() => {
  const get=id=>document.getElementById(id);
  const brand=get('module-brand');
  if(!brand)return;
  const query=get('catalog-query'),result=get('catalog-results'),status=get('catalog-status');
  const names=new Map([...brand.options].slice(1).map(o=>[o.value,o.textContent.replace(/ \(\d+\)$/,'')]));
  const sources=new Map();
  const entries=JSON.parse(get('module-index').textContent);
  let matches=[],page=0,selection=0;
  const pageSize=20;
  async function showDetails([slug,id]){
    const revision=++selection;
    get('brand-source').hidden=true;
    get('brand-detail').textContent='';
    try{
      if(!sources.has(slug))sources.set(slug,load('/modules/'+slug+'.json').catch(error=>{sources.delete(slug);throw error;}));
      const row=(await sources.get(slug)).find(r=>r.id===id);
      if(revision!==selection)return;
      const specs=[row.model,row.power_w+' W',row.length_mm&&row.width_mm&&[row.length_mm,row.width_mm,row.thickness_mm].filter(Boolean).join(' × ')+' mm',row.weight_kg&&row.weight_kg+' kg',row.cell_type,row.technology,row.efficiency_percent&&row.efficiency_percent+'%'];
      for(const [label,key,unit] of [['Voc','voc_v','V'],['Vmp','vmp_v','V'],['Isc','isc_a','A'],['Imp','imp_a','A']])if(row[key])specs.push(label+' '+row[key]+' '+unit);
      specs.push(row.dimension_verified_at?'Kích thước đã đối chiếu tài liệu hãng ngày '+row.dimension_verified_at:row.length_mm && row.width_mm?'Kích thước theo danh mục':'Thiếu kích thước để bố trí trên mái');
      if(row.verified_at)specs.push('Ngày đối chiếu bản ghi '+row.verified_at);
      get('brand-source').textContent=row.datasheet_url?'Datasheet của hãng':row.dimension_source_url?'Tài liệu kích thước của hãng':'Nguồn dữ liệu kỹ thuật';
      get('brand-detail').textContent=specs.filter(Boolean).join(' · ');
      get('brand-source').href=row.datasheet_url||row.dimension_source_url||row.source_url;get('brand-source').hidden=false;
      get('brand-detail').scrollIntoView({block:'nearest'});
    }catch{if(revision===selection)get('brand-detail').textContent='Chưa tải được danh mục.';}
  }
  async function load(url){
    const response=await fetch(url);
    if(!response.ok)throw Error();
    return response.json();
  }
  function render(){
    selection++;get('brand-detail').textContent='';get('brand-source').hidden=true;
    const pages=Math.ceil(matches.length/pageSize);
    const rows=matches.slice(page*pageSize,(page+1)*pageSize).map(entry=>{
      const [slug,,model,power,length,width]=entry,tr=document.createElement('tr');
      const button=document.createElement('button');button.type='button';button.textContent=model;
      button.onclick=()=>showDetails(entry);tr.insertCell().append(button);
      for(const value of [names.get(slug),power+' W',length&&width?length+' × '+width+' mm':'Thiếu kích thước'])tr.insertCell().textContent=value;
      return tr;
    });
    result.replaceChildren(...rows);
    status.textContent=matches.length?matches.length+' model':globalThis.solText('Không tìm thấy tấm pin phù hợp.');
    get('catalog-pages').hidden=pages<=1;
    get('catalog-page').textContent=(page+1)+' / '+pages;
    get('catalog-prev').disabled=page===0;get('catalog-next').disabled=page+1>=pages;
  }
  function filter(){
    const term=query.value.trim().toLowerCase().replace(/(\d)\s*w\b/g,'$1');
    const terms=term.split(/\s+/).filter(Boolean);
    const link=get('brand-json');link.hidden=!brand.value;link.href='/modules/'+brand.value+'.json';
    matches=entries.filter(([slug,,model,power])=>{
      if(brand.value&&slug!==brand.value)return false;
      const text=(names.get(slug)+' '+model).toLowerCase();
      return terms.every(t=>/^\d+(?:\.\d+)?$/.test(t)?Number(t)===power:text.includes(t));
    });
    const order=get('catalog-order').value;
    if(order){
      const byArea=order.startsWith('area');
      const direction=order.endsWith('asc')?1:-1;
      function value(row){
        return byArea?(row[4]>0 && row[5]>0 ? row[4]*row[5] : null):row[3];
      }
      matches.sort((a,b)=>{
        const first=value(a),second=value(b);
        if(first===null||second===null)return Number(first===null)-Number(second===null);
        return direction*(first-second);
      });
    }
    page=0;render();
  }
  brand.onchange=filter;query.oninput=filter;get('catalog-order').onchange=filter;
  get('catalog-prev').onclick=()=>{page--;render();};
  get('catalog-next').onclick=()=>{page++;render();};
  filter();
})();
