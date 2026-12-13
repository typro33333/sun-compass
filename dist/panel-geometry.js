// East/up/south world axes. Bearings run clockwise from geographic north.
(function(root) {
  const rad = Math.PI / 180;
  // Representative manufacturer models, checked 2026-11-22; not market averages.
  const moduleCatalog = [
    {min:550,max:565,length:2.278,width:1.134,model:'Jinko Tiger Pro 72HL4 (550–570 W)',source:'https://jinkosolarcdn.shwebspace.com/uploads/JKM550-570M-72HL4-(V)-F5-EN.pdf'},
    {min:570,max:605,length:2.384,width:1.134,model:'Trina NEG19RC.20 (2023)',source:'https://static.trinasolar.com/sites/default/files/Datasheet_Vertex_NEG19RC.20.pdf'},
    {min:610,max:630,length:2.382,width:1.134,model:'Jinko 66HL4M-BDV (605–630 W)',source:'https://jinkosolarcdn.shwebspace.com/uploads/JKM605-630N-66HL4M-BDV-F5-EN.pdf'},
    {min:635,max:650,length:2.382,width:1.134,model:'Trina NEG19RC.20 (2025)',source:'https://pages.trinasolar.com/rs/567-KJK-096/images/Datasheet_Vertex_NEG19RC.20_2025_PD1M.pdf'},
    {min:655,max:670,length:2.382,width:1.134,model:'Jinko 66QL6-BDV (650–670 W)',source:'https://www.jinkosolar.com/uploads/JKM650-670N-66QL6-BDV-F3-EN.pdf'},
    {min:675,max:700,length:2.384,width:1.303,model:'Trina NEG21C.20 (2023)',source:'https://pages.trinasolar.com/rs/567-KJK-096/images/NEG21C.20_EN_2023_POWER_700W.pdf'}
  ];
  function moduleFor(watts,selected) {
    if(selected){
      if(selected.watts!==watts || !Number.isFinite(watts) || watts<100 || watts>1000 ||
        !hasDimensions(selected) || selected.length>5 || selected.width>5 ||
        typeof selected.model!=='string' || typeof selected.brandKey!=='string' ||
        !/^[a-z0-9-]+$/.test(selected.brandKey) || typeof selected.id!=='string' ||
        typeof selected.source!=='string' || !/^https:\/\//.test(selected.source))return null;
      return selected;
    }
    if(!Number.isInteger(watts) || watts%5 || watts<550 || watts>700)return null;
    const row=moduleCatalog.find(r=>watts>=r.min && watts<=r.max);
    return row?{...row,watts}:null;
  }
  const legacyModule={width:1.18,length:1.96};
  function hasDimensions(module) {
    return [module?.width,module?.length].every(value=>Number.isFinite(value) && value>0);
  }
  function packPanels(count,bearing,length,width,module,outline) {
    if(!hasDimensions(module))return [];
    let best=[];
    for(const rotation of [0,90])for(let cols=1;cols<=count;cols++) {
      const w=rotation?module.length:module.width,d=rotation?module.width:module.length;
      const rows=Math.ceil(count/cols),next=[];
      for(let i=0;i<count;i++) {
        const center=rotate([(i%cols-(cols-1)/2)*(w+.02),0,(Math.floor(i/cols)-(rows-1)/2)*(d+.02)],bearing);
        const point={x:center[0],z:center[2],rotation};
        if(validPlacement([...next,point],bearing,length,width,module,outline))next.push(point);
      }
      if(next.length>best.length)best=next;
      if(best.length===count)return best;
    }
    // Scan a complete lattice across the roof, not only count cells of a
    // centered rectangle: clipping that rectangle loses usable end regions.
    const localRoof=[[-width/2,0,-length/2],[width/2,0,-length/2],[width/2,0,length/2],[-width/2,0,length/2]].map(p=>rotate(p,-bearing));
    const minX=Math.min(...localRoof.map(p=>p[0])),maxX=Math.max(...localRoof.map(p=>p[0]));
    const minZ=Math.min(...localRoof.map(p=>p[2])),maxZ=Math.max(...localRoof.map(p=>p[2]));
    for(const rotation of [0,90]) {
      const dx=(rotation?module.length:module.width)+.02,dz=(rotation?module.width:module.length)+.02;
      for(const phaseX of [0,.25,.5,.75])for(const phaseZ of [0,.25,.5,.75]) {
        const next=[];
        for(let x=minX+phaseX*dx;x<=maxX;x+=dx)for(let z=minZ+phaseZ*dz;z<=maxZ;z+=dz) {
          const center=rotate([x,0,z],bearing),point={x:center[0],z:center[2],rotation};
          // Lattice spacing already guarantees a 20 mm gap between panels.
          if(validPlacement([point],bearing,length,width,module,outline))next.push(point);
        }
        next.sort((a,b)=>a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z);
        if(next.length>best.length)best=next.slice(0,count);
        if(best.length===count)return best;
      }
    }
    return best;
  }
  function vector(azimuth, altitude) {
    const a = azimuth * rad, h = altitude * rad;
    return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
  }
  function angle(sun, bearing, tilt) {
    const s = vector(sun.azimuth, sun.altitude), n = vector(bearing, 90 - tilt);
    const dot = s.reduce((sum,v,i) => sum + v*n[i], 0);
    return Math.acos(Math.max(-1,Math.min(1,dot))) / rad;
  }
  function incidence(sun, bearing, tilt) {
    return sun.altitude <= 0 ? 0 : Math.max(0,Math.cos(angle(sun,bearing,tilt)*rad));
  }
  function corners(bearing, tilt, height, x = 0, z = 0, width = 3.6, depth = 4, rotation = 0) {
    const a = bearing * rad, t = tilt * rad;
    const right = [Math.cos(a),0,Math.sin(a)];
    const uphill = [-Math.sin(a)*Math.cos(t),Math.sin(t),Math.cos(a)*Math.cos(t)];
    const cs=Math.cos(rotation*rad), sn=Math.sin(rotation*rad);
    const span=Math.abs(sn)*width+Math.abs(cs)*depth;
    const center = [x,height + .35 + span/2*Math.sin(t),z];
    return [[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]].map(([u,v]) => center.map((c,i)=>c+(u*cs-v*sn)*right[i]+(u*sn+v*cs)*uphill[i]));
  }
  function panelLayout(count, bearing, tilt, height, x, z, length, width = 8) {
    let columns=Math.min(4,Math.ceil(Math.sqrt(count))), rows=Math.ceil(count/columns);
    // Pick a full-size grid that fits narrow roofs; never shrink the modules.
    const options=[];
    for(let cols=1;cols<=count;cols++) {
      const rs=Math.ceil(count/cols), shape=corners(bearing,0,0,0,0,cols*1.2,rs*2);
      if(shape.every(p=>Math.abs(p[0])<=width/2+1e-8 && Math.abs(p[2])<=length/2+1e-8))options.push({cols,rs});
    }
    options.sort((a,b)=>a.cols*a.rs-b.cols*b.rs || Math.abs(a.cols-a.rs)-Math.abs(b.cols-b.rs));
    if(options.length){columns=options[0].cols;rows=options[0].rs;}
    let outline=corners(bearing,tilt,height,0,0,columns*1.2,rows*2);
    const extent=axis=>Math.max(...outline.map(p=>Math.abs(p[axis])));
    const limitX=Math.max(0,width/2-extent(0)), limitZ=Math.max(0,length/2-extent(2));
    x=Math.max(-limitX,Math.min(limitX,x));z=Math.max(-limitZ,Math.min(limitZ,z));
    outline=outline.map(p=>[p[0]+x,p[1],p[2]+z]);
    const at=(u,v)=>outline[0].map((p,i)=>p+(outline[1][i]-p)*u+(outline[3][i]-p)*v);
    const panels=Array.from({length:count},(_,i)=>{
      const col=i%columns,row=Math.floor(i/columns),u0=(col+.015)/columns,u1=(col+.985)/columns,v0=(row+.01)/rows,v1=(row+.99)/rows;
      return [at(u0,v0),at(u1,v0),at(u1,v1),at(u0,v1)];
    });
    return {outline,panels,x,z,limitX,limitZ};
  }
  function roofHeight(x, height, thai, width = 8) {
    return height + (thai ? 3 * Math.max(0, 1 - Math.abs(x) / (width/2+.5)) : 0);
  }
  function supports(panel, height, thai, bearing, width = 8) {
    return panel.map(top=>{
      const local=rotate(top,-bearing);
      return [[top[0],roofHeight(local[0],height,thai,width),top[2]],top];
    });
  }
  function shadow(points, sun) {
    if (sun.altitude <= 0) return [];
    const s = vector(sun.azimuth, sun.altitude);
    return points.map(([x,y,z]) => [x-y*s[0]/s[1],0,z-y*s[2]/s[1]]);
  }
  function rotate([x,y,z], bearing) {
    const a=bearing*rad;
    return [x*Math.cos(a)-z*Math.sin(a),y,x*Math.sin(a)+z*Math.cos(a)];
  }
  function neighbors(left, right, depth = 10, leftRoof = false, rightRoof = false, centralWidth = 8) {
    // Neighbor houses remain 8 m wide and touch the central house.
    return [{x:-(centralWidth/2+4),z:0,width:8,depth,height:left*3.2,thai:!!leftRoof},{x:centralWidth/2+4,z:0,width:8,depth,height:right*3.2,thai:!!rightRoof}].filter(b=>b.height>0);
  }
  function occluders(buildings) {
    return buildings.flatMap(({x,z,width,depth,height,thai,footprint})=>{
      if(footprint){
        const sides=edgesOf(footprint),body=[...sides,[0,-1,0,0],[0,1,0,height]];
        if(!thai)return [body];
        const slope=3/(width/2+.5);
        return [body,[...sides,[0,-1,0,-height],[slope,1,0,height+3],[-slope,1,0,height+3]]];
      }
      const box=[[1,0,0,x+width/2],[-1,0,0,-x+width/2],[0,-1,0,0],[0,1,0,height],[0,0,1,z+depth/2],[0,0,-1,-z+depth/2]];
      if(!thai)return [box];
      const half=width/2+.5,end=depth/2+.5;
      return [box,[[0,-1,0,-height],[0,0,1,z+end],[0,0,-1,-z+end],[3/half,1,0,height+3+3*x/half],[-3/half,1,0,height+3-3*x/half]]];
    });
  }
  function individualPanels(positions,bearing,tilt,height,module = legacyModule) {
    return positions.map(({x,z,rotation=0})=>corners(bearing,tilt,height,x,z,module.width,module.length,rotation));
  }
  const rectangle=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  function roofOutline(c) {
    return (c.outline||rectangle).map(([x,z])=>[x*c.width,z*c.length]);
  }
  function edgesOf(points) {
    return points.map(([x,z],i)=>{
      const [u,v]=points[(i+1)%points.length];
      return [v-z,0,x-u,(v-z)*x+(x-u)*z];
    });
  }
  function validOutline(points) {
    if(!Array.isArray(points)||points.length!==4||points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||Math.abs(n)>.50000001)))return false;
    return edgesOf(points).every(([a,,b,d],i)=>{
      const [x,z]=points[(i+2)%4];
      return d-a*x-b*z>.005;
    });
  }
  function fitsOutline(points,x,z,radius=0) {
    return edgesOf(points).every(([a,,b,d])=>a*x+b*z+radius*Math.hypot(a,b)<=d+1e-8);
  }
  function validPlacement(positions,bearing,length,width = 8,module = legacyModule,outline) {
    if(!hasDimensions(module))return false;
    const polygons=individualPanels(positions,bearing,0,0,module);
    if(outline){
      const boundary=roofOutline({width,length,outline});
      if(polygons.some(poly=>poly.some(([x,,z])=>!fitsOutline(boundary,x,z))))return false;
    }
    if(polygons.some(p=>p.some(([x,,z])=>Math.abs(x)>width/2+1e-8 || Math.abs(z)>length/2+1e-8)))return false;
    for(let i=0;i<polygons.length;i++)for(let j=0;j<i;j++) {
      const a=polygons[i],b=polygons[j];
      const separate=[...a,...b].some((p,k,all)=>{
        const q=all[k<4?(k+1)%4:4+(k-3)%4],axis=[q[2]-p[2],p[0]-q[0]];
        const projection=poly=>poly.map(v=>v[0]*axis[0]+v[2]*axis[1]);
        const u=projection(a),v=projection(b);
        return Math.max(...u)<=Math.min(...v)+1e-8 || Math.max(...v)<=Math.min(...u)+1e-8;
      });
      if(!separate)return false;
    }
    return true;
  }

  function siteBuildings(c) {
    return [{x:0,z:0,width:c.width,depth:c.length,height:(c.floors+1)*3.2,main:true,footprint:c.outline?roofOutline(c):null,thai:c.roof},
      ...neighbors(c.left,c.right,c.length,c.leftRoof,c.rightRoof,c.width).map(b=>{
        const side=b.x<0?'left':'right',offset=c.neighborOffsets?.[side];
        return {...b,side,x:b.x+(offset?.x||0),z:offset?.z||0};
      })];
  }
  const obstacleSizes={tree:{width:4,height:10},tank:{width:1.46,height:2},antenna:{width:1.3,height:3},chimney:{width:1,height:1.5}};
  function obstacleSize(object){
    return {...obstacleSizes[object.type],porosity:0,...object};
  }
  function obstacleGeometry(c) {
    const faces=[], volumes=[];
    const buildings=siteBuildings(c);
    let horizontal=1,vertical=1,opening=0;
    function column(x,z,r,base,top,color,upper=r,stretch=1,bottomSlope=0,crown=false) {
      if(crown && opening===100)return;
      r*=horizontal;upper*=horizontal;
      const sectors=crown && opening>0?3:1;
      for(let sector=0;sector<sectors;sector++){
        const arc=sectors===1?2*Math.PI:2*Math.PI/3*(1-opening/100);
        const start=sector*2*Math.PI/3;
        const angles=sectors===1?Array.from({length:12},(_,i)=>i*Math.PI/6):
          Array.from({length:5},(_,i)=>start+arc*i/4);
        const ring=(radius,y)=>{
          const points=angles.map(a=>[x+radius*Math.cos(a),y,z+radius*stretch*Math.sin(a)]);
          if(sectors>1)points.unshift([x,y,z]);
          return points;
        };
        const low=ring(r,base),high=ring(upper,top);
        for(const point of low)point[1]+=bottomSlope*(point[0]-x);
        const planes=[[bottomSlope,-1,0,bottomSlope*x-base],[0,1,0,top]];
        const face=points=>faces.push({p:points.map(p=>rotate(p,c.house)),color,stroke:color});
        face(high);face(low);
        low.forEach((a,i)=>{
          const j=(i+1)%low.length,b=low[j],h=high[i];
          const nx=b[2]-a[2],nz=a[0]-b[0],ny=-(nx*(h[0]-a[0])+nz*(h[2]-a[2]))/(top-base);
          planes.push([nx,ny,nz,nx*a[0]+ny*base+nz*a[2]]);
          face([a,b,high[j],h]);
        });
        volumes.push(planes);
      }
    }
    for(const object of c.obstacles||[]) {
      const {type,x,z,width,height,porosity}=obstacleSize(object);
      horizontal=width/obstacleSizes[type].width;
      vertical=height/obstacleSizes[type].height;
      opening=porosity;
      if(type==='tree') {
        column(x,z,.32,0,6*vertical,'#76553b',.2);
        column(x,z,1,4.8*vertical,6.8*vertical,'#385f44',2,1,0,true);
        column(x,z,2,6.8*vertical,8.5*vertical,'#548553',1.65,1,0,true);
        column(x,z,1.65,8.5*vertical,10*vertical,'#78a468',.38,1,0,true);
        continue;
      }
      const roof=buildings.find(b=>Math.abs(x-b.x)<=b.width/2 && Math.abs(z-b.z)<=b.depth/2 && (!b.footprint||fitsOutline(b.footprint,x,z)));
      if(!roof)continue;
      let base=roofHeight(x-roof.x,roof.height,roof.thai,roof.width);
      if(type==='chimney'){
        const r=width/2, floor=roof.thai?Math.min(base,roofHeight(Math.abs(x-roof.x)+r,roof.height,true,roof.width)):base;
        const top=roofHeight(Math.max(0,Math.abs(x-roof.x)-r),roof.height,roof.thai,roof.width)+height;
        const low=[[x-r,floor,z-r],[x+r,floor,z-r],[x+r,floor,z+r],[x-r,floor,z+r]];
        const high=low.map(([u,,v])=>[u,top,v]);
        for(const poly of [high,...low.map((a,i)=>[a,low[(i+1)%4],high[(i+1)%4],high[i]])])
          faces.push({p:poly.map(p=>rotate(p,c.house)),color:'#9d7564',stroke:'#735948'});
        volumes.push([[1,0,0,x+r],[-1,0,0,r-x],[0,0,1,z+r],[0,0,-1,r-z],[0,1,0,top],[0,-1,0,-floor]]);
        continue;
      }
      if(type==='antenna') {
        column(x,z,.075,base,base+height,'#505f65');
        for(const h of [2.1,2.6,2.95])column(x,z,.65,base+h*vertical,base+(h+.04)*vertical,'#aebbc0',.65,.06);
      } else {
        if(roof.thai) {
          // The widest band can reach across the ridge on a narrow roof.
          const ridgeDistance=Math.max(0,Math.abs(x-roof.x)-.73*horizontal);
          base=roofHeight(ridgeDistance,roof.height,true,roof.width);
          for(const dx of [-.3,.3])for(const dz of [-.3,.3]) {
            const footX=x+dx*horizontal;
            const contact=roofHeight(footX-roof.x,roof.height,true,roof.width);
            const slope=-Math.sign(footX-roof.x)*3/(roof.width/2+.5);
            // A short stand keeps the tank level; each foot follows its roof face.
            column(footX,z+dz*horizontal,.055,contact,base+.12,'#536875',.055,1,slope);
          }
          base+=.12;
        }
        column(x,z,.52,base,base+.22*vertical,'#536875');
        column(x,z,.7,base+.22*vertical,base+1.75*vertical,'#83a6b5');
        for(const h of [.35,.82,1.4])column(x,z,.73,base+h*vertical,base+(h+.07)*vertical,'#c4d6da');
        column(x,z,.7,base+1.75*vertical,base+height,'#adcad2',.3);
      }
    }
    return {faces,volumes};
  }
  function panelSurfaces(c,positions) {
    const height=(c.floors+1)*3.2+(c.roof?3:0);
    return individualPanels(positions,c.bearing-c.house,c.tilt,height,moduleFor(c.watts,c.module))
      .map(face=>face.map(([x,y,z])=>rotate([x+c.x,y,z-c.z],c.house)));
  }
  function scene(config,positions) {
    const c={width:8,x:0,z:0,...config}, module=moduleFor(c.watts,c.module);
    if(['width','length','count','bearing','tilt','floors','x','z','house','left','right','roof','leftRoof','rightRoof'].some(k=>!Number.isFinite(c[k])) || c.width<=0 || c.length<=0 || c.tilt<0 || c.tilt>90 || !Number.isInteger(c.count) || c.count<1 || c.count>30 || positions?.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)||!Number.isInteger(p.rotation??0)||(p.rotation??0)<0||(p.rotation??0)>360))throw Error('Geometry không hợp lệ.');
    if(!module || !positions?.length || positions.length!==c.count || !validPlacement(positions.map(p=>({...p,x:p.x+c.x,z:p.z-c.z})),c.bearing-c.house,c.length,c.width,module,c.outline))throw Error('Bố trí pin không hợp lệ.');
    const rotateHouse=p=>rotate(p,c.house);
    // Exact same module dimensions, rotation, shifts and mounting height for render and energy.
    const surfaces=panelSurfaces(c,positions);
    const buildings=siteBuildings(c),adjacent=buildings.slice(1);
    const roofs=buildings.map(b=>b.footprint?b.footprint.map(([x,z])=>rotateHouse([x,b.height,z])):[[b.x-b.width/2,b.height,b.z-b.depth/2],[b.x+b.width/2,b.height,b.z-b.depth/2],[b.x+b.width/2,b.height,b.z+b.depth/2],[b.x-b.width/2,b.height,b.z+b.depth/2]].map(rotateHouse));
    const roofFaces=buildings.filter(b=>b.thai).flatMap(b=>{
      if(b.footprint) {
        const faces=[];
        for(const side of [-1,1]){
          const half=[];
          b.footprint.forEach((p,i)=>{
            const q=b.footprint[(i+1)%4];
            if(side*p[0]>=0)half.push(p);
            if(p[0]*q[0]<0)half.push([0,p[1]+(q[1]-p[1])*p[0]/(p[0]-q[0])]);
          });
          const top=half.map(([x,z])=>[x,roofHeight(x,b.height,true,b.width),z]);
          if(top.length<3)continue;
          faces.push(top);
          top.forEach((p,i)=>{const q=top[(i+1)%top.length];if(p[0]||q[0])faces.push([p,q,[q[0],b.height,q[2]],[p[0],b.height,p[2]]]);});
        }
        return faces.map(f=>f.map(rotateHouse));
      }
      const l=b.x-b.width/2-.5,r=b.x+b.width/2+.5,d=b.depth/2+.5,h=b.height;
      return [[[l,h,-d],[b.x,h+3,-d],[b.x,h+3,d],[l,h,d]],[[b.x,h+3,-d],[r,h,-d],[r,h,d],[b.x,h+3,d]],[[l,h,-d],[r,h,-d],[b.x,h+3,-d]],[[l,h,d],[b.x,h+3,d],[r,h,d]]].map(f=>f.map(([x,y,z])=>rotateHouse([x,y,z+b.z])));
    });
    const panels=surfaces.map((vertices,i)=>({id:i+1,position:vertices[0].map((v,k)=>(v+vertices[2][k])/2),dimensions:{width:module.width,length:module.length},azimuth:c.bearing,tilt:c.tilt,rotation:positions[i].rotation||0,normal:vector(c.bearing,90-c.tilt),vertices}));
    const objects=obstacleGeometry(c);
    return {obstacleFaces:objects.faces,config:{...c},positions:positions.map(p=>({...p})),module,panels,modules:surfaces,neighbors:adjacent,buildings,roofs,roofFaces,volumes:occluders(buildings).concat(objects.volumes)};
  }
  // The renderer consumes these exact per-cell surfaces and lit flags.
  function renderCells(scene,sample,grid=6) {
    const cells=[];
    scene.panels.forEach((panel,i)=>{
      const f=panel.vertices,at=(u,v)=>f[0].map((n,k)=>n+(f[1][k]-n)*u+(f[3][k]-n)*v);
      for(let row=0;row<grid;row++)for(let col=0;col<grid;col++)cells.push({panelId:panel.id,lit:sample.panels[i].cells[row*grid+col],p:[at(col/grid,row/grid),at((col+1)/grid,row/grid),at((col+1)/grid,(row+1)/grid),at(col/grid,(row+1)/grid)]});
    });
    return {exposure:sample,cells};
  }
  root.PanelGeometry = { obstacleSize, obstacleSizes, roofOutline, validOutline, fitsOutline, siteBuildings, scene, panelSurfaces, occluders, obstacleGeometry, renderCells, moduleCatalog, moduleFor, packPanels, vector, angle, incidence, corners, shadow, rotate, neighbors, roofHeight, supports, panelLayout, individualPanels, validPlacement };
  if (typeof module !== 'undefined') module.exports = root.PanelGeometry;
})(typeof window !== 'undefined' ? window : globalThis);
