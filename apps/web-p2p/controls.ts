import { freshInput, type Input, type Weapon } from '../../packages/game-core/index';
import { drawHudIcon, type TouchAction } from './hud-icons';

const weapons: Weapon[] = ['knife', 'pistol', 'rifle'];
const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'Space', 'KeyC', 'KeyR', 'Digit1', 'Digit2', 'Digit3', 'Tab']);
const JOYSTICK_DEAD_ZONE = .1;
const TOUCH_LOOK_SCALE = .0045;
const AIM_GESTURE_THRESHOLD = .016;

function protectMatchTab(signal: AbortSignal): void {
  window.addEventListener('beforeunload', event => {
    event.preventDefault();
    event.returnValue = true;
  }, { signal });

  const keyboard = (navigator as Navigator & {
    keyboard?: { lock(keys: string[]): Promise<void>; unlock(): void };
  }).keyboard;
  if (typeof keyboard?.lock !== 'function' || typeof keyboard.unlock !== 'function') return;
  const syncLock = () => {
    if (document.fullscreenElement) void keyboard.lock(['KeyW']).catch(() => {});
    else keyboard.unlock();
  };
  document.addEventListener('fullscreenchange', syncLock, { signal });
  signal.addEventListener('abort', () => keyboard.unlock(), { once: true });
  if (document.fullscreenElement) syncLock();
}

export class Controls {
  readonly state: Input = freshInput('rifle');
  private readonly abort = new AbortController();
  private readonly keys = new Set<string>();
  private stickPointer?: number;
  private lookPointer?: number;
  private lookX = 0;
  private lookY = 0;
  private fireDrag?: { pointer: number; originX: number; originY: number; x: number; y: number; radius: number };
  private readonly fireButton: HTMLButtonElement;
  private joyX = 0;
  private joyZ = 0;
  private mouseFire = false;
  private mouseAim = false;
  private touchAim = false;
  private assistAfter = 0;
  private touchPitchGesture = 0;
  private lastTouchLook = 0;
  manualAimHeight = false;
  private sensitivity = 1;
  private run = false;
  private ctrlHeld = false;
  private autoRun = false;
  private crouch = false;
  private readonly touchButtons = new Map<TouchAction, HTMLButtonElement>();

