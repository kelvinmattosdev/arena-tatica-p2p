import { BODY, traceAttack, type Arena, type Input, type Player } from '../../packages/game-core/index';

const AIMED_RANGE = 26;
const HIP_FIRE_RANGE = 18;
const CLOSE_DISTANCE = 12;
const CHEST_HEIGHT = BODY.standing * .66;

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function pullFraction(angle: number, maxRate: number, response: number, elapsed: number): number {
  const transition = maxRate / response;
  if (angle <= transition) return 1 - Math.exp(-response * elapsed);

  const timeAtMaxRate = (angle - transition) / maxRate;
  if (elapsed <= timeAtMaxRate) return maxRate * elapsed / angle;
  return 1 - transition * Math.exp(-response * (elapsed - timeAtMaxRate)) / angle;
}

export class TouchAimAssist {
  private targetId?: string;

  constructor(private readonly arena: Arena) {}

  adjust(
    aim: Pick<Input, 'weapon' | 'yaw' | 'pitch'>,
    self: Player,
    players: readonly Player[],
    time: number,
    dt: number,
    { verticalOverride = false, hipFire = false } = {},
  ): { yaw: number; pitch: number } | undefined {
    if (aim.weapon === 'knife' || self.hp <= 0 || dt <= 0) {
      this.reset();
      return;
    }
    const targets = players.filter(player => player.id !== self.id);
    const eyeY = self.y + (self.crouched ? BODY.crouchEye : BODY.eye);
    const shooter = { ...self, weapon: aim.weapon, yaw: aim.yaw, pitch: aim.pitch };
    const maxDistance = hipFire ? HIP_FIRE_RANGE : AIMED_RANGE;
    let best: { target: Player; yawError: number; pitchError: number; closeness: number; score: number } | undefined;

    for (const target of targets) {
      if (target.hp <= 0 || target.protectedUntil > time) continue;
      const x = target.x - self.x;
      const z = target.z - self.z;
      const chest = target.crouched ? CHEST_HEIGHT * BODY.crouching / BODY.standing : CHEST_HEIGHT;
      const y = target.y + chest - eyeY;
      const distance = Math.hypot(x, y, z);
      if (!(distance > 0 && distance <= maxDistance)) continue;
      const yaw = Math.atan2(x, -z);
      const pitch = Math.atan2(y, Math.hypot(x, z));
      const yawError = wrapAngle(yaw - aim.yaw);
      const pitchError = pitch - aim.pitch;
      const angle = Math.hypot(yawError * Math.cos(aim.pitch), pitchError);
      const closeness = Math.min(1, (maxDistance - distance) / (maxDistance - CLOSE_DISTANCE));
      const acquisition = .12 + closeness * .15 + Math.max(0, (4 - distance) / 4) * .16;
      const score = angle * (target.id === this.targetId ? .72 : 1);
      if (!(angle <= acquisition && (!best || score < best.score))) continue;
      if (traceAttack({ ...shooter, yaw, pitch }, targets, this.arena).target !== target) continue;
      best = { target, yawError, pitchError, closeness, score };
    }

    if (!best) {
      this.reset();
      return;
    }
    this.targetId = best.target.id;
    // A manual lift takes precedence over the automatic chest alignment.
    if (verticalOverride && traceAttack(shooter, targets, this.arena).region === 'head') return;
    const pitchError = verticalOverride ? 0 : best.pitchError;
    const angle = Math.hypot(best.yawError * Math.cos(aim.pitch), pitchError);
    if (angle < .0001) return;
    const factor = pullFraction(angle, .40 + best.closeness * .95, 7 + best.closeness * 14, Math.min(.05, dt));
    return {
      yaw: wrapAngle(aim.yaw + best.yawError * factor),
      pitch: verticalOverride ? aim.pitch : Math.max(-1.48, Math.min(1.48, aim.pitch + pitchError * factor)),
    };
  }

  reset(): void {
    this.targetId = undefined;
  }
}
