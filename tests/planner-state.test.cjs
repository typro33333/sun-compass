const assert=require('node:assert/strict');
require('../dist/panel-geometry.js');
const State=require('../dist/planner-state.js');
const config={width:8,length:12,count:2,roof:1,bearing:180,tilt:25,floors:2,x:0,z:0,house:90,left:3,right:5,leftRoof:1,rightRoof:0};
const state={version:1,config,positions:[{x:-2,z:0},{x:2,z:0}],view:{yaw:2,pitch:.6,zoom:1.5},location:{lat:10.8,lon:106.6,offset:7},energy:{kwp:11,loss:20,reserve:true}};
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const clientA=storage(),clientB=storage();
assert(State.save(clientA,state));
assert.deepEqual(State.load(clientA),state,'Round-trip every simulation setting and panel center');
assert.equal(State.load(clientB),null,'Different browser stores do not share client configuration');
clientA.setItem(State.key,'broken JSON');assert.equal(State.load(clientA),null);
for(const invalid of [{...state,version:2},{...state,config:{...config,length:500}},{...state,config:{...config,count:1}},{...state,positions:[{x:0,z:0},{x:0,z:0}]},{...state,positions:[{x:Infinity,z:0},{x:2,z:0}]}])assert.equal(State.validate(invalid),null);
const blocked={getItem(){throw Error('Disabled');},setItem(){throw Error('Quota exceeded');}};
assert.equal(State.load(blocked),null);assert.equal(State.save(blocked,state),false);
assert.equal(State.validate({...state,location:{lat:999,lon:0,offset:7}}).location,undefined);
assert.equal(State.validate({...state,view:{yaw:0,pitch:99,zoom:1}}).view,undefined);
console.log('Planner persistence checks passed: complete round-trip, per-client isolation, invalid data and blocked storage.');
const backup=State.exportBackup(state);
assert.deepEqual(State.importBackup(backup),state);
assert.deepEqual(State.importBackup('\uFEFF'+backup),state,'Accept UTF-8 BOM from text editors');
for(const data of ['not json','null',JSON.stringify({...JSON.parse(backup),version:2}),JSON.stringify({...JSON.parse(backup),format:'other-app'}),' '.repeat(65537)])assert.throws(()=>State.importBackup(data));
for(const profile of [{...state,location:{lat:999,lon:0,offset:7}},{...state,energy:{kwp:-1,loss:20,reserve:true}},{...state,positions:[{x:0,z:0},{x:0,z:0}]}]) {
  assert.throws(()=>State.exportBackup(profile));
  assert.throws(()=>State.importBackup(JSON.stringify({...JSON.parse(backup),profile})));
}
assert.deepEqual(State.importBackup(State.exportBackup({version:1,config,positions:state.positions})),{version:1,config,positions:state.positions},'Backup can omit unavailable location');
console.log('Profile backup checks passed: complete export/import, invalid files, unsupported versions and optional coordinates.');

const legacy=JSON.parse(JSON.stringify(state));delete legacy.config.width;
assert.equal(State.validate(legacy).config.width,8,'Old profiles default to 8 m width');
const wide={...state,config:{...config,width:20},positions:[{x:-8,z:0},{x:8,z:0}]};
assert.deepEqual(State.importBackup(State.exportBackup(wide)),wide);
assert.equal(State.validate({...wide,config:{...wide.config,width:31}}),null);
const thirtyPositions=globalThis.PanelGeometry.panelLayout(30,180,0,0,0,0,30,14).panels.map(p=>({x:(p[0][0]+p[2][0])/2,z:(p[0][2]+p[2][2])/2}));

const thirty={...state,config:{...config,width:14,length:30,count:30,house:0,bearing:180},positions:thirtyPositions};
assert.deepEqual(State.importBackup(State.exportBackup(thirty)),thirty);
assert.equal(State.validate({...thirty,config:{...thirty.config,count:31}}),null);
assert.equal(State.validate({...state,config:{...config,width:2.8}}),null);
const rotated={...state,positions:state.positions.map(p=>({...p,rotation:45}))};
assert.deepEqual(State.importBackup(State.exportBackup(rotated)),rotated);
assert.equal(State.validate({...state,positions:state.positions.map(p=>({...p,rotation:361}))}),null);
const module600=globalThis.PanelGeometry.moduleFor(600);
const dimensioned={...state,config:{...config,watts:600,width:3,length:8,count:6,house:0,bearing:180},positions:globalThis.PanelGeometry.packPanels(6,180,8,3,module600),energy:{...state.energy,kwp:3.6}};
assert.deepEqual(State.importBackup(State.exportBackup(dimensioned)),dimensioned);
assert.equal(State.validate({...dimensioned,config:{...dimensioned.config,watts:701}}),null);
assert.equal(State.validate({...dimensioned,positions:dimensioned.positions.map((p,i)=>i===0?{...p,x:1.4}:p)}),null);

const energySystem=require('../dist/energy.js');
const withSystem={...dimensioned,energy:{...dimensioned.energy,system:energySystem.defaultSystem()}};
assert.deepEqual(State.importBackup(State.exportBackup(withSystem)),withSystem);
assert.equal(State.validate({...withSystem,energy:{...withSystem.energy,system:{...withSystem.energy.system,inverter:{...withSystem.energy.system.inverter,efficiency:101}}}}),null);

const scenario={enabled:true,dayKwh:20,nightKwh:30,capacity:10,power:5,price:3000,capital:1e8,annualCost:1e6,years:10};
const withPlanning={...withSystem,energy:{...withSystem.energy,planning:scenario}};
assert.deepEqual(State.importBackup(State.exportBackup(withPlanning)),withPlanning);
assert.equal(State.validate({...withPlanning,energy:{...withSystem.energy,planning:{...scenario,capacity:-1}}}),null);
