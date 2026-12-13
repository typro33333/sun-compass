(() => {
  const toggle=document.getElementById('header-menu-toggle');
  const actions=document.getElementById('header-actions');
  const close=()=>{actions.classList.remove('is-open');toggle.setAttribute('aria-expanded','false');};
  toggle.addEventListener('click',()=>toggle.setAttribute('aria-expanded',String(actions.classList.toggle('is-open'))));
  document.addEventListener('click',event=>{if(!actions.contains(event.target)&&!toggle.contains(event.target))close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){close();toggle.focus();}});
  actions.querySelectorAll('a').forEach(link=>{if(link.pathname===location.pathname.replace(/\/$/,''))link.setAttribute('aria-current','page');});
  const catalog=document.getElementById('module-catalog-body');
  if (catalog) {
    const query = document.getElementById('catalog-query');
    const status = document.getElementById('catalog-status');
    query.addEventListener('input', () => {
      const term=query.value.trim().toLowerCase();
      const watts=/^(\d+)\s*w?$/.exec(term);
      for(const row of catalog.rows){
        row.hidden=watts ? +watts[1]<+row.dataset.min || +watts[1]>+row.dataset.max
          : !row.cells[2].textContent.toLowerCase().includes(term);
      }
      status.textContent=catalog.querySelector('tr:not([hidden])')?'':'Không tìm thấy tấm pin phù hợp.';
    });
  }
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
