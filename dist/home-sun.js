(() => {
  const get=id=>document.getElementById(id);
  const status=get('home-sun-status');
  let example=false,location,revision=0,loadedDay='';
  function message(text){status.hidden=!text;status.textContent=globalThis.solText?.(text)||text;}
  async function update(){
    const request=++revision,now=new Date(),offset=example?7:-now.getTimezoneOffset()/60;
    const day=new Date(now.getTime()+offset*3600000).toISOString().slice(0,10);
    try{
      const response=await fetch('/api/calc/solar',{method:'POST',signal:AbortSignal.timeout(12000),
        headers:{'Content-Type':'application/json'},body:JSON.stringify({day,...location,offset,eventsOnly:true})});
      if(!response.ok)throw Error('Solar service unavailable');
      const {events}=await response.json();
      if(request!==revision)return;
      for(const [id,time] of [['rise-time',events.rise],['set-time',events.set]]){
        const minutes=Math.round(time);
        get(id).textContent=time==null?'—':String(Math.floor(minutes/60)%24).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
      }
      loadedDay=now.toDateString();message(example?'Giờ tham khảo tại TP.HCM (UTC+7).':'');
    }catch{if(request===revision)message('Chưa tải được giờ mặt trời mọc và lặn.');}
  }
  function locate(){
    if(!navigator.geolocation){message('Trình duyệt không hỗ trợ GPS.');return;}
    navigator.geolocation.getCurrentPosition(({coords})=>{globalThis.recordSolarActivity?.("gps_ready",coords);example=false;location={lat:coords.latitude,lon:coords.longitude};update();},
      ()=>{if(!example)message('Đang dùng vị trí đã lưu.');},{maximumAge:600000,timeout:12000});
  }
  get('sun-location').onclick=locate;
  try{const p=JSON.parse(localStorage.getItem('sol-planner-v1'))?.location;
    if(Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180)location=p;
  }catch{}
  if(location)update();else {
    example=true;location={lat:10.8231,lon:106.6297};
    update();
    navigator.permissions?.query({name:'geolocation'}).then(permission=>{
      if(permission.state==='granted')locate();
    }).catch(()=>{});
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && location && loadedDay!==new Date().toDateString())update();});
})();
