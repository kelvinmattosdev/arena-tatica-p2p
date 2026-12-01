import type { Input, Weapon } from './types'

export const RULES_VERSION = 'arena-5'
export const TICK_RATE = 30
export const DT = 1 / TICK_RATE
export const MAX_PLAYERS = 4
export const HEALTH = 200
export const ARMOR = {
  head: { maximum: 100, absorption: 0.6 },
  body: { maximum: 150, absorption: 0.8 },
} as const
export const TIMING = {
  inputTimeout: 0.25,
  countdown: 5,
  round: 180,
  results: 10,
  respawn: 3,
  protection: 1,
  dashLength: 0.65,
  multiKill: 8,
} as const
export const KILL_LIMIT = 10

export const WEAPONS = {
  knife: { damage: { head: 150, body: 100, limbs: 65 }, interval: 0.65, magazine: 0, reload: 0, range: 1.8, movement: 1, fov: 80 },
  pistol: { damage: { head: 220, body: 70, limbs: 40 }, interval: 0.4, magazine: 7, reload: 1.5, range: 45, movement: 0.85, fov: 60 },
  rifle: { damage: { head: 90, body: 32, limbs: 20 }, interval: 0.12, magazine: 30, reload: 2.2, range: 70, movement: 0.75, fov: 35 },
} as const

export const WEAPON_HANDLING = {
  pistol: { heatPerShot: .11, cooling: .48, recoilPerShot: .026, recoilRecovery: .18, recoveryDelay: .12, maxRecoil: .10, maxSpread: .044 },
  rifle: { heatPerShot: .12, cooling: .42, recoilPerShot: .018, recoilRecovery: .40, recoveryDelay: .18, maxRecoil: .15, maxSpread: .075 },
} as const

export function effectivePitch(pitch: number, recoil: number): number {
  return Math.max(-1.48, Math.min(1.48, pitch + recoil))
}

export function weaponSpread(weapon: Weapon, heat: number, aiming: boolean): number {
  if (weapon === 'knife') return 0
  return WEAPON_HANDLING[weapon].maxSpread * heat * heat * (aiming ? .74 : 1)
}

export const BODY = { radius: 0.27, standing: 1.8, crouching: 1.12, eye: 1.57, crouchEye: 0.96 } as const
export const MOVEMENT = { walk: 4, run: 1.5, crouch: 0.55, dash: 1.4, jump: 6.75, gravity: 24.5, maxFall: 16, step: 0.19 } as const

export function freshInput(weapon: Weapon = 'rifle'): Input {
  return { seq: 0, x: 0, z: 0, yaw: 0, pitch: 0, run: false, crouch: false, aim: false, fire: false, jump: 0, dash: 0, reload: 0, attack: 0, weapon }
}

export function decodeInput(value: unknown): Input | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  const { seq, x, z, yaw, pitch, run, crouch, aim, fire, jump, dash, reload, attack, weapon } = input
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0
    || typeof jump !== 'number' || !Number.isSafeInteger(jump) || jump < 0
    || typeof dash !== 'number' || !Number.isSafeInteger(dash) || dash < 0
    || typeof reload !== 'number' || !Number.isSafeInteger(reload) || reload < 0
    || typeof attack !== 'number' || !Number.isSafeInteger(attack) || attack < 0
    || typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 1
    || typeof z !== 'number' || !Number.isFinite(z) || Math.abs(z) > 1
    || typeof yaw !== 'number' || !Number.isFinite(yaw) || Math.abs(yaw) > Math.PI * 2
    || typeof pitch !== 'number' || !Number.isFinite(pitch) || Math.abs(pitch) > Math.PI / 2
    || typeof run !== 'boolean' || typeof crouch !== 'boolean' || typeof aim !== 'boolean' || typeof fire !== 'boolean'
    || (weapon !== 'knife' && weapon !== 'pistol' && weapon !== 'rifle')) return null
  return { seq, x, z, yaw, pitch, run, crouch, aim, fire, jump, dash, reload, attack, weapon }
}
