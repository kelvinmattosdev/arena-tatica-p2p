import { arena as defaultArena } from './arena'
import { applyDamage, traceAttack } from './combat'
import { movePlayer } from './motion'
import { ARMOR, decodeInput, DT, effectivePitch, freshInput, HEALTH, KILL_LIMIT, MAX_PLAYERS, TICK_RATE, TIMING, WEAPON_HANDLING, WEAPONS, weaponSpread } from './rules'
import type { Arena, GameEvent, Input, Phase, Player, Point, Snapshot } from './types'

const EPSILON = 0.00001
const FALL_LIMIT = -8
const EVENT_MAX = 32
const EVENT_LIFETIME = 60
const FIREARMS = ['pistol', 'rifle'] as const

type WeaponState = { heat: number; recoil: number; lastShot: number }
type Handling = Record<(typeof FIREARMS)[number], WeaponState>
type Session = {
  player: Player; input: Input; attack: number; reload: number; seenAt: number; handling: Handling
  streak: number; lastKill: number
}
type TimedEvent = { tick: number; data: GameEvent }

function coldHandling(): Handling {
  return { pistol: { heat: 0, recoil: 0, lastShot: -Infinity }, rifle: { heat: 0, recoil: 0, lastShot: -Infinity } }
}

function syncWeaponHandling({ player, handling }: Session) {
  const current = player.weapon === 'knife' ? undefined : handling[player.weapon]
  player.weaponHeat = current?.heat ?? 0
  player.recoilPitch = current?.recoil ?? 0
}

function unitNoise(seed: number) {
  let hash = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad)
  hash = Math.imul(hash ^ (hash >>> 15), 0x735a2d97)
  return ((hash ^ (hash >>> 15)) >>> 0) / 0x100000000
}

function defaultPlayer(id: string, name: string, color: string, spawn: Point): Player {
  return {
    id, name, color, ...spawn, yaw: spawn.yaw ?? 0, pitch: 0,
    hp: HEALTH, helmet: ARMOR.head.maximum, vest: ARMOR.body.maximum, kills: 0, deaths: 0,
    weapon: 'rifle', ammo: { knife: 0, pistol: WEAPONS.pistol.magazine, rifle: WEAPONS.rifle.magazine },
    reloadUntil: 0, lastShot: -10, respawnAt: 0, protectedUntil: 0, ack: -1,
    weaponHeat: 0, recoilPitch: 0,
    aiming: false, running: false, crouched: false, grounded: false, vy: 0, jump: 0,
    dash: 0, dashUntil: 0, dashX: 0, dashZ: 0, dashWeapon: 'rifle',
  }
}

export class Game {
  private readonly sessions = new Map<string, Session>()
  private readonly events: TimedEvent[] = []
  private eventId = 0
  private nextSpawn = 0
  private winners: string[] = []
  tick = 0
  phase: Phase = 'warmup'
  phaseEnds = 0

  constructor(readonly arena: Arena = defaultArena) {}

  get time() {
    return this.tick / TICK_RATE
  }

  addPlayer(id: string, name: string, color: string): Player {
    if (this.sessions.has(id) || this.sessions.size >= MAX_PLAYERS) throw new Error('Vaga indisponível')
    const player = defaultPlayer(id, name, color, this.spawnPoint())
    player.protectedUntil = this.time + TIMING.protection
    this.sessions.set(id, { player, input: { ...freshInput(), seq: -1, yaw: player.yaw },
      attack: 0, reload: 0, seenAt: this.time, handling: coldHandling(), streak: 0, lastKill: -Infinity })
    this.updatePhase()
    return player
  }

  removePlayer(id: string) {
    if (!this.sessions.delete(id)) return
    this.updatePhase()
  }

  receiveInput(id: string, raw: unknown) {
    const session = this.sessions.get(id)
    const input = decodeInput(raw)
    if (!session || !input || input.seq <= session.input.seq) return false
    session.input = input
    session.seenAt = this.time
    return true
  }

