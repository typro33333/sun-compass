// A rotatable 3D celestial hemisphere, projected onto a high-DPI canvas.
(() => {
  const canvas = $('sun-canvas');
  const panel = $('solar-3d'), compass = document.querySelector('.compass-wrap');
  let yaw = -0.35, pitch = 0.55, active = false, drag = null, follow = true;
  let view,loading=false;
  let lastMode = '';
  function manual() { follow = false; $('scene-follow').setAttribute('aria-pressed', 'false'); }
  let pathKey = '', orbit = [];
  const radians = Math.PI / 180;
  function vector(azimuth, altitude, radius = 1) {
    const a = azimuth * radians, h = altitude * radians;
    return [radius * Math.cos(h) * Math.sin(a), radius * Math.sin(h), -radius * Math.cos(h) * Math.cos(a)];
  }
  function render() {
    if (!active || !view) return;
    if (follow && globalThis.compassState?.ready) yaw = heading * radians;
    const mode = follow ? (globalThis.compassState?.ready ? '3D đang xoay theo la bàn thiết bị.' : '3D sẽ xoay theo điện thoại khi bật la bàn.') : '3D đang xoay bằng tay.';
    if (mode !== lastMode) { lastMode = mode; $('scene-mode').textContent = mode; }
    if (!locationReady || !events || !Solar.ready($('date').value,lat,lon,offset)) {
      if(view)canvas.parentElement.style.visibility='hidden';

      $('scene-status').textContent=locationReady?'—':'Đang chờ vị trí';
      return;
    }
    if(view)canvas.parentElement.style.visibility='';
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, globalThis.lowRenderQuality ? 1 : 2);
    const dark = document.documentElement.dataset.theme === 'dark';
    const ink = dark ? '#c9ded4' : '#466656', grid = dark ? '#3f5c62' : '#cedacf';
    const scale = Math.min(width * 0.35, height * 0.37);
    const paths=[],labels=[];
    function stroke(p,stroke){paths.push({p,stroke});}
    const ring = radius => Array.from({length: 73}, (_, i) => vector(i * 5, 0, radius));
    stroke(ring(1), grid, 1.4, false, dark ? '#213b3b' : '#eaf1e5');
    [0.33,0.66].forEach(r => stroke(ring(r), grid));
    for (let a = 0; a < 360; a += 45) stroke([[0,0,0],vector(a,0)], grid);
    for (let a = 0; a < 180; a += 45) stroke(Array.from({length:37}, (_,i) => vector(a,i*5)), grid, 0.7, true);
    const key = `${$('date').value},${lat},${lon},${offset}`;
    if (key !== pathKey) {
      pathKey = key;
      orbit = Array.from({length: globalThis.lowRenderQuality ? 81 : 241}, (_,i) => Solar.position($('date').value,i*(globalThis.lowRenderQuality ? 18 : 6),lat,lon,offset));
    }
    let segment = [];
    for (const p of orbit) {
      if (p.altitude >= 0) segment.push(vector(p.azimuth,p.altitude));
      else if (segment.length) { stroke(segment,'#c99b40',2.3); segment=[]; }
    }
    if (segment.length) stroke(segment,'#c99b40',2.3);
    ['Bắc','Đông','Nam','Tây'].forEach((label,i) => {
      labels.push({point:vector(i*90,0,1.14),text:globalThis.solText?.(label)||label});
    });
    for (const [time,color,label] of [[events.rise,dark ? '#a8d6bd' : '#3f7052','Mọc'],[events.set,dark ? '#efb393' : '#914a2f','Lặn']]) {
      if (time === null) continue;
      const p = Solar.position($('date').value,time,lat,lon,offset);
      labels.push({point:vector(p.azimuth,0),text:globalThis.solText?.(label)||label});
    }
    const p = Solar.position($('date').value,minute,lat,lon,offset);
    const atHorizonEvent = [events.rise, events.set].some(time =>
      Number.isFinite(time) && Math.round(time) === Math.round(minute));
    const sun = p.altitude > 0 && !atHorizonEvent ? vector(p.azimuth,p.altitude) : null;
    if (sun) {
      stroke([[0,0,0],sun],'#d8ad4a');
      stroke([sun,[sun[0],0,sun[2]]],grid);
    }
    if(view)view({faces:[{p:ring(1),color:dark?'#213b3b':'#eaf1e5',label:'La bàn mặt trời'}],paths,labels,sun,observer:true,sky:null,width,height,dpr,scale,yaw,pitch});
    $('scene-status').textContent=`${fmt(minute)} · Phương vị ${p.azimuth.toFixed(1)}° · Độ cao ${p.altitude.toFixed(1)}°${p.altitude<0 ? ' · Dưới đường chân trời' : ''}`;
  }
  function select(threeD) {
    active = threeD;
    if(threeD && !loading && !view){
      loading=true;
      import(new URL(canvas.dataset.renderer,document.baseURI).href)
        .then(module=>module.createSolarView(canvas,manual))
        .then(draw=>{view=draw;render();}).catch(()=>{loading=false;$('scene-status').textContent='Không thể khởi tạo WebGL.';});
    }
    const tools=threeD ? $('scene-guide') : $('compass-device-tools');
    tools.append(document.querySelector('.compass-mode'), $('sensor-status'));
    (threeD ? $('compass-scene-stage') : $('compass-key-home')).append($('compass-key'));
    panel.hidden = !threeD; compass.hidden = threeD;
    $('view-2d').setAttribute('aria-pressed',String(!threeD));
    $('view-3d').setAttribute('aria-pressed',String(threeD));
    render();
  }
  $('view-2d').onclick=()=>select(false);
  $('view-3d').onclick=()=>select(true);
  canvas.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();manual();yaw+=e.key==='ArrowLeft'?-.15:e.key==='ArrowRight'?.15:0;
    pitch=Math.max(.15,Math.min(1.3,pitch+(e.key==='ArrowUp'?.1:e.key==='ArrowDown'?-.1:0)));render();
  });
  $('rotate-left').onclick=()=>{manual();yaw-=.25;render();};
  $('rotate-right').onclick=()=>{manual();yaw+=.25;render();};
  $('scene-reset').onclick=()=>{manual();yaw=-.35;pitch=.55;render();};
  $('scene-follow').onclick = () => {
    follow = true; $('scene-follow').setAttribute('aria-pressed', 'true');
    if (!globalThis.compassState?.active) $('sensor').click();
    render();
  };
  new ResizeObserver(render).observe(canvas);
  new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  globalThis.renderSolarScene=render;
  if(globalThis.location?.hash==='#view-3d')select(true);
})();
