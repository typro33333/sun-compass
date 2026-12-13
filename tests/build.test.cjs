const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../build');
const html = fs.readFileSync(path.join(root, 'dist/planner.html'), 'utf8');
const files = fs.readdirSync(path.join(root, 'dist')).filter(name=>!/\.(br|gz)$/.test(name)).sort();
const find = base => files.find(name => new RegExp('^' + base + '\\.[a-f0-9]{12}\\.').test(name));

for(const name of ['index.html','system-sizing.html','panel-dimensions.html']) {
  const page=fs.readFileSync(path.join(root,'dist',name),'utf8');
  for(const [,asset] of page.matchAll(/(?:src|href)="([^"/]+\.(?:js|css|svg))"/g)) {
    assert(files.includes(asset),`Missing standalone page asset ${asset}`);
    assert(/\.[a-f0-9]{12}\./.test(asset),`Unhashed standalone asset ${asset}`);
  }
}

// Check the shipped search index against the data files actually served to browsers.
const catalogPage=fs.readFileSync(path.join(root,'dist/panel-dimensions.html'),'utf8');
const index=JSON.parse(catalogPage.match(/<script type="application\/json" id="module-index">([\s\S]*?)<\/script>/)[1]);
const modules=path.join(root,'dist/modules');
const expected=fs.readdirSync(modules).filter(file=>file.endsWith('.json')).sort().flatMap(file=>
  JSON.parse(fs.readFileSync(path.join(modules,file),'utf8')).map(row=>[file.slice(0,-5),row.id,row.model,row.power_w,row.length_mm,row.width_mm]));
assert.deepEqual(index,expected);
assert.equal((catalogPage.match(/<tbody id="catalog-results">([\s\S]*?)<\/tbody>/)[1].match(/<tr>/g)||[]).length,20);
assert(!catalogPage.includes('Bảng kích thước tham chiếu 550–700 W'));