  step() {
    this.tick++
    this.updatePhase()
    const active: { session: Session; input: Input; newAttack: boolean; newReload: boolean }[] = []

    for (const session of this.sessions.values()) {
      const { player, input: last } = session
      const fresh = this.time - session.seenAt <= TIMING.inputTimeout + EPSILON
      const input = fresh ? last : {
        ...freshInput(player.weapon), yaw: player.yaw, pitch: player.pitch, seq: last.seq,
        jump: player.jump, dash: player.dash, attack: session.attack, reload: session.reload,
      }
      const newAttack = input.attack > session.attack
      const newReload = input.reload > session.reload
      session.attack = Math.max(session.attack, input.attack)
      session.reload = Math.max(session.reload, input.reload)
      player.ack = last.seq

      if (player.hp <= 0 && this.time + EPSILON >= player.respawnAt) this.respawn(session)
      this.recoverHandling(session.handling)
      if (player.hp <= 0) {
        player.jump = Math.max(player.jump, input.jump)
        player.dash = Math.max(player.dash, input.dash)
        syncWeaponHandling(session)
        continue
      }
      if (input.weapon !== player.weapon) player.reloadUntil = 0
      movePlayer(player, input, this.time, this.arena)
      if (player.y < FALL_LIMIT) this.respawn(session)
      syncWeaponHandling(session)
      active.push({ session, input, newAttack, newReload })
    }

    if (this.phase === 'countdown' || this.phase === 'results') return
    for (const { session, input, newAttack, newReload } of active) {
      const player = session.player
      if (player.hp <= 0) continue
      const weapon = WEAPONS[player.weapon]
      if (player.reloadUntil && this.time + EPSILON >= player.reloadUntil) {
        player.ammo[player.weapon] = weapon.magazine
        player.reloadUntil = 0
      }
      if (newReload && !player.reloadUntil && weapon.magazine > player.ammo[player.weapon]) {
        player.reloadUntil = this.time + weapon.reload
      }
      if (newAttack || player.weapon === 'rifle' && input.fire) this.attack(session)
      if (!player.reloadUntil && weapon.magazine > 0 && player.ammo[player.weapon] === 0) {
        player.reloadUntil = this.time + weapon.reload
      }
    }
    if (this.phase === 'playing' && this.allPlayers().some(player => player.kills >= KILL_LIMIT)) this.finishRound()
  }

  snapshot(): Snapshot {
    const cutoff = this.tick - EVENT_LIFETIME
    return {
      tick: this.tick, time: this.time, phase: this.phase, phaseEnds: this.phaseEnds,
      players: this.allPlayers().map(player => ({ ...player, ammo: { ...player.ammo } })),
      winners: [...this.winners],
      events: this.events.filter(event => event.tick > cutoff).map(event => ({ ...event.data })),
    }
  }

  private allPlayers() {
    return Array.from(this.sessions.values(), session => session.player)
  }

  private spawnPoint(exclude?: Player): Point {
    const preferred = this.arena.spawns[this.nextSpawn % this.arena.spawns.length]
    this.nextSpawn++
    if (!preferred) return { x: 0, y: 0, z: 0 }
    const alive = this.allPlayers().filter(player => player !== exclude && player.hp > 0)
    if (alive.every(player => Math.hypot(preferred.x - player.x, preferred.z - player.z) > 1.5)) return preferred
    let safest = preferred
    let bestDistance = -1
    for (const candidate of this.arena.spawns) {
      const distance = Math.min(...alive.map(player => Math.hypot(candidate.x - player.x, candidate.z - player.z)))
      if (distance > bestDistance) {
        safest = candidate
        bestDistance = distance
      }
    }
    return safest
  }

  private respawn(session: Session, clearScore = false) {
    const { player, input } = session
    const spawn = this.spawnPoint(player)
    const kills = clearScore ? 0 : player.kills
    const deaths = clearScore ? 0 : player.deaths
    session.handling = coldHandling()
    session.streak = 0
    session.lastKill = -Infinity
    Object.assign(player, defaultPlayer(player.id, player.name, player.color, spawn), {
      ack: player.ack, weapon: input.weapon, kills, deaths,
      jump: input.jump, dash: input.dash, protectedUntil: this.time + TIMING.protection,
    })
    this.emit({ type: 'respawn', playerId: player.id })
  }

  private emit(event: Omit<GameEvent, 'id'>) {
    this.events.push({ tick: this.tick, data: { ...event, id: ++this.eventId } })
    if (this.events.length > EVENT_MAX) this.events.shift()
  }

