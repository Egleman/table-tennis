import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ServerCharacter } from '../../src/scene/ServerCharacter';
import { strike } from '../../src/scene/strike';
import { drawPlayer } from '../../src/scene/canvasPlayer';
import { simulateServeAndReturn, sampleAtTime } from '../../src/physics/simulation';

export const joints = {
  RightArm: 'Правый локоть', RightForeArm: 'Правое запястье', RightHand: 'Правая кисть',
  racket: 'Ракетка в ладони', LeftArm: 'Левый локоть', LeftForeArm: 'Левое запястье',
  LeftHand: 'Левая кисть', Spine2: 'Корпус',
};
const tips = {
  RightArm:'RightForeArm', RightForeArm:'RightHand', RightHand:'RightHandMiddle1',
  LeftArm:'LeftForeArm', LeftForeArm:'LeftHand', LeftHand:'LeftHandMiddle1', Spine2:'Neck',
};
const V = T.Vector3, Q = T.Quaternion;
const toQ = angles => new Q().setFromEuler(new T.Euler(...angles.map(T.MathUtils.degToRad)));
const coords = p => p.toArray().map(x => +x.toFixed(5));

export function makeStage(host, events) {
  const scene = new T.Scene();
  scene.background = new T.Color(0x0b1322);
  const camera = new T.PerspectiveCamera(42,1,.01,30);
  const canvas = document.createElement('canvas');
  host.prepend(canvas);
  const gl = canvas.getContext('webgl2',{antialias:true});
  const renderer = gl && new T.WebGLRenderer({canvas,context:gl,antialias:true});
  const ctx = !gl && canvas.getContext('2d');
  const controls = new OrbitControls(camera,canvas);
  controls.minDistance = .23;
  controls.maxDistance = 6;
  controls.addEventListener('change',paint);
  const bones = {};
  const rig = new ServerCharacter(() => {
    rig.group.traverse(obj => {
      if (obj.isBone) bones[obj.name.replace(/^mixamorig:?/,'')] = obj;
    });
    events.ready(!!gl);
  });
  const lamp = new T.DirectionalLight(0xfffaff,2.1);
  lamp.position.set(-2,4,2);
  const grid = new T.GridHelper(8,40,0x354361,0x1b2940);
  grid.position.y = -.76;
  const mesh = (geometry,color) => new T.Mesh(geometry,new T.MeshStandardMaterial({color}));
  const table = mesh(new T.BoxGeometry(1.525,.04,2.74),0x13469a);
  table.position.y = -.02;
  const edge = mesh(new T.BoxGeometry(1.525,.003,.018),0xd6e8ff);
  edge.position.z = -1.361;
  const ball = mesh(new T.SphereGeometry(.02,24,16),0xffcf78);
  const paddle = new T.Group();
  const blade = new T.Mesh(new T.CylinderGeometry(.078,.078,.011,48),
    [0xe8c08f,0xf22c42,0x22252f].map(color=>new T.MeshStandardMaterial({color})));
  blade.rotation.x = Math.PI/2;
  blade.scale.set(.95,1,1.06);
  const handle = mesh(new T.BoxGeometry(.105,.024,.016),0xae6436);
  handle.position.x = -.115;
  paddle.add(handle,blade);
  scene.add(grid,table,edge,rig.group,paddle,ball,lamp,new T.HemisphereLight(0xe4eeff,0xa9aed0,1.9));
  let serve, simulation, width=1, height=1, current, markers=true;
  const handles = new Map();
  const world = name => bones[name].getWorldPosition(new V());
  const tip = name => name==='racket' ? paddle.localToWorld(new V(.054,0,0)) : world(tips[name]);
  const pivot = name => name==='racket' ? rig.gripPoint() : world(name);
  function project(p) {
    const v=p.clone().project(camera);
    return { x:(1+v.x)*width/2, y:(1-v.y)*height/2, depth:v.z, visible:Math.abs(v.z)<1 };
  }
  function paint() {
    if (!current) return;
    camera.updateMatrixWorld();
    if (renderer) renderer.render(scene,camera);
    else {
      ctx.clearRect(0,0,width,height);
      drawPlayer(ctx,project,rig);
      const points=[];
      for(let i=0;i<48;i++){
        const a=i*Math.PI/24;
        points.push(project(paddle.localToWorld(new V(.074*Math.cos(a),.083*Math.sin(a),0))));
      }
      const center=project(paddle.position), palm=project(rig.gripPoint());
      ctx.beginPath(); ctx.moveTo(center.x,center.y); ctx.lineTo(palm.x,palm.y);
      ctx.strokeStyle='#c18952';ctx.lineWidth=7;ctx.stroke();
      ctx.beginPath();
      for(const p of points) ctx.lineTo(p.x,p.y);
      ctx.fillStyle=camera.position.clone().sub(paddle.position).dot(paddle.getWorldDirection(new V()))>0?'#e83345':'#393d49';
      ctx.fill();
      const p=project(ball.position);
      ctx.fillStyle='#ffce78';ctx.beginPath();ctx.arc(p.x,p.y,6,0,Math.PI*2);ctx.fill();
    }
    for(const [name,node] of handles) {
      const p=project(tip(name));
      node.hidden=!markers || !p.visible;
      node.style.left=p.x+'px';node.style.top=p.y+'px';
      node.classList.toggle('active',name===current.selected);
    }
  }
  function view(name) {
    if(!current) return;
    const target=world('Spine2').lerp(paddle.position,.42);
    const directions={ front:[0,.16,1.94], side:[-1.94,.15,0], top:[0,2.05,.001],
      angle:[-1.08,.54,1.37], close:[-.38,.23,.55] };
    if(name==='close') target.copy(rig.gripPoint());
    controls.target.copy(target);
    camera.position.copy(target).add(new V(...directions[name]));
    controls.update();
    paint();
  }
  for(const name of Object.keys(joints)) {
    const node=document.createElement('button');
    node.className='pin';
    node.title=joints[name];
    node.setAttribute('aria-label',node.title);
    host.append(node);handles.set(name,node);
    node.onpointerdown=e=>{
      if(!current || e.button!==0) return;
      e.preventDefault();
      events.begin(name);
      node.setPointerCapture(e.pointerId);
      const start=tip(name), origin=pivot(name);
      const axis=start.clone().sub(origin).normalize();
      const parent=name==='racket'?bones.RightHand:bones[name].parent;
      const base=parent.getWorldQuaternion(new Q()).multiply(name==='racket'?new Q():bones[name].quaternion)
        .multiply(toQ(current.angles[name]).invert());
      const initial=toQ(current.angles[name]);
      const right=new V(1,0,0).applyQuaternion(camera.quaternion);
      const up=new V(0,1,0).applyQuaternion(camera.quaternion);
      const size=2*Math.tan(camera.fov*Math.PI/360)*camera.position.distanceTo(start)/height;
      node.onpointermove=m=>{
        const delta=right.clone().multiplyScalar((m.clientX-e.clientX)*size)
          .addScaledVector(up,(e.clientY-m.clientY)*size);
        const dir=start.clone().sub(origin).add(delta).normalize();
        if(!dir.lengthSq()) return;
        const rotation=new Q().setFromUnitVectors(axis,dir);
        const local=base.clone().invert().multiply(rotation).multiply(base).multiply(initial);
        events.move(name,new T.Euler().setFromQuaternion(local).toArray().slice(0,3).map(x=>+T.MathUtils.radToDeg(x).toFixed(1)));
      };
      node.onlostpointercapture=()=>{node.onpointermove=null;events.end()};
    };
  }
  function resize() {
    width=host.clientWidth; height=host.clientHeight;
    if(!width||!height)return;
    camera.aspect=width/height;camera.updateProjectionMatrix();
    if(renderer){renderer.setPixelRatio(Math.min(2,devicePixelRatio));renderer.setSize(width,height,false)}
    else {canvas.width=width;canvas.height=height}
    paint();
  }
  resize();
  new ResizeObserver(resize).observe(host);
  function render(s,ms,angles,selected,show,measureOnly=false) {
    const changed=serve!==s;
    if(changed) {
      serve=s;
      simulation=simulateServeAndReturn(s,{pitchDeg:0,yawDeg:0,forwardSpeed:0,verticalBrush:0,rubber:'inverted'});
    }
    const t=ms/1000;
    current={angles,selected};
    markers=show;
    const pose = strike(s.id,t,s.legacy);
    rig.update(s,pose,t);
    // Each frame starts from the original rig. Local corrections propagate
    // through the joint hierarchy and never stretch the bones.
    for(const name of Object.keys(tips)) bones[name].quaternion.multiply(toQ(angles[name]));
    rig.group.updateMatrixWorld(true);
    const hand=bones.RightHand.getWorldQuaternion(new Q()).multiply(toQ(angles.racket));
    const delta=hand.multiply(pose.handQ.clone().invert());
    const x=pose.handleDir.clone().negate().applyQuaternion(delta);
    const z=pose.racketNormal.clone().applyQuaternion(delta);
    paddle.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,z.clone().cross(x),z));
    paddle.position.copy(rig.gripPoint()).addScaledVector(x,.115);
    ball.position.copy(sampleAtTime(simulation,t).pos);
    if(changed) view('angle');
    if(!measureOnly) paint();
    return {
      rightShoulder:coords(world('RightArm')), rightElbow:coords(world('RightForeArm')),
      rightWrist:coords(world('RightHand')), leftElbow:coords(world('LeftForeArm')),
      leftWrist:coords(world('LeftHand')), blade:coords(paddle.position), face:coords(z),
      shaft:coords(x.negate()), ball:coords(ball.position),
    };
  }
  return {render,view};
}
