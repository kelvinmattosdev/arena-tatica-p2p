import { describe, expect, test } from 'vitest'
import { applyDamage, arena, BODY, Game, freshInput, TIMING, TICK_RATE, WEAPON_HANDLING, WEAPONS, weaponSpread } from './index'
import type { Arena, Input, Weapon } from './index'

const ground = { x: 0, y: -0.5, z: 0, w: 100, h: 1, d: 100 }
const openArena: Arena = { boxes: [ground], spawns: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -8 }] }

function step(game: Game, duration: number) {
  for (let tick = 0; tick < Math.round(duration * TICK_RATE); tick++) game.step()
}

function controller(game: Game, id: string) {
  let seq = 0
  let input = freshInput()
  return (changes: Partial<Input>, count = 1) => {
    input = { ...input, ...changes }
    for (let i = 0; i < count; i++) {
      expect(game.receiveInput(id, { ...input, seq: ++seq })).toBe(true)
      game.step()
    }
  }
}

function fixture(map = openArena) {
  const game = new Game(map)
  const player = game.addPlayer('local', 'Teste', '#123456')
  const send = controller(game, player.id)
  step(game, 1.1)
  return { game, player, send }
}

function fight(map = openArena) {
  const { game, player, send } = fixture(map)
  const opponent = game.addPlayer('remote', 'Alvo', '#654321')
  step(game, TIMING.countdown + 1.1)
  return { game, player, opponent, send }
}

