import { BODY, DT, MOVEMENT, TIMING, WEAPONS } from './rules'
import type { Arena, Box, Input, Player, Ramp } from './types'

const EPSILON = 0.00001

const boxBottom = (box: Box) => box.y - box.h / 2
const boxTop = (box: Box) => box.y + box.h / 2

function withinFootprint(box: Pick<Box, 'x' | 'z' | 'w' | 'd'>, x: number, z: number, margin = 0) {
  return Math.abs(box.x - x) < box.w / 2 + margin - EPSILON
    && Math.abs(box.z - z) < box.d / 2 + margin - EPSILON
}

export function rampHeight(ramp: Ramp, x: number, z: number): number {
  const offset = ramp.axis === 'x' ? (x - ramp.x) / ramp.w : (z - ramp.z) / ramp.d
  const progress = Math.min(1, Math.max(0, 0.5 + offset * ramp.sign))
  return ramp.base + (ramp.top - ramp.base) * progress
}

function canFit(arena: Arena, x: number, y: number, z: number, height: number) {
  return !arena.boxes.some(box => withinFootprint(box, x, z, BODY.radius)
    && y < boxTop(box) - EPSILON && y + height > boxBottom(box) + EPSILON)
    && !arena.ramps?.some(ramp => withinFootprint(ramp, x, z)
      && y < rampHeight(ramp, x, z) - EPSILON && y + height > ramp.base + EPSILON)
}

function walkableSurface(arena: Arena, x: number, z: number, maxY: number) {
  let highest = -Infinity
  for (const box of arena.boxes) {
    const top = boxTop(box)
    if (top <= maxY + EPSILON && top > highest && withinFootprint(box, x, z, BODY.radius)) highest = top
  }
  for (const ramp of arena.ramps ?? []) {
    const top = rampHeight(ramp, x, z)
    if (top <= maxY + EPSILON && top > highest && withinFootprint(ramp, x, z)) highest = top
  }
  return highest
}

function moveHorizontal(player: Player, arena: Arena, height: number, dx: number, dz: number) {
  function tryMove(x: number, z: number) {
    const surface = player.grounded ? walkableSurface(arena, x, z, player.y + MOVEMENT.step) : -Infinity
    const y = Math.max(surface, player.y)
    if (canFit(arena, x, y, z, height)) {
      player.x = x
      player.z = z
      player.y = y
    }
  }

  const divisions = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.09))
  for (let step = 0; step < divisions; step++) {
    tryMove(player.x + dx / divisions, player.z)
    tryMove(player.x, player.z + dz / divisions)
  }
}

function moveVertical(player: Player, arena: Arena, height: number, dt: number) {
  const landing = walkableSurface(arena, player.x, player.z, player.y)
  const stepDown = player.grounded ? MOVEMENT.step : 0
  player.vy = Math.max(-MOVEMENT.maxFall, player.vy - MOVEMENT.gravity * dt)
  let target = player.y + player.vy * dt

  if (player.vy <= 0 && target <= landing + stepDown + EPSILON) {
    player.y = landing
    player.vy = 0
    player.grounded = true
    return
  }

  if (player.vy > 0) {
    for (const box of arena.boxes) {
      const limit = boxBottom(box) - height
      if (limit < player.y - EPSILON || limit > target || !withinFootprint(box, player.x, player.z, BODY.radius)) continue
      target = limit
      player.vy = 0
    }
  }

  player.y = target
  player.grounded = false
}

export function movePlayer(player: Player, input: Input, time: number, arena: Arena, dt = DT) {
  const newJump = input.jump > player.jump
  const newDash = input.dash > player.dash
  player.jump = Math.max(player.jump, input.jump)
  player.dash = Math.max(player.dash, input.dash)
  player.yaw = input.yaw
  player.pitch = input.pitch
  player.weapon = input.weapon
  if (player.hp <= 0) return

  const normalization = Math.max(1, Math.hypot(input.x, input.z))
  const sin = Math.sin(player.yaw)
  const cos = Math.cos(player.yaw)
  const dx = (input.x * cos + input.z * sin) / normalization
  const dz = (input.x * sin - input.z * cos) / normalization

  const magnitude = Math.hypot(dx, dz)
  const canStand = canFit(arena, player.x, player.y, player.z, BODY.standing)
  const aiming = input.aim && player.weapon !== 'knife'
  const wantsRun = input.run && !input.crouch && canStand && !aiming && magnitude > EPSILON
  const jumping = newJump && player.grounded && !input.crouch && canStand

  if (time >= player.dashUntil || jumping) player.dashUntil = 0
  if (jumping) {
    player.vy = MOVEMENT.jump
    player.grounded = false
  }
  if (newDash && wantsRun && player.grounded && player.dashUntil === 0) {
    player.dashX = dx / magnitude
    player.dashZ = dz / magnitude
    player.dashWeapon = player.weapon
    player.dashUntil = time + TIMING.dashLength
  }

  const sliding = time < player.dashUntil
  player.crouched = sliding || input.crouch || !canStand
  player.aiming = !sliding && aiming
  player.running = !sliding && wantsRun

  const walk = MOVEMENT.walk * WEAPONS[player.weapon].movement
  let speed = walk
  if (player.running) speed *= MOVEMENT.run
  if (player.crouched) speed *= MOVEMENT.crouch
  if (player.aiming) speed = Math.min(speed, player.weapon === 'pistol' ? walk * 0.7 : MOVEMENT.walk * 0.2)

  const height = player.crouched ? BODY.crouching : BODY.standing
  if (sliding) {
    const remaining = (player.dashUntil - time) / TIMING.dashLength
    const dashWalk = MOVEMENT.walk * WEAPONS[player.dashWeapon].movement
    const dashSpeed = dashWalk * (1 + remaining * (MOVEMENT.run * MOVEMENT.dash - 1))
    moveHorizontal(player, arena, height, player.dashX * dashSpeed * dt, player.dashZ * dashSpeed * dt)
  } else {
    moveHorizontal(player, arena, height, dx * speed * dt, dz * speed * dt)
  }
  moveVertical(player, arena, height, dt)
  if (!player.grounded) player.dashUntil = 0
}
