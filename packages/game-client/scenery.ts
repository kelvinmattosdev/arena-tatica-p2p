import * as T from 'three'
import { MAP_BOXES, MAP_RAMPS } from '../game-core/arena'
import type { Box } from '../game-core'

export const box = new T.BoxGeometry()
const materials = new Map<string, T.MeshStandardMaterial>()

export function material(color: string) {
  let found = materials.get(color)
  if (!found) {
    found = new T.MeshStandardMaterial({ color, roughness: 0.84 })
    materials.set(color, found)
  }
  return found
}

export function brick(parent: T.Object3D, color: string, x: number, y: number, z: number, w: number, h: number, d: number) {
  const item = new T.Mesh(box, material(color))
  item.position.set(x, y, z)
  item.scale.set(w, h, d)
  item.castShadow = true
  item.receiveShadow = true
  parent.add(item)
  return item
}

type Add = (color: string, x:number,y:number,z:number,w:number,h:number,d:number,rotation?:number) => void

function batch(parent: T.Object3D): { add: Add; finish: () => void } {
  const batches = new Map<string, T.Matrix4[]>()
  const temp = new T.Object3D()
  return {
    add(color,x,y,z,w,h,d,rotation=0) {
      temp.position.set(x,y,z)
      temp.scale.set(w,h,d)
      temp.rotation.y = rotation
      temp.updateMatrix()
      if (!batches.has(color)) batches.set(color, [])
      batches.get(color)!.push(temp.matrix.clone())
    },
    finish() {
      for (const [color, matrices] of batches) {
        const group = new T.InstancedMesh(box, material(color), matrices.length)
        matrices.forEach((matrix, index) => group.setMatrixAt(index, matrix))
        group.castShadow = true
        group.receiveShadow = true
        parent.add(group)
      }
    },
  }
}

export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function crate(a: Add, {x,y,z,w,h,d}: Box) {
  a('#855b39',x,y,z,w,h,d)
  for (const side of [-1,1]) {
    for (const q of [-1,1]) {
      a('#a8784a',x+q*w*.39,y,z+side*d*.505,w*.13,h,.023)
      a('#bf9058',x,y+q*h*.425,z+side*d*.505,w,h*.15,.03)
    }
    for (let i=0;i<5;i++) a('#a57245',x+side*w*.507,y,z+(i-2)*d*.17,.026,h*.78,d*.152)
  }
  for (let i=0;i<5;i++) a('#ae8051',x+(i-2)*w*.17,y+h*.51,z,w*.155,.024,d*.85)
}

function vehicle(a: Add, {x,z,w,h,d}: Box) {
  const body = x < 0 ? '#876650' : '#546360'
  a('#32393a',x,.36,z,w,.32,d)
  a(body,x,h*.8,z,w*.96,h*.36,d*.91)
  a('#2d4249',x,h+.17,z-.15,w*.75,.43,d*.48)
  a(body,x,h+.42,z-.15,w*.81,.13,d*.5)
  for (const s of [-1,1]) {
    a('#909891',x+s*.49,h+.18,z-.15,.055,.41,d*.49)
    a(body,x+s*w*.39,h+.18,z-.15,.055,.41,.08)
    a('#23282a',x+s*w*.46,.32,z+d*.29,.27,.61,.68)
    a('#23282a',x+s*w*.46,.32,z-d*.29,.27,.61,.68)
    a('#797c70',x+s*w*.60,.32,z+d*.29,.04,.29,.29)
    a('#797c70',x+s*w*.60,.32,z-d*.29,.04,.29,.29)
    a('#d5bf8e',x+s*w*.34,.66,z+d*.463,.34,.18,.083)
    a('#854837',x+s*w*.34,.67,z-d*.463,.34,.18,.083)
    a('#625346',x+s*w*.30,.82,z+.8,.31,.026,.26)
  }
  a('#343737',x,.59,z+d*.475,.63,.19,.07)
  a('#90948d',x,.44,z+d*.489,w,.12,.08)
  a('#90948d',x,.44,z-d*.489,w,.12,.08)
}

