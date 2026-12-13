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
    const modules = globalThis.PanelGeometry?.moduleCatalog;
    if (modules) {
      catalog.innerHTML = modules.map(m => `<tr><td>${m.min}–${m.max} W</td><td>${Math.round(m.length*1000)} × ${Math.round(m.width*1000)} mm</td><td><a href="${m.source}" target="_blank" rel="noreferrer">${m.model}</a></td></tr>`).join('');
      query.addEventListener('input', () => {
        const term = query.value.trim().toLowerCase();
        const watts = /^(\d+)\s*w?$/.exec(term);
        modules.forEach((module, index) => {
          catalog.rows[index].hidden = watts
            ? Number(watts[1]) < module.min || Number(watts[1]) > module.max
            : !module.model.toLowerCase().includes(term);
        });
        status.textContent = catalog.querySelector('tr:not([hidden])') ? '' : 'Không tìm thấy tấm pin phù hợp.';
      });
    } else {
      query.disabled = true;
      status.textContent = 'Không tải được danh mục tấm pin.';
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('share-activity');
    if (!input) return;
    try { input.checked = localStorage.getItem('sol-share-activity') === 'yes'; } catch { input.checked = false; }
    input.addEventListener('change', () => {
      try { localStorage.setItem('sol-share-activity', input.checked ? 'yes' : 'no'); } catch { input.checked = false; }
    });
  });
})();
