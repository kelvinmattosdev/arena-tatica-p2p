import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { box, brick } from './scenery'

export type Weapon = 'knife' | 'pistol' | 'rifle'
type Part = [string, number,number,number,number,number,number]

const solid = new T.MeshStandardMaterial({vertexColors:true,roughness:.83})

function pieces(parent:T.Object3D, palette:Record<string,string>, layout:Part[]) {
  const geometries=layout.map(([tone,x,y,z,w,h,d])=>{
    const local=box.clone().scale(w,h,d).translate(x,y,z)
    const color=new T.Color(palette[tone]??tone)
    const channels=new Float32Array(local.attributes.position.count*3)
    for(let i=0;i<channels.length;i+=3) { channels[i]=color.r; channels[i+1]=color.g; channels[i+2]=color.b }
    local.setAttribute('color',new T.BufferAttribute(channels,3))
    return local
  })
  const geometry=mergeGeometries(geometries)
  for (const item of geometries) item.dispose()
  const mesh=new T.Mesh(geometry,solid)
  mesh.userData.ownedGeometry=true
  mesh.castShadow=true
  mesh.receiveShadow=true
  parent.add(mesh)
  return mesh
}

export function removeModel(model:T.Object3D) {
  model.removeFromParent()
  model.traverse(node=>{
    if(node instanceof T.Mesh && node.userData.ownedGeometry) node.geometry.dispose()
  })
}

export function weaponModel(weapon:Weapon, color:string, arms:boolean) {
  const group=new T.Group()
  const dark='#30383b', steel='#596467', wood='#9f6741', grip='#242a2b'
  const weaponParts:Part[] = weapon==='knife' ? [
    [steel,0,0,-.22,.055,.025,.25],['#9fabad',0,.012,-.29,.031,.013,.13],
    [dark,0,0,-.095,.105,.04,.043],[grip,0,0,-.014,.046,.048,.14],
  ] : weapon==='pistol' ? [
    [dark,0,.046,-.133,.109,.095,.31],[steel,0,.081,-.145,.113,.042,.31],
    [grip,0,-.044,-.017,.085,.144,.09],[dark,0,-.045,-.095,.058,.074,.13],
    [grip,0,.11,-.259,.036,.022,.044],[grip,0,.11,-.032,.074,.022,.03],
    ['#20282b',0,.071,-.302,.066,.036,.012],
  ] : [
    [wood,0,0,.103,.115,.112,.24],[grip,0,.002,.221,.117,.12,.034],
    [dark,0,.025,-.151,.127,.108,.36],[steel,0,.079,-.127,.11,.028,.292],
    [wood,0,.002,-.343,.11,.085,.16],[steel,0,.026,-.489,.035,.037,.233],
    [dark,0,.029,-.603,.053,.051,.073],[dark,0,.071,-.555,.054,.074,.029],
    [grip,0,-.061,-.065,.08,.128,.076],[dark,0,-.096,-.212,.083,.18,.104],
    [dark,0,-.182,-.125,.082,.075,.118],[dark,0,.102,-.132,.104,.032,.14],
    [dark,-.043,.15,-.155,.018,.084,.093],[dark,.043,.15,-.155,.018,.084,.093],
    [steel,0,.191,-.155,.104,.017,.093],[dark,0,.11,-.155,.104,.016,.093],
  ]
  pieces(group,{},weaponParts)
  if(arms) pieces(group,{uniform:color},[
    ['uniform',.082,-.099,.095,.15,.145,.25],
    ['#b4876b',.049,-.057,-.007,.091,.091,.10],
    ...(weapon==='knife'?[]:[
      ['uniform',-.094,-.103,-.19,.12,.126,.23],
      ['#b4876b',-.052,-.063,-.265,.10,.09,.10],
      ['#353d35',-.105,-.101,-.2,.135,.14,.052],
    ] as Part[]),
  ])
  return group
}

export function soldier(color:string, weapon:Weapon) {
  const body=new T.Group(), upper=new T.Group(), head=new T.Group()
  const left=new T.Group(), right=new T.Group()
  const cloth=new T.Color(color), shade=cloth.clone().multiplyScalar(.57), highlight=cloth.clone().lerp(new T.Color('#cbc7a4'),.27)
  const palette={cloth:'#'+cloth.getHexString(),dark:'#'+shade.getHexString(),trim:'#'+highlight.getHexString()}
  pieces(upper,palette,[
    ['cloth',0,1.014,0,.43,.49,.29],
    ['dark',0,1.02,-.065,.45,.32,.258],
    ['#292f2b',0,.82,0,.44,.095,.3],
    ['trim',0,1.096,-.201,.32,.055,.043],
    ['trim',0,.998,-.201,.32,.055,.043],
    ['dark',0,1.047,.165,.37,.35,.15],
    ['trim',0,1.114,.255,.23,.083,.03],
    ['cloth',-.282,1.14,.009,.157,.203,.215],
    ['cloth',.282,1.14,.015,.154,.205,.203],
    ['cloth',-.268,.992,-.098,.142,.19,.27],
    ['cloth',.268,.992,-.087,.14,.19,.26],
    ['#a7795e',-.219,.957,-.223,.104,.108,.147],
    ['#a7795e',.226,.953,-.199,.104,.11,.124],
  ])
  pieces(head,palette,[
    ['#ae8062',0,1.37,0,.34,.284,.313],
    ['#996c53',0,1.367,.145,.342,.234,.081],
    ['dark',0,1.481,0,.367,.092,.365],
    ['cloth',0,1.565,.014,.389,.117,.378],
    ['trim',0,1.632,.017,.321,.047,.314],
    ['#293038',0,1.416,-.164,.324,.08,.047],
    ['#617982',-.04,1.439,-.191,.207,.018,.017],
    ['#34352d',-.17,1.425,.067,.057,.107,.138],
    ['#34352d',.17,1.425,.067,.057,.107,.138],
  ])
  for(const [leg,x] of [[left,-.118],[right,.118]] as const){
    leg.position.set(x,.8,0)
    pieces(leg,palette,[
      ['cloth',0,-.292,0,.195,.558,.226],
      ['#37392f',0,-.338,-.095,.183,.19,.09],
      ['dark',0,-.547,0,.188,.174,.218],
      ['#292e2d',0,-.716,-.057,.202,.166,.333],
      ['#232826',0,-.787,-.056,.207,.034,.34],
    ])
  }
  const held=weaponModel(weapon,color,false)
  held.position.set(.145,.966,-.29)
  held.rotation.set(-.12,.27,-.12)
  upper.add(held)
  body.add(upper,head,left,right)
  return {body,upper,head,left,right,held}
}

export function makePedestal(scene:T.Scene) {
  const stone=new T.CylinderGeometry(1,1,.1,32)
  const textures=[0x222b32,0x333f44,0x73776f,0x2e3a3e]
  textures.forEach((color,index)=>{
    const disc=new T.Mesh(stone.clone(),new T.MeshStandardMaterial({color,roughness:.63}))
    disc.userData.ownedGeometry=true
    disc.userData.ownedMaterial=true
    disc.scale.set(1.19-.115*index,1,1.19-.115*index)
    disc.position.y=.06+.074*index
    disc.castShadow=true
    disc.receiveShadow=true
    scene.add(disc)
  })
  stone.dispose()
  for(let i=0;i<8;i++){
    const theta=Math.PI*i/4
    const brace=brick(scene,'#b18c59',Math.sin(theta)*1.085,.151,Math.cos(theta)*1.085,.15,.079,.23)
    brace.rotation.y=theta
  }
}

