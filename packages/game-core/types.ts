export type Point = { x: number; y: number; z: number; yaw?: number }
export type Box = Point & { w: number; h: number; d: number; style?: string }
export type Ramp = { x: number; z: number; w: number; d: number; base: number; top: number; axis: 'x' | 'z'; sign: 1 | -1 }
export type Arena = { boxes: Box[]; spawns: Point[]; ramps?: Ramp[] }

export type Weapon = 'knife' | 'pistol' | 'rifle'
export type Region = 'head' | 'body' | 'limbs'
export type Phase = 'warmup' | 'countdown' | 'playing' | 'results'

export type Input = {
  seq: number
  x: number
  z: number
  yaw: number
  pitch: number
  run: boolean
  crouch: boolean
  aim: boolean
  fire: boolean
  jump: number
  dash: number
  reload: number
  attack: number
  weapon: Weapon
}

export type Player = Point & {
  id: string; name: string; color: string; yaw: number; pitch: number
  hp: number; helmet: number; vest: number; kills: number; deaths: number
  weapon: Weapon; ammo: Record<Weapon, number>; reloadUntil: number; lastShot: number
  weaponHeat: number; recoilPitch: number
  respawnAt: number; protectedUntil: number; ack: number
  aiming: boolean; running: boolean; crouched: boolean
  grounded: boolean; vy: number; jump: number
  dash: number; dashUntil: number; dashX: number; dashZ: number; dashWeapon: Weapon
}

export type GameEvent = {
  id: number
  type: 'shot' | 'hit' | 'kill' | 'respawn'
  playerId: string
  targetId?: string
  targetName?: string
  streak?: number
  weapon?: Weapon
  region?: Region
  damage?: number
  time?: number
  weaponHeat?: number
  recoilPitch?: number
  origin?: Point
  end?: Point
}

export type Snapshot = { tick: number; time: number; phase: Phase; phaseEnds: number; players: Player[]; winners: string[]; events: GameEvent[] }
