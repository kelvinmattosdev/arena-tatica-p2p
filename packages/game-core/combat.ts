import { rampHeight } from './motion'
import { ARMOR, BODY, WEAPONS } from './rules'
import type { Arena, Box, Player, Point, Ramp, Region } from './types'

const EPSILON = 0.00001
const KNIFE_FAN = [-0.24, -0.12, 0, 0.12, 0.24]
const FORWARD = [0]
const MUZZLE_CLEARANCE = 0.36

function rayBox(origin: Point, direction: Point, box: Box, limit: number) {
  let enter = 0
  let exit = limit
  const halves = { x: box.w / 2, y: box.h / 2, z: box.d / 2 }
  for (const axis of ['x', 'y', 'z'] as const) {
    const lower = box[axis] - halves[axis] - origin[axis]
    const upper = box[axis] + halves[axis] - origin[axis]
    if (Math.abs(direction[axis]) < EPSILON) {
      if (lower > 0 || upper < 0) return Infinity
      continue
    }
    const a = lower / direction[axis]
    const b = upper / direction[axis]
    enter = Math.max(enter, Math.min(a, b))
    exit = Math.min(exit, Math.max(a, b))
    if (enter > exit) return Infinity
  }
  return enter
}

function rayRamp(origin: Point, direction: Point, ramp: Ramp, limit: number) {
  let enter = 0
  let exit = limit
  const slope = ramp.sign * (ramp.top - ramp.base) / (ramp.axis === 'x' ? ramp.w : ramp.d)
  const centerHeight = rampHeight(ramp, ramp.x, ramp.z)
  const constraints = [
    { margin: ramp.x + ramp.w / 2 - origin.x, rate: direction.x },
    { margin: origin.x - (ramp.x - ramp.w / 2), rate: -direction.x },
    { margin: ramp.z + ramp.d / 2 - origin.z, rate: direction.z },
    { margin: origin.z - (ramp.z - ramp.d / 2), rate: -direction.z },
    { margin: origin.y - ramp.base, rate: -direction.y },
    { margin: centerHeight + slope * (origin[ramp.axis] - ramp[ramp.axis]) - origin.y, rate: direction.y - slope * direction[ramp.axis] },
  ]

  for (const { margin, rate } of constraints) {
    if (Math.abs(rate) < EPSILON) {
      if (margin < 0) return Infinity
      continue
    }
    if (rate < 0) enter = Math.max(enter, margin / rate)
    else exit = Math.min(exit, margin / rate)
    if (enter > exit) return Infinity
  }
  return enter
}

function mapHit(origin: Point, direction: Point, arena: Arena, limit: number) {
  let collision = limit
  for (const box of arena.boxes) collision = Math.min(collision, rayBox(origin, direction, box, collision))
  for (const ramp of arena.ramps ?? []) collision = Math.min(collision, rayRamp(origin, direction, ramp, collision))
  return collision
}

function hitboxes(player: Player) {
  const posture = player.crouched ? BODY.crouching / BODY.standing : 1
  const box = (x: number, y: number, w: number, h: number, d: number, region: Region) => {
    // In player-local coordinates, arms and legs remain distinct from the torso.
    return { box: { x, y: y * posture, z: 0, w, h: h * posture, d }, region }
  }
  return [
    box(0, 1.59, 0.43, 0.42, 0.42, 'head'),
    box(0, 1.06, 0.5, 0.64, 0.38, 'body'),
    box(-0.325, 1.02, 0.15, 0.56, 0.32, 'limbs'),
    box(0.325, 1.02, 0.15, 0.56, 0.32, 'limbs'),
    box(-0.13, 0.37, 0.22, 0.74, 0.35, 'limbs'),
    box(0.13, 0.37, 0.22, 0.74, 0.35, 'limbs'),
  ]
}

function local(point: Point, sin: number, cos: number) {
  return { x: cos * point.x + sin * point.z, y: point.y, z: -sin * point.x + cos * point.z }
}

export function traceAttack(player: Player, targets: Iterable<Player>, arena: Arena, aim: Pick<Player, 'yaw' | 'pitch'> = player) {
  const weapon = WEAPONS[player.weapon]
  const origin = { x: player.x, y: player.y + (player.crouched ? BODY.crouchEye : BODY.eye), z: player.z }
  const eyeDirection = (offset: number) => ({
    x: Math.sin(aim.yaw + offset) * Math.cos(aim.pitch),
    y: Math.sin(aim.pitch),
    z: -Math.cos(aim.yaw + offset) * Math.cos(aim.pitch),
  })

  let direction = eyeDirection(0)
  let distance = mapHit(origin, direction, arena, weapon.range)
  let target: Player | undefined
  let region: Region | undefined
  if (distance >= MUZZLE_CLEARANCE || player.weapon === 'knife') {
    let closestTarget = Infinity
    for (const offset of player.weapon === 'knife' ? KNIFE_FAN : FORWARD) {
      const attackDirection = eyeDirection(offset)
      const collision = mapHit(origin, attackDirection, arena, weapon.range)
      for (const candidate of targets) {
        if (candidate.id === player.id || candidate.hp <= 0) continue
        const sin = Math.sin(candidate.yaw)
        const cos = Math.cos(candidate.yaw)
        const start = local({ x: origin.x - candidate.x, y: origin.y - candidate.y, z: origin.z - candidate.z }, sin, cos)
        const ray = local(attackDirection, sin, cos)
        for (const hitbox of hitboxes(candidate)) {
          const hit = rayBox(start, ray, hitbox.box, Math.min(closestTarget, collision))
          if (hit >= closestTarget || hit >= collision) continue
          closestTarget = hit
          distance = hit
          direction = attackDirection
          target = candidate
          region = hitbox.region
        }
      }
    }
  }

  return {
    origin,
    end: { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance, z: origin.z + direction.z * distance },
    target,
    region,
  }
}

export function applyDamage(player: Pick<Player, 'hp' | 'helmet' | 'vest'>, region: Region, raw: number) {
  const field = region === 'head' ? 'helmet' : region === 'body' ? 'vest' : undefined
  const before = player.hp
  if (field && region !== 'limbs') {
    const absorbed = Math.min(raw * ARMOR[region].absorption, player[field])
    player[field] -= absorbed
    player.hp = Math.max(0, before - (raw - absorbed))
  } else {
    player.hp = Math.max(0, before - raw)
  }
  return before - player.hp
}

