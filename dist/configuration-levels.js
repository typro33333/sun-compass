(() => {
  const get=id=>document.getElementById(id);
  if(!globalThis.isSolarCalculator || !document.querySelectorAll)return;
  // Jinko EAGLE G7B F1-US, front-side STC values by rated wattage.
  const ratings={
    615:[48.88,40.60,16.02,15.15],620:[49.08,40.74,16.08,15.22],
    625:[49.28,40.88,16.14,15.29],630:[49.48,41.02,16.20,15.36],
    635:[49.68,41.16,16.26,15.43],640:[49.88,41.30,16.32,15.50]
  };

  const watts=get('energy-watts'),model=get('model');
  function syncModel(){
    displayedWatts=watts.value;
    let spec=model.selectedOptions?.[0]?.dataset;
    if (model.value!==watts.value && spec?.watts!==watts.value) {
      model.value='auto';
      spec=null;
    }
    const row=spec?.watts ? [spec.voc,spec.vmp,spec.isc,spec.imp] : ratings[watts.value];
    ['Voc','Vmp','Isc','Imp'].forEach((key,i)=>get(key).value=row?row[i]:'');
    get('pmax').value=spec?.pmax ?? (row ? -.29 : '');
    get('degrade').value=spec?.degrade ?? (row && !spec?.watts ? 0.4 : '');
    get('pv-sheet').hidden=!spec?.source;
    if(spec?.source)get('pv-sheet').href=spec.source;
    get('nmot').value=spec?.nmot ?? '';
    get('diodes').value=spec?.diodes ?? '';
  }
  let displayedWatts=watts.value;
  function level(value){
    if(watts.value!==displayedWatts){syncModel();displayedWatts=watts.value;}
    document.querySelectorAll('[data-level]').forEach(el=>el.hidden=Number(el.dataset.level)>value);
    get('inverter-advanced').open=value>=1;
  }
  document.querySelectorAll('.demo-modes input').forEach(input=>input.onchange=()=>level(Number(input.value)));
  get('energy-form').addEventListener('invalid',e=>{
    if(get('inverter-advanced').contains(e.target)){
      document.querySelector('.demo-modes input[value="1"]').checked=true;level(1);
    }
  },true);
  watts.addEventListener('change',syncModel);watts.addEventListener('input',syncModel);
  model.onchange=()=>{
    if(model.value!=='auto'){watts.value=model.selectedOptions?.[0]?.dataset.watts || model.value;watts.dispatchEvent(new Event('input',{bubbles:true}));}
    syncModel();
  };
  function applyPreset(values) {
    for (const [id,value] of Object.entries(values)) {
      const field=get(id);
      field.value=value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }
  get('inverter-model').onchange=event=>{
    const kw=Number(event.target.value);
    if(kw) applyPreset({'inverter-ac':kw,'inverter-pv':kw*1.5,'inverter-efficiency':97.8,
      'mppt-count':2,'mppt-min':90,'mppt-max':560,'mppt-current':12.5,'mppt-operating':360});
  };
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
  get('strings').onchange();syncModel();level(0);
})();
