import * as T from 'three'
import { BODY, WEAPONS } from '../game-core/rules'
import { buildArena, buildWorkshop } from './scenery'
import { makePedestal, removeModel, soldier, weaponModel, type Weapon } from './models'

export type VisualPlayer = {
  id: string
  x:number
  y:number
  z:number
  yaw:number
  color:string
  weapon:Weapon
  crouched?:boolean
  dead?:boolean
  protected?:boolean
  moving?:boolean
}

export type ArenaFrame = {
  self: VisualPlayer
  others: VisualPlayer[]
  yaw:number
  pitch:number
  aiming?:boolean
  heat:number
  recoilPitch:number
  leaderId?:string
  dt:number
}

export type Quality = 'low' | 'high'
export type Effect = 'fire' | 'hit' | 'reload' | 'switch' | 'death'

function renderer(container:HTMLElement) {
  const output=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
  output.outputColorSpace=T.SRGBColorSpace
  output.toneMapping=T.ACESFilmicToneMapping
  output.shadowMap.type=T.PCFShadowMap
  output.domElement.setAttribute('aria-hidden','true')
  container.append(output.domElement)
  return output
}

function closeScene(scene:T.Scene) {
  scene.traverse(node=>{
    if(node instanceof T.InstancedMesh) node.dispose()
    if(node instanceof T.Light && 'shadow' in node) (node as T.DirectionalLight).shadow.dispose()
    if(node instanceof T.Mesh && node.userData.ownedGeometry) node.geometry.dispose()
    if(node instanceof T.Mesh && node.userData.ownedMaterial) node.material.dispose()
    if(node.userData.ownedTexture instanceof T.Texture) node.userData.ownedTexture.dispose()
  })
  scene.clear()
}

export class Preview {
  private readonly scene=new T.Scene()
  private readonly camera=new T.PerspectiveCamera(35,1,.08,42)
  private readonly output:T.WebGLRenderer
  private readonly observer:ResizeObserver
  private avatar:ReturnType<typeof soldier>
  private animation=0
  private lastDraw=0

  constructor(private readonly container:HTMLElement,color='#667458') {
    this.output=renderer(container)
    this.output.shadowMap.enabled=true
    this.scene.background=new T.Color('#18242d')
    this.scene.fog=new T.Fog('#18242d',8,22)
    buildWorkshop(this.scene)
    makePedestal(this.scene)
    this.avatar=soldier(color,'rifle')
    this.avatar.body.scale.setScalar(1.38)
    this.avatar.body.position.y=.35
    this.pose()
    this.scene.add(this.avatar.body)
    this.resize()
    this.observer=new ResizeObserver(()=>this.resize())
    this.observer.observe(container)
    this.animation=requestAnimationFrame(this.draw)
  }

  private resize(){
    const w=Math.max(1,this.container.clientWidth),h=Math.max(1,this.container.clientHeight)
    const compact=w<650 && w/h<1.77
    this.camera.position.set(compact?1.9:2.65,2.10,compact?5.12:5.40)
    this.camera.lookAt(0,1.44,0)
    this.camera.setViewOffset(w,h,compact?0:Math.round(-w*.218),compact?Math.round(h*.055):0,w,h)
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
    this.output.setPixelRatio(Math.min(window.devicePixelRatio,1.45))
    this.output.setSize(w,h,false)
  }

  private draw=(now:number)=>{
    this.animation=requestAnimationFrame(this.draw)
    if(document.hidden || now-this.lastDraw<1000/25) return
    this.lastDraw=now
    this.avatar.body.rotation.y=2.73+Math.sin(now*.00065)*.25
    this.avatar.head.rotation.y=Math.sin(now*.001)*.065
    this.avatar.upper.position.y=Math.sin(now*.0021)*.012
    this.output.render(this.scene,this.camera)
  }

  private pose() {
    this.avatar.held.position.set(.13,.994,-.33)
    this.avatar.held.rotation.set(.05,-.99,-.22)
  }

