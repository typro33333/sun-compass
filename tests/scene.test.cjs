const vm = require('node:vm'), fs = require('node:fs'), assert = require('node:assert/strict');
const nodes = new Map(), labels = new Map();
const $ = id => { if (!nodes.has(id)) nodes.set(id, { value:'2026-11-14',clientWidth:400,clientHeight:350,attrs:{},append(...children){this.children=children;},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this[k]=fn;},setPointerCapture(){},click(){this.onclick?.();} }); return nodes.get(id); };
let cameraFrame;
$('sun-canvas').parentElement={style:{}};
const context={ $,document:{querySelector:()=>$('wrap'),documentElement:{dataset:{}}},window:{devicePixelRatio:1},locationReady:true,heading:0,compassState:{ready:true,active:true},lat:10.8,lon:106.6,offset:7,minute:720,events:{rise:360,set:1080},fmt:()=> '12:00',Solar:require('./reference/solar.cjs'),ResizeObserver:class{observe(){}},MutationObserver:class{observe(){}} };
async function check(){
context.loadRenderer=async()=>({createSolarView:async()=>frame=>{cameraFrame=frame;}});
vm.createContext(context);
const source=fs.readFileSync(require.resolve('../dist/scene.js'),'utf8');
vm.runInContext(source.replace('import(new URL(canvas.dataset.renderer,document.baseURI).href)','loadRenderer()'),context);
$('view-3d').onclick();
assert($('compass-scene-stage').children.includes($('compass-key')));
await new Promise(resolve=>setImmediate(resolve));
assert.equal(cameraFrame.yaw,0);
assert(cameraFrame.sun);
for (context.minute of [context.events.rise, context.events.set, 0]) {
  context.renderSolarScene();
  assert.equal(cameraFrame.sun,null);
}
context.minute=720;context.renderSolarScene();
assert(cameraFrame.sun);
assert(cameraFrame.labels.some(label=>label.text==='Bắc'));
context.heading=90;context.renderSolarScene();assert.equal(cameraFrame.yaw,Math.PI/2);
$('rotate-right').onclick();const manualYaw=cameraFrame.yaw;
context.heading=180;context.renderSolarScene();assert.equal(cameraFrame.yaw,manualYaw);
assert.equal($('scene-follow').attrs['aria-pressed'],'false');
$('scene-follow').onclick();assert.equal(cameraFrame.yaw,Math.PI);
context.compassState.ready=false;context.renderSolarScene();assert.match($('scene-mode').textContent,/khi bật/);
context.window.devicePixelRatio=3; context.lowRenderQuality=true; context.renderSolarScene();
assert.equal(cameraFrame.dpr,1,'Low quality caps WebGL DPR at one');
$('view-2d').onclick();assert.equal($('wrap').hidden,false);
console.log('3D compass checks passed: heading alignment, manual override, follow resume and sensor-off state.');

}
check().catch(error=>{console.error(error);process.exitCode=1;});
