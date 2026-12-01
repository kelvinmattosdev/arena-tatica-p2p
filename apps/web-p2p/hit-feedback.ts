import type { ArenaView, VisualPlayer } from '../../packages/game-client/index';
import { BODY, type GameEvent, type Point } from '../../packages/game-core/index';

const DAMAGE_LIFETIME = 850;
const CRITICAL_LIFETIME = 300;
const MAX_NUMBERS = 12;
const damageFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

type DamageNumber = {
  element: HTMLSpanElement;
  targetId?: string;
  aboveTarget?: Point;
  impact?: Point;
  anchor?: Point;
  started: number;
  drift: number;
};

function above(player: Pick<VisualPlayer, 'x' | 'y' | 'z' | 'crouched'>): Point {
  return { x: player.x, y: player.y + (player.crouched ? BODY.crouching : BODY.standing), z: player.z };
}

export class HitFeedback {
  private readonly numbers: DamageNumber[] = [];
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private criticalUntil = 0;
  private criticalPulse?: HTMLSpanElement;

  constructor(private readonly layer: HTMLElement, private readonly crosshair: HTMLElement) {}

  show(event: GameEvent, target: VisualPlayer | undefined, now: number): void {
    const { damage, region = 'body' } = event;
    if (event.type !== 'hit' || damage === undefined || !Number.isFinite(damage) || damage <= 0) return;

    const critical = region === 'head';
    if (critical) this.showCritical(now);

    const element = document.createElement('span');
    element.className = critical ? 'damage-number critical' : 'damage-number';
    element.dataset.region = region;
    element.textContent = damageFormat.format(damage);
    element.hidden = true;
    this.layer.append(element);
    if (this.numbers.length >= MAX_NUMBERS) this.numbers.shift()?.element.remove();
    this.numbers.push({
      element, targetId: event.targetId, aboveTarget: target && above(target), impact: event.end,
      started: now, drift: (event.id % 3 - 1) * 16,
    });
  }

  render(now: number, view: ArenaView, targets: readonly VisualPlayer[]): void {
    if (this.criticalPulse && now >= this.criticalUntil) this.clearCritical();
    if (!this.numbers.length) return;

    const width = this.layer.clientWidth;
    const height = this.layer.clientHeight;
    const animate = !this.reducedMotion.matches;
    for (let index = this.numbers.length - 1; index >= 0; index--) {
      const number = this.numbers[index];
      const progress = Math.max(0, now - number.started) / DAMAGE_LIFETIME;
      if (progress >= 1) {
        number.element.remove();
        this.numbers.splice(index, 1);
        continue;
      }

      if (!number.anchor) {
        const target = targets.find(player => player.id === number.targetId);
        const origin = target ? above(target) : number.aboveTarget;
        number.anchor = origin && view.project(origin) ? origin : number.impact ?? origin;
      }

      const position = number.anchor && view.project(number.anchor);
      number.element.hidden = !position;
      if (!position) continue;

      const float = animate ? 1 - (1 - progress) ** 2 : 0;
      const x = position.x * width + number.drift * (.28 + float);
      const y = position.y * height - float * 44;
      const pop = animate ? 1 + Math.max(0, .18 - progress * 1.5) : 1;
      number.element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${pop})`;
      number.element.style.opacity = String(Math.min(1, (1 - progress) * 1.65));
    }
  }

  clear(): void {
    this.numbers.length = 0;
    this.layer.replaceChildren();
    this.clearCritical();
  }

  private showCritical(now: number): void {
    this.criticalPulse?.remove();
    this.criticalPulse = document.createElement('span');
    this.criticalPulse.className = 'crosshair-critical-pulse';
    this.criticalUntil = now + CRITICAL_LIFETIME;
    this.crosshair.append(this.criticalPulse);
    this.crosshair.classList.add('critical');
  }

  private clearCritical(): void {
    this.criticalPulse?.remove();
    this.criticalPulse = undefined;
    this.crosshair.classList.remove('critical');
  }
}