  setColor(color:string){
    removeModel(this.avatar.body)
    this.avatar=soldier(color,'rifle')
    this.avatar.body.scale.setScalar(1.38)
    this.avatar.body.position.y=.35
    this.pose()
    this.scene.add(this.avatar.body)
  }

  dispose(){
    cancelAnimationFrame(this.animation)
    this.observer.disconnect()
    closeScene(this.scene)
    this.output.dispose()
    this.output.domElement.remove()
  }
}

class Effects {
  private context:AudioContext|null=null
  private gain:GainNode|null=null
  private volume=.3
  private noise:AudioBuffer|null=null

  unlock(){
    if(!this.context) {
      this.context=new AudioContext()
      this.gain=this.context.createGain()
      this.gain.gain.value=this.volume
      this.gain.connect(this.context.destination)
      const length=Math.round(this.context.sampleRate*.08)
      this.noise=this.context.createBuffer(1,length,this.context.sampleRate)
      const data=this.noise.getChannelData(0)
      for(let i=0;i<length;i++) data[i]=(Math.random()*2-1)*(1-i/length)**3
    }
    if(this.context.state==='suspended') void this.context.resume().catch(()=>{})
  }

  setVolume(value:number){
    this.volume=Math.max(0,Math.min(1,value))
    if(this.gain) this.gain.gain.value=this.volume
  }

  play(effect:Effect){
    if(!this.context || !this.gain || this.context.state!=='running') return
    const context=this.context, now=context.currentTime
    const envelope=context.createGain()
    envelope.connect(this.gain)
    envelope.gain.setValueAtTime(.23,now)
    envelope.gain.exponentialRampToValueAtTime(.002,now+.16)
    if(effect==='fire' && this.noise) {
      const noise=context.createBufferSource()
      noise.buffer=this.noise
      noise.connect(envelope)
      noise.start()
    }
    const wave=context.createOscillator()
    const frequency={fire:150,hit:880,reload:246,switch:160,death:100}[effect]
    wave.type=effect==='fire'?'triangle':'sine'
    wave.frequency.setValueAtTime(frequency,now)
    wave.frequency.exponentialRampToValueAtTime(frequency*.49,now+.12)
    wave.connect(envelope)
    wave.start()
    wave.stop(now+.18)
    wave.onended=()=>envelope.disconnect()
  }

  dispose(){ if(this.context) void this.context.close().catch(()=>{}) }
}

type Remote = {avatar:ReturnType<typeof soldier>; color:string; weapon:Weapon; time:number; ring:T.Mesh}
const smooth=(rate:number,dt:number)=>1-Math.exp(-rate*dt)
const warmMuzzle=new T.Color('#d93724')
const hotMuzzle=new T.Color('#ffac5a')

function makeMuzzleHalo(){
  const pulse=document.createElement('canvas')
  pulse.width=pulse.height=32
  const ctx=pulse.getContext('2d')
  if(ctx){
    const fade=ctx.createRadialGradient(16,16,0,16,16,16)
    fade.addColorStop(0,'#fff')
    fade.addColorStop(.25,'#fffd')
    fade.addColorStop(1,'#fff0')
    ctx.fillStyle=fade
    ctx.fillRect(0,0,32,32)
  }
  return new T.Sprite(new T.SpriteMaterial({
    map:new T.CanvasTexture(pulse),transparent:true,opacity:0,depthWrite:false,depthTest:false,
    blending:T.AdditiveBlending,toneMapped:false,
  }))
}

