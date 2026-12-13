(() => {
  const get=id=>document.getElementById(id);
  if(!globalThis.isSolarCalculator || !document.querySelectorAll)return;
  const watts=get('energy-watts'),model=get('model'),brand=get('pv-brand');
  const automatic=model.options[0];
  let modules=new Map(),loadRevision=0;
  const source=get('pv-sheet');
  function syncModel(){
    displayedWatts=watts.value;
    let selected=globalThis.selectedPVModule;
    if(selected && selected.watts!==Number(watts.value)){
      globalThis.selectedPVModule=selected=null;
      model.value='auto';
    }
    for(const key of ['Voc','Vmp','Isc','Imp','pmax','degrade','nmot','diodes'])
      get(key).value=selected?.[key]??'';
    source.hidden=!selected;
    if(selected){source.href=selected.source;source.textContent=globalThis.solText?.('Nguồn dữ liệu')||'Nguồn dữ liệu';}
  }
  async function loadBrand(){
    const revision=++loadRevision,slug=brand.value;
    modules=new Map();
    model.replaceChildren(automatic);
    model.disabled=false;
    if(!slug)return;
    model.disabled=true;
    try{
      const response=await fetch('/modules/'+encodeURIComponent(slug)+'.json');
      if(!response.ok)throw Error();
      const rows=await response.json();
      if(revision!==loadRevision)return;
      for(const row of rows){
        const spec={brandKey:slug,id:row.id,model:row.model,watts:row.power_w,length:row.length_mm/1000,width:row.width_mm/1000,
          Voc:row.voc_v,Vmp:row.vmp_v,Isc:row.isc_a,Imp:row.imp_a,source:row.datasheet_url||row.dimension_source_url||row.source_url};
        if(!PanelGeometry.moduleFor(spec.watts,spec))continue;
        modules.set(spec.id,spec);
        model.add(new Option(spec.model+' · '+spec.watts+' W',spec.id));
      }
      model.value=globalThis.selectedPVModule?.id||'auto';
    }catch{
      if(revision===loadRevision){brand.value='';globalThis.showSolarNotice?.('Không tải được danh mục tấm pin. Hãy chọn lại hãng.',true);}
    }finally{if(revision===loadRevision)model.disabled=false;}
  }
  function applyModule(selected){
    globalThis.selectedPVModule=selected;
    for(const option of Array.from(watts.options))if(option.dataset.catalog)option.remove();
    if(selected && !Array.from(watts.options).some(o=>Number(o.value)===selected.watts)){
      const option=new Option(selected.watts+' W',selected.watts);
      option.dataset.catalog='1';watts.add(option);
    }
    watts.value=selected?.watts??(PanelGeometry.moduleFor(Number(watts.value))?watts.value:600);
    syncModel();
    watts.dispatchEvent(new Event('input',{bubbles:true}));
  }
  globalThis.restorePVSelection=()=>{
    brand.value=globalThis.selectedPVModule?.brandKey||'';
    loadBrand();syncModel();
  };
  brand.onchange=()=>{applyModule(null);model.disabled=false;loadBrand();};
  let displayedWatts=watts.value;
  function level(value){
    if(watts.value!==displayedWatts){syncModel();displayedWatts=watts.value;}
    document.querySelectorAll('[data-level]').forEach(el=>el.hidden=Number(el.dataset.level)!==value);

  }
  document.querySelectorAll('.demo-modes input').forEach(input=>input.onchange=()=>level(Number(input.value)));
  get('energy-form').addEventListener('invalid',e=>{
    const pane=e.target.closest('[data-level]');
    if(pane && pane.hidden){
      const radio=document.querySelector('.demo-modes input[value="'+pane.dataset.level+'"]');
      radio.checked=true;
      level(Number(radio.value));
    }
    const disclosure=e.target.closest('details');
    if(disclosure)disclosure.open=true;
  },true);
  watts.addEventListener('change',syncModel);watts.addEventListener('input',syncModel);
  model.onchange=()=>applyModule(modules.get(model.value));
  function applyPreset(values) {
    for (const [id,value] of Object.entries(values)) {
      const field=get(id);
      field.value=value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }
  // Huawei SUN2000-L1 global specifications, European weighted efficiency.
  const efficiencies={2:96.7,3:97.3,3.68:97.3,4:97.5,4.6:97.7,5:97.8,6:97.8};
  const inverter=get('inverter-model'),sheet=get('inverter-sheet');
  const inverterFields=kw=>({'inverter-ac':kw,'inverter-pv':Number((kw*1.5).toFixed(2)),
    'inverter-efficiency':efficiencies[kw],'mppt-count':2,'mppt-min':90,'mppt-max':560,
    'mppt-current':12.5,'mppt-operating':360});
  inverter.onchange=()=>{
    const kw=Number(inverter.value);
    if(kw)applyPreset(inverterFields(kw));
    sheet.hidden=!kw;
  };
  for(const id of Object.keys(inverterFields(5)))get(id).addEventListener('input',()=>{
    if(inverter.value && Number(get(id).value)!==inverterFields(Number(inverter.value))[id]){
      inverter.value='';sheet.hidden=true;
    }
  });
  get('battery-model').onchange=event=>{
    const capacity=Number(event.target.value);
    if(!capacity)return;
    if(!get('planning-enabled').checked)get('planning-enabled').click();
    applyPreset({'planning-capacity':capacity,'planning-power':capacity===5?2.5:5});
    get('chemistry').value='lfp';
    get('chemistry').onchange();
  };
  for(const id of ['strings','series','Vmp','Imp','diodes','string-wiring'])get(id).addEventListener('input',()=>globalThis.invalidateSolarPrediction?.());
  get('strings').onchange=()=>{
    get('series').parentElement.hidden=get('strings').value!=='manual';
    get('string-wiring').parentElement.hidden=get('strings').value!=='wired';
  };
  get('soc').oninput=()=>get('dod').textContent=get('soc').value && get('soc').validity.valid?(100-Number(get('soc').value))+'%':'—';
  get('chemistry').onchange=()=>{get('soc').value=get('chemistry').value==='lfp'?10:50;get('soc').oninput();};
  get('strings').onchange();globalThis.restorePVSelection();level(0);
})();