describe('autoridade de movimento', () => {
  test.each<[Weapon, number]>([['knife', 4], ['pistol', 3.4], ['rifle', 3]])('normaliza diagonal e limita caminhada com %s', (weapon, speed) => {
    const { player, send } = fixture()
    send({ x: 1, z: 1, weapon }, 30)
    expect(Math.hypot(player.x, player.z)).toBeCloseTo(speed, 8)
  })

  test('prioriza agachamento, mira e corrida pela regra da arma', () => {
    const { player, send } = fixture()
    send({ z: 1, crouch: true, weapon: 'knife' }, 30)
    expect(player.z).toBeCloseTo(-2.2)
    send({ z: 1, crouch: false, aim: true, run: true, weapon: 'pistol' }, 30)
    expect(player.z).toBeCloseTo(-4.58)
    expect(player.running).toBe(false)
    send({ aim: true, crouch: true, weapon: 'rifle' }, 30)
    expect(player.z).toBeCloseTo(-5.38)
  })

  test('neutraliza fluxo interrompido, valida números e recusa repetição', () => {
    const { game, player, send } = fixture()
    send({ x: 1, weapon: 'knife' })
    step(game, 1)
    expect(player.x).toBeCloseTo(4 * 7 / 30)
    expect(game.receiveInput('local', { ...freshInput(), seq: 1 })).toBe(false)
    expect(game.receiveInput('local', { ...freshInput(), seq: 2, x: NaN })).toBe(false)
    expect(game.receiveInput('local', { ...freshInput(), seq: 2, x: 2 })).toBe(false)
    expect(game.receiveInput('local', { ...freshInput(), seq: 2, dash: -1 })).toBe(false)
    expect(game.receiveInput('wrong', { ...freshInput(), seq: 2 })).toBe(false)
    expect(game.receiveInput('local', { ...freshInput(), seq: 2, hp: 1000 })).toBe(true)
    game.step()
    expect(player.hp).toBe(200)
  })

  test('completa o pulo livre em 16 ticks com ápice de aproximadamente 0,82 unidade', () => {
    const { player, send } = fixture()
    let peak = 0
    for (let tick = 1; tick <= 16; tick++) {
      send({ jump: 1 })
      peak = Math.max(peak, player.y)
      expect(player.grounded).toBe(tick === 16)
    }
    expect(peak).toBeCloseTo(0.82, 2)
  })

  test('pula uma vez com o botão mantido e colide com teto', () => {
    const ceiling = { x: 0, y: 2.25, z: 0, w: 6, h: 0.3, d: 6 }
    const { player, send } = fixture({ ...openArena, boxes: [ground, ceiling] })
    const heights = []
    for (let tick = 0; tick < 30; tick++) {
      send({ jump: 1 })
      heights.push(player.y)
    }
    expect(Math.max(...heights)).toBeCloseTo(2.1 - BODY.standing)
    expect(player.y).toBe(0)
    send({ jump: 1 }, 10)
    expect(player.y).toBe(0)
  })

  test('não deixa levantar sob a cobertura e desliza com direção capturada', () => {
    const cover = { x: 0, y: 1.6, z: -2.35, w: 3, h: 0.4, d: 1.3 }
    const { player, send, game } = fixture({ ...openArena, boxes: [ground, cover] })
    send({ z: 1, run: true, weapon: 'knife' }, 7)
    const start = player.z
    send({ dash: 1, aim: true })
    expect(start - player.z).toBeCloseTo(8.4 / 30)
    expect(player.aiming).toBe(false)
    const firstDash = player.dashUntil
    send({ yaw: Math.PI / 2, crouch: false, aim: false, jump: 1 })
    expect(player.x).toBeCloseTo(0)
    expect(player.crouched).toBe(true)
    expect(player.grounded).toBe(true)
    expect(player.dashUntil).toBe(firstDash)
    send({ yaw: 0, crouch: true }, 60)
    expect(player.dashUntil).toBe(0)
    expect(game.time).toBeGreaterThan(firstDash)
  })

  test('exige corrida e permite um novo deslize assim que o anterior termina', () => {
    const { player, send, game } = fixture()
    send({ dash: 1, weapon: 'knife', z: 1 })
    expect(player.dashUntil).toBe(0)
    send({ dash: 2, run: true, z: 0 })
    expect(player.dashUntil).toBe(0)
    send({ dash: 3, z: 1 })
    const first = player.dashUntil
    expect(first).toBeCloseTo(game.time + TIMING.dashLength)
    expect(player.running).toBe(false)
    send({ dash: 4 }, Math.ceil(TIMING.dashLength * TICK_RATE) - 1)
    expect(player.dashUntil).toBe(first)
    expect(game.time).toBeLessThan(first)
    send({ dash: 5 })
    expect(player.dashUntil).toBeCloseTo(game.time + TIMING.dashLength)
  })

  test('interrompe o deslize no pulo e só aceita nova tentativa depois de pousar', () => {
    const { player, send, game } = fixture()
    send({ weapon: 'knife', run: true, z: 1, dash: 1 })
    const originalEnd = player.dashUntil
    expect(originalEnd).toBeGreaterThan(game.time)
    send({ jump: 1, dash: 2 })
    expect(player.dashUntil).toBe(0)
    expect(player.grounded).toBe(false)
    expect(player.y).toBeGreaterThan(0)
    send({ dash: 3 }, 15)
    expect(player.grounded).toBe(true)
    expect(player.y).toBe(0)
    expect(player.dashUntil).toBe(0)
    send({ dash: 4 })
    expect(game.time).toBeLessThan(originalEnd)
    expect(player.dashUntil).toBeCloseTo(game.time + TIMING.dashLength)
  })

  test('interrompe o deslize quando perde contato com a plataforma', () => {
    const platform = { x: 0, y: 0.5, z: 0, w: 2, h: 1, d: 1.6 }
    const { player, send } = fixture({ boxes: [ground, platform], spawns: [{ x: 0, y: 1, z: -0.95 }] })
    expect(player.grounded).toBe(true)
    send({ weapon: 'knife', run: true, z: 1, dash: 1 })
    expect(player.z).toBeCloseTo(-1.23)
    expect(player.grounded).toBe(false)
    expect(player.dashUntil).toBe(0)
  })

  test('permite subir pelas rampas e atravessar para pisos superiores', () => {
    const { player, send } = fixture(arena)
    const ramp = arena.ramps?.find(candidate => candidate.axis === 'x' && candidate.sign === 1)
    expect(ramp).toBeDefined()
    if (!ramp) return
    // O primeiro piso acessível é contíguo ao lado alto da rampa do quadrante.
    player.x = ramp.x - ramp.w / 2 - 0.1
    player.z = ramp.z
    player.y = ramp.base
    send({ x: 1, weapon: 'knife' }, 49)
    expect(player.y).toBeCloseTo(ramp.top, 5)
    expect(player.x).toBeGreaterThan(ramp.x + ramp.w / 2)
    send({ x: -1, weapon: 'knife' }, 51)
    expect(player.y).toBeCloseTo(ramp.base, 5)
  })

  test('fecha quatro lados e cantos mesmo pulando, correndo ou deslizando', () => {
    const { player, send } = fixture(arena)
    for (const [x, z, ix, iz] of [
      [23.3, 0, 1, 0], [-23.3, 0, -1, 0], [0, 15.3, 0, -1], [0, -15.3, 0, 1],
      [23.3, 15.3, 1, -1], [-23.3, -15.3, -1, 1],
    ]) {
      Object.assign(player, { x, z, y: 0, vy: 0, grounded: true, dashUntil: 0, running: false })
      send({ x: ix, z: iz, run: true, crouch: false, weapon: 'knife' }, 8)
      send({ dash: player.dash + 1 }, 20)
      send({ crouch: false, jump: player.jump + 1 }, 30)
      expect(Math.abs(player.x)).toBeLessThanOrEqual(24 - BODY.radius + 0.001)
      expect(Math.abs(player.z)).toBeLessThanOrEqual(16 - BODY.radius + 0.001)
      expect(player.y).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('combate autoritativo', () => {
  test('absorve impacto parcial e transfere o excesso para a vida no mesmo tiro', () => {
    const torso = { hp: 200, vest: 150, helmet: 100 }
    expect(applyDamage(torso, 'body', 100)).toBe(20)
    expect(torso).toEqual({ hp: 180, vest: 70, helmet: 100 })
    expect(applyDamage(torso, 'body', 100)).toBe(30)
    expect(torso).toEqual({ hp: 150, vest: 0, helmet: 100 })
    const head = { hp: 200, vest: 150, helmet: 100 }
    expect(applyDamage(head, 'head', 220)).toBe(120)
    expect(head).toEqual({ hp: 80, vest: 150, helmet: 0 })
    expect(applyDamage(head, 'limbs', 40)).toBe(40)
    expect(head.vest).toBe(150)
  })

  test('reconhece hitbox, cadência e eliminação única; restaura o alvo ao renascer', () => {
    const { game, player, opponent, send } = fight()
    send({ weapon: 'pistol', attack: 1, fire: true })
    expect(opponent.hp).toBe(80)
    expect(player.ammo.pistol).toBe(6)
    send({ attack: 2 })
    expect(player.ammo.pistol).toBe(6)
    send({ fire: true }, 12)
    expect(player.ammo.pistol).toBe(6)
    send({ attack: 3 })
    expect(opponent.hp).toBe(0)
    expect(player.kills).toBe(1)
    expect(opponent.deaths).toBe(1)
    send({ attack: 4 }, 25)
    expect(player.kills).toBe(1)
    step(game, TIMING.respawn)
    expect(opponent.hp).toBe(200)
    expect(opponent.helmet).toBe(100)
    expect(opponent.vest).toBe(150)
    expect(opponent.ammo.rifle).toBe(30)
    expect(opponent.protectedUntil).toBeGreaterThan(game.time)
  })

  test('membros e tronco usam zonas distintas, com hitboxes adaptadas à postura', () => {
    const { player, opponent, send, game } = fight()
    send({ weapon: 'pistol', pitch: Math.atan2(1.06 - BODY.eye, 8), attack: 1 })
    expect(opponent.hp).toBe(186)
    expect(opponent.vest).toBe(94)
    step(game, 0.4)
    player.x = 0.325
    send({ pitch: Math.atan2(1.02 - BODY.eye, 8), attack: 2 })
    expect(opponent.hp).toBe(146)
    expect(opponent.vest).toBe(94)
    step(game, 0.4)
    player.x = 0
    const targetInput = controller(game, opponent.id)
    targetInput({ crouch: true })
    send({ attack: 3, pitch: 0 })
    expect(opponent.hp).toBe(146)
  })

  test('informa o alvo, a região do golpe final e a sequência de eliminações', () => {
    const { game, player, opponent, send } = fight()
    const eliminate = (attack: number, streak: number) => {
      Object.assign(player, { x: 0, y: 0, z: 0 })
      Object.assign(opponent, { x: 0, y: 0, z: -8, hp: 1 })
      send({ weapon: 'pistol', yaw: 0, pitch: Math.atan2(1.59 - BODY.eye, 8), attack })
      expect(game.snapshot().events.at(-1)).toMatchObject({
        type: 'kill', playerId: player.id, targetId: opponent.id, targetName: 'Alvo', region: 'head', streak,
      })
    }
    for (let streak = 1; streak <= 6; streak++) {
      eliminate(streak, streak)
      step(game, TIMING.respawn + TIMING.protection + .1)
    }
    step(game, TIMING.multiKill)
    eliminate(7, 1)
  })

  test('paredes interrompem a linha e a faca não acerta fora do alcance', () => {
    const wall = { x: 0, y: 1.2, z: -3, w: 4, h: 2.4, d: 0.4 }
    const blocked = fight({ ...openArena, boxes: [ground, wall] })
    blocked.send({ weapon: 'rifle', fire: true, attack: 1 }, 20)
    expect(blocked.opponent.hp).toBe(200)
    expect(blocked.game.snapshot().events.some(event => event.type === 'shot')).toBe(true)
    const open = fight()
    open.send({ weapon: 'knife', attack: 1 })
    expect(open.opponent.hp).toBe(200)
    open.opponent.z = -1
    step(open.game, 0.7)
    open.send({ attack: 2 })
    expect(open.opponent.hp).toBe(140)
  })

  test('respeita alcance e proteção, que acaba quando o protegido ataca', () => {
    const { game, player, opponent, send } = fight()
    opponent.z = -46
    send({ weapon: 'pistol', attack: 1 })
    expect(opponent.hp).toBe(200)
    step(game, .5)
    opponent.z = -3
    opponent.protectedUntil = game.time + 1
    send({ attack: 2 })
    expect(opponent.hp).toBe(200)
    const respond = controller(game, opponent.id)
    respond({ weapon: 'pistol', yaw: Math.PI, attack: 1 })
    expect(opponent.protectedUntil).toBe(0)
    expect(player.hp).toBe(80)
    step(game, .4)
    send({ attack: 3 })
    expect(opponent.hp).toBe(80)
  })

  test('recarrega o rifle vazio, cancela na troca e retoma ao equipar o rifle vazio', () => {
    const { game, player, send } = fixture()
    send({ weapon: 'rifle', fire: true }, 120)
    expect(player.ammo.rifle).toBe(0)
    const eventCount = game.snapshot().events.filter(event => event.type === 'shot').length
    expect(player.reloadUntil).toBeGreaterThan(game.time)
    send({ weapon: 'knife', fire: false })
    expect(player.reloadUntil).toBe(0)
    send({ weapon: 'rifle', fire: true }, 40)
    expect(game.snapshot().events.filter(event => event.type === 'shot').length).toBeLessThanOrEqual(eventCount)
    send({ fire: false }, 30)
    expect(player.ammo.rifle).toBe(WEAPONS.rifle.magazine)
  })

  test('recarrega a pistola depois do último disparo mesmo sem manter o gatilho', () => {
    const { game, player, send } = fixture()
    for (let attack = 1; attack <= WEAPONS.pistol.magazine; attack++) {
      send({ weapon: 'pistol', attack })
      if (attack < WEAPONS.pistol.magazine) step(game, WEAPONS.pistol.interval)
    }
    expect(player.ammo.pistol).toBe(0)
    expect(player.reloadUntil).toBeCloseTo(game.time + WEAPONS.pistol.reload)
    step(game, WEAPONS.pistol.reload)
    expect(player.ammo.pistol).toBe(WEAPONS.pistol.magazine)
    expect(player.reloadUntil).toBe(0)
  })

  test('aquece e acumula recuo somente em disparos aceitos, até os limites do rifle', () => {
    const { game, player, send } = fixture()
    const profile = WEAPON_HANDLING.rifle
    send({ attack: 1, fire: true })
    const first = game.snapshot().events.find(event => event.type === 'shot')!
    expect(first).toMatchObject({ time: game.time, weaponHeat: profile.heatPerShot, recoilPitch: profile.recoilPerShot })
    expect(first.end?.x).toBe(0)
    expect(first.end?.y).toBeCloseTo(BODY.eye, 8)
    send({ attack: 2 })
    expect(player.ammo.rifle).toBe(29)
    expect(player.weaponHeat).toBe(profile.heatPerShot)
    expect(player.recoilPitch).toBe(profile.recoilPerShot)

    send({}, 43)
    expect(player.weaponHeat).toBe(1)
    expect(player.recoilPitch).toBe(profile.maxRecoil)
    const shots = game.snapshot().events.filter(event => event.type === 'shot')
    const later = shots.at(-1)!
    expect(later.recoilPitch).toBe(profile.maxRecoil)
    expect(later.end!.y).toBeGreaterThan(later.origin!.y)
  })

  test('dispersa a rajada quente com direções variadas, limitadas e reproduzíveis', () => {
    const first = fixture()
    const second = fixture()
    for (const { send } of [first, second]) send({ fire: true, aim: true }, 52)
    const shots = first.game.snapshot().events.filter(event => event.type === 'shot')
    expect(shots).toEqual(second.game.snapshot().events.filter(event => event.type === 'shot'))
    const lateralAngles = shots.map(event => Math.atan2(event.end!.x - event.origin!.x, event.origin!.z - event.end!.z))
    expect(lateralAngles[0]).toBe(0)
    expect(Math.max(...lateralAngles.map(Math.abs))).toBeGreaterThan(.025)
    expect(Math.max(...lateralAngles.map(Math.abs))).toBeLessThanOrEqual(weaponSpread('rifle', 1, true))
    expect(weaponSpread('rifle', .75, true)).toBeLessThan(weaponSpread('rifle', .75, false))
  })

  test('conserva calor ao trocar de arma e recupera a precisão com o tempo', () => {
    const { game, player, send } = fixture()
    send({ fire: true }, 25)
    const heat = player.weaponHeat
    const recoil = player.recoilPitch
    expect(heat).toBeGreaterThan(.6)
    send({ fire: false, weapon: 'pistol' })
    expect(player.weaponHeat).toBe(0)
    expect(player.recoilPitch).toBe(0)
    send({ weapon: 'knife' })
    expect(player.weaponHeat).toBe(0)
    expect(player.recoilPitch).toBe(0)
    send({ weapon: 'rifle' })
    expect(player.weaponHeat).toBe(heat)
    expect(player.recoilPitch).toBe(recoil)
    send({}, 20)
    expect(player.weaponHeat).toBeLessThan(heat)
    expect(player.recoilPitch).toBe(0)
    send({}, 75)
    expect(player.weaponHeat).toBe(0)
    send({ attack: 1 })
    const coldShot = game.snapshot().events.find(event => event.type === 'shot')!
    expect(coldShot.end?.x).toBe(0)
    expect(coldShot.end?.y).toBeCloseTo(BODY.eye, 8)
  })

  test('transição 180s e resultado empatado duram até o reinício', () => {
    const { game } = fight()
    const initialEnds = game.phaseEnds
    expect(game.phase).toBe('playing')
    expect(initialEnds).toBeCloseTo(1.1 + TIMING.countdown + TIMING.round)
    step(game, initialEnds - game.time)
    expect(game.phase).toBe('results')
    expect(game.snapshot().winners).toEqual(['local', 'remote'])
    game.removePlayer('remote')
    step(game, TIMING.results)
    expect(game.phase).toBe('warmup')
  })

  test('reproduz snapshots para o mesmo fluxo e escolhe vencedor por mortes', () => {
    const first = fight()
    const second = fight()
    for (const { game, send, player, opponent } of [first, second]) {
      send({ weapon: 'knife', z: -0.6 }, 42)
      player.kills = 9
      opponent.kills = 9
      opponent.deaths = 2
      step(game, game.phaseEnds - game.time)
    }
    expect(first.game.snapshot()).toEqual(second.game.snapshot())
    expect(first.game.snapshot().winners).toEqual(['local'])
  })

  test('termina no décimo abate e bloqueia ataques de mortos', () => {
    const { game, player, opponent, send } = fight()
    player.kills = 9
    opponent.hp = 30
    opponent.helmet = 0
    send({ weapon: 'pistol', attack: 1 })
    expect(game.phase).toBe('results')
    expect(game.snapshot().winners).toEqual([player.id])
    const opponentSend = controller(game, opponent.id)
    opponentSend({ weapon: 'rifle', fire: true, attack: 1 }, 10)
    expect(opponent.ammo.rifle).toBe(30)
  })

  test('usa oito pontos livres e recupera queda fora da geometria', () => {
    const { game, player } = fixture(arena)
    expect(arena.spawns).toHaveLength(8)
    for (const spawn of arena.spawns) {
      const hit = arena.boxes.some(box => Math.abs(spawn.x - box.x) < box.w / 2 + BODY.radius
        && Math.abs(spawn.z - box.z) < box.d / 2 + BODY.radius && box.y + box.h / 2 > spawn.y
        && box.y - box.h / 2 < spawn.y + BODY.standing)
      expect(hit).toBe(false)
    }
    player.y = -10
    game.step()
    expect(player.y).toBeGreaterThanOrEqual(0)
  })
})