  private recoverHandling(handling: Handling) {
    for (const weapon of FIREARMS) {
      const state = handling[weapon]
      const profile = WEAPON_HANDLING[weapon]
      if (this.time - state.lastShot + EPSILON < profile.recoveryDelay) continue
      state.heat = Math.max(0, state.heat - profile.cooling * DT)
      state.recoil = Math.max(0, state.recoil - profile.recoilRecovery * DT)
    }
  }

  private attack(session: Session) {
    const { player, handling } = session
    const weapon = WEAPONS[player.weapon]
    if (player.reloadUntil || this.time + EPSILON < player.lastShot + weapon.interval) return
    if (weapon.magazine) {
      if (player.ammo[player.weapon] <= 0) return
      player.ammo[player.weapon]--
    }

    player.protectedUntil = 0
    player.lastShot = this.time
    let aim = { yaw: player.yaw, pitch: player.pitch }
    if (player.weapon !== 'knife') {
      const cone = weaponSpread(player.weapon, player.weaponHeat, player.aiming)
      const seed = Math.imul(this.tick, 31) + this.eventId
      const direction = unitNoise(seed) * Math.PI * 2
      const spread = Math.sqrt(unitNoise(seed + 1)) * cone
      aim = {
        yaw: player.yaw + Math.cos(direction) * spread,
        pitch: effectivePitch(player.pitch, player.recoilPitch + Math.sin(direction) * spread),
      }
      const current = handling[player.weapon]
      const profile = WEAPON_HANDLING[player.weapon]
      current.heat = Math.min(1, current.heat + profile.heatPerShot)
      current.recoil = Math.min(profile.maxRecoil, current.recoil + profile.recoilPerShot)
      current.lastShot = this.time
      syncWeaponHandling(session)
    }
    const { origin, end, target, region } = traceAttack(player, this.allPlayers(), this.arena, aim)
    this.emit({ type: 'shot', playerId: player.id, weapon: player.weapon, origin, end,
      time: this.time, weaponHeat: player.weaponHeat, recoilPitch: player.recoilPitch })
    if (!target || !region || target.protectedUntil > this.time + EPSILON) return

    const damage = applyDamage(target, region, weapon.damage[region])
    this.emit({ type: 'hit', playerId: player.id, targetId: target.id, weapon: player.weapon, region, damage, end })
    if (target.hp === 0) {
      player.kills++
      target.deaths++
      target.respawnAt = this.time + TIMING.respawn
      target.reloadUntil = 0
      target.running = false
      target.aiming = false
      target.dashUntil = 0
      session.streak = this.time - session.lastKill <= TIMING.multiKill ? session.streak + 1 : 1
      session.lastKill = this.time
      this.emit({ type: 'kill', playerId: player.id, targetId: target.id, targetName: target.name,
        weapon: player.weapon, region, streak: session.streak, time: this.time })
    }
  }

  private updatePhase() {
    if (this.phase === 'warmup' && this.sessions.size >= 2) {
      this.phase = 'countdown'
      this.phaseEnds = this.time + TIMING.countdown
    } else if (this.phase === 'countdown') {
      if (this.sessions.size < 2) {
        this.phase = 'warmup'
        this.phaseEnds = 0
      } else if (this.time + EPSILON >= this.phaseEnds) {
        this.phase = 'playing'
        this.phaseEnds = this.time + TIMING.round
        for (const session of this.sessions.values()) this.respawn(session, true)
      }
    } else if (this.phase === 'playing' && this.time + EPSILON >= this.phaseEnds) {
      this.finishRound()
    } else if (this.phase === 'results' && this.time + EPSILON >= this.phaseEnds) {
      this.phase = 'warmup'
      this.phaseEnds = 0
      this.winners = []
      if (this.sessions.size === 1) for (const session of this.sessions.values()) this.respawn(session, true)
      this.updatePhase()
    }
  }

  private finishRound() {
    const ordered = this.allPlayers().sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
    const leading = ordered[0]
    this.winners = leading ? ordered.filter(player => player.kills === leading.kills && player.deaths === leading.deaths).map(player => player.id) : []
    this.phase = 'results'
    this.phaseEnds = this.time + TIMING.results
  }
}
