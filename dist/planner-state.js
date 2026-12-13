(function(root) {
  const maxZoom=32;
  const key='sol-planner-v1';
  const limits={width:[3,30],length:[8,30],count:[1,30,true],roof:[0,1,true],bearing:[0,360],tilt:[0,90],floors:[0,3,true],x:[-15,15],z:[-15,15],house:[0,360],left:[0,5,true],right:[0,5,true],leftRoof:[0,1,true],rightRoof:[0,1,true]};
  const inRange=(value,min,max,integer=false)=>typeof value==='number' && Number.isFinite(value) && value>=min && value<=max && (!integer || Number.isInteger(value));
  function validate(value) {
    if(!value || value.version!==1 || !value.config)return null;
    const config={};
    const input={width:8,...value.config};
    if(input.outline!==undefined){
      if(!root.PanelGeometry.validOutline(input.outline))return null;
      config.outline=input.outline.map(p=>p.slice());
    }
    if(input.neighborOffsets){
      config.neighborOffsets={};
      for(const side of ['left','right']){
        const offset=input.neighborOffsets[side];
        if(offset===undefined)continue;
        if(!offset||!inRange(offset.x,side==='left'?-10:0,side==='left'?0:10)||!inRange(offset.z,-10,10))return null;
        config.neighborOffsets[side]={x:offset.x,z:offset.z};
      }
    }
    if(input.obstacles!==undefined) {
      if(!Array.isArray(input.obstacles)||input.obstacles.length>20||input.obstacles.some(o=>!o||!['tree','tank','antenna','chimney'].includes(o.type)||!inRange(o.x,-45,45)||!inRange(o.z,-45,45) || (o.width!==undefined&&!inRange(o.width,.1,20)) || (o.height!==undefined&&!inRange(o.height,.1,30)) || (o.porosity!==undefined&&(o.type!=='tree'||!inRange(o.porosity,0,100)))))return null;
      config.obstacles=input.obstacles.map(({type,x,z,width,height,porosity})=>({type,x,z,...(width!==undefined?{width}:{}),...(height!==undefined?{height}:{}),...(porosity!==undefined?{porosity}:{})}));
    }
    if(input.module){if(!root.PanelGeometry.moduleFor(input.watts,input.module))return null;config.module=input.module;}
    if(input.watts!==undefined){if(!root.PanelGeometry.moduleFor(input.watts,input.module))return null;config.watts=input.watts;}
    for(const [name,range] of Object.entries(limits)) {
      if(!inRange(input[name],...range))return null;
      config[name]=input[name];
    }
    if(!Array.isArray(value.positions) || value.positions.length!==config.count || value.positions.some(p=>!p || !inRange(p.x,-15,15) || !inRange(p.z,-15,15) || (p.rotation!==undefined && !inRange(p.rotation,0,360,true))))return null;
    const positions=value.positions.map(({x,z,rotation})=>rotation===undefined?{x,z}:{x,z,rotation});
    if(!root.PanelGeometry.validPlacement(positions,config.bearing-config.house,config.length,config.width,root.PanelGeometry.moduleFor(config.watts,config.module)||undefined,config.outline))return null;
    const state={version:1,config,positions};
    const view=value.view;
    if(view && inRange(view.yaw,-1e6,1e6) && inRange(view.pitch,.05,Math.PI/2) && inRange(view.zoom,.5,maxZoom))state.view={yaw:view.yaw,pitch:view.pitch,zoom:view.zoom};
    if(state.view && Number.isFinite(view.panX) && Number.isFinite(view.panY))Object.assign(state.view,{panX:view.panX,panY:view.panY});
    const location=value.location;
    if(location && inRange(location.lat,-90,90) && inRange(location.lon,-180,180) && inRange(location.offset,-12,14) && Number.isInteger(location.offset*4))state.location={lat:location.lat,lon:location.lon,offset:location.offset};
    const energy=value.energy;
    if(energy && inRange(energy.kwp,.1,100000) && inRange(energy.loss,0,80) && typeof energy.reserve==='boolean')state.energy={kwp:config.watts?config.count*config.watts/1000:energy.kwp,loss:energy.loss,reserve:energy.reserve};
    if(energy?.system!==undefined){try{if(!state.energy)return null;state.energy.system=root.Energy.validateSystem(energy.system);}catch{return null;}}
    if(energy?.planning!==undefined){
      const plan=energy.planning;
      if(!state.energy||!root.Energy.validPlan(plan)||typeof plan.enabled!=='boolean')return null;
      state.energy.planning={enabled:plan.enabled,...Object.fromEntries(Object.keys(root.Energy.planningLimits).map(key=>[key,plan[key]]))};
    }
    return state;
  }
  function load(storage) {try{return validate(JSON.parse(storage.getItem(key)));}catch{return null;}}
  function save(storage,value) {
    try {const state=validate(value);if(!state)return false;storage.setItem(key,JSON.stringify(state));return true;}catch{return false;}
  }
  const backupFormat='sol-simulation-profile',maxBackupBytes=65536;
  function backupState(value) {
    const state=validate(value);
    if(!state || ['view','location','energy'].some(name=>value[name]!==undefined && !state[name]))throw Error('Profile không hợp lệ hoặc có thông số ngoài giới hạn.');
    if(!root.PanelGeometry.validPlacement(state.positions.map(p=>({...p,x:p.x+state.config.x,z:p.z-state.config.z})),state.config.bearing-state.config.house,state.config.length,state.config.width,root.PanelGeometry.moduleFor(state.config.watts,state.config.module)||undefined,state.config.outline))throw Error('Vị trí pin vượt mép mái.');
    return state;
  }
  function exportBackup(value) {
    return JSON.stringify({format:backupFormat,version:1,exportedAt:new Date().toISOString(),profile:backupState(value)},null,2);
  }
  function importBackup(text) {
    if(typeof text!=='string' || text.length>maxBackupBytes)throw Error('File sao lưu vượt giới hạn 64 KB.');
    let data;
    try {data=JSON.parse(text.replace(/^\uFEFF/,''));}catch {throw Error('File không phải JSON hợp lệ.');}
    if(!data || data.format!==backupFormat || data.version!==1)throw Error('File không đúng định dạng profile Sol hoặc phiên bản chưa hỗ trợ.');
    return backupState(data.profile);
  }
  root.PlannerState={key,maxZoom,validate,load,save,exportBackup,importBackup,maxBackupBytes};
  if (typeof module !== 'undefined') module.exports = root.PlannerState;
})(typeof window !== 'undefined' ? window : globalThis);
