/** Keyboard and mouse, turned into actions. */
import { DEFAULT_KEYS, type Action } from '../config/controls';
import { Emitter } from '../core/events';

export interface DriveInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 full left .. +1 full right
  handbrake: boolean;
  /**
   * True for real pedals and a real steering wheel (Stage 4) and for measurements: the car then does exactly what they
   * say. Keys are only down or up, so for them the car plays a careful pair of hands and feet.
   */
  analog?: boolean;
  /** For auto-drive: how hard the engine brake shall pull, 0 to 1. Otherwise the truck's own switch decides. */
  retarder?: number;
}

/**
 * While the player flies the camera around, the vehicle is held with a light foot on the brake; Game sees to it that it stops. This is
 * light enough not to count as the driver taking over, so auto-drive keeps going and can be watched from the air.
 */
const HANDS_OFF_BRAKE = 0.2;

export class Input {
  readonly events = new Emitter<{ press: Action }>();
  readonly drive: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, analog: false };
  /** Mouse drag since the last frame, pixels, and wheel notches. Consumed by the cameras. */
  readonly look = { dx: 0, dy: 0, wheel: 0, held: false };
  /** False while a menu is open: actions still fire but driving input is released. */
  driving = true;
  /** True while the free camera has the movement keys. */
  flying = false;
  private readonly held = new Set<string>();
  private readonly codes = new Map<string, Action[]>();
  private readonly stop = new AbortController();

  constructor(target: HTMLElement, readonly keys: Record<Action, string[]> = DEFAULT_KEYS) {
    for (const [action, list] of Object.entries(keys) as [Action, string[]][]) {
      for (const c of list) this.codes.set(c, [...(this.codes.get(c) ?? []), action]);
    }
    const signal = this.stop.signal;
    window.addEventListener('keydown', (e) => {
      const actions = this.codes.get(e.code);
      if (!actions || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea')) return;
      if (this.driving) e.preventDefault();
      if (e.repeat) return;
      this.held.add(e.code);
      for (const a of actions) this.events.emit('press', a);
    }, { signal });
    window.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    window.addEventListener('blur', () => this.held.clear(), { signal });
    target.addEventListener('pointerdown', (e) => {
      this.look.held = true;
      target.setPointerCapture(e.pointerId);
    }, { signal });
    target.addEventListener('pointermove', (e) => {
      if (!e.buttons) this.look.held = false; // the button was let go where the browser did not tell us
      if (!this.look.held) return;
      this.look.dx += e.movementX;
      this.look.dy += e.movementY;
    }, { signal });
    for (const n of ['pointerup', 'pointercancel'] as const) target.addEventListener(n, () => (this.look.held = false), { signal });
    target.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    target.addEventListener('wheel', (e) => {
      this.look.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { signal, passive: false });
  }

  isHeld(a: Action): boolean {
    return this.keys[a].some((c) => this.held.has(c));
  }

  update(): void {
    const d = this.drive;
    const on = this.driving && !this.flying;
    d.throttle = on && this.isHeld('throttle') ? 1 : 0;
    d.brake = on && this.isHeld('brake') ? 1 : 0;
    d.steer = on ? (this.isHeld('right') ? 1 : 0) - (this.isHeld('left') ? 1 : 0) : 0;
    d.handbrake = on && this.isHeld('handbrake');
    if (this.flying) d.brake = HANDS_OFF_BRAKE;
  }

  /** Call once per frame after the cameras have read the mouse. */
  endFrame(): void {
    this.look.dx = this.look.dy = this.look.wheel = 0;
  }

  dispose(): void {
    this.stop.abort();
  }
}
