(function(root) {
  root.createPanelLayoutEditor=function({getConfiguration,getPositions,apply}) {
    const dialog=document.createElement('dialog');
    dialog.id='panel-layout-dialog';
    dialog.setAttribute('aria-labelledby','panel-layout-title');
    dialog.innerHTML=`<form method="dialog"><div class="energy-heading"><h2 id="panel-layout-title">Sắp xếp mô phỏng nhà</h2><button aria-label="Đóng bố trí">✕</button></div></form>
      <div class="layout-toolbox"><button type="button" id="layout-add">+ Tấm pin</button><button type="button" id="layout-auto">Xếp tự động</button><button type="button" id="layout-shape" aria-pressed="false">Chỉnh góc mái</button><details class="layout-extras"><summary>Thêm vật cản</summary><div class="layout-actions"><button type="button" id="layout-tree">Thêm cây lớn (10 m)</button><button type="button" id="layout-tank">Thêm bồn nước (2 m)</button><button type="button" id="layout-antenna">Thêm ăng-ten (3 m)</button><button type="button" id="layout-chimney">Thêm ống khói</button></div></details></div>
      <fieldset id="object-properties" hidden><legend>Kích thước vật cản</legend><div class="energy-fields">
        <label>Chiều cao (m)<input id="object-height" type="number" min=".1" max="30" step="any"></label>
        <label>Bề rộng (m)<input id="object-width" type="number" min=".1" max="20" step="any"></label>
        <label id="canopy-property">Độ thưa tán (%)<input id="object-porosity" type="number" min="0" max="100" step="any"></label>
      </div></fieldset>
      <div class="layout-board"><svg id="layout-plane" role="group" aria-label="Mặt phẳng sắp xếp pin, cửa chính ở phía dưới"></svg>
      <div id="panel-context-actions" role="group" aria-label="Thao tác với đối tượng đã chọn" hidden>
        <button type="button" id="layout-rotate" aria-label="Kéo quanh tâm để xoay tấm pin" title="Kéo quanh tâm để xoay tấm pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6"/></svg></button>
        <button type="button" id="layout-remove" aria-label="Xóa tấm pin" title="Xóa tấm pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg></button>
      <button type="button" id="layout-delete-object" aria-label="Xóa vật cản" title="Xóa vật cản" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg></button></div></div><p id="layout-status" role="status"></p><div class="layout-actions"><button type="button" id="layout-close">Đóng</button></div>`;
    document.body.append(dialog);
    const find=id=>dialog.querySelector('#'+id),svg=find('layout-plane');
    let objects=[],objectIndex=-1,draft=[],selected=0,c,buildings,editingRoof=false,drag=null;
    let showSelectionActions=false, rotationHold=null;
    const actions=find('panel-context-actions');
    function positionActions() {
      actions.hidden=!showSelectionActions || !!drag || (editingRoof && objectIndex<0);
      if(actions.hidden || rotationHold)return;
      const target=objectIndex>=0 ? svg.querySelector('g[data-object="'+objectIndex+'"]') : svg.querySelector('[data-index="'+selected+'"]');
      if(!target?.getBoundingClientRect)return;
      const box=target.getBoundingClientRect(),board=svg.parentElement.getBoundingClientRect();
      const x=box.left-board.left+(box.width-actions.offsetWidth)/2;
      actions.style.left=Math.max(0,Math.min(x,board.width-actions.offsetWidth))+'px';
      const above=box.top-board.top-actions.offsetHeight-5;
      actions.style.top=(above>=0?above:Math.min(box.bottom-board.top+5,board.height-actions.offsetHeight))+'px';
    }
    if(typeof ResizeObserver==='function')new ResizeObserver(positionActions).observe(svg);
    const module=()=>PanelGeometry.moduleFor(c.watts,c.module);
    const bearing=()=>c.bearing-c.house;
    function message(text){find('layout-status').textContent=text;}
    let appliedLayout;
    const snapshot=()=>JSON.stringify([draft,objects,c.outline,c.neighborOffsets]);
    function applyChanges() {
      const next=snapshot();
      if(next===appliedLayout)return;
      apply(draft,objects.map(object=>({...object})),c.outline,c.neighborOffsets);
      appliedLayout=next;
    }
    function draw(focus=false) {
      if(!drag && !rotationHold)applyChanges();
      const corners=PanelGeometry.roofOutline(c);
      const polygons=PanelGeometry.individualPanels(draft,bearing(),0,0,module());
      const pad=buildings.length>1?6:objects.length?6:editingRoof?2:1;
      const left=Math.min(...buildings.map(b=>b.x-b.width/2))-pad;
      const right=Math.max(...buildings.map(b=>b.x+b.width/2))+pad;
      const back=Math.min(...buildings.map(b=>b.z-b.depth/2))-pad,front=Math.max(...buildings.map(b=>b.z+b.depth/2))+pad;
      if(!drag?.house)svg.setAttribute('viewBox',`${-right} ${-front} ${right-left} ${front-back}`);
      svg.innerHTML=buildings.map(b=>{
        const label=b.main?'Nhà chính · Cửa chính':b.x<0?'Nhà bên trái':'Nhà bên phải';
        const ridge=b.thai?`<path d="M ${-b.x} ${-b.depth/2} v ${b.depth}" stroke="#897965" stroke-width=".09"/>`:'';
        if(b.main){
          const [a,f]=corners;
          const midX=-(a[0]+f[0])/2,midZ=-(a[1]+f[1])/2;
          return `<polygon points="${corners.map(([x,z])=>[-x,-z].join(',')).join(' ')}" fill="#e1ebe3" stroke="#718b7b" stroke-width=".08"/>
            <defs><clipPath id="layout-main-roof"><polygon points="${corners.map(([x,z])=>[-x,-z].join(',')).join(' ')}"/></clipPath></defs><g clip-path="url(#layout-main-roof)">${ridge}</g><path d="M ${midX+(f[0]-a[0])*.08} ${midZ+(f[1]-a[1])*.08} L ${midX-(f[0]-a[0])*.08} ${midZ-(f[1]-a[1])*.08}" stroke="#c98213" stroke-width=".16"/><text x="${midX}" y="${midZ+.65}" text-anchor="middle" font-size=".48" fill="currentColor">${label}</text>`;
        }
        return `<g data-house="${b.side}" tabindex="0" role="button" aria-label="${label}" transform="translate(0 ${-b.z})"><title>Kéo để di chuyển · ${label}</title><rect x="${-b.x-b.width/2}" y="${-b.depth/2}" width="${b.width}" height="${b.depth}" fill="#cfbeb0" stroke="#718b7b" stroke-width=".08"/>${ridge}<text x="${-b.x}" y="${b.depth/2+.65}" text-anchor="middle" font-size=".48" fill="currentColor">${label}</text></g>`;
      }).join('');
      polygons.forEach((p,i)=>{
        const node=document.createElementNS('http://www.w3.org/2000/svg','polygon');
        node.setAttribute('points',p.map(v=>`${-v[0]},${-v[2]}`).join(' '));
        node.setAttribute('fill',i===selected?'#2689a6':'#214d70');node.setAttribute('stroke',i===selected?'#f2ae37':'#b9dce7');node.setAttribute('stroke-width','.06');
        node.setAttribute('tabindex','0');node.setAttribute('role','button');node.setAttribute('aria-label',`Tấm pin ${i+1}`);node.setAttribute('aria-pressed',String(i===selected));node.dataset.index=i;svg.append(node);
      });
      objects.forEach((object,i)=>{
        const {type,x,z,width,porosity}=PanelGeometry.obstacleSize(object);
        const marker=document.createElementNS('http://www.w3.org/2000/svg','g');
        for(const [key,value] of Object.entries({transform:`translate(${-x} ${-z}) scale(${width/PanelGeometry.obstacleSizes[type].width})`,tabindex:0,role:'button','aria-label':type==='tree'?'Cây lớn':type==='tank'?'Bồn nước':type==='chimney'?'Ống khói':'Ăng-ten'}))marker.setAttribute(key,value);
        const icon=type==='tree'?'<circle r="1.95" fill="#476f45"/><circle cx="-.58" cy="-.4" r="1.18" fill="#85a86a"/><circle cx=".65" cy=".2" r="1" fill="#649157"/>':type==='tank'?'<circle r=".7" fill="#9cbac6" stroke="#526e7c" stroke-width=".09"/><circle r=".45" fill="none" stroke="#dbe5ea" stroke-width=".09"/><circle r=".18" fill="#597b88"/>':type==='chimney'?'<rect x="-.5" y="-.5" width="1" height="1" fill="#9d7564"/>':'<path d="M0 -.82V.82 M-.6 -.5H.6 M-.45 0H.45 M-.3 .5H.3" stroke="#344c59" stroke-width=".12"/>';
        const radius=type==='tree'?2.1:.85;
        marker.innerHTML=`<circle r="${radius}" fill="transparent" stroke="${i===objectIndex?'#c98213':'none'}" stroke-width=".1"/><g pointer-events="none" opacity="${type==='tree'?1-.008*porosity:1}">${icon}</g>`;
        if(marker.firstElementChild)marker.firstElementChild.dataset.object=i;
        marker.setAttribute('pointer-events','bounding-box');
        marker.dataset.object=i;svg.append(marker);
      });
      if(editingRoof)corners.forEach(([x,z],i)=>{
        const [u,v]=corners[(i+1)%4];
        const ns='http://www.w3.org/2000/svg',label=document.createElementNS(ns,'text'),handle=document.createElementNS(ns,'circle');
        label.setAttribute('x',-(x+u)/2);label.setAttribute('y',-(z+v)/2-.2);
        label.setAttribute('class','roof-edge-length');label.textContent=Math.hypot(u-x,v-z).toFixed(2)+' m';
        svg.append(label);
        for(const [k,value] of Object.entries({cx:-x,cy:-z,r:.38,fill:'#eebc52',stroke:'#41371c','stroke-width':.08,tabindex:0,role:'button','aria-label':'Góc mái '+(i+1)}))handle.setAttribute(k,value);
        handle.dataset.corner=i;svg.append(handle);
      });
      find('layout-delete-object').disabled=objectIndex<0;
      const object=objects[objectIndex];
      find('object-properties').hidden=!object;
      if(object){
        const values=PanelGeometry.obstacleSize(object);
        for(const key of ['height','width','porosity'])find('object-'+key).value=values[key];
        find('canopy-property').hidden=object.type!=='tree';
      }
      find('layout-chimney').disabled=find('layout-tree').disabled=find('layout-tank').disabled=find('layout-antenna').disabled=objects.length>=20;
      find('layout-remove').hidden=objectIndex>=0;
      find('layout-rotate').hidden=objectIndex>=0;
      find('layout-delete-object').hidden=objectIndex<0;
      find('layout-add').disabled=draft.length>=30;find('layout-remove').disabled=draft.length<=1;
      positionActions();
      if(focus && objectIndex>=0)svg.querySelector(`[data-object="${objectIndex}"]`)?.focus();
      else if(focus)svg.querySelector(`[data-index="${selected}"]`)?.focus();
    }
    function move(x,z) {
      const next=draft.map((p,i)=>i===selected?{...p,x,z}:p);
      if(!PanelGeometry.validPlacement(next,bearing(),c.length,c.width,module(),c.outline)){message('Vị trí này chồng lên tấm khác hoặc vượt mép mái.');return;}
      draft=next;draw();message(`${draft.length} tấm · Tấm ${selected+1}: ngang ${x.toFixed(1)} m, dọc ${z.toFixed(1)} m.`);
    }
    const rotateButton=find('layout-rotate');
    function previewRotation(degrees) {
      const panel=draft[selected];
      const rotation=((Math.round(degrees)%360)+360)%360;
      if(rotation===(panel.rotation || 0))return;
      draft[selected]={...panel,rotation};
      const valid=PanelGeometry.validPlacement(draft,bearing(),c.length,c.width,module(),c.outline);
      if(valid)rotationHold.lastValid=draft[selected];
      draw();
      if(!valid)svg.querySelector('[data-index="'+selected+'"]')?.setAttribute('stroke','#c54632');
      message(valid?rotation+'°':rotation+'° · Tấm pin chồng lấn hoặc vượt mép mái.');
    }
    function stopRotation() {
      if(!rotationHold)return;
      const restored=draft[selected]!==rotationHold.lastValid;
      draft[selected]=rotationHold.lastValid;
      rotationHold=null;
      delete actions.dataset.rotating;
      draw();
      message((restored?'Đã giữ góc hợp lệ gần nhất: ':'Góc xoay: ')+(draft[selected].rotation || 0)+'°');
    }
    rotateButton.onpointerdown=e=>{
      if(e.button!==0 || rotationHold || drag)return;
      e.preventDefault();
      rotateButton.setPointerCapture(e.pointerId);
      const box=svg.querySelector('[data-index="'+selected+'"]').getBoundingClientRect();
      const x=box.left+box.width/2,y=box.top+box.height/2;
      rotationHold={source:e.pointerId,x,y,startAngle:Math.atan2(e.clientY-y,e.clientX-x),
        startRotation:draft[selected].rotation || 0,lastValid:draft[selected]};
      actions.dataset.rotating="true";
    };
    rotateButton.onpointermove=e=>{
      if(!rotationHold || rotationHold.source!==e.pointerId)return;
      const dx=e.clientX-rotationHold.x,dy=e.clientY-rotationHold.y;
      if(Math.hypot(dx,dy)<3)return;
      const delta=Math.atan2(dy,dx)-rotationHold.startAngle;
      previewRotation(rotationHold.startRotation+delta*180/Math.PI);
    };
    for(const event of ['pointerup','pointercancel','lostpointercapture']){
      rotateButton.addEventListener(event,e=>{if(rotationHold?.source===e.pointerId)stopRotation();});
    }
    rotateButton.onkeydown=e=>{
      if(rotationHold || !['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();
      rotationHold={lastValid:draft[selected]};
      previewRotation((draft[selected].rotation || 0)+(e.key==='ArrowLeft'?-1:1));
      stopRotation();
    };
    dialog.addEventListener('pointerdown',e=>{
      if(rotationHold && !rotateButton.contains(e.target))stopRotation();
    },true);
    rotateButton.onblur=stopRotation;
    root.addEventListener('blur',stopRotation);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopRotation();});
    const point=e=>{
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      return {x:-p.x,y:-p.y};
    };
    for(const key of ['height','width','porosity'])find('object-'+key).onchange=e=>{
      const object=objects[objectIndex],field=e.target,value=field.valueAsNumber;
      if(!object)return;
      if(!Number.isFinite(value)||!field.checkValidity()){field.reportValidity();field.value=PanelGeometry.obstacleSize(object)[key];return;}
      if(key==='width' && object.type!=='tree'){
        const roof=buildings.find(b=>Math.abs(object.x-b.x)<=b.width/2 && Math.abs(object.z-b.z)<=b.depth/2);
        if(!roof || Math.abs(object.x-roof.x)+value/2>roof.width/2 || Math.abs(object.z-roof.z)+value/2>roof.depth/2 ||
          (roof.footprint&&!PanelGeometry.fitsOutline(roof.footprint,object.x,object.z,value/2))){
          message('Bề rộng vượt mép mái tại vị trí này.');draw();return;
        }
      }
      object[key]=value;draw();
    };
    for(const type of ['tree','tank','antenna','chimney'])find('layout-'+type).onclick=()=>{
      dialog.querySelector('.layout-extras').open=false;
      if(objects.length>=20)return;
      objectIndex=objects.push({type,x:0,z:type==='tree'?c.length/2+3:0})-1;draw();
    };
    find('layout-delete-object').onclick=()=>{if(objectIndex>=0)objects.splice(objectIndex,1);objectIndex=-1;showSelectionActions=false;draw();};
    function moveObject(x,z) {
      const object=objects[objectIndex];
      if(object.type==='tree'){
        object.x=Math.max(buildings[0].x-c.width/2-(c.left?8:0)-4,Math.min(c.width/2+(c.right?8:0)+4,x));
        object.z=Math.max(-c.length/2-4,Math.min(c.length/2+4,z));
      } else {
        const roof=buildings.find(b=>Math.abs(x-b.x)<=b.width/2 && Math.abs(z-b.z)<=b.depth/2);
        if(!roof)return;
        const inset=PanelGeometry.obstacleSize(object).width/2;
        if(inset*2>Math.min(roof.width,roof.depth))return;
        if(roof.footprint&&!PanelGeometry.fitsOutline(roof.footprint,x,z,inset))return;
        object.x=Math.max(roof.x-roof.width/2+inset,Math.min(roof.x+roof.width/2-inset,x));
        object.z=Math.max(roof.z-roof.depth/2+inset,Math.min(roof.z+roof.depth/2-inset,z));
      }
      draw();
    }
    find('layout-shape').onclick=()=>{
      editingRoof=!editingRoof;
      find('layout-shape').setAttribute('aria-pressed',String(editingRoof));draw();
    };
    function moveCorner(i,x,z){
      const boundary=PanelGeometry.roofOutline(c);
      boundary[i]=[Math.max(-c.width/2,Math.min(c.width/2,Math.round(x*10)/10)),Math.max(-c.length/2,Math.min(c.length/2,Math.round(z*10)/10))];
      const normalized=boundary.map(([u,v])=>[u/c.width,v/c.length]);
      if(!PanelGeometry.validOutline(normalized))return;
      if(!PanelGeometry.validPlacement(draft,bearing(),c.length,c.width,module(),normalized)){
        message('Tấm pin vượt đường bao mái. Hãy di chuyển hoặc xếp lại pin.');return;
      }
      c.outline=normalized;buildings=PanelGeometry.siteBuildings(c);draw();
      message(boundary.map(([u,v],j)=>Math.hypot(u-boundary[(j+1)%4][0],v-boundary[(j+1)%4][1]).toFixed(2)+' m').join(' · '));
    }
    function moveHouse(side,x,z){
      const b=buildings.find(b=>b.side===side),origin=(side==='left'?-1:1)*(c.width/2+4);
      const clamp=(n,min,max)=>Math.max(min,Math.min(max,Math.round(n*10)/10));
      const offset={x:clamp(x-origin,side==='left'?-10:0,side==='left'?0:10),z:clamp(z,-10,10)};
      for(const o of objects){
        if(o.type==='tree' || buildings.find(roof=>Math.abs(o.x-roof.x)<=roof.width/2 && Math.abs(o.z-roof.z)<=roof.depth/2)!==b)continue;
        o.x+=origin+offset.x-b.x;o.z+=offset.z-b.z;
      }
      c.neighborOffsets={...c.neighborOffsets,[side]:offset};
      buildings=PanelGeometry.siteBuildings(c);draw();
    }
    svg.addEventListener('pointerdown',e=>{
      if(drag || e.button!==0)return;
      if(rotationHold)return;
      showSelectionActions=e.target.dataset.index!==undefined || e.target.dataset.object!==undefined;
      positionActions();
      const house=e.target.closest?.('[data-house]')?.dataset.house;
      if(house){
        e.preventDefault();const b=buildings.find(b=>b.side===house),p=point(e);
        objectIndex=-1;drag={house,id:e.pointerId,x:p.x-b.x,z:p.y-b.z};svg.setPointerCapture(e.pointerId);draw();return;
      }
      if(e.target.dataset.corner!==undefined){
        e.preventDefault();drag={id:e.pointerId,corner:Number(e.target.dataset.corner)};
        svg.setPointerCapture(e.pointerId);return;
      }
      if(e.target.dataset.object!==undefined){
        e.preventDefault();objectIndex=Number(e.target.dataset.object);
        const p=point(e),o=objects[objectIndex];drag={object:true,id:e.pointerId,x:p.x-o.x,z:p.y-o.z};
        svg.setPointerCapture(e.pointerId);draw();return;
      }
      objectIndex=-1;
      const index=e.target.dataset.index;if(index===undefined)return;
      e.preventDefault();selected=Number(index);const p=point(e);drag={id:e.pointerId,x:p.x-draft[selected].x,z:p.y-draft[selected].z};svg.setPointerCapture(e.pointerId);draw();
    });
    svg.addEventListener('pointermove',e=>{if(!drag || drag.id!==e.pointerId)return;const p=point(e);if(drag.house){moveHouse(drag.house,p.x-drag.x,p.y-drag.z);return;}if(drag.corner!==undefined){moveCorner(drag.corner,p.x,p.y);return;}(drag.object?moveObject:move)(Math.round((p.x-drag.x)*10)/10,Math.round((p.y-drag.z)*10)/10);});
    for(const name of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(name,e=>{
      if(!drag || drag.id!==e.pointerId)return;
      const {corner,house}=drag;
      drag=null;
      if(house){draw();svg.querySelector('[data-house="'+house+'"]')?.focus({preventScroll:true});return;}
      positionActions();
      applyChanges();
      if(corner!==undefined)svg.querySelector('[data-corner="'+corner+'"]')?.focus({preventScroll:true});
      else if(objectIndex>=0)svg.querySelector('g[data-object="'+objectIndex+'"]')?.focus({preventScroll:true});
      else svg.querySelector('[data-index="'+selected+'"]')?.focus({preventScroll:true});
    });
    svg.addEventListener('keydown',e=>{
      const side=e.target.dataset.house;
      if(side && e.key.startsWith('Arrow')){
        e.preventDefault();const b=buildings.find(b=>b.side===side);
        moveHouse(side,b.x+(e.key==='ArrowLeft'?.1:e.key==='ArrowRight'?-.1:0),b.z+(e.key==='ArrowUp'?.1:e.key==='ArrowDown'?-.1:0));
        svg.querySelector('[data-house="'+side+'"]')?.focus();return;
      }
      if(e.target.dataset.corner!==undefined && e.key.startsWith('Arrow')){
        e.preventDefault();
        const i=Number(e.target.dataset.corner),[x,z]=PanelGeometry.roofOutline(c)[i];
        moveCorner(i,x+(e.key==='ArrowLeft'?.1:e.key==='ArrowRight'?-.1:0),z+(e.key==='ArrowUp'?.1:e.key==='ArrowDown'?-.1:0));
        svg.querySelector('[data-corner="'+i+'"]')?.focus();
        return;
      }
      if(e.target.dataset.object!==undefined){
        showSelectionActions=true;objectIndex=Number(e.target.dataset.object);const o=objects[objectIndex];
        if(e.key==='Enter' || e.key===' '){e.preventDefault();draw(true);return;}
        if(e.key==='Delete'){e.preventDefault();find('layout-delete-object').onclick();return;}
        if(e.key.startsWith('Arrow')){e.preventDefault();moveObject(o.x+(e.key==='ArrowLeft'?.1:e.key==='ArrowRight'?-.1:0),o.z+(e.key==='ArrowUp'?.1:e.key==='ArrowDown'?-.1:0));svg.querySelector('[data-object="'+objectIndex+'"]')?.focus();}
        return;
      }
      if(e.target.dataset.index===undefined)return;showSelectionActions=true;objectIndex=-1;selected=Number(e.target.dataset.index);
      if(e.key.toLowerCase()==='r'){e.preventDefault();draw(true);rotateButton.focus();return;}
      if(e.key===' ' || e.key==='Enter'){e.preventDefault();draw(true);return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();const p=draft[selected];move(p.x+(e.key==='ArrowLeft'?.1:e.key==='ArrowRight'?-.1:0),p.z+(e.key==='ArrowUp'?.1:e.key==='ArrowDown'?-.1:0));draw(true);
    });
    find('layout-add').onclick=()=>{
      if(draft.length>=30)return;
      for(const rotation of [0,90])for(let z=-c.length/2;z<=c.length/2;z+=.2)for(let x=-c.width/2;x<=c.width/2;x+=.2) {
        const next=[...draft,{x,z,rotation}];if(PanelGeometry.validPlacement(next,bearing(),c.length,c.width,module(),c.outline)){draft=next;objectIndex=-1;selected=draft.length-1;draw(true);message(`${draft.length} tấm`);return;}
      }
      message('Không còn vị trí trống. Hãy di chuyển các tấm hoặc xếp tự động.');
    };
    find('layout-remove').onclick=()=>{if(draft.length<=1)return;draft.splice(selected,1);selected=Math.min(selected,draft.length-1);draw(true);message(`${draft.length} tấm`);};
    find('layout-auto').onclick=()=>{const next=PanelGeometry.packPanels(draft.length,bearing(),c.length,c.width,module(),c.outline);if(!next.length){message('Bố trí chưa hợp lệ.');return;}draft=next.map(p=>({...p}));selected=Math.min(selected,draft.length-1);draw();message('Đã xếp tự động.');};
    dialog.addEventListener('close',()=>{stopRotation();if(drag){drag=null;applyChanges();}});
    find('layout-close').onclick=()=>dialog.close();
    return action=>{showSelectionActions=false;c={...getConfiguration()};editingRoof=false;find('layout-shape').setAttribute('aria-pressed','false');buildings=PanelGeometry.siteBuildings(c);objects=(c.obstacles||[]).map(o=>({...o}));objectIndex=-1;draft=getPositions(c.count).map(p=>({...p,x:p.x+c.x,z:p.z-c.z}));selected=0;drag=null;appliedLayout=snapshot();draw();message(`${draft.length} tấm · Mái rộng ${c.width} m × dài ${c.length} m. Tấm ${c.watts} W: ${module().length} × ${module().width} m; 3D áp dụng thêm độ nghiêng đã chọn.`);dialog.showModal();if(action==='add')find('layout-add').click();};
  };
})(globalThis);
