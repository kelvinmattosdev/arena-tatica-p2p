import { expect, test } from 'vitest';
import { BODY, Game, traceAttack, type Arena } from '../../packages/game-core/index';
import { TouchAimAssist } from './aim-assist';

const ground = { x: 0, y: -.5, z: 0, w: 80, h: 1, d: 80 };
const wall = { x: 0, y: 1.5, z: -4, w: 3, h: 3, d: .5 };

function setup(boxes = [ground]) {
  const arena: Arena = { boxes, spawns: [{ x: 0, y: 0, z: 0 }, { x: .7, y: 0, z: -8 }] };
  const game = new Game(arena);
  const self = game.addPlayer('self', 'Suporte', '#647650');
  const opponent = game.addPlayer('other', 'Convidado', '#50658b');
  const aim = { yaw: 0, pitch: 0, weapon: 'rifle' as const };
  return { arena, self, opponent, aim };
}

test('puxa com força perceptível ao peito de um oponente próximo, sem saltar na primeira correção', () => {
  const { arena, self, opponent, aim } = setup();
  const startingAim = { ...aim, yaw: -.08 };
  const assist = new TouchAimAssist(arena);
  const assisted = assist.adjust(startingAim, self, [self, opponent], 2, 1 / 60, { hipFire: true });
  expect(assisted?.yaw).toBeGreaterThan(startingAim.yaw);
  expect(assisted?.pitch).toBeLessThan(0);
  const turn = Math.hypot(assisted!.yaw - startingAim.yaw, assisted!.pitch);
  expect(turn).toBeGreaterThan(.014);
  expect(turn).toBeLessThan(.023);

  let orientation = startingAim;
  for (let i = 0; i < 18; i++) {
    orientation = { ...orientation, ...assist.adjust(orientation, self, [opponent], 2, 1 / 60, { hipFire: true }) };
  }
  expect(traceAttack({ ...self, ...orientation }, [opponent], arena).region).toBe('body');
});

test('usa o tempo de quadro para manter a velocidade em telas de 30 e 120 Hz', () => {
  const { arena, self, opponent, aim } = setup();
  const advance = (rate: number) => {
    const assist = new TouchAimAssist(arena);
    let orientation = { ...aim };
    for (let frame = 0; frame < rate / 10; frame++) {
      orientation = { ...orientation, ...assist.adjust(orientation, self, [opponent], 2, 1 / rate) };
    }
    return orientation;
  };
  const slow = advance(30);
  const fast = advance(120);
  expect(slow.yaw).toBeCloseTo(fast.yaw, 4);
  expect(slow.pitch).toBeCloseTo(fast.pitch, 4);
});

test('alinha ao peito por padrão e preserva a altura manual durante a puxada para a cabeça', () => {
  const { arena, self, opponent, aim } = setup();
  opponent.x = 0;
  const pitch = Math.atan2(1.59 - BODY.eye, 8);
  expect(traceAttack({ ...self, ...aim, pitch }, [opponent], arena).region).toBe('head');
  const assist = new TouchAimAssist(arena);
  expect(assist.adjust({ ...aim, pitch }, self, [opponent], 2, 1 / 60)?.pitch).toBeLessThan(pitch);
  expect(assist.adjust({ ...aim, pitch }, self, [opponent], 2, 1 / 60, { verticalOverride: true })).toBeUndefined();

  let orientation = { ...aim, yaw: .08, pitch };
  for (let i = 0; i < 24; i++) {
    orientation = { ...orientation, ...assist.adjust(orientation, self, [opponent], 2, 1 / 60, { verticalOverride: true }) };
  }
  expect(orientation.pitch).toBe(pitch);
  expect(traceAttack({ ...self, ...orientation }, [opponent], arena).region).toBe('head');
});

test('preserva a mira manual com parede, proteção de respawn ou alvo fora do cone', () => {
  const hidden = setup([ground, wall]);
  expect(new TouchAimAssist(hidden.arena).adjust(hidden.aim, hidden.self, [hidden.opponent], 2, 1 / 60)).toBeUndefined();

  const { arena, self, opponent, aim } = setup();
  const assist = new TouchAimAssist(arena);
  expect(assist.adjust(aim, self, [opponent], .1, 1 / 60)).toBeUndefined();
  expect(assist.adjust({ ...aim, yaw: -.5 }, self, [opponent], 2, 1 / 60)).toBeUndefined();
  expect(assist.adjust({ ...aim, weapon: 'knife' }, self, [opponent], 2, 1 / 60)).toBeUndefined();
});

test('acompanha um alvo lateral em movimento e usa alcance menor sem zoom', () => {
  const { arena, self, opponent, aim } = setup();
  const assist = new TouchAimAssist(arena);
  let orientation = aim;
  for (let i = 0; i < 30; i++) {
    opponent.x += .06;
    orientation = { ...orientation, ...assist.adjust(orientation, self, [opponent], 2, 1 / 60, { hipFire: true }) };
  }
  const expectedYaw = Math.atan2(opponent.x, -opponent.z);
  expect(orientation.yaw).toBeGreaterThan(.20);
  expect(expectedYaw - orientation.yaw).toBeLessThan(.06);

  opponent.z = -20;
  opponent.x = .7;
  expect(assist.adjust(aim, self, [opponent], 2, 1 / 60, { hipFire: true })).toBeUndefined();
  expect(assist.adjust(aim, self, [opponent], 2, 1 / 60)).toBeDefined();
});
