import { DT, movePlayer, type Arena, type Input, type Player, type Snapshot } from '../../packages/game-core/index';

const MAX_PENDING_INPUTS = 30;
const MIN_PREDICTION_STEPS = 8;
const MAX_PREDICTION_STEPS = 15;
const MAX_VIEW_CORRECTION = .7;
const CORRECTION_RATE = 18;

export class GuestMovement {
  private readonly pending: Input[] = [];
  private positionCorrection = { x: 0, y: 0, z: 0 };
  private predictionTime = 0;
  private steps = 0;
  private horizon = MIN_PREDICTION_STEPS;
  private active = false;
  private player?: Player;

  constructor(private readonly arena: Arena) {}

  sample(input: Input): void {
    if (!this.active) return;
    this.pending.push(input);
    if (this.pending.length > MAX_PENDING_INPUTS) this.pending.shift();
    this.advance(input);
  }

  accept(player: Player, state: Pick<Snapshot, 'time' | 'phase'>, options: { reset: boolean; rtt?: number }): void {
    const previous = this.player;
    this.player = { ...player };
    this.active = player.hp > 0 && player.respawnAt === 0 && state.phase !== 'results';
    this.predictionTime = state.time;
    this.steps = 0;
    // Confirmations include travel in both directions and the next snapshot interval.
    this.horizon = Math.max(MIN_PREDICTION_STEPS,
      Math.min(MAX_PREDICTION_STEPS, Math.ceil(((options.rtt ?? 0) / 1000 + .1) / DT)));

    if (options.reset || !this.active) {
      this.pending.length = 0;
      this.clearCorrection();
      return;
    }
    while (this.pending.length && this.pending[0].seq <= player.ack) this.pending.shift();
    for (const input of this.pending) {
      if (this.steps >= this.horizon) break;
      this.advance(input);
    }

    if (previous) {
      const x = previous.x + this.positionCorrection.x - this.player.x;
      const y = previous.y + this.positionCorrection.y - this.player.y;
      const z = previous.z + this.positionCorrection.z - this.player.z;
      const scale = Math.min(1, MAX_VIEW_CORRECTION / (Math.hypot(x, y, z) || 1));
      this.positionCorrection = { x: x * scale, y: y * scale, z: z * scale };
    }
  }

  frame(dt: number): Player | undefined {
    if (!this.player) return;
    const correction = this.positionCorrection;
    const decay = Math.exp(-CORRECTION_RATE * dt);
    correction.x *= decay;
    correction.y *= decay;
    correction.z *= decay;
    return { ...this.player, x: this.player.x + correction.x, y: this.player.y + correction.y, z: this.player.z + correction.z };
  }

  reset(): void {
    this.player = undefined;
    this.active = false;
    this.pending.length = 0;
    this.clearCorrection();
  }

  private advance(input: Input): void {
    if (!this.player || this.steps >= this.horizon) return;
    this.steps++;
    this.predictionTime += DT;
    movePlayer(this.player, input, this.predictionTime, this.arena);
  }

  private clearCorrection(): void {
    this.positionCorrection = { x: 0, y: 0, z: 0 };
  }
}
