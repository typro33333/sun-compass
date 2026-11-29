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
    const row=ratings[watts.value];
    if(model.value!==watts.value)model.value='auto';
    ['Voc','Vmp','Isc','Imp'].forEach((key,i)=>get(key).value=row?row[i]:'');
    get('pmax').value=row?-.29:'';get('degrade').value=row ? 0.4 : '';
    get('nmot').value=get('diodes').value='';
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
    if(model.value!=='auto'){watts.value=model.value;watts.dispatchEvent(new Event('input',{bubbles:true}));}
    syncModel();
  };
  get('strings').onchange=()=>get('series').parentElement.hidden=get('strings').value!=='manual';
  get('soc').oninput=()=>get('dod').textContent=get('soc').value && get('soc').validity.valid?(100-Number(get('soc').value))+'%':'—';
  get('chemistry').onchange=()=>{get('soc').value=get('chemistry').value==='lfp'?10:50;get('soc').oninput();};
  get('strings').onchange();syncModel();level(0);
})();