  constructor(
    readonly world: HTMLElement,
    readonly stick: HTMLElement,
    actions: HTMLElement,
    readonly enabled: () => boolean,
    onPause: () => void,
    onScore: (visible: boolean) => void,
    unlockAudio: () => void,
  ) {
    const signal = this.abort.signal;
    protectMatchTab(signal);
    const knob = this.stick.firstElementChild as HTMLElement;
    let wasLocked = false;
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === world;
      if (wasLocked && !locked && enabled()) onPause();
      wasLocked = locked;
    }, { signal });
    window.addEventListener('keydown', event => {
      if (event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && event.code === 'KeyW') {
        event.preventDefault();
      }
      if (event.code === 'Escape' && enabled()) {
        event.preventDefault();
        onPause();
        return;
      }
      if (!enabled()) return;
      this.ctrlHeld = event.ctrlKey;
      if (!controlKeys.has(event.code)) return;
      if (/^Digit[123]$/.test(event.code)) {
        if (event.target instanceof Element && event.target.closest('input,select,textarea,[contenteditable]')) return;
        event.preventDefault();
        if (!event.repeat) {
          this.selectWeapon(weapons[Number(event.code.at(-1)) - 1]);
          unlockAudio();
        }
        return;
      }
      if (event.target instanceof Element && event.target.closest('button,input,select,textarea,a,summary,[role=button]')) return;
      event.preventDefault();
      if (this.keys.has(event.code)) return;
      this.keys.add(event.code);
      if (event.code === 'ControlLeft' || event.code === 'ControlRight') {
        this.run = !this.run;
      }
      if (event.code === 'KeyC') this.state.dash++;
      if (event.code === 'Space') this.state.jump++;
      if (event.code === 'KeyR') this.reload();
      if (event.code === 'Tab') onScore(true);
      unlockAudio();
    }, { signal });
    window.addEventListener('keyup', event => {
      this.ctrlHeld = enabled() && event.ctrlKey;
      this.keys.delete(event.code);
      if (event.code === 'Tab') onScore(false);
    }, { signal });
    window.addEventListener('blur', () => { this.reset(); onScore(false); }, { signal });
    window.addEventListener('orientationchange', () => this.reset(), { signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); }, { signal });
    world.addEventListener('contextmenu', event => event.preventDefault(), { signal });
    world.addEventListener('pointerdown', event => {
      if (!enabled() || event.pointerType !== 'touch') return;
      event.preventDefault();
      if (this.lookPointer !== undefined) return;
      unlockAudio();
      this.lookPointer = event.pointerId;
      this.lookX = event.clientX;
      this.lookY = event.clientY;
      world.setPointerCapture(event.pointerId);
    }, { signal });
    // Mouse events report each button even when the other button is already held.
    world.addEventListener('mousedown', event => {
      if (!enabled()) return;
      unlockAudio();
      if (document.pointerLockElement !== world) {
        world.focus();
        if (world.requestPointerLock) void Promise.resolve(world.requestPointerLock()).catch(() => {});
      }
      if (event.button === 0 && !this.mouseFire) {
        this.mouseFire = true;
        this.state.attack++;
      }
      if (event.button === 2 && this.state.weapon !== 'knife') this.mouseAim = true;
    }, { signal });
    window.addEventListener('mouseup', event => {
      if (event.button === 0) this.mouseFire = false;
      if (event.button === 2) this.mouseAim = false;
    }, { signal });
    window.addEventListener('pointermove', event => {
      if (!enabled()) return;
      const drag = this.fireDrag;
      if (drag && event.pointerId === drag.pointer) {
        this.rotateTouch(event.clientX - drag.x, event.clientY - drag.y);
        drag.x = event.clientX;
        drag.y = event.clientY;
        const x = drag.x - drag.originX;
        const y = drag.y - drag.originY;
        const scale = Math.min(1, drag.radius / (Math.hypot(x, y) || 1));
        this.fireButton.style.setProperty('--fire-x', x * scale + 'px');
        this.fireButton.style.setProperty('--fire-y', y * scale + 'px');
      } else if (event.pointerType === 'touch' && event.pointerId === this.lookPointer) {
        this.rotateTouch(event.clientX - this.lookX, event.clientY - this.lookY);
        this.lookX = event.clientX;
        this.lookY = event.clientY;
      } else if (event.pointerType === 'mouse' && (document.pointerLockElement === world
        || world.contains(event.target as Node) && event.buttons > 0)) {
        this.rotate(event.movementX, event.movementY, .0024);
      }
    }, { signal });
    const release = (event: PointerEvent) => {
      if (event.pointerId === this.lookPointer) this.lookPointer = undefined;
      if (event.pointerId === this.stickPointer) {
        this.stickPointer = undefined;
        this.joyX = this.joyZ = 0;
        knob.style.transform = '';
      }
      if (event.pointerId === this.fireDrag?.pointer) this.releaseFire();
      if (event.pointerType === 'mouse' && event.type === 'pointercancel') this.mouseFire = this.mouseAim = false;
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) window.addEventListener(name, release, { signal });
    const joystick = (event: PointerEvent) => {
      const bounds = this.stick.getBoundingClientRect();
      const radius = bounds.width * .38;
      const x = (event.clientX - bounds.left - bounds.width / 2) / radius;
      const y = (event.clientY - bounds.top - bounds.height / 2) / radius;
      const length = Math.hypot(x, y);
      const strength = Math.max(0, Math.min(1, (length - JOYSTICK_DEAD_ZONE) / (1 - JOYSTICK_DEAD_ZONE)));
      const scale = length ? strength / length : 0;
      this.joyX = x * scale;
      this.joyZ = -y * scale;
      if (strength > 0 && this.autoRun) {
        this.autoRun = false;
        this.sync();
      }
      knob.style.transform = 'translate(' + this.joyX * radius + 'px,' + -this.joyZ * radius + 'px)';
    };
    stick.addEventListener('pointerdown', event => {
      if (!enabled() || this.stickPointer !== undefined) return;
      this.stickPointer = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      joystick(event);
    }, { signal });
    stick.addEventListener('pointermove', event => { if (event.pointerId === this.stickPointer) joystick(event); }, { signal });

    this.fireButton = this.button(actions, 'attack', 'Atirar', event => {
      if (this.fireDrag) return;
      this.state.attack++;
      if (!event) return;
      event.preventDefault();
      this.fireDrag = {
        pointer: event.pointerId, originX: event.clientX, originY: event.clientY,
        x: event.clientX, y: event.clientY, radius: Math.min(38, this.fireButton.offsetWidth * .43),
      };
      this.fireButton.dataset.dragging = 'true';
      this.fireButton.setPointerCapture(event.pointerId);
      unlockAudio();
    });
    this.button(actions, 'aim', 'Mirar', () => {
      if (this.state.weapon === 'knife') return;
      this.touchAim = !this.touchAim;
      if (this.touchAim) {
        this.manualAimHeight = false;
        this.touchPitchGesture = 0;
      }
    });
    this.button(actions, 'jump', 'Pular', () => this.state.jump++);
    this.button(actions, 'crouch', 'Agachar', () => {
      if (this.autoRun) this.state.dash++;
      else this.crouch = !this.crouch;
    });
    this.button(actions, 'run', 'Correr', () => {
      this.autoRun = !this.autoRun && this.joyX === 0 && this.joyZ === 0;
      if (this.autoRun) this.crouch = false;
    });
    this.sync();
  }

  private button(actions: HTMLElement, action: TouchAction, label: string, activate: (event?: PointerEvent) => unknown): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.touchAction = action;
    if (action === 'run') button.setAttribute('aria-label', 'Correr automaticamente');
    const icon = drawHudIcon(action);
    icon.className = 'touch-icon';
    const caption = document.createElement('span');
    caption.className = 'touch-label';
    caption.textContent = label;
    button.append(icon, caption);
    this.touchButtons.set(action, button);
    button.addEventListener('pointerdown', event => {
      if (!this.enabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
      activate(event);
      this.sync();
    });
    button.addEventListener('click', event => {
      if (event.detail !== 0 || !this.enabled()) return;
      activate();
      this.sync();
    });
    actions.append(button);
    return button;
  }

  private rotate(dx: number, dy: number, scale: number): void {
    const factor = scale * this.sensitivity;
    this.state.yaw = (this.state.yaw + dx * factor) % (Math.PI * 2);
    this.state.pitch = Math.max(-1.48, Math.min(1.48, this.state.pitch - dy * factor));
  }

  private rotateTouch(dx: number, dy: number): void {
    const now = performance.now();
    const scale = TOUCH_LOOK_SCALE * this.sensitivity;
    if (now - this.lastTouchLook > 140) this.touchPitchGesture = 0;
    this.lastTouchLook = now;
    this.touchPitchGesture -= dy * scale;
    if (Math.abs(this.touchPitchGesture) >= AIM_GESTURE_THRESHOLD) {
      this.manualAimHeight = this.touchPitchGesture > 0;
      this.touchPitchGesture = 0;
    }
    if (Math.hypot(dx, dy) * scale >= AIM_GESTURE_THRESHOLD) this.assistAfter = now + 100;
    this.rotate(dx, dy, TOUCH_LOOK_SCALE);
  }

  get aiming(): boolean {
    return this.enabled() && this.state.weapon !== 'knife' && (this.mouseAim || this.touchAim);
  }

  canAssistAim(now: number): boolean {
    return this.enabled() && this.state.weapon !== 'knife' && !this.mouseAim && now >= this.assistAfter;
  }

  private releaseFire(): void {
    this.fireDrag = undefined;
    delete this.fireButton.dataset.dragging;
    this.fireButton.style.removeProperty('--fire-x');
    this.fireButton.style.removeProperty('--fire-y');
  }

  selectWeapon(weapon: Weapon): void {
    if (!this.enabled() || this.state.weapon === weapon) return;
    this.state.weapon = weapon;
    this.mouseAim = this.touchAim = false;
    this.sync();
  }

  reload(): void {
    if (this.enabled() && this.state.weapon !== 'knife') this.state.reload++;
  }

  setSensitivity(multiplier: number): void {
    this.sensitivity = multiplier;
  }

  private sync(): void {
    const states = { run: this.autoRun, aim: this.touchAim, crouch: this.crouch };
    for (const action of ['run', 'aim', 'crouch'] as const) {
      this.touchButtons.get(action)?.setAttribute('aria-pressed', String(states[action]));
    }
    this.touchButtons.get('aim')!.hidden = this.state.weapon === 'knife';
  }

  sample(seq: number): Input {
    const active = this.enabled();
    const axis = (positive: string, negative: string) => Number(this.keys.has(positive)) - Number(this.keys.has(negative));
    const x = this.joyX + axis('KeyD', 'KeyA');
    const z = this.joyZ + axis('KeyW', 'KeyS');
    const autoForward = this.autoRun && x === 0 && z === 0;
    return { ...this.state, seq,
      x: active ? Math.max(-1, Math.min(1, x)) : 0,
      z: active ? autoForward ? 1 : Math.max(-1, Math.min(1, z)) : 0,
      run: active && (this.run || this.ctrlHeld || this.autoRun),
      crouch: active && (this.crouch || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')),
      aim: this.aiming,
      fire: active && (this.mouseFire || this.fireDrag !== undefined),
    };
  }

  reset(): void {
    this.keys.clear();
    this.joyX = this.joyZ = 0;
    this.mouseFire = this.mouseAim = this.touchAim = this.run = this.autoRun = this.crouch = false;
    this.ctrlHeld = false;
    this.assistAfter = this.touchPitchGesture = this.lastTouchLook = 0;
    this.manualAimHeight = false;
    this.stickPointer = this.lookPointer = undefined;
    this.releaseFire();
    const knob = this.stick.firstElementChild as HTMLElement;
    knob.style.transform = '';
    this.sync();
  }

  dispose(): void {
    this.reset();
    this.abort.abort();
  }
}