export function buildArena(parent: T.Scene) {
  const random = seeded(327)
  const {add:a,finish} = batch(parent)
  const sky=new T.Mesh(new T.SphereGeometry(88,20,12),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{bright:{value:new T.Color('#c8c9b5')},blue:{value:new T.Color('#689fbd')}},
    vertexShader:'varying vec3 skyDirection; void main(){ skyDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:`uniform vec3 bright; uniform vec3 blue; varying vec3 skyDirection;
      void main(){ vec3 direction=normalize(skyDirection); float y=clamp(direction.y,0.0,1.0);
      vec3 gradient=mix(bright,blue,pow(y,.64));
      float sun=pow(max(0.0,dot(direction,normalize(vec3(-.58,.39,-.7)))),16.0);
      gl_FragColor=vec4(gradient+vec3(.46,.28,.10)*sun,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }))
  Object.assign(sky.userData,{ownedGeometry:true,ownedMaterial:true})
  sky.renderOrder=-100
  parent.add(sky)
  a('#5d5d54',0,-.43,0,50,.83,34)
  a('#454b4e',0,-.023,0,10.8,.046,32)
  for (const s of [-1,1]) {
    a('#a49c86',s*5.95,.005,0,1.08,.055,32)
    a('#c4b99f',s*5.48,.003,0,.12,.09,32)
    a('#bdb294',s*13,.003,0,13,.038,30.6)
    a('#b3aa94',s*5.25,.002,0,.07,.018,32)
    for (let j=0;j<24;j++) a('#777972',s*5.95,.034,j*1.33-15.7,1.04,.008,.027)
  }
  for (let z=-14;z<=14;z+=4) a('#d7ceab',0,.007,z,.13,.018,1.83)
  for (let i=0;i<180;i++) {
    const x=random()*47-23.5,z=random()*31-15.5
    const color=Math.abs(x)<5.4 ? '#535653' : '#b1a589'
    a(color,x,.026,z,.08+random()*.3,.022,.09+random()*.23,random()*3)
  }
  for (const b of MAP_BOXES) {
    const {x,y,z,w,h,d,style}=b
    if (style==='ground' || style==='car-roof') continue
    if (style==='car') { vehicle(a,b); continue }
    if (style==='crate') { crate(a,b); continue }
    if (style==='barrier') {
      a('#96907e',x,y,z,w,h,d)
      a('#c6ba9f',x,y+h*.45,z,w*.95,.087,d*.84)
      for (let i=-2;i<=2;i++) a(i%2===0?'#b07847':'#d5c7ab',x+i*w*.196,y,z,w*.18,h*.6,d*1.015)
      continue
    }
    if (style==='floor') {
      a('#705640',x,y,z,w,h,d)
      for (let i=0;i<Math.ceil(d/.34);i++) {
        a(i%4===0?'#b18b60':'#a07e55',x,y+h*.502,z-d/2+(i+.5)*.34,w,.019,.325)
        if (i%4===0) a('#805f44',x,y-h*.67,z-d/2+(i+.5)*.34,w,.19,.13)
      }
      continue
    }
    if (style==='railing') {
      a('#857864',x,y,z,w,h,d)
      a('#aa967b',x,y+h*.44,z,w,.11,d*1.12)
      continue
    }
    if (style==='window-sill') {
      a('#b8ad97',x,y,z,w,h,d)
      a('#877254',x,y+h*.5,z,w+.16,.115,d+.18)
      for(const side of [-1,1]) a('#947450',x,y+h*.5+.391,z+side*d*.47,w+.05,.83,.088)
      continue
    }
    if (style==='border') {
      a('#76776a',x,y,z,w,h,d)
      a('#a6a387',x,y+h*.44,z,w*1.005,.16,d*1.005)
      const longX = w>d
      for(let offset=-Math.max(w,d)/2+.25;offset<Math.max(w,d)/2;offset+=2.8) {
        a('#8f8d79',x+(longX?offset:0),y,z+(longX?0:offset),longX?.27:w+.16,h,longX?d+.16:.27)
      }
      continue
    }
    a('#b8ad97',x,y,z,w,h,d)
    a('#93755c',x,y-h*.43,z,w+0.03,Math.min(.27,h*.14),d+0.03)
    const longX = w>d
    const len = Math.max(w,d)
    for (let i=0;i<len/.42;i++) {
      const j=i*.42-len*.5+.19, tall=.09+random()*.35
      if(random()>.27) a(i%4===0?'#978772':'#c5b79c',x+(longX?j:0),y+h*.5+tall/2,z+(longX?0:j),longX?.39:w,tall,longX?d:.39)
    }
    if(len>3.5 && h>2) {
      for (let i=0;i<4;i++) {
        const off=(i-1.5)*len*.23
        const stainY=y+(random()-.6)*h*.62
        a('#9b8c75',x+(longX?off:0),stainY,z+(longX?0:off),longX?.44:w+.022,.16,longX?d+.022:.44)
        a('#a39681',x+(longX?off+.18:0),stainY+.12,z+(longX?0:off+.18),longX?.28:w+.024,.13,longX?d+.024:.27)
      }
    }
  }
  for (const r of MAP_RAMPS) {
    const alongX=r.axis==='x'
    const length=alongX?r.w:r.d
    const steps=16
    const rise=(r.top-r.base)/steps
    for (let i=0;i<steps;i++) {
      const offset=((i+.5)/steps-.5)*length*r.sign
      a(i%3===0?'#a8794d':'#906c46',r.x+(alongX?offset:0),r.base+(i+.5)*rise-.025,r.z+(alongX?0:offset),alongX?length/steps:r.w,rise+.05,alongX?r.d:length/steps)
      a('#ac8459',r.x+(alongX?offset:0),r.base+(i+.85)*rise,r.z+(alongX?0:offset),alongX?length/steps:r.w,.039,alongX?r.d:length/steps)
    }
  }
  for (const side of [-1,1]) {
    for (const half of [-1,1]) {
      for(let i=0;i<70;i++) {
        const x=side*(7.2+random()*10.5),z=half*(3.3+random()*10.3)
        const size=.09+random()*.22
        a(i%3===0?'#88785f':'#c7bca4',x,size*.23,z,size,size*.50,size*.80,random()*6.28)
      }
    }
  }
  // Silhouettes beyond the perimeter give the enclosed arena a city horizon.
  for (let i=0;i<26;i++) {
    const s=i%2?1:-1, x=i<14?s*(25+random()*11):(random()-.5)*65
    const z=i<14?(random()-.5)*44:s*(19+random()*10)
    const h=4+random()*10, w=2+random()*6, d=2+random()*6
    a(i%2?'#7a8989':'#849192',x,h*.5-.8,z,w,h,d)
    const rows=Math.floor(h/1.5)
    for (let row=1;row<rows;row++) {
      for(let col=-1;col<=1;col++) a('#53676b',x+col*w*.26,1.4*row,z-d*.502,w*.12,.63,.04)
    }
  }
  finish()
  const sun=new T.DirectionalLight('#ffe0b7',3.2)
  sun.position.set(-14,22,-12)
  sun.castShadow=true
  sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{left:-25,right:25,top:18,bottom:-18,near:.5,far:68})
  sun.shadow.normalBias=.03
  parent.add(sun,new T.HemisphereLight('#d0e9ff','#827160',1.85))

  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const context=canvas.getContext('2d')
  if(context) {
    const fade=context.createRadialGradient(32,32,0,32,32,32)
    fade.addColorStop(0,'rgba(30,35,37,.72)')
    fade.addColorStop(.56,'rgba(30,35,37,.44)')
    fade.addColorStop(1,'rgba(30,35,37,0)')
    context.fillStyle=fade
    context.fillRect(0,0,64,64)
    const stamp=new T.CanvasTexture(canvas)
    const shadows=new T.MeshBasicMaterial({map:stamp,transparent:true,depthWrite:false})
    const quad=new T.PlaneGeometry()
    const matrix=new T.Object3D()
    matrix.rotation.x=-Math.PI/2
    const props=MAP_BOXES.filter(b=>b.style==='crate'||b.style==='car'||b.style==='barrier')
    const batchShadow=new T.InstancedMesh(quad,shadows,props.length)
    for (const [index,prop] of props.entries()){
      matrix.position.set(prop.x+.18,.061,prop.z+.22)
      matrix.scale.set(prop.w+.6,prop.d+.65,1)
      matrix.updateMatrix()
      batchShadow.setMatrixAt(index,matrix.matrix)
    }
    Object.assign(batchShadow.userData,{ownedGeometry:true,ownedMaterial:true,ownedTexture:stamp})
    parent.add(batchShadow)
  }
}