function makeLeaderCrown() {
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gold = ctx.createLinearGradient(0, 10, 0, 55)
    gold.addColorStop(0, '#fffbc7')
    gold.addColorStop(.45, '#ffd451')
    gold.addColorStop(1, '#ec8d19')
    ctx.beginPath()
    ctx.moveTo(9, 19)
    ctx.lineTo(30, 34)
    ctx.lineTo(48, 8)
    ctx.lineTo(66, 34)
    ctx.lineTo(87, 19)
    ctx.lineTo(78, 54)
    ctx.lineTo(18, 54)
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.lineWidth = 6
    ctx.strokeStyle = '#24150a'
    ctx.fillStyle = gold
    ctx.stroke()
    ctx.fill()
    ctx.fillStyle = '#fff0a1'
    ctx.fillRect(27, 45, 42, 4)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const crown = new T.Sprite(new T.SpriteMaterial({
    map: texture, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    sizeAttenuation: false,
  }))
  crown.name = 'leader-crown'
  crown.renderOrder = 100
  crown.scale.set(.084, .056, 1)
  crown.visible = false
  return crown
}

export class ArenaView {
  private readonly world=new T.Scene()
  private readonly foreground=new T.Scene()
  private readonly camera=new T.PerspectiveCamera(80,1,.042,105)
  private readonly projectionPoint=new T.Vector3()
  private readonly gunCamera=new T.PerspectiveCamera(56,1,.025,6)
  private readonly output:T.WebGLRenderer
  private readonly observer:ResizeObserver
  private readonly effects=new Effects()
  private readonly remotes=new Map<string,Remote>()
  private readonly leaderCrown=makeLeaderCrown()
  private readonly ringGeometry=new T.RingGeometry(.41,.46,20)
  private readonly ringMaterial=new T.MeshBasicMaterial({color:'#b8eaff',side:T.DoubleSide,transparent:true,opacity:.68})
  private readonly flash=new T.Mesh(new T.OctahedronGeometry(.082),new T.MeshBasicMaterial({color:'#ffca6f'}))
  private readonly muzzleGlow=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({
    transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
  }))
  private readonly muzzleHalo=makeMuzzleHalo()
  private readonly reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
  private held:T.Group|null=null
  private weapon:Weapon|null=null
  private color=''
  private recoil=0
  private gunClimb=0
  private reload=0
  private select=0
  private walking=0
  private time=0
  private eye:number=BODY.eye
  private flashLeft=0
  private quality:Quality

  constructor(private readonly container:HTMLElement,quality:Quality='low'){
    this.quality=quality
    this.output=renderer(container)
    this.output.autoClear=false
    this.output.info.autoReset=false
    this.world.background=new T.Color('#9badb0')
    this.world.fog=new T.Fog('#a2b0ae',28,75)
    buildArena(this.world)
    this.world.add(this.leaderCrown)
    const key=new T.DirectionalLight('#fff1db',2.9)
    key.position.set(-2,3,2)
    this.foreground.add(new T.HemisphereLight('#e5eef0','#74745a',2.0),key)
    this.flash.scale.set(1,1,1.8)
    this.flash.visible=false
    this.muzzleGlow.visible=false
    this.muzzleHalo.visible=false
    this.setQuality(quality)
    this.observer=new ResizeObserver(()=>this.resize())
    this.observer.observe(container)
  }

  resize(){
    const w=Math.max(1,this.container.clientWidth),h=Math.max(1,this.container.clientHeight)
    this.camera.aspect=this.gunCamera.aspect=w/h
    this.camera.updateProjectionMatrix()
    this.gunCamera.updateProjectionMatrix()
    this.output.setPixelRatio(Math.min(window.devicePixelRatio,this.quality==='high'?1.75:1))
    this.output.setSize(w,h,false)
  }

  setQuality(quality:Quality){
    this.quality=quality
    this.output.shadowMap.enabled=quality==='high'
    this.resize()
  }

  feedback(effect:Effect){
    if(effect==='fire') { this.recoil=1; this.flashLeft=.041 }
    if(effect==='reload' && this.weapon) this.reload=WEAPONS[this.weapon].reload
    if(effect==='switch') this.select=.28
    this.effects.play(effect)
  }

  unlockAudio(){this.effects.unlock()}
  setVolume(volume:number){this.effects.setVolume(volume)}
  getStats(){return {calls:this.output.info.render.calls,triangles:this.output.info.render.triangles}}

  project(point:{x:number; y:number; z:number}):{x:number; y:number}|undefined{
    const screen=this.projectionPoint.set(point.x,point.y,point.z).project(this.camera)
    if (![screen.x,screen.y,screen.z].every(value=>Number.isFinite(value)&&Math.abs(value)<=1)) return
    return {x:(screen.x+1)/2,y:(1-screen.y)/2}
  }

  private drawRemotes(others:VisualPlayer[], dt:number){
    const active=new Set<string>()
    for(const player of others){
      active.add(player.id)
      let remote=this.remotes.get(player.id)
      if(!remote || remote.weapon!==player.weapon || remote.color!==player.color) {
        if(remote) { removeModel(remote.avatar.body); remote.ring.removeFromParent() }
        const avatar=soldier(player.color,player.weapon)
        const ring=new T.Mesh(this.ringGeometry,this.ringMaterial)
        ring.rotation.x=-Math.PI/2
        this.world.add(avatar.body,ring)
        remote={avatar,ring,color:player.color,weapon:player.weapon,time:0}
        this.remotes.set(player.id,remote)
      }
      const avatar=remote.avatar
      avatar.body.visible=!player.dead
      remote.ring.visible=!player.dead && Boolean(player.protected)
      remote.ring.position.set(player.x,player.y+.055,player.z)
      avatar.body.position.set(player.x,player.y,player.z)
      avatar.body.rotation.y=-player.yaw
      avatar.body.scale.y=T.MathUtils.lerp(avatar.body.scale.y,player.crouched?BODY.crouching/BODY.standing:1,smooth(20,dt))
      remote.time+=dt*11
      const swing=player.moving?Math.sin(remote.time)*.43:0
      avatar.left.rotation.x=T.MathUtils.lerp(avatar.left.rotation.x,swing,smooth(20,dt))
      avatar.right.rotation.x=T.MathUtils.lerp(avatar.right.rotation.x,-swing,smooth(20,dt))
      avatar.upper.position.y=player.moving?Math.abs(Math.sin(remote.time))*.025:0
    }
    for(const [id,remote] of this.remotes){
      if(!active.has(id)) { removeModel(remote.avatar.body); remote.ring.removeFromParent(); this.remotes.delete(id) }
    }
  }

  render(frame:ArenaFrame){
    const {self,others,yaw,pitch,aiming,heat,recoilPitch,leaderId}=frame
    const dt=Math.max(0,Math.min(.08,frame.dt))
    this.time+=dt
    this.eye=T.MathUtils.lerp(this.eye,self.dead?.37:self.crouched?BODY.crouchEye:BODY.eye,smooth(19,dt))
    this.camera.position.set(self.x,self.y+this.eye,self.z)
    this.camera.rotation.set(pitch,-yaw,0,'YXZ')
    const isAiming=Boolean(aiming) && self.weapon!=='knife' && !self.dead
    const targetFov=isAiming?WEAPONS[self.weapon].fov:80
    this.camera.fov=T.MathUtils.lerp(this.camera.fov,targetFov,smooth(16,dt))
    this.camera.updateProjectionMatrix()
    this.drawRemotes(others,dt)
    const leader = leaderId && others.find(player => player.id === leaderId && !player.dead)
    this.leaderCrown.visible = Boolean(leader)
    if (leader) {
      this.leaderCrown.position.set(leader.x, leader.y + (leader.crouched ? BODY.crouching : BODY.standing) + .36, leader.z)
    }
    if (self.weapon!==this.weapon || self.color!==this.color || !this.held) {
      if(this.held) removeModel(this.held)
      this.held=weaponModel(self.weapon,self.color,true)
      this.foreground.add(this.held)
      this.held.position.set(.28,-.26,-.48)
      if(self.weapon!=='knife') {
        this.held.add(this.muzzleGlow,this.muzzleHalo)
        if(self.weapon==='rifle') {
          this.muzzleGlow.position.set(0,.029,-.621)
          this.muzzleGlow.scale.set(.055,.053,.041)
        } else {
          this.muzzleGlow.position.set(0,.071,-.304)
          this.muzzleGlow.scale.set(.069,.039,.016)
        }
        this.muzzleHalo.position.copy(this.muzzleGlow.position)
      }
      this.weapon=self.weapon
      this.color=self.color
      this.reload=0
      this.gunClimb=0
    }
    this.walking=T.MathUtils.lerp(this.walking,self.moving?1:0,smooth(11,dt))
    const reloadTotal=WEAPONS[self.weapon].reload
    const reloadSwing=this.reload>0?Math.sin(Math.PI*this.reload/reloadTotal):0
    const bob=Math.sin(this.time*10)*this.walking*(isAiming?.004:.016)
    const aimX=self.weapon==='rifle'?0:.009
    const aimY=self.weapon==='rifle'?-.125:-.095
    const motionScale=this.reducedMotion.matches?.55:1
    const firearm=self.weapon!=='knife' && !self.dead
    this.gunClimb=T.MathUtils.lerp(this.gunClimb,firearm?T.MathUtils.clamp(recoilPitch,0,.25):0,smooth(20,dt))
    const rise=this.gunClimb*motionScale
    const kick=this.recoil*(self.weapon==='knife'?-.63:.075)*motionScale
    const muzzleHeat=T.MathUtils.clamp((heat-.15)/.85,0,1)
    const gun=this.held
    gun.visible=!self.dead
    gun.scale.setScalar(.83)
    gun.position.x=T.MathUtils.lerp(gun.position.x,(isAiming?aimX:.25)+bob,smooth(17,dt))
    gun.position.y=T.MathUtils.lerp(gun.position.y,(isAiming?aimY:-.212)+Math.abs(bob)*.5-reloadSwing*.17-this.select*.29+rise*.24,smooth(20,dt))
    gun.position.z=-.38+this.recoil*.057
    gun.rotation.set(kick+rise*.8+reloadSwing*.68,isAiming?0:-.074,-reloadSwing*.48-bob)
    this.muzzleGlow.visible=firearm && muzzleHeat>0
    this.muzzleHalo.visible=this.muzzleGlow.visible
    if(this.muzzleGlow.visible){
      this.muzzleGlow.material.color.lerpColors(warmMuzzle,hotMuzzle,muzzleHeat)
      this.muzzleGlow.material.opacity=muzzleHeat*.88
      this.muzzleHalo.material.color.copy(this.muzzleGlow.material.color)
      this.muzzleHalo.material.opacity=muzzleHeat*.56
      this.muzzleHalo.scale.setScalar(.075+muzzleHeat*.075)
    }
    this.flash.visible=this.flashLeft>0 && firearm
    if(this.flash.visible) {
      if(this.flash.parent!==gun) gun.add(this.flash)
      this.flash.position.set(0,.029,self.weapon==='rifle'?-.66:-.34)
      this.flash.rotation.z=this.time*19
    }
    this.flashLeft=Math.max(0,this.flashLeft-dt)
    this.recoil=Math.max(0,this.recoil-dt*8)
    this.reload=Math.max(0,this.reload-dt)
    this.select=Math.max(0,this.select-dt)
    this.output.info.reset()
    this.output.clear()
    this.output.render(this.world,this.camera)
    this.output.clearDepth()
    this.output.render(this.foreground,this.gunCamera)
  }

  dispose(){
    this.observer.disconnect()
    closeScene(this.world)
    closeScene(this.foreground)
    this.flash.geometry.dispose()
    this.flash.material.dispose()
    this.muzzleGlow.geometry.dispose()
    this.muzzleGlow.material.dispose()
    this.muzzleHalo.material.map?.dispose()
    this.muzzleHalo.material.dispose()
    this.leaderCrown.material.map?.dispose()
    this.leaderCrown.material.dispose()
    this.ringGeometry.dispose()
    this.ringMaterial.dispose()
    this.remotes.clear()
    this.effects.dispose()
    this.output.dispose()
    this.output.domElement.remove()
  }
}