for (const base of ['app','theme','style','favicon']) assert(find(base));
assert.deepEqual([...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]), [find('theme'), find('app')]);
const compassPage=fs.readFileSync(path.join(root,'dist/compass.html'),'utf8');
assert(compassPage.includes(find('compass')) && !compassPage.includes(find('app')));
const gpu=find('roof-gpu');
assert(gpu && html.includes('data-renderer="'+gpu+'"'));
assert(!html.includes('src="'+gpu+'"'),'GPU engine must load on demand');
const bundle = fs.readFileSync(path.join(root, 'dist', find('app')), 'utf8');
assert(!bundle.includes('sourceMappingURL'));
assert(!bundle.includes('OPEN_METEO_API_KEY'));
async function checkPage(pathname, storage=new Map(), reloadOnly=false) {
const prior=storage.get('sol-planner-v1');
const nodes = new Map();
const timers = [];
const context2d = new Proxy({createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),getImageData:()=>({data:new Uint8ClampedArray([20,80,120,255])})}, {get:(o,k)=>o[k] || (()=>{})});
function node(id) {
  if (!nodes.has(id)) nodes.set(id, { nodeType:1,tagName:'DIV',childNodes:[],dataset:{},style:{},value:'',textContent:'',innerHTML:'',attrs:{},checked:true,
    setPointerCapture(){},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];},hasAttribute(k){return k in this.attrs;},
    addEventListener(k,fn){const previous=this[k];this[k]=(...args)=>{previous?.(...args);return fn(...args);};},checkValidity:()=>true,reportValidity:()=>true,getContext:()=>['panel-canvas','canvas'].includes(id)?context2d:null,clientWidth:700,clientHeight:470,
    querySelector:selector=>node(selector.replace(/^#/,'')),focus(){},click(){if(!this.disabled)this.onclick?.();},append(){},remove(){},after(){},replaceWith(){},prepend(){},insertBefore(){},contains:()=>false,classList:{add(){},remove(){},toggle:()=>false},showModal(){this.open=true;},close(){this.open=false;},
  });
  return nodes.get(id);
}
for (const match of html.matchAll(/id="([^"]+)"[^>]*?(?:value="([^"]*)")?[^>]*>/g)) node(match[1]);
for (const [id,value] of Object.entries({'energy-kwp':'3.6','energy-count':'6','energy-watts':'600','energy-loss':'20','energy-tilt':'15','energy-azimuth':'180','house-width':'8','house-length':'10','panel-count':'6','panel-floors':'1','panel-x':'0','panel-z':'0','house-bearing':'0','neighbor-left':'0','neighbor-right':'0'})) node(id).value=value;
let gpsSuccess,gpsFailure,exportedBlob,shadeAvailable=false;
const context = { document:{ body:node('body'),documentElement:node('html'),cookie:'',hidden:false,createElement:node,createElementNS:(ns,tag)=>node(tag),getElementById:node,querySelector:node,addEventListener(){} },
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},sessionStorage:{getItem:()=>null,setItem(){}},location:{protocol:'https:',pathname},
  navigator:{geolocation:{getCurrentPosition(success,failure){gpsSuccess=success;gpsFailure=failure;}}},
  matchMedia:()=>({matches:false,addEventListener(){}}),isSecureContext:true,
  addEventListener(){},removeEventListener(){},MutationObserver:class{observe(){}disconnect(){}},ResizeObserver:class{observe(){}},
  setInterval:fn=>{timers.push(fn);return timers.length;},clearInterval(){},setTimeout,clearTimeout,Date,Math,URLSearchParams,AbortController,AbortSignal,Response,DOMException,
  Blob,URL:{createObjectURL(blob){exportedBlob=blob;return 'blob:test-profile';},revokeObjectURL(){}},
  ImageData:class{constructor(data,width,height){Object.assign(this,{data,width,height});}},
  fetch:async(url,init)=>{
    if(String(url).startsWith('/api/forecast?') && new URLSearchParams(String(url).split('?')[1]).has('current')){
      return Response.json({current:{time:Date.now()/1000,interval:900,cloud_cover:45,rain:0,showers:0,weather_code:2}});
    }
    if(url==='/api/calc/recommend'){
      const {config,positions}=JSON.parse(init.body);
      return Response.json({bearing:config.bearing,tilt:config.tilt,baseline:1,score:1,positions,explanation:{beforeShade:0,afterShade:0,moved:0,neighbors:false}});
    }
    if(url==='/api/calc/annual'){
      const {layouts}=JSON.parse(init.body);
      return Response.json(layouts.map(layout=>({year:2025,annualPoa:1600,acKwh:layout.length*800,dcKwh:layout.length*850,shadeLossKwh:20,shadeFraction:.02})));
    }
    if(url==='/api/calc/shade' && shadeAvailable){
      const {scene}=JSON.parse(init.body);
      return Response.json({panels:scene.panels.map(()=>({cells:Array(36).fill(true),litFraction:1})),incidence:1});
    }
    if(url==='/api/calc/solar'){
      const solar=require('./reference/solar.cjs'),{day,lat,lon,offset}=JSON.parse(init.body);
      const positions=Array.from({length:1441},(_,i)=>{const p=solar.position(day,i,lat,lon,offset);return [p.altitude,p.azimuth];});
      return Response.json({positions,events:solar.events(day,lat,lon,offset)});
    }
    return Response.json({error:'mock unavailable'},{status:503});
  },
};
let visibility,rendererReads=0,disconnected=false;
context.WebGL2RenderingContext=class {};
context.IntersectionObserver=class {
  constructor(callback){visibility=callback;}
  observe(canvas){assert.equal(canvas,node('panel-canvas'));}
  disconnect(){disconnected=true;}
};
const canvasNode=node('panel-canvas'), getAttribute=canvasNode.getAttribute.bind(canvasNode);
canvasNode.getAttribute=key=>{
  if(key==='data-renderer'){rendererReads++;return gpu;}
  return getAttribute(key);
};
context.document.baseURI='https://example.test/';
context.URL=Object.assign(class extends URL {},context.URL);
context.window=context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'dist',find('theme')),'utf8'),context);
vm.runInContext(pathname==='/sun-compass'?fs.readFileSync(path.join(root,'dist',find('compass')),'utf8'):bundle,context);
if(pathname==='/solar-calculator'){
  visibility([{isIntersecting:false}]);assert.equal(rendererReads,0);
  visibility([{isIntersecting:true}]);assert.equal(rendererReads,1);assert(disconnected);
}else assert.equal(visibility,undefined);
if(reloadOnly) {
  const saved=JSON.parse(prior);
  assert.equal(gpsSuccess,undefined,'Saved simulation location must survive instead of being overwritten by startup GPS');
  assert.equal(Number(node('house-bearing').value),saved.config.house);
  assert.equal(Number(node('panel-bearing').value),saved.config.bearing);
  assert.equal(Number(node('panel-slope').value),saved.config.tilt);
  assert.equal(Number(node('roof-type').value),saved.config.roof);
  assert.equal(Number(node('neighbor-right').value),saved.config.right);
  assert.equal(Number(node('house-length').value),saved.config.length);
  assert.equal(node('panel-zoom-label').textContent,`${Math.round(saved.view.zoom*100)}%`);
  const restored=JSON.parse(storage.get('sol-planner-v1'));
  assert.deepEqual(restored.config,saved.config);
  assert.deepEqual(restored.positions,saved.positions);
  assert.deepEqual(restored.location,saved.location);
  node('house-bearing').value=String((saved.config.house+20)%360);node('house-bearing').input();
  assert.equal(Number(node('panel-bearing').value),(saved.config.bearing+20)%360,'House rotation delta must start at restored bearing');
  return storage;
}
assert.equal(typeof gpsSuccess,'function','Startup must request GPS automatically');
gpsFailure({code:1});
assert.equal(node('header-gps').dataset.state,'error');
node('header-gps').onclick();
assert.equal(node('header-gps').dataset.state,'pending');
gpsSuccess({coords:{latitude:10.8231,longitude:106.6297,accuracy:10}});
assert.equal(node('header-gps').dataset.state,'success');
await new Promise(resolve=>setImmediate(resolve));
assert.match(node('rise-time').textContent,/\d{2}:\d{2}/);
assert.match(node('set-time').textContent,/\d{2}:\d{2}/);
node('time').input({target:{value:'600'}});
assert.equal(node('selected-time').textContent,'10:00');
if (pathname === '/solar-calculator') {
  assert.equal(node('panel-planner').hidden,false);
  const localMinutes=id=>node(id).textContent.split(':').reduce((h,m)=>60*h+Number(m),0);
  node('time').input({target:{value:(localMinutes('rise-time')+localMinutes('set-time'))/2}});
  await new Promise(resolve=>setTimeout(resolve,90));
  assert.equal(node('shade-retry').hidden,false,'Failed mask exposes a retry action');
  assert.equal(node('panel-shade').textContent,'Không lấy được bóng che');
  node('time').input({target:{value:0}});
  assert.equal(node('panel-shade').textContent,'Ban đêm');
  assert.equal(node('shade-retry').hidden,true,'Night clears the failed daytime mask');
  node('time').input({target:{value:(localMinutes('rise-time')+localMinutes('set-time'))/2}});
  shadeAvailable=true;
  node('shade-retry').onclick();
  await new Promise(resolve=>setTimeout(resolve,90));
  assert.equal(node('shade-retry').hidden,true);
  assert.match(node('panel-shade').textContent,/0%/,'Recovered mask is shown for the current scene');
  node('time').input({target:{value:600}});
  const initialScene=context.getEnergyScene();
  assert.equal(context.getEnergyScene(),initialScene,'Unchanged geometry reuses the scene');
  assert.equal(context.DepthRenderer,undefined,'Production does not load the CPU rasterizer');
  const frames=[];
  context.requestAnimationFrame=fn=>frames.push(fn);
  for(let i=0;i<12;i++)context.renderPanelPlanner();
  assert.equal(frames.length,1,'Sensor/render bursts schedule one animation frame');
  frames.shift()();
  assert.equal(context.getEnergyScene(),initialScene,'Camera rendering retains geometry');
  delete context.requestAnimationFrame;
  const oldTilt=node('panel-slope').value;
  node('panel-slope').value=Number(oldTilt)+1;node('panel-slope').input();
  assert.notEqual(context.getEnergyScene(),initialScene,'Geometry changes invalidate scene cache');
  node('panel-slope').value=oldTilt;node('panel-slope').input();
  assert.equal(node('.compass-card').hidden,true);
  assert.match(html, /id="header-actions"[^>]*><a class="nav-link" href="\/sun-compass">La bàn mặt trời<\/a>/);
  for(let i=0;i<5;i++)node('floor-add').onclick();
  assert.equal(Number(node('panel-floors').value),3);
  assert.equal(node('floor-add').disabled,true);
  node('panel-bearing').value='270';node('panel-bearing').input();
  assert.equal(Number(node('energy-azimuth').value),270);
  node('house-bearing').value='90';node('house-bearing').input();
  assert.equal(Number(node('energy-azimuth').value),0,'House rotation must rotate attached panel bearing');
  node('house-bearing').value='360';node('house-bearing').input();
  assert.equal(Number(node('energy-azimuth').value),270,'Full rotation must restore geographic bearing');
  for(const side of ['left','right']) {
    node('energy-result').hidden=false;
    node('neighbor-'+side+'-add').onclick();
    assert.equal(node('energy-result').hidden,true,'Neighbor geometry change must invalidate forecast even with unchanged DC capacity');
    for(let i=0;i<7;i++)node('neighbor-'+side+'-add').onclick();
    assert.equal(Number(node('neighbor-'+side).value),5);
    assert.equal(node('neighbor-'+side+'-add').disabled,true);
  }
  node('panel-view-front').onclick();
  assert.equal(node('panel-follow').attrs['aria-pressed'],'false');
  context.compassState.active=true;context.compassState.ready=true;
  node('panel-follow').onclick();
  assert.equal(node('panel-follow').attrs['aria-pressed'],'true');
  assert.match(node('panel-view-status').textContent,/đang xoay theo/);
  node('date').value='2026-06-21';node('date').change();
  await new Promise(resolve=>setImmediate(resolve));
  const juneRise=node('rise-time').textContent;
  node('date').value='2024-01-01';node('date').change();
  assert.equal(Number(node('year-day').max),366);
  const heldTime=node('time').value;
  node('year-day').value='60';node('year-day').input();
  assert.equal(node('date').value,'2024-02-29','Dragging updates the simulation before release');
  assert.equal(node('year-date').textContent,'29/02/2024');
  node('year-day').change();
  assert.equal(node('date').value,'2024-02-29');
  assert.equal(node('time').value,heldTime,'Annual simulation preserves selected clock time');
  node('year-day').value='366';node('year-day').input();node('year-day').change();
  assert.equal(node('date').value,'2024-12-31');
  node('year-play').onclick();
  assert.equal(node('date').value,'2024-01-01','Restart annual playback at year start');
  timers[timers.length-1]();
  assert.equal(node('date').value,'2024-01-04');
  assert.equal(node('year-play').attrs['aria-pressed'],'true','Refresh must not stop annual playback');
  node('play').onclick();
  assert.equal(node('year-play').attrs['aria-pressed'],'false','Daily playback stops annual playback');

  node('date').value='2026-06-21';node('date').change();
  node('month').value='12';node('month').input();
  assert.equal(node('date').value,'2026-12-21','Month changes during dragging');
  node('month').change();
  assert.match(node('date').value,/2026-12-21/);
  await new Promise(resolve=>setImmediate(resolve));
  assert.notEqual(node('rise-time').textContent,juneRise,'Month must update sunrise on calculator');
  node('energy-tilt').value='35';node('energy-tilt').input();
  assert.equal(Number(node('panel-slope').value),35);
  for(let i=0;i<20;i++)node('panel-zoom-in').onclick();
  assert.equal(node('panel-zoom-label').textContent,'3200%');
  assert.equal(node('panel-zoom-in').disabled,true);
  for(let i=0;i<30;i++)node('panel-zoom-out').onclick();
  assert.equal(node('panel-zoom-label').textContent,'50%');
  const beforePinch=parseInt(node('panel-zoom-label').textContent);
  node('panel-canvas').pointerdown({pointerType:'touch',pointerId:1,clientX:0,clientY:0});
  node('panel-canvas').pointerdown({pointerType:'touch',pointerId:2,clientX:100,clientY:0});
  node('panel-canvas').pointermove({pointerId:2,clientX:200,clientY:0});
  assert.equal(node('panel-zoom-label').textContent,`${beforePinch*2}%`);
  node('panel-canvas').pointercancel({pointerId:1});
  node('panel-canvas').pointerup({pointerId:2});
  node('panel-view-front').onclick();
  node('house-width').value='14';node('house-width').input();
  assert.equal(node('house-width-label').textContent,'14 m');
  node('house-length').value='30';node('house-length').input();
  assert.equal(node('house-length-label').textContent,'30 m');
  assert.equal(node('date-controls').hidden,true);
  assert.equal(node('.sun-times').hidden,true);
  assert.equal(node('.weather-card').hidden,false);
  assert.match(node('weather-time').textContent,/10.8231,106.6297/);
  node('energy-watts').value='700';node('energy-watts').input();
  assert.equal(Number(node('energy-kwp').value),Number(node('panel-count').value)*700/1000);
  assert.match(node('module-description').textContent,/2384 × rộng 1303/);
  node('energy-count').value='30';node('energy-count').change();
  assert.equal(Number(node('energy-count').value),Number(node('panel-count').value));
  assert.equal(Number(node('energy-kwp').value),Number(node('panel-count').value)*700/1000);
  node('energy-watts').value='600';node('energy-watts').input();
  node('energy-count').value='6';node('energy-count').change();
  const savedBeforeDraft=storage.get('sol-planner-v1');
  node('panel-arrange').onclick();
  const before=Number(node('panel-count').value);
  node('layout-add').onclick();
  node('layout-close').onclick();
  assert.equal(Number(node('panel-count').value),before+1,'Closing keeps automatically applied panels');
  assert.notEqual(storage.get('sol-planner-v1'),savedBeforeDraft);
  node('panel-arrange').onclick();
  for(let i=0;i<40;i++)node('layout-add').onclick();
  node('layout-close').onclick();
  assert.equal(Number(node('panel-count').value),30);
  assert.equal(node('panel-add').disabled,true);
  node('panel-remove').onclick();
  for(let i=0;i<40;i++)node('layout-remove').onclick();
  node('layout-close').onclick();
  assert.equal(Number(node('panel-count').value),1);
  node('panel-arrange').onclick();node('layout-auto').onclick();
  const handle=node('layout-rotate');
  node('[data-index="0"]').getBoundingClientRect=()=>({left:-10,top:-20,width:20,height:40});
  handle.onpointerdown({button:0,pointerId:1,clientX:100,clientY:0,preventDefault(){}});
  assert.equal(node('panel-context-actions').dataset.rotating,'true');
  handle.onpointermove({pointerId:1,clientX:80,clientY:60});
  handle.pointerup({pointerId:1});
  assert.equal(node('panel-context-actions').dataset.rotating,undefined);
  handle.onpointermove({pointerId:1,clientX:0,clientY:100});
  node('layout-close').onclick();
  assert.equal(JSON.parse(storage.get('sol-planner-v1')).positions[0].rotation,37,'Applied panel rotation persists');
  node('neighbor-left').value=2;node('neighbor-left').input();
  node('neighbor-right').value=3;node('neighbor-right').input();
  node('panel-arrange').onclick();
  node('layout-tree').onclick();
  node('layout-tank').onclick();
  const plane=node('layout-plane');
  context.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
  plane.getScreenCTM=()=>({inverse:()=>({})});
  plane.pointerdown({button:0,target:{dataset:{object:'1'}},pointerId:7,clientX:0,clientY:0,preventDefault(){}});
  plane.pointermove({pointerId:7,clientX:0,clientY:-2});
  plane.pointerup({pointerId:7});
  assert.match(plane.innerHTML,/Nhà bên trái/);
  assert.match(plane.innerHTML,/Nhà bên phải/);
  node('layout-antenna').onclick();
  const neighborX=Number(node('house-width').value)/2+4;
  plane.pointerdown({button:0,target:{dataset:{object:'2'}},pointerId:8,clientX:0,clientY:0,preventDefault(){}});
  plane.pointermove({pointerId:8,clientX:-neighborX,clientY:0});plane.pointerup({pointerId:8});
  node('layout-close').onclick();
  node('panel-arrange').onclick();
  node('layout-shape').onclick();
  const halfWidth=Number(node('house-width').value)/2;
  const halfLength=Number(node('house-length').value)/2;
  plane.pointerdown({button:0,target:{dataset:{corner:'0'}},pointerId:9,preventDefault(){}});
  plane.pointermove({pointerId:9,clientX:halfWidth-.3,clientY:halfLength});
  assert.equal(node('layout-status').textContent.split(' m').length,5);
  plane.pointerup({pointerId:9});
  node('layout-close').onclick();
  const savedOutline=JSON.parse(storage.get('sol-planner-v1')).config.outline;
  assert.ok(Math.abs(savedOutline[0][0]+.5-.3/(2*halfWidth))<1e-8);
  assert.equal(context.getEnergyScene().config.obstacles[2].x,neighborX);
  assert.equal(context.getEnergyScene().config.obstacles[1].z,2);
  assert.equal(JSON.parse(storage.get('sol-planner-v1')).config.obstacles.length,3);
  node('panel-arrange').onclick();node('layout-tree').onclick();node('layout-close').onclick();
  assert.equal(context.getEnergyScene().config.obstacles.length,4);
  node('panel-arrange').onclick();plane.keydown({key:'Delete',target:{dataset:{object:'3'}},preventDefault(){}});node('layout-close').onclick();
  node('panel-arrange').onclick();handle.onkeydown({key:'ArrowRight',preventDefault(){}});node('layout-close').onclick();
  assert.equal(JSON.parse(storage.get('sol-planner-v1')).positions[0].rotation,38,'Closing preserves automatic rotation');

  assert.equal(node('panel-remove').disabled,true);
  node('planner-setting-group').value='planner-neighbors';node('planner-setting-group').change();
  assert.equal(node('planner-neighbors').hidden,false);
  node('planner-setting-group').value='planner-panels';
  node('planner-setting-group').change();
  assert.equal(node('planner-panels').hidden,false);
  assert.equal(node('planner-house').hidden,true);
  assert.equal(node('planner-location').hidden,true);
  node('planner-settings').open=true;
  node('planner-settings').keydown({key:'Escape'});
  assert.equal(node('planner-settings').open,false);
  node('energy-form').checkValidity=()=>false;
  node('energy-tilt').value='35';node('energy-tilt').input();
  assert.equal(Number(node('panel-slope').value),35,'Unrelated invalid fields cannot desynchronize geometry');
  node('energy-form').checkValidity=()=>true;
  for(const id of ['inverter-ac','inverter-pv','inverter-efficiency','mppt-count','mppt-min','mppt-max','mppt-current','mppt-operating','loss-temperature','loss-wiring','loss-soiling','loss-other']) {
    node('energy-result').hidden=false;
    node('energy-form').input({target:node(id)});
    assert.equal(node('energy-result').hidden,true,`${id} must stale forecast`);
  }
  node('roof-type').value='1';node('roof-type').input();
  assert.equal(Number(node('energy-tilt').value),35,'Roof style must preserve panel inclination');
  node('panel-optimize-year').onclick();
  assert.equal(node('panel-suggestion-dialog').open,true);
  const beforeSuggestion=storage.get('sol-planner-v1');
  await node('panel-suggestion-auto').onclick();
  assert.equal(storage.get('sol-planner-v1'),beforeSuggestion,'Search must not apply before confirmation');
  assert.equal(node('placement-preview').open,true);
  node('placement-confirm').onclick();
  assert.match(node('panel-advice').textContent,/năm 2026/);
  assert.equal(Number(node('panel-slope').value),Number(node('energy-tilt').value));
  node('panel-optimize').onclick();
  await node('panel-suggestion-auto').onclick();
  node('placement-confirm').onclick();
  assert.equal(Number(node('panel-bearing').value),Number(node('energy-azimuth').value));
  node('panel-optimize').onclick();
  const pendingSuggestion=node('panel-suggestion-auto').onclick();
  node('panel-bearing').value='123';node('panel-bearing').input();
  await pendingSuggestion;
  assert.equal(Number(node('panel-bearing').value),123,'Stale recommendation must not override newer edits');
  assert.equal(node('panel-optimize').disabled,false);
  assert.match(node('panel-advice').textContent,/thay đổi/);
  node('play').onclick();const tick=timers.at(-1);
  for(let i=0;i<500;i++)tick();
  assert.equal(node('selected-time').textContent,'23:59','Daily animation runs through the night');
  assert.equal(node('play').dataset.playing,'false');
  assert.equal(node('energy-result').hidden,true,'Draft change must invalidate forecast');
  node('planner-export').onclick();
  assert(exportedBlob,'Backup button must create a downloadable file');
  assert.match(node('a').download,/^sol-profile-.*\.json$/);
  const exported=JSON.parse(await exportedBlob.text());
  assert.deepEqual(exported.profile,JSON.parse(storage.get('sol-planner-v1')));
  const beforeImport=storage.get('sol-planner-v1');
  node('planner-import-file').files=[{size:5,text:async()=>'bad json'}];
  await node('planner-import-file').change();
  assert.equal(storage.get('sol-planner-v1'),beforeImport,'Invalid file must leave existing simulation intact');
  assert.match(node('planner-backup-status').textContent,/Không khôi phục/);
  node('planner-import-file').files=[{size:65537,text:async()=>{throw Error('Must reject before reading');}}];
  await node('planner-import-file').change();
  assert.match(node('planner-backup-status').textContent,/64 KB/);
  const imported=exported.profile;
  Object.assign(imported.config,{house:90,bearing:180,tilt:20,length:12,count:2,x:0,z:0});
  imported.positions=[{x:-2,z:0},{x:2,z:0}];
  imported.location={lat:20,lon:105,offset:7};
  imported.view={yaw:2,pitch:.6,zoom:1.5};
  imported.energy={kwp:1.2,loss:0,reserve:false,system:JSON.parse(JSON.stringify(context.readEnergySystem()))};
  node('planner-import-file').files=[{size:2000,text:async()=>JSON.stringify(exported)}];
  await node('planner-import-file').change();
  assert.equal(Number(node('panel-count').value),2);
  assert.equal(Number(node('energy-kwp').value),1.2);
  assert.equal(node('panel-zoom-label').textContent,'150%');
  assert.deepEqual(JSON.parse(storage.get('sol-planner-v1')),imported,'Import must apply and persist the whole profile');
  assert.equal(node('planner-import-file').value,'','Same file can be selected again');
  assert.equal(node('planner-import').disabled,false);
  node('panel-optimize').onclick();
  node('panel-suggestion-cancel').onclick();
  assert.equal(node('panel-suggestion-dialog').open,false);
  node('panel-optimize').onclick();
  const beforeRows=storage.get('sol-planner-v1');
  node('panel-suggestion-rows').onclick();
  assert.equal(storage.get('sol-planner-v1'),beforeRows);
  node('placement-confirm').onclick();
  const rowsState=JSON.parse(storage.get('sol-planner-v1'));
  assert.equal(rowsState.config.bearing,rowsState.config.house,'Rows align to roof');
  assert.equal(rowsState.positions.length,2,'Row layout keeps all panels');
  assert.match(node('panel-explanation-text').textContent,/MPPT 1: 1 tấm; MPPT 2: 1 tấm/);
  assert.equal(node('panel-suggestion-dialog').open,false);
  node('placement-gap').value='0.02';
  const beforeAnnual=storage.get('sol-planner-v1');
  await node('panel-suggestion-annual').onclick();
  assert.equal(storage.get('sol-planner-v1'),beforeAnnual,'Annual search leaves current layout unchanged');
  assert.match(node('placement-preview-status').textContent,/kWh\/năm/);
  assert.match(node('placement-ranking').innerHTML,/DC kWh\/năm/);
  node('placement-cancel').onclick();
  assert.equal(storage.get('sol-planner-v1'),beforeAnnual,'Cancel retains layout');
  node('panel-optimize').onclick();node('panel-suggestion-rows').onclick();
  node('loss-other').value='2';
  node('placement-confirm').onclick();
  assert.match(node('placement-preview-status').textContent,/thay đổi/);
  assert.equal(storage.get('sol-planner-v1'),beforeAnnual,'Stale proposal cannot apply');
  node('loss-other').value='0';node('placement-cancel').onclick();
  gpsSuccess({coords:{latitude:1,longitude:2}});
  assert.equal(Number(node('lat').value),20,'Late startup GPS must not overwrite imported location');

} else {
  assert.equal(node('.weather-card').hidden,true);
  assert.equal(context.onSolarLocationChanged,undefined,'Home must not initialize energy forecasts');
}
assert.equal(typeof context.lat,'undefined','App lexical state must remain inside bundle closure');
return storage;
}
(async()=>{
await checkPage('/sun-compass');
const storage=await checkPage('/solar-calculator');
await checkPage('/solar-calculator',storage,true);
console.log('Production bundle checks passed: startup, simulation reload, canceled drafts, scene recommendations, stale-result rejection and time slider.');
})().catch(error=>{console.error(error);process.exitCode=1;});
