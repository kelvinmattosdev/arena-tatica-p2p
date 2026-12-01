import { describe, expect, test } from 'vitest';
import { freshInput, Game, type Arena } from '../../packages/game-core/index';
import { GuestMovement } from './guest-movement';

function fixture() {
  const arena: Arena = {
    boxes: [{ x: 0, y: -.5, z: 0, w: 30, h: 1, d: 30 }],
    spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }],
  };
  const game = new Game(arena);
  const player = game.addPlayer('guest', 'Convidado', '#65778a');
  game.step();
  const movement = new GuestMovement(arena);
  movement.accept(player, game.snapshot(), { reset: true });
  return { game, movement, player };
}

describe('predição de movimento do convidado', () => {
  test('limita o avanço visual quando os estados do anfitrião param de chegar', () => {
    const { movement } = fixture();
    for (let seq = 1; seq <= 12; seq++) movement.sample({ ...freshInput(), seq, x: 1, run: true });
    const firstPosition = movement.frame(0)!.x;
    expect(firstPosition).toBeGreaterThan(.8);
    expect(firstPosition).toBeLessThan(1.5);
    for (let seq = 13; seq <= 70; seq++) movement.sample({ ...freshInput(), seq, x: 1, run: true });
    expect(movement.frame(0)!.x).toBe(firstPosition);
  });

  test('amortece a correção quando um único estado confirma várias entradas', () => {
    const { game, movement, player } = fixture();
    for (let seq = 1; seq <= 4; seq++) movement.sample({ ...freshInput(), seq, x: 1 });
    const before = movement.frame(0)!.x;
    game.receiveInput(player.id, { ...freshInput(), seq: 4, x: 1 });
    game.step();
    movement.accept(player, game.snapshot(), { reset: false });

    expect(movement.frame(0)!.x).toBeCloseTo(before);
    expect(movement.frame(1 / 60)!.x).toBeGreaterThan(player.x);
    expect(movement.frame(.3)!.x).toBeCloseTo(player.x, 2);
  });

  test('pula antes da resposta e descarta entradas anteriores ao reaparecimento', () => {
    const { game, movement, player } = fixture();
    movement.sample({ ...freshInput(), seq: 1, jump: 1 });
    expect(movement.frame(0)!.y).toBeGreaterThan(.1);

    const respawned = { ...player, x: 6, y: 0, jump: 1 };
    movement.accept(respawned, game.snapshot(), { reset: true });
    expect(movement.frame(0)).toMatchObject({ x: 6, y: 0 });
    movement.accept(respawned, game.snapshot(), { reset: false });
    expect(movement.frame(0)).toMatchObject({ x: 6, y: 0 });
  });
});