export function buildWorkshop(parent:T.Scene) {
  const {add:a,finish}=batch(parent)
  a('#252e33',0,-.24,0,19,.48,16)
  a('#162129',0,2.6,-4.5,19,5.2,.45)
  a('#18242a',5,2.6,-1, .38,5.2,7)
  for(let i=-5;i<=4;i++) {
    for(let j=-3;j<=4;j++) {
      const x=i*1.82,z=j*1.37
      a((i+j)%2?'#34434c':'#2e393f',x,.007,z,1.78,.027,1.33)
      a('#5b5850',x+.72,.022,z-.51,.14,.021,.037)
    }
  }
  for(let i=-3;i<=3;i++) {
    const x=i*2.37
    a('#101a22',x,.57,-3.81,2.21,1.13,.87)
    a('#34424a',x,.61,-3.35,2,.92,.07)
    a('#798079',x,.74,-3.3,.42,.066,.12)
    a('#292c2c',x,2.22,-4.22,2.22,2.25,.1)
    a('#1f272d',x,3.57,-3.94,2.27,.61,.63)
    a('#bf8351',x,3.24,-3.69,2.03,.05,.15)
    a('#775638',x,1.21,-3.76,2.22,.12,.92)
    for(let r=0;r<6;r++) for(let c=0;c<11;c++) a('#161a1d',x+(c-5)*.17,1.42+r*.32,-4.159,.027,.026,.025)
    if(i%2===0) {
      const generic={x:x-.47,y:1.45,z:-3.9,w:.56,h:.42,d:.47}
      crate(a,generic)
      crate(a,{...generic,x:x+.19,w:.55,h:.5,y:1.48})
    } else {
      for(let q=-1;q<2;q++) {
        a('#6e5742',x+q*.56,2.3,-4.00,.18,.98,.14)
        a('#475058',x+q*.56,2.42,-3.97,.12,1.18,.15)
        a('#2a3135',x+q*.56+.13,2.18,-3.99,.15,.28,.19)
      }
    }
  }
  const light=new T.PointLight('#ffac60',30,16,2)
  light.position.set(1.5,3.4,-2.2)
  const key=new T.DirectionalLight('#ffd4a0',3.3)
  key.position.set(-3,6,3)
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  key.shadow.normalBias=.04
  const rim=new T.PointLight('#81c0ee',27,12,2)
  rim.position.set(2.9,2,1.6)
  parent.add(light,key,rim,new T.HemisphereLight('#adc1d0','#756348',1.5))
  for(const x of [-4.5,4.5]){
    const accent=new T.PointLight('#ffac5d',12,5,2)
    accent.position.set(x,2.8,-3.22)
    parent.add(accent)
  }
  a('#77614d',3.5,.99,-1.1,2.5,.13,.82)
  for(const x of [2.48,4.51]) a('#293338',x,.48,-1.1,.15,.96,.53)
  crate(a,{x:4.3,y:.28,z:.73,w:.78,h:.56,d:.72})
  finish()
}

