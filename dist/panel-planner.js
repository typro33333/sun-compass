(() => {
  if (!globalThis.isSolarCalculator) return;
  const canvas = $('panel-canvas'), G = PanelGeometry;
  let yaw = Math.PI-.6, pitch = .55, orbitKey = '', orbit = [], follow = false, previousHouse = 0, zoom = 1;
  const controls = { watts:$('energy-watts'), width:$('house-width'), length:$('house-length'), count:$('panel-count'), roof:$('roof-type'), bearing:$('panel-bearing'), tilt:$('panel-slope'), floors:$('panel-floors'), x:$('panel-x'), z:$('panel-z'), house:$('house-bearing'), left:$('neighbor-left'), right:$('neighbor-right'), leftRoof:$('neighbor-left-roof'), rightRoof:$('neighbor-right-roof') };
  let lastEnergyScene='',capacityKey='',capacity=0;
  let placedPanels=null, initialized=false, lastSaved='', recommendationKey='';
  let positionCacheKey='',positionCache=null,sceneCacheKey='',sceneCache=null,lightingCache=null,normalizationKey='';

  let pendingFrame=false;
  function scheduleRender() {
    if(!globalThis.requestAnimationFrame){render();return;}
    if(pendingFrame)return;
    pendingFrame=true;
    requestAnimationFrame(()=>{pendingFrame=false;render();});
  }
  let showSunPath=true;
  let obstacles=[],neighborOffsets,outline=null;
  let savedState=null;
  try {savedState=PlannerState.load(localStorage);} catch {}
  function snapshot() {
    return {version:1,config:configuration(),positions:getPositions(Number(controls.count.value)),view:{yaw,pitch,zoom},
      location:locationReady && !globalThis.exampleSolarLocation?{lat,lon,offset}:savedState?.location,
      energy:{kwp:Number($('energy-kwp').value),loss:0,reserve:$('energy-reserve').checked,system:globalThis.getStoredEnergySystem(),planning:globalThis.storedPlanningScenario()}};
  }
  function saveState() {
    if(!initialized)return;
    const state=snapshot();
    const serialized=JSON.stringify(state);
    if(serialized===lastSaved)return;
    let saved=false;
    try {saved=PlannerState.save(localStorage,state);} catch {}
    $('planner-save-status').hidden=saved;
    $('planner-save-status').textContent=saved?'':'Không lưu được mô phỏng trên trình duyệt này. Cấu hình hiện tại chỉ giữ đến khi đóng trang.';
    if(saved)lastSaved=serialized;
  }
  function simulationKey() {
    return JSON.stringify([globalThis.plannerLocationRevision,configuration(),getPositions(Number(controls.count.value)),$('date').value,lat,lon,offset]);
  }
  let gpu,faceCache,frame,panX=0,panY=0;
  const handheld=globalThis.matchMedia?.('(pointer: coarse) and (max-width: 900px)');
  function viewScale(){
    return zoom*Math.min(canvas.clientWidth/86,canvas.clientHeight*.30/(34*Math.sin(pitch)+2),canvas.clientHeight*.55/32);
  }
  function drawCamera(){
    if(!gpu || !frame)return;
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width || !height)return;
    const scale=viewScale();
    gpu(frame,{width,height,scale,yaw,pitch,panX,panY,focusHeight:(Number(controls.floors.value)+1)*3.2,dpr:Math.min(window.devicePixelRatio||1,globalThis.lowRenderQuality?1:handheld?.matches?1.25:2)});
  }
  let cameraPending=false,cameraSaveTimer;
  function scheduleCamera(){
    clearTimeout(cameraSaveTimer);
    cameraSaveTimer=setTimeout(saveState,250);
    if(cameraPending)return;
    cameraPending=true;
    (globalThis.requestAnimationFrame || (fn=>fn()))(()=>{cameraPending=false;drawCamera();});
  }
  function loadRenderer(){
    import(new URL(canvas.getAttribute('data-renderer'),document.baseURI).href)
      .then(module=>module.createSolarView(canvas,manual,false))
      .then(view=>{gpu=view;scheduleRender();})
      .catch(()=>{$('panel-hit').hidden=false;$('panel-hit').textContent='Không thể khởi tạo WebGL.';});
  }
  if(globalThis.IntersectionObserver){
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();loadRenderer();}
    });
    observer.observe(canvas);
  }else loadRenderer();
  function getPositions(count,automatic=false) {
    const c=configuration();
    const key=JSON.stringify([count,automatic,c.bearing-c.house,c.length,c.width,c.watts,c.module,c.outline,placedPanels]);
    if(key===positionCacheKey)return positionCache;
    const module=G.moduleFor(c.watts,c.module);
    const positions=!automatic && placedPanels && placedPanels.length===count && G.validPlacement(placedPanels,c.bearing-c.house,c.length,c.width,module,c.outline)
      ? placedPanels : G.packPanels(count,c.bearing-c.house,c.length,c.width,module,c.outline);
    positionCacheKey=key;positionCache=positions;return positions;
  }
  const openLayout=createPanelLayoutEditor({getConfiguration:configuration,getPositions,apply:(positions,objects,boundary,offsets)=>{
    neighborOffsets=offsets;
    outline=boundary;
    obstacles=objects;
    placedPanels=positions.map(p=>({...p}));controls.count.value=positions.length;
    controls.x.value=controls.z.value=0;labels();render();
  }});
  $('panel-layout-open').onclick=openLayout;
  $('panel-arrange').onclick=openLayout;
  $('planner-setting-group').addEventListener('change',()=>{
    for(const id of ['planner-house','planner-neighbors','planner-panels','planner-device','planner-location']) {
      $(id).hidden=id!==$('planner-setting-group').value;
      $(id).open=true;
    }
  });
  const settingsPanel=$('planner-settings'), settingsToggle=$('planner-settings-toggle');
  settingsToggle.onclick=()=>{settingsPanel.open=!settingsPanel.open;};
  settingsPanel.addEventListener('toggle',()=>settingsToggle.setAttribute('aria-expanded',String(settingsPanel.open)));
  $('planner-settings').addEventListener('keydown',e=>{
    if(e.key==='Escape') { settingsPanel.open=false;settingsToggle.focus(); }
  });
  function configuration() {
    return {...(neighborOffsets?{neighborOffsets}:{}),...(globalThis.selectedPVModule?.watts===Number(controls.watts.value)?{module:globalThis.selectedPVModule}:{}),...Object.fromEntries(Object.entries(controls).map(([k,node])=>[k,Number(node.value)])),...(outline?{outline}:{}),...(obstacles.length?{obstacles}: {})};
  }
  function sharedScene() {
    const c=configuration(),positions=getPositions(c.count),key=JSON.stringify([c,positions]);
    if(key!==sceneCacheKey){sceneCache=G.scene(c,positions);sceneCacheKey=key;}
    return sceneCache;
  }
  globalThis.getEnergyScene=sharedScene;
  function normalizePanels() {
    const key=JSON.stringify([configuration(),placedPanels,$('energy-count').value,$('energy-kwp').value]);
    if(key===normalizationKey)return;
    const c=configuration(),module=G.moduleFor(c.watts,c.module);
    if(!module)return;
    if(!placedPanels || placedPanels.length!==c.count || !G.validPlacement(placedPanels,c.bearing-c.house,c.length,c.width,module,c.outline)) {
      placedPanels=G.packPanels(c.count,c.bearing-c.house,c.length,c.width,module,c.outline);
      controls.count.value=placedPanels.length;controls.x.value=controls.z.value=0;
    }
    const count=placedPanels.length,kwp=count*c.watts/1000;
    const nextCapacityKey=JSON.stringify([c.width,c.length,c.bearing-c.house,c.watts,c.module,c.outline]);
    if(nextCapacityKey!==capacityKey){capacityKey=nextCapacityKey;capacity=G.packPanels(30,c.bearing-c.house,c.length,c.width,module,c.outline).length;}
    $('energy-count').max=controls.count.max=30;
    if(initialized && Math.abs(Number($('energy-kwp').value)-kwp)>1e-9)globalThis.invalidateSolarPrediction?.();
    $('energy-count').value=count;$('energy-kwp').value=kwp.toFixed(3);
    $('module-description').textContent=`${count} tấm × ${c.watts} W = ${kwp.toFixed(3)} kWp · Dài ${Math.round(module.length*1000)} × rộng ${Math.round(module.width*1000)} mm · ${module.model}`;
    $('module-source').href=module.source;
    $('roof-capacity').textContent=`Đã đặt ${count} tấm · Bố trí tự động tìm được chỗ cho ${capacity} tấm trên mái ${c.width} × ${c.length} m. Có thể sắp xếp thủ công; chỉ nhận vị trí không chồng lấn, không vượt mái, tối đa 30 tấm.`;
    if(count<c.count) {
      const reason=`Không xếp được ${c.count} tấm: bố trí tự động hiện tìm được ${count} tấm trên mái ${c.width} × ${c.length} m, với tấm ${module.length} × ${module.width} m và hướng tương đối ${Math.round(c.bearing-c.house)}°. Đã giữ ${count} tấm để không chồng lấn hoặc vượt mái. Hãy tăng chiều rộng/dài nhà, đổi hướng hoặc sắp xếp thủ công.`;
      $('panel-advice').textContent=reason;
      if(initialized)globalThis.showSolarNotice?.(reason,true);
    }
    normalizationKey=JSON.stringify([configuration(),placedPanels,$('energy-count').value,$('energy-kwp').value]);
  }
  $('energy-count').addEventListener('change',()=>{
    const n=Number($('energy-count').value);
    if(!Number.isInteger(n)||n<1||n>30){$('energy-count').value=controls.count.value;return;}
    controls.count.value=n;normalizePanels();labels();render();globalThis.invalidateSolarPrediction?.();
  });
  function labels() {
    normalizePanels();
    const c = configuration();
    $('house-width-label').textContent=`${c.width} m`;
    $('house-length-label').textContent=`${c.length} m`;
    $('panel-count-label').textContent=`${c.count} tấm`;
    $('panel-add').disabled=c.count>=30;
    $('panel-remove').disabled=c.count<=1;
    $('floor-label').textContent = c.floors ? `${c.floors} lầu + tầng trệt` : 'Chỉ tầng trệt';
    $('floor-add').disabled = c.floors >= 3;
    $('panel-bearing-label').textContent = `${c.bearing}° · ${['Bắc','Đông Bắc','Đông','Đông Nam','Nam','Tây Nam','Tây','Tây Bắc'][Math.round(c.bearing/45)%8]}`;
    $('house-bearing-label').textContent = `${c.house}° · ${['Bắc','Đông Bắc','Đông','Đông Nam','Nam','Tây Nam','Tây','Tây Bắc'][Math.round(c.house/45)%8]}`;
    for(const side of ['left','right']) {
      $('neighbor-'+side+'-label').textContent=c[side] ? `${c[side]} tầng · ${(c[side]*3.2).toFixed(1)} m` : 'Không có';
      $('neighbor-'+side+'-add').disabled=c[side]>=5;
    }
    $('panel-slope-label').textContent = `${c.tilt}°`;
  }
  function syncFromForm() {
    if (!['energy-azimuth','energy-tilt'].every(id=>$(id).value!=='' && $(id).checkValidity())) return;
    controls.bearing.value = $('energy-azimuth').value;
    controls.tilt.value = $('energy-tilt').value;
    labels(); render();
  }
  for (const [key,node] of Object.entries(controls)) node.addEventListener('input',()=>{
    if (key==='house') {
      const next=Number(node.value);
      controls.bearing.value=(Number(controls.bearing.value)+next-previousHouse+360)%360;
      previousHouse=next;
      $('energy-azimuth').value=controls.bearing.value;
      globalThis.invalidateSolarPrediction?.();
    }
    if (key==='watts') globalThis.invalidateSolarPrediction?.();
    if (key==='bearing' || key==='tilt') {
      $(key==='bearing' ? 'energy-azimuth' : 'energy-tilt').value = node.value;
      globalThis.invalidateSolarPrediction?.();
      $('energy-result').hidden = true;
      $('energy-status').textContent = 'Thông số tấm pin đã đổi. Bấm tính để cập nhật sản lượng.';
      $('energy-preview').hidden = true;
    }
    if(['count','bearing','length','width','watts'].includes(key) && placedPanels) {
      if(placedPanels.length!==Number(controls.count.value) || !G.validPlacement(placedPanels,configuration().bearing-configuration().house,configuration().length,configuration().width,G.moduleFor(configuration().watts,configuration().module))) {placedPanels=null;$('panel-advice').textContent='Đã xếp lại pin để phù hợp kích thước hoặc hướng mới. Mở Sắp xếp mô phỏng nhà để chỉnh.';}
    }
    labels();render();
  });
  for (const id of ['energy-azimuth','energy-tilt']) $(id).addEventListener('input',syncFromForm);
  $('energy-form').addEventListener('input',()=>{
    $('energy-result').hidden = true;
    $('energy-preview').hidden = true;
    saveState();
  });
  $('energy-reserve').addEventListener('change',saveState);
  for(const id of ['Vmp','Imp','series','strings','string-wiring','diodes'])$(id).addEventListener('change',saveState);
  for(const side of ['left','right']) $('neighbor-'+side+'-add').onclick=()=>{controls[side].value=Math.min(5,Number(controls[side].value)+1);labels();render();};
  $('panel-add').onclick=()=>openLayout('add');
  $('panel-remove').onclick=()=>openLayout();
  function manual() {follow=false;$('panel-follow').setAttribute('aria-pressed','false');}
  $('panel-follow').onclick=()=>{follow=true;$('panel-follow').setAttribute('aria-pressed','true');if(!globalThis.compassState?.active)$('sensor').click();render();};
  $('floor-add').onclick = () => { controls.floors.value = Math.min(3,Number(controls.floors.value)+1); labels();render(); };
  let pendingPlacement=null,placementRun=0,annualController;
  const previewDialog=$('placement-preview');
  const placementKey=()=>JSON.stringify([lat,lon])+simulationKey()+JSON.stringify(['inverter-ac','inverter-pv','inverter-efficiency','mppt-count','mppt-min','mppt-max','mppt-current','mppt-operating','loss-temperature','loss-wiring','loss-soiling','loss-other','placement-gap','Vmp','Imp','diodes','series','strings','string-wiring'].map(id=>$(id).value));
  function planSvg(c,positions) {
    const polygons=G.individualPanels(positions.map(p=>({...p,x:p.x+c.x,z:p.z-c.z})),c.bearing-c.house,0,0,G.moduleFor(c.watts,c.module));
    return `<svg viewBox="${-c.width/2-.3} ${-c.length/2-.3} ${c.width+.6} ${c.length+.6}" role="img" aria-label="Bố trí trên mái"><polygon points="${G.roofOutline(c).map(([x,z])=>[-x,-z].join(',')).join(' ')}" fill="#dde8df"/>${polygons.map((p,i)=>`<polygon points="${p.map(v=>(-v[0])+','+(-v[2])).join(' ')}" fill="#235878" stroke="#99c9d2" stroke-width=".03"/><text x="${-(positions[i].x+c.x)}" y="${-(positions[i].z-c.z)}" text-anchor="middle" fill="white" font-size=".28">${i+1}</text>`).join('')}</svg>`;
  }
  function previewPlacement(c,positions,message,apply) {
    pendingPlacement={key:placementKey(),apply};
    $('placement-manual').innerHTML=planSvg(configuration(),getPositions(configuration().count));
    $('placement-proposed').innerHTML=planSvg(c,positions);
    $('placement-comparison').hidden=false;
    $('placement-preview-status').textContent=message;
    $('placement-confirm').disabled=false;
    if(!previewDialog.open)previewDialog.showModal();
  }
  function cancelPlacement(){annualController?.abort();placementRun++;pendingPlacement=null;previewDialog.close();}
  $('placement-cancel').onclick=cancelPlacement;
  previewDialog.addEventListener('cancel',()=>{annualController?.abort();placementRun++;pendingPlacement=null;});
  $('placement-confirm').onclick=()=>{
    if(!pendingPlacement)return;
    if(pendingPlacement.key!==placementKey()){$('placement-preview-status').textContent='Cấu hình đã thay đổi. Hãy tạo đề xuất mới.';$('placement-confirm').disabled=true;pendingPlacement=null;return;}
    const apply=pendingPlacement.apply;pendingPlacement=null;previewDialog.close();apply();
  };
  $('panel-suggestion-annual').onclick=async()=>{
    annualController?.abort();
    const controller=annualController=new AbortController();
    const run=++placementRun,key=placementKey(),c=configuration(),positions=getPositions(c.count).map(p=>({...p}));
    $('panel-suggestion-dialog').close();pendingPlacement=null;
    $('placement-confirm').disabled=true;$('placement-comparison').hidden=true;
    $('placement-ranking').innerHTML='';$('placement-preview-status').textContent='Đang đánh giá kịch bản bức xạ năm…';previewDialog.showModal();
    try {
      if(!locationReady)throw Error('Cần vị trí trước khi đánh giá năm.');
      const spacing=Number($('placement-gap').value);
      const climate={location:{lat,lon,offset}};
      const iterator=AnnualPlacement.propose({config:c,positions,system:globalThis.readEnergySystem(),scenario:climate,spacing,step:1,signal:controller.signal});
      let next;
      do {
        next=await iterator.next();
        if(!next.done){$('placement-preview-status').textContent=`Đang xếp hạng ${next.value.completed}/${next.value.total} vị trí…`;await new Promise(resolve=>setTimeout(resolve,0));}
        if(run!==placementRun)return;
        if(key!==placementKey())throw Error('Cấu hình đã thay đổi. Hãy tạo đề xuất mới.');
      }while(!next.done);
      const result=next.value,fmt=v=>v.toFixed(1);
      previewPlacement(result.config,result.positions,`Open-Meteo ${result.year} · ${fmt(result.annualPoa)} kWh/m²/năm. Hiện tại: AC ${fmt(result.manual.acKwh)} kWh/năm, tổn thất bóng che ${fmt(result.manual.shadeLossKwh)} kWh DC. Đề xuất: AC ${fmt(result.proposed.acKwh)} kWh/năm, tổn thất bóng che ${fmt(result.proposed.shadeLossKwh)} kWh DC. Chênh lệch AC ${fmt(result.proposed.acKwh-result.manual.acKwh)} kWh/năm. Khoảng cách tối thiểu ${spacing} m. Giữ hướng/nghiêng hiện tại; 12 ngày đại diện, lưới ứng viên 1 m.`,()=>{
        placedPanels=result.positions.map(p=>({...p}));controls.x.value=controls.z.value=0;manual();labels();render();globalThis.invalidateSolarPrediction?.();
        $('panel-advice').textContent='Đã áp dụng bố trí từ kịch bản năm sau khi xác nhận. Bấm tính để cập nhật dự báo hôm nay.';
      });
      $('placement-ranking').innerHTML=`<summary>Xếp hạng vị trí (10 vị trí đầu / ${result.ranking.length})</summary><p>kWh DC/năm của một tấm trước MPPT/inverter. % là năng lượng mất do bóng che / DC ban đầu, không phải diện tích che tức thời.</p><table><thead><tr><th>Vị trí x, z (m)</th><th>DC kWh/năm</th><th>Mất do che</th></tr></thead><tbody>${result.ranking.slice(0,10).map(r=>`<tr><td>${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)} · ${r.position.rotation||0}°</td><td>${fmt(r.dcKwh)}</td><td>${fmt(r.shadeFraction*100)}%</td></tr>`).join('')}</tbody></table>`;
    }catch(error){if(run===placementRun)$('placement-preview-status').textContent=error.message;}
  };
  let activeRecommendation;
  async function optimize(annual = false, layout = false) {
    if (!locationReady) { $('panel-advice').textContent='Cần GPS hoặc nhập tọa độ trước khi gợi ý.';return; }
    const year=Number($('date').value.slice(0,4));
    if (!Number.isInteger(year) || year<1) return;
    if($('panel-optimize').disabled)return;
    const c=configuration(),positions=getPositions(c.count).map(p=>({...p})),key=simulationKey();
    $('panel-optimize').disabled=$('panel-optimize-year').disabled=$('panel-layout-year').disabled=true;
    recommendationKey='';
    const controller=new AbortController();
    activeRecommendation={key,controller};
    $('panel-advice').textContent='Đang so sánh góc pin theo vị trí từng tấm, hướng nhà và bóng che nhà bên…';
    try {
      const scene=sharedScene();
      const response=await fetch('/api/calc/recommend',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({date:$('date').value,annual,layout,location:{lat,lon,offset},config:c,
          positions,module:scene.module,outline:G.roofOutline(c),volumes:scene.volumes})});
      if(!response.ok)throw Error('Recommendation unavailable');
      const best=await response.json();
      if(key!==simulationKey()) {$('panel-advice').textContent='Mô phỏng đã thay đổi. Bấm gợi ý để tính lại theo cấu hình mới.';return;}
      if(best.score<=0) {$('panel-advice').textContent='Không tìm thấy ánh nắng trực tiếp đến pin trong khoảng mô phỏng này. Kiểm tra bóng che hoặc vị trí.';return;}
      $('placement-ranking').innerHTML='';
      previewPlacement({...c,bearing:best.bearing,tilt:best.tilt},best.positions||positions,`Đề xuất ${annual?'năm '+year:'trong ngày'}: hướng ${best.bearing}°, nghiêng ${best.tilt}°. Chỉ số đón nắng ${best.baseline.toFixed(3)} → ${best.score.toFixed(3)} (điểm hình học, không phải kWh). Bố trí hiện tại chưa thay đổi.`,()=>{
      globalThis.invalidateSolarPrediction?.();
      placedPanels=best.positions || positions;
      controls.bearing.value = $('energy-azimuth').value = best.bearing;
      controls.tilt.value = $('energy-tilt').value = best.tilt;
      $('energy-result').hidden=true; $('energy-preview').hidden=true;
      $('energy-status').textContent='Đã áp dụng gợi ý theo mô phỏng. Bấm tính để cập nhật sản lượng.';
      const gain=best.baseline>0?`Chỉ số đón nắng hình học tăng khoảng ${Math.max(0,(best.score/best.baseline-1)*100).toFixed(1)}% so với cấu hình trước. `:'';
      $('panel-advice').textContent=`Đã áp dụng gợi ý ${annual?'năm '+year:'ngày '+$('date').value}: hướng ${best.bearing}° từ Bắc, nghiêng ${best.tilt}°. ${layout?'Đã tự xếp từng tấm trên mái, so sánh bố trí gom cụm và rời rạc để tránh bóng che; áp dụng phương án tốt nhất tìm được.':'Giữ vị trí từng tấm;'} đã xét hướng nhà, mái và các vật cản trong mô phỏng. ${gain}${annual?'Lấy mẫu 12 ngày giữa tháng, gia quyền theo số ngày từng tháng; ':''}Bước thời gian 30 phút, tìm góc thô rồi tinh chỉnh 5°, kiểm tra 36 ô/tấm. Đây là ước tính hình học, đã xét bóng giữa các tấm và chưa xét thời tiết; không phải mức tăng kWh.`;
      const why=best.explanation;
      const improvement=best.baseline>0?`${Math.max(0,(best.score/best.baseline-1)*100).toFixed(1)}%`:'từ mức không đón được nắng trực tiếp';
      $('panel-explanation-text').textContent=`Với mái ${c.width} × ${c.length} m và ${c.count} tấm, phương án chọn hướng ${best.bearing}° và nghiêng ${best.tilt}° vì đạt chỉ số đón nắng tốt nhất trong các phương án đã thử ${annual?'qua 12 ngày đại diện cho các tháng trong năm':'trong ngày đang chọn'}. ${why.moved?`Đã chuyển ${why.moved} tấm để sử dụng các vùng mái thuận lợi hơn.`:'Giữ vị trí các tấm vì chưa tìm thấy cách dịch chuyển tốt hơn.'} ${why.neighbors?`Phần đón nắng bị che (có gia quyền theo góc nắng) thay đổi từ ${(why.beforeShade*100).toFixed(1)}% thành ${(why.afterShade*100).toFixed(1)}%.`:'Mô hình hiện tại không có nhà bên gây bóng che; lựa chọn chủ yếu dựa vào hướng và độ nghiêng.'} ${best.score>best.baseline+1e-9?`Chỉ số đón nắng tăng ${improvement}.`:'Chưa tìm được phương án có chỉ số cao hơn cấu hình hiện tại.'} Các tấm được giữ trong mép mái và không chồng nhau. Đây là so sánh hình học, không phải mức tăng điện năng; chưa tính thời tiết và lối đi bảo trì.`;
      $('panel-explanation').hidden=false;$('panel-explanation').open=true;
      recommendationKey=simulationKey();
      labels();render();
      });
    } catch {
      $('panel-advice').textContent=controller.signal.aborted?'Mô phỏng đã thay đổi. Bấm gợi ý để tính lại theo cấu hình mới.':'Không tính được gợi ý. Bố trí hiện tại được giữ nguyên; hãy thử lại.';
    } finally {
      activeRecommendation=null;
      $('panel-optimize').disabled=$('panel-optimize-year').disabled=$('panel-layout-year').disabled=false;
    }
  }
  let suggestionMode={annual:false,layout:false};
  const suggestionDialog=$('panel-suggestion-dialog');
  function chooseSuggestion(annual=false,layout=false) {
    suggestionMode={annual,layout};$('panel-suggestion-status').textContent='';suggestionDialog.showModal();
  }
  $('panel-suggestion-cancel').onclick=()=>suggestionDialog.close();
  $('panel-suggestion-auto').onclick=()=>{suggestionDialog.close();return optimize(suggestionMode.annual,suggestionMode.layout);};
  $('panel-suggestion-rows').onclick=()=>{
    const c=configuration();
    let system;
    try {system=globalThis.readEnergySystem();}catch(error){$('panel-suggestion-status').textContent=error.message;return;}
    const positions=G.packPanels(c.count,0,c.length,c.width,G.moduleFor(c.watts,c.module),c.outline).sort((a,b)=>a.z-b.z || a.x-b.x);
    if(positions.length!==c.count){$('panel-suggestion-status').textContent=`Chỉ xếp được ${positions.length}/${c.count} tấm thành hàng. Hãy tăng kích thước mái hoặc chọn gợi ý tối ưu.`;return;}
    // Keep the existing round-robin tracker assignment, but interleave spatial
    // groups so panels sharing a tracker occupy consecutive roof rows.
    const trackers=system.inverter.mpptCount,groups=[];
    let cursor=0;
    for(let m=0;m<trackers;m++) {
      const size=Math.floor(c.count/trackers)+(m<c.count%trackers?1:0);
      groups.push(positions.slice(cursor,cursor+size));cursor+=size;
    }
    const rowPositions=system.string ? positions : Array.from({length:c.count},(_,i)=>groups[i%trackers][Math.floor(i/trackers)]);
    if(system.string){
      const longest=Math.max(1,Math.floor(system.inverter.mpptMaxV/system.string.vmp));
      const series=system.string.series || Math.ceil(c.count/Math.ceil(c.count/longest));
      groups.forEach(group=>group.length=0);
      if(system.string.wiring)system.string.wiring.forEach((wires,i)=>wires.flat().forEach(id=>groups[i].push(positions[id-1])));
      else positions.forEach((position,index)=>groups[Math.floor(index/series)%trackers].push(position));
    }
    suggestionDialog.close();$('placement-ranking').innerHTML='';
    previewPlacement({...c,bearing:c.house,x:0,z:0},rowPositions,`Xếp ${c.count} tấm thẳng theo ${trackers} nhóm MPPT. Đổi hướng pin thành ${c.house}°, giữ nghiêng ${c.tilt}°. Bấm Áp dụng nếu đồng ý.`,()=>{
    placedPanels=rowPositions;
    controls.x.value=controls.z.value=0;
    controls.bearing.value=$('energy-azimuth').value=c.house;
    suggestionDialog.close();manual();labels();render();
    globalThis.invalidateSolarPrediction?.();
    $('panel-explanation-text').textContent=`Đã xếp ${c.count} tấm thành hàng song song mép mái, hướng pin ${c.house}°, giữ độ nghiêng ${c.tilt}°. Các nhóm MPPT nằm liền nhau theo thứ tự hàng: ${groups.map((g,i)=>`MPPT ${i+1}: ${g.length} tấm`).join('; ')}. Cách xếp ưu tiên hàng thẳng và gom nhóm, không tối ưu sản lượng theo nắng. Nhóm này dùng trong mô hình dự báo, chưa phải thiết kế đấu chuỗi điện.`;
    $('panel-explanation').hidden=false;$('panel-explanation').open=true;
    $('panel-advice').textContent='Đã xếp hàng theo nhóm MPPT. Bấm tính sản lượng để cập nhật dự báo.';
    });
  };
  $('panel-optimize').onclick=()=>chooseSuggestion();
  $('panel-optimize-year').onclick=()=>chooseSuggestion(true);
  $('panel-layout-year').onclick=()=>chooseSuggestion(true,true);
  // Manual coordinates keep the planner useful when GPS is denied.
  for (const id of ['lat','lon']) $(id).addEventListener('change',()=>{
    if (!['lat','lon'].every(key=>$(key).value!=='' && $(key).checkValidity())) return;
    lat=Number($('lat').value);lon=Number($('lon').value);locationReady=true;
    globalThis.exampleSolarLocation=false;
    $('location-name').textContent='Tọa độ đã chọn';
    $('location-status').textContent='Đang sử dụng tọa độ nhập thủ công.';
    globalThis.setGPSStatus?.('saved','Đang dùng tọa độ nhập thủ công. Bấm để lấy GPS.');
    refresh();
  });
  function bounds() {
    return { start:events?.rise ?? 0, end:events?.set ?? 1439 };
  }
  $('play').onclick = () => {
    stopYear();
    if (playing) {stop();return;}
    if (!locationReady || !events) return;
    if(minute>=1439)minute=0;
    $('play').textContent='Tạm dừng';$('play').dataset.playing='true';
    playing=setInterval(()=>{minute=Math.min(1439,minute+3);draw();if(minute>=1439)stop();},100);
  };
  globalThis.onSolarDayChanged = () => {
    $('panel-explanation').hidden=true;
    stop();
    const {start,end}=bounds();
    if (!yearAdvancing) minute=Math.max(start,Math.min(end,minute));
    $('time').min=0;$('time').max=1439;
    $('play').disabled=!events;
    document.querySelector('.time-ticks').textContent=events?.daylight===0 ? 'Không có ánh sáng ban ngày' : events?.daylight===1440 ? 'Mặt trời không lặn · 00:00 — 23:59' : `Mọc ${fmt(events.rise)} — Lặn ${fmt(events.set)}`;
    $('panel-advice').textContent='Gợi ý áp dụng cho ngày và vị trí đang chọn. Bấm gợi ý để tính lại.';
  };
  function retryShade(){
    if(lightingCache){clearTimeout(lightingCache.timer);lightingCache.controller.abort();}
    lightingCache=null;
    $('shade-retry').hidden=true;
    scheduleRender();
  }
  $('shade-retry').onclick=retryShade;
  globalThis.addEventListener?.('online',()=>{if(lightingCache?.failed)retryShade();});
  function shadeFor(scene,sun){
    if(lightingCache?.scene===scene && lightingCache.azimuth===sun.azimuth && lightingCache.altitude===sun.altitude)return lightingCache.frame;
    if(lightingCache){clearTimeout(lightingCache.timer);lightingCache.controller.abort();}
    const entry={scene,...sun,controller:new AbortController(),frame:null};
    lightingCache=entry;
    $('shade-retry').hidden=true;
    entry.timer=setTimeout(async()=>{
      try{
        const response=await fetch('/api/calc/shade',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.any([entry.controller.signal,AbortSignal.timeout(12000)]),
          body:JSON.stringify({scene:Energy.geometry(scene),sun})});
        if(!response.ok)throw Error('Shade unavailable');
        const sample=await response.json();
        if(entry!==lightingCache)return;
        entry.frame=G.renderCells(scene,sample,6);
        scheduleRender();
      }catch(error){
        if(entry===lightingCache && !entry.controller.signal.aborted){
          entry.failed=true;
          scheduleRender();
          $('shade-retry').hidden=false;
        }
      }
    },60);
    return null;
  }
  function render() {
    normalizePanels();
    // A location change already starts a forecast. Only geometry edits invalidate it here.
    const sceneKey=JSON.stringify([configuration(),getPositions(Number(controls.count.value))]);
    if(initialized && lastEnergyScene && lastEnergyScene!==sceneKey)globalThis.invalidateSolarPrediction?.();
    lastEnergyScene=sceneKey;
    saveState();
    if(activeRecommendation && activeRecommendation.key!==simulationKey())activeRecommendation.controller.abort();
    if(recommendationKey && recommendationKey!==simulationKey()) {
      recommendationKey='';
      $('panel-explanation').hidden=true;
      $('panel-advice').textContent='Mô phỏng đã thay đổi. Bấm gợi ý để tính lại theo cấu hình mới.';
    }
    if (document.hidden) return;
    if(follow && globalThis.compassState?.ready) yaw=heading*R;
    $('panel-view-status').textContent=follow ? (globalThis.compassState?.ready ? '3D đang xoay theo la bàn thiết bị.' : 'Bấm Theo la bàn thiết bị để bật; xem trạng thái ở nhóm La bàn thiết bị.') : '3D đang xoay bằng tay. Hướng nhà không đổi khi xoay góc nhìn.';
    const c=configuration(), width=canvas.clientWidth, height=canvas.clientHeight;
    if (!width || !height) return;
    const dark=document.documentElement.dataset.theme==='dark';
    const buildingHeight=(c.floors+1)*3.2;
    const rotate=p=>G.rotate(p,c.house);
    const shared=sharedScene();
    const {modules,neighbors,buildings,roofFaces}=shared,panel=modules[0];
    const buildingRoof=b=>shared.roofs[buildings.indexOf(b)];
    let sun=null;
    if(locationReady && events && Solar.ready($('date').value,lat,lon,offset)) {
      sun=Solar.position($('date').value,minute,lat,lon,offset);

      const key=`${$('date').value},${lat},${lon},${offset}`;
      if(key!==orbitKey){orbitKey=key;orbit=Array.from({length:145},(_,i)=>Solar.position($('date').value,i*10,lat,lon,offset)).filter(s=>s.altitude>=0).map(s=>G.vector(s.azimuth,s.altitude).map(v=>v*30));}

      const incidence=G.incidence(sun,c.bearing,c.tilt);
      $('panel-incidence').textContent=`${Math.round(incidence*100)}%`;
      $('panel-angle').textContent=sun.altitude>0?`${G.angle(sun,c.bearing,c.tilt).toFixed(1)}°`:'Dưới chân trời';
    } else {
      $('panel-incidence').textContent=locationReady?'—':'Chờ vị trí';$('panel-angle').textContent='—';
    }
    let shaded=0;
    const light=sun?G.incidence(sun,c.bearing,c.tilt):0;
    const needsMask=sun && light>1e-12;
    if(!needsMask && lightingCache){
      clearTimeout(lightingCache.timer);
      lightingCache.controller.abort();
      lightingCache=null;
      $('shade-retry').hidden=true;
    }
    const exposure=needsMask ? shadeFor(shared,sun) : null;
    if(!faceCache || faceCache.scene!==shared || faceCache.exposure!==exposure || faceCache.light!==light){
      const faces=shared.obstacleFaces.map(face=>({...face,label:'Vật cản'}));
      for(const building of buildings) {
        const top=buildingRoof(building);
        for(let floor=0;floor<Math.round(building.height/3.2);floor++) {
          const y0=floor*3.2,y1=y0+3.2;
          for(let i=0;i<4;i++) {
            const a=top[i],b=top[(i+1)%4];
            faces.push({p:[[a[0],y0,a[2]],[b[0],y0,b[2]],[b[0],y1,b[2]],[a[0],y1,a[2]]],color:building.main?['#c9d4cf','#b3c3bd','#e5e8dd','#d5ded4'][i]:['#c7b9ac','#b1a599','#ded0bf','#cec0af'][i]});
          }
        }
        faces.push({p:top,color:building.main?'#f1eee0':'#e4d4be'});
      }

      roofFaces.forEach((p,i)=>faces.push({p,color:['#aa654c','#cc8760','#d9b89b','#d9b89b'][i%4]}));
      // Two door leaves on the north-facing wall identify the actual house bearing.
      const [frontA,frontB]=G.roofOutline(c),dx=frontB[0]-frontA[0],dz=frontB[1]-frontA[1],span=Math.hypot(dx,dz);
      function onDoor([x,y,z]){
        const along=x*Math.min(1,span/2.4),out=z+c.length/2;
        return rotate([(frontA[0]+frontB[0])/2+(along*dx-out*dz)/span,y,(frontA[1]+frontB[1])/2+(along*dz+out*dx)/span]);
      }
      for(const [left,right] of [[-1.1,0],[0,1.1]]) {
        faces.push({p:[[left,.05,-c.length/2-.025],[right,.05,-c.length/2-.025],[right,2.55,-c.length/2-.025],[left,2.55,-c.length/2-.025]].map(onDoor),color:'#805234',stroke:'#d2b486'});
        const handle=left===0?.14:-.14;
        faces.push({p:[[handle,1.1,-c.length/2-.05],[handle,1.5,-c.length/2-.05]].map(onDoor),stroke:'#f5dd94'});
      }
      faces.forEach(face=>{face.stroke ||= '#879b96';});
      if(exposure){
        for(const cell of exposure.cells){
          if(!cell.lit)shaded++;
          faces.push({label:'Tấm pin',p:cell.p,color:cell.lit ? `hsl(${Math.round(18+36*light)},92%,55%)` : '#5c407c',stroke:'#81b1c2'});
        }
      }else{
        for(const module of modules)faces.push({label:'Tấm pin',p:module,color:'#244860',stroke:'#81b1c2'});
      }
      for(const module of modules)for(const post of G.supports(module,buildingHeight,c.roof,c.house,c.width))faces.push({p:post,stroke:'#738887'});
      faceCache={scene:shared,exposure,light,faces,shaded};
    }
    shaded=faceCache.shaded;
    $('panel-shade').textContent=sun && sun.altitude>0 && light<=1e-12 ? 'Quay khỏi nắng' : exposure ? `≈ ${Math.round(shaded/(36*c.count)*100)}%` : !sun?'Chờ vị trí mặt trời':sun.altitude<=0?'Ban đêm':lightingCache?.failed?'Không lấy được bóng che':'Đang tính bóng che…';
    if(sun && light>1e-12 && !exposure)$('panel-incidence').textContent='—';
    else if(sun)$('panel-incidence').textContent=`${Math.round(light*(1-shaded/(36*c.count))*100)}%`;

    const radial=(a,r)=>G.vector(a,0).map(v=>v*r);
    const paths=[{p:Array.from({length:73},(_,i)=>radial(i*5,32)),stroke:'#8c9f8c'}];
    for(let v=-16;v<=16;v+=4){
      paths.push({p:[[v,0,-18],[v,0,18]],stroke:'#607567'},{p:[[-18,0,v],[18,0,v]],stroke:'#607567'});
    }
    for(let a=0;a<360;a+=10)paths.push({p:[radial(a,31),radial(a,32)],stroke:'#8c9f8c'});
    if(showSunPath && sun)for(let i=1;i<orbit.length;i++){
      const start=orbit[i-1],end=orbit[i];
      paths.push({p:[start,start.map((v,axis)=>v+.65*(end[axis]-v))],stroke:'#cc962e'});
    }
    const center=shared.panels[0].position,normal=shared.panels[0].normal;
    paths.push({p:[center,center.map((v,i)=>v+normal[i]*4)],stroke:'#efaa3d'});
    const sunlight=sun && sun.altitude>=0?G.vector(sun.azimuth,sun.altitude).map(v=>v*30):null;
    if(sunlight)paths.push({p:[sunlight,center],stroke:'#dca63e'});
    const labels=['BẮC · 0°','ĐÔNG · 90°','NAM · 180°','TÂY · 270°'].map((text,i)=>({point:radial(i*90,34),text:globalThis.solText?.(text)||text}));
    if(sun)for(const [t,text] of [[events.rise,'Mọc'],[events.set,'Lặn']]){
      if(t!==null)labels.push({point:radial(Solar.position($('date').value,t,lat,lon,offset).azimuth,30),color:text==='Mọc'?(dark?'#85c99c':'#336b45'):(dark?'#edab79':'#904720'),text:(globalThis.solText?.(text)||text)+' '+fmt(t)});
    }
    if(faceCache.dark!==dark || !faceCache.surfaces){
      faceCache.dark=dark;
      faceCache.surfaces=[{p:[[-18,-.03,-18],[-18,-.03,18],[18,-.03,18],[18,-.03,-18]],color:dark?'#526858':'#e0e8d9',label:'Mặt đất'},...faceCache.faces];
    }
    frame={faces:faceCache.surfaces,paths,labels,sun:sunlight,sky:null};
    drawCamera();
  }
  const pointers=new Map();

  function setZoom(value) {
    const next=Math.max(.5,Math.min(PlannerState.maxZoom,value));
    if(next!==zoom){panX=0;panY=0;}
    zoom=next;
    $('panel-zoom-label').textContent=`${Math.round(zoom*100)}%`;
    $('panel-zoom-out').disabled=zoom<=.5;
    $('panel-zoom-in').disabled=zoom>=PlannerState.maxZoom;
    scheduleCamera();
  }
  const distance=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y);};
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse' && ![0,2].includes(e.button))return;
    $('panel-hit').hidden=true;
    manual();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    const old=pointers.get(e.pointerId);if(!old)return;
    const before=pointers.size===2?distance():0;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){if(before>0)setZoom(zoom*distance()/before);return;}
    if(e.buttons===2 || e.shiftKey){panX+=e.clientX-old.x;panY+=e.clientY-old.y;scheduleCamera();return;}
    yaw+=(e.clientX-old.x)*.008;pitch=Math.max(.05,Math.min(Math.PI/2,pitch+(e.clientY-old.y)*.006));scheduleCamera();
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>pointers.delete(e.pointerId));
  canvas.addEventListener('wheel',e=>{e.preventDefault();setZoom(zoom*Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.003));},{passive:false});
  canvas.addEventListener('keydown',e=>{
    if(['+','=','-'].includes(e.key)){e.preventDefault();setZoom(zoom*(e.key==='-'?1/1.2:1.2));return;}
    if(!e.key.startsWith('Arrow'))return;e.preventDefault();manual();yaw+=e.key==='ArrowLeft'?-.15:e.key==='ArrowRight'?.15:0;pitch=Math.max(.05,Math.min(Math.PI/2,pitch+(e.key==='ArrowUp'?.1:e.key==='ArrowDown'?-.1:0)));render();
  });
  $('panel-zoom-in').onclick=()=>setZoom(zoom*1.2);
  $('panel-zoom-out').onclick=()=>setZoom(zoom/1.2);
  $('panel-orbit-toggle').onclick=()=>{
    showSunPath=!showSunPath;
    $('panel-orbit-toggle').textContent=showSunPath?'Ẩn đường mặt trời':'Hiện đường mặt trời';
    scheduleRender();
  };
  $('panel-view-front').onclick=()=>{manual();panX=0;panY=0;yaw=Math.PI+Number(controls.house.value)*R;pitch=.15;render();};
  manual();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else scheduleRender();});
  new ResizeObserver(scheduleRender).observe(canvas);
  new MutationObserver(scheduleRender).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  globalThis.renderPanelPlanner=scheduleRender;
  function applyProfile(state) {
    globalThis.selectedPVModule=state.config.module;
    if(state.config.module && !Array.from(controls.watts.options).some(o=>Number(o.value)===state.config.watts)){
      const option=new Option(state.config.watts+' W',state.config.watts);
      option.dataset.catalog='1';controls.watts.add(option);
    }
    controls.watts.value=state.config.watts || 600;
    globalThis.restorePVSelection?.();
    outline=state.config.outline||null;
    obstacles=state.config.obstacles||[];
    neighborOffsets=state.config.neighborOffsets;
    for(const [name,value] of Object.entries(state.config))if(controls[name])controls[name].value=value;
    placedPanels=state.positions;
    previousHouse=Number(controls.house.value);
    $('energy-azimuth').value=controls.bearing.value;
    $('energy-tilt').value=controls.tilt.value;
    globalThis.restorePlanningScenario(state.energy?.planning);
    if(state.energy) {
      if(state.energy.system)globalThis.applyEnergySystem(state.energy.system);
      $('energy-reserve').checked=state.energy.system ? state.energy.reserve : false;
    }
    panX=0;panY=0;
    if(state.view)({yaw,pitch,zoom}=state.view);
  }
  if(savedState)applyProfile(savedState);
  globalThis.restorePlannerLocation=()=>{
    if(!savedState?.location)return false;
    ({lat,lon}=savedState.location);
    if (!automaticTimezone) offset=savedState.location.offset;
    $('lat').value=lat;$('lon').value=lon;
    setCurrentTime();locationReady=true;
    globalThis.exampleSolarLocation=false;
    $('location-name').textContent='Vị trí mô phỏng đã lưu';
    $('location-status').textContent='Đã khôi phục vị trí và cấu hình mô phỏng trên trình duyệt này.';
    globalThis.setGPSStatus?.('saved','Đang dùng vị trí đã lưu. Bấm để lấy GPS hiện tại.');
    $('feedback').textContent='Có thể chỉnh tọa độ trong cài đặt hoặc dùng GPS để cập nhật vị trí.';
    $('location-retry').hidden=false;$('location-retry').textContent='Dùng vị trí hiện tại';
    refresh();return true;
  };
  $('survey-print').onclick=async()=>{
    const button=$('survey-print'),status=$('survey-status');
    button.disabled=true;
    let report;
    try {
      if(!frame || !gpu?.capture)throw Error('Đang chờ hình ảnh mô phỏng 3D. Vui lòng thử lại.');
      const c=configuration(), inverter=globalThis.readEnergySystem().inverter;
      const forecast=globalThis.currentSurveyForecast(),module=G.moduleFor(c.watts,c.module);
      const picture=new Image();
      picture.src=gpu.capture();
      report=document.createElement('article');
      report.id="roof-survey-report";
      const add=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;report.append(node);};
      add('h1','Hướng Nắng · Báo cáo khảo sát mái nhà');
      add('p','Thời điểm mô phỏng '+$('date').value+' · '+fmt(minute)+' (UTC'+(offset>=0?'+':'')+offset+')');
      add('p',locationReady?(globalThis.exampleSolarLocation?'Vị trí mẫu TP.HCM':'Vị trí khảo sát')+' · '+lat.toFixed(5)+', '+lon.toFixed(5):'Chưa xác định vị trí khảo sát');
      add('h2','Mái nhà và bố trí tấm pin');
      add('p',c.width+' × '+c.length+' m · Hướng cửa '+c.house+'° · '+(c.roof?'Mái hai dốc, hướng '+((c.house+90)%360)+'° và '+((c.house+270)%360)+'°, nghiêng '+(Math.atan(3/(c.width/2+.5))*180/Math.PI).toFixed(1)+'°':'Mái bằng, độ nghiêng 0°'));
      add('p',c.count+' tấm × '+c.watts+' W · '+(c.count*c.watts/1000).toFixed(2)+' kWp · Hướng pin '+c.bearing+'° · Nghiêng '+c.tilt+'°');
      add('p','Kích thước tham chiếu '+module.length+' × '+module.width+' m · '+module.model);
      picture.alt='Bố trí 3D tại thời điểm khảo sát';report.append(picture);
      add('h2','Bóng che và sản lượng');
      add('p','Diện tích pin bị che tại giờ mô phỏng · '+$('panel-shade').textContent);
      add('p',forecast?'Dự báo Open-Meteo ngày '+forecast.day+' · '+forecast.kwh.toFixed(2)+' kWh AC · Tổn thất do che '+forecast.shade.toFixed(2)+' kWh DC':'Chưa có dự báo sản lượng cho cấu hình hiện tại. Có thể chạy dự báo trước khi xuất báo cáo.');
      add('h2','Inverter và lưu trữ');
      add('p',$('inverter-model').selectedOptions[0].textContent+' · '+inverter.acKw+' kW AC · '+inverter.mpptCount+' MPPT · '+inverter.mpptMinV+'–'+inverter.mpptMaxV+' V');
      add('p',$('planning-enabled').checked?'Lưu trữ đề xuất · '+$('planning-capacity').value+' kWh · '+$('planning-power').value+' kW':'Chưa chọn phương án lưu trữ');
      add('h2','Giả định và sai số');
      add('p','Kích thước và vật cản theo bố trí nhập. Dự báo dùng mẫu bóng giữa các tấm và bầu trời khuếch tán đẳng hướng. Mismatch và bypass được xấp xỉ theo nhóm cell khi có cấu hình string. Sai số phụ thuộc hiện trạng mái, cấu trúc điện thực tế và thời tiết. Chưa có khoảng sai số hiệu chuẩn cho công trình.');
      document.getElementById('roof-survey-report')?.remove();
      document.body.append(report);
      await picture.decode();
      status.textContent='';
      window.addEventListener('afterprint',()=>report.remove(),{once:true});
      window.print();
    } catch(error){report?.remove();status.textContent=error.message;}
    finally{button.disabled=false;}
  };
  $('planner-export').onclick=()=>{
    const status=$('planner-backup-status');
    try {
      const json=PlannerState.exportBackup(snapshot());
      const url=URL.createObjectURL(new Blob([json],{type:'application/json;charset=utf-8'}));
      const link=document.createElement('a');
      link.href=url;link.download=`sol-profile-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
      document.body.append(link);
      try {link.click();status.textContent='Đã tạo file sao lưu profile. Bạn có thể dùng file này để khôi phục trên thiết bị khác.';}
      finally {link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    } catch(error) {status.textContent='Không tạo được bản sao lưu. '+error.message;}
  };
  $('planner-import').onclick=()=>$('planner-import-file').click();
  $('planner-import-file').addEventListener('change',async()=>{
    const input=$('planner-import-file'),file=input.files?.[0],status=$('planner-backup-status');
    if(!file)return;
    $('planner-import').disabled=input.disabled=true;
    status.textContent='Đang đọc profile…';
    try {
      if(file.size>PlannerState.maxBackupBytes)throw Error('File sao lưu vượt giới hạn 64 KB.');
      const state=PlannerState.importBackup(await file.text());
      stop();globalThis.invalidateSolarPrediction?.();
      globalThis.plannerLocationRevision=(globalThis.plannerLocationRevision||0)+1;
      recommendationKey='';lastSaved='';savedState=state;
      applyProfile(state);manual();
      $('energy-result').hidden=$('energy-preview').hidden=true;
      $('energy-status').textContent='Đã khôi phục profile. Bấm tính để cập nhật sản lượng.';
      $('panel-advice').textContent='Đã khôi phục mô phỏng. Bấm gợi ý để tính góc pin cho profile này.';
      globalThis.restorePlannerLocation();
      labels();setZoom(zoom);
      status.textContent='Đã khôi phục profile và cập nhật mô hình 3D. '+(state.location?'Đã áp dụng vị trí trong file.':'File không có vị trí; giữ vị trí đang dùng.');
    } catch(error) {status.textContent='Không khôi phục được profile. '+error.message;}
    finally {input.value='';$('planner-import').disabled=input.disabled=false;}
  });
  normalizePanels();syncFromForm();initialized=true;labels();setZoom(zoom);
  const catalogWatts=Number(new URLSearchParams(location.search).get('watts'));
  if(G.moduleFor(catalogWatts)){
    controls.watts.value=String(catalogWatts);
    controls.watts.dispatchEvent(new Event('input',{bubbles:true}));
    const url=new URL(location.href);
    url.searchParams.delete('watts');
    history.replaceState(history.state,'',url);
  }
})();
