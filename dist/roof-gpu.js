import React, { createElement as h, useMemo } from 'react';
import { createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

extend(THREE);

function Surfaces({ faces, unlit }) {
  const data = useMemo(() => {
    const positions = [], colors = [], labels = [];
    const color = new THREE.Color();
    for (const face of faces) {
      if (!face.color) continue;
      color.setStyle(face.color);
      for (let i = 1; i < face.p.length - 1; i++) {
        positions.push(...face.p[0], ...face.p[i], ...face.p[i + 1]);
        colors.push(color.r,color.g,color.b,color.r,color.g,color.b,color.r,color.g,color.b);
        labels.push(face.label || 'Nhà và mái');
      }
    }
    return {positions:new Float32Array(positions), colors:new Float32Array(colors), labels};
  }, [faces]);
  return h('mesh', {castShadow:!unlit, receiveShadow:!unlit, userData:{labels:data.labels}},
    h('bufferGeometry', {key:data.positions.length},
      h('bufferAttribute', {attach:'attributes-position', args:[data.positions,3]}),
      h('bufferAttribute', {attach:'attributes-color', args:[data.colors,3]})),
    h(unlit ? 'meshBasicMaterial' : 'meshStandardMaterial', {vertexColors:true, side:THREE.DoubleSide, ...(unlit ? {toneMapped:false} : {flatShading:true, roughness:.88}), polygonOffset:true, polygonOffsetUnits:1, polygonOffsetFactor:1}));
}

function Lines({ faces }) {
  const geometry = useMemo(() => {
    const positions = [], colors = [];
    for (const face of faces) {
      if (!face.stroke) continue;
      const color = new THREE.Color(face.stroke);
      const closed = Boolean(face.color);
      for (let i = 0; i < face.p.length - (closed ? 0 : 1); i++) {
        positions.push(...face.p[i], ...face.p[(i + 1) % face.p.length]);
        colors.push(color.r,color.g,color.b,color.r,color.g,color.b);
      }
    }
    return [new Float32Array(positions), new Float32Array(colors)];
  }, [faces]);
  return h('lineSegments', null, h('bufferGeometry', null,
    ...geometry.map((array,i) => h('bufferAttribute', { key:i, attach:'attributes-'+(i?'color':'position'), args:[array,3] }))),
    h('lineBasicMaterial', {vertexColors:true}));
}

function ObserverFigure() {
  const limb=(position, radius, length, lean, color)=>h('mesh',{
    position,rotation:[0,0,lean],userData:{label:'Vị trí hiện tại'}
  },h('capsuleGeometry',{args:[radius,length,4,10]}),h('meshStandardMaterial',{color}));
  return h('group',{scale:0.7},
    limb([-.024,.068,0],.019,.095,-.06,'#667e8a'),
    limb([.024,.068,0],.019,.095,.06,'#667e8a'),
    limb([0,.174,0],.043,.062,0,'#d99a43'),
    limb([-.058,.166,0],.014,.078,-.18,'#d99a43'),
    limb([.058,.166,0],.014,.078,.18,'#d99a43'),
    h('mesh',{position:[0,.277,0],userData:{label:'Vị trí hiện tại'}},
      h('sphereGeometry',{args:[.034,12,10]}),h('meshStandardMaterial',{color:'#dbac88'})));
}

function SolarScene({faces, paths, sun, sky, observer}) {
  return h(React.Fragment, null,
    sky && h('color',{attach:'background',args:[sky]}),
    h('ambientLight',{intensity:1.6}),
    sun && h('directionalLight',{position:sun,intensity:1.8,castShadow:true,
      'shadow-camera-left':-45,'shadow-camera-right':45,'shadow-camera-top':45,'shadow-camera-bottom':-45,'shadow-camera-far':150,'shadow-bias':-.001}),
    observer && h(ObserverFigure),
    h(Surfaces,{faces,unlit:observer}),
    h(Lines,{faces}),h(Lines,{faces:paths}),
    sun && h('mesh',{position:sun,userData:{label:'Mặt trời'}},h('sphereGeometry',{args:[(Math.hypot(...sun)>2?.8:.045),16,12]}),h('meshBasicMaterial',{color:'#f6bd4a'})));
}

export async function createSolarView(canvas, manual, orbit=true) {
  const layer=document.createElement('div');
  layer.className='three-viewport';
  const tooltip=document.createElement('output');
  tooltip.className='three-tooltip';
  tooltip.hidden=true;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:!globalThis.lowRenderQuality,alpha:true});
  // Let responsive CSS size the element; R3F only needs to resize its drawing buffer.
  const resizeBuffer=renderer.setSize.bind(renderer);
  renderer.setSize=(width,height)=>resizeBuffer(width,height,false);
  const root=createRoot(canvas);
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,600);
  camera.position.set(0,60,150);
  camera.manual=true;
  const controls=orbit ? new OrbitControls(camera,canvas) : null;
  controls?.addEventListener('start',manual);
  await root.configure({gl:renderer,camera,shadows:true,frameloop:'demand',size:{width:Math.max(1,canvas.clientWidth),height:Math.max(1,canvas.clientHeight),top:0,left:0}});
  renderer.shadowMap.autoUpdate=false;
  const store=root.render(null);
  controls?.addEventListener('change',()=>store.getState().invalidate());
  canvas.before(layer);
  layer.append(canvas,tooltip);
  const ray=new THREE.Raycaster();
  let down,previous='', annotations=[], labelWidths=[];
  const legend=document.createElement('div');
  legend.className='three-labels';
  layer.append(legend);
  const projectLabels=()=>{
    camera.updateMatrixWorld();
    const {width,height}=store.getState().size;
    annotations.forEach(({point},i)=>{
      const p=new THREE.Vector3(...point).project(camera);
      const label=legend.children[i];
      const half=labelWidths[i]/2+3;
      label.style.left=THREE.MathUtils.clamp((1+p.x)*width/2,half,width-half)+'px';
      label.style.top=THREE.MathUtils.clamp((1-p.y)*height/2,12,height-12)+'px';
      label.hidden=Math.abs(p.x)>1.25 || Math.abs(p.y)>1.25;
    });
  };
  controls?.addEventListener('change',projectLabels);
  canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];tooltip.hidden=true;});
  canvas.addEventListener('pointerup',e=>{
    if(!down || Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera);
    const hit=ray.intersectObjects(store.getState().scene.children,true).find(item=>item.object.userData.label || item.object.userData.labels?.[item.faceIndex]);
    tooltip.hidden=!hit;
    if(hit){const label=hit.object.userData.label || hit.object.userData.labels[hit.faceIndex];tooltip.textContent=globalThis.solText?.(label)||label;}
  });
  let lastFrame;
  const draw=(frame,{width,height,dpr,scale,yaw,pitch,panX=0,panY=0,focusHeight}=frame)=>{
    const {faces,paths,labels,sun,sky}=frame;
    const state=store.getState();
    if(state.size.width!==width||state.size.height!==height)state.setSize(width,height);
    if(state.viewport.dpr!==dpr)state.setDpr(dpr);
    camera.left=(-width/2-panX)/scale;camera.right=(width/2-panX)/scale;
    const top=focusHeight === undefined ? 0.65 : 0.5;
    camera.top=(top*height+panY)/scale;camera.bottom=((top-1)*height+panY)/scale;
    const angle=[yaw,pitch,focusHeight].join(',');
    if(previous!==angle){
      camera.position.set(-Math.sin(yaw)*Math.cos(pitch)*150,Math.sin(pitch)*150,Math.cos(yaw)*Math.cos(pitch)*150);
      const target=controls?.target || new THREE.Vector3(0,focusHeight??0,0);
      camera.position.add(target);
      camera.lookAt(target);
      previous=angle;
    }
    camera.updateProjectionMatrix();controls?.update();
    if(frame===lastFrame){projectLabels();state.invalidate();return;}
    lastFrame=frame;
    renderer.shadowMap.needsUpdate=true;
    annotations=labels;
    while(legend.children.length<labels.length)legend.append(document.createElement('span'));
    while(legend.children.length>labels.length)legend.lastChild.remove();
    labels.forEach(({text,color},i)=>{legend.children[i].textContent=text;legend.children[i].style.color=color || '';});
    for(const label of legend.children)label.hidden=false;
    labelWidths=Array.from(legend.children,label=>label.offsetWidth);
    projectLabels();
    root.render(h(SolarScene,{faces,paths,sun,sky,observer:frame.observer}));
  };
  draw.capture=()=>{
    renderer.render(store.getState().scene,camera);
    return canvas.toDataURL('image/png');
  };
  return draw;
}
