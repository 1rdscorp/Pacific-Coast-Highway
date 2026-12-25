/** Just enough of a browser page for Input: something that keys are pressed on, and a picture that the mouse is dragged over. */
import { Controls } from '../../src/input/Controls';
import { Devices } from '../../src/input/Devices';
import { Input } from '../../src/input/Input';
import { CHROME, type Pretended } from './pretendedPads';

/** The physics engine looks for a clock where it finds a window. */
class Window extends EventTarget { readonly performance = globalThis.performance; }
class Picture extends EventTarget { setPointerCapture(): void {} }

/** A document that can be hidden, as when another tab is in front. It is there for as long as `use` runs. */
export function withDocument(use: (hide: (hidden: boolean) => void) => void): void {
  const page = Object.assign(new EventTarget(), { hidden: false });
  (globalThis as { document?: unknown }).document = page;
  try {
    use((hidden) => {
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
    });
  } finally { delete (globalThis as { document?: unknown }).document; }
}

export class Page {
  readonly window = new Window();
  readonly input: Input;
  readonly pressed: string[] = [];
  readonly using: string[] = [];

  constructor(readonly things: Pretended[] = [], readonly controls = new Controls(null), browser = CHROME) {
    (globalThis as { window?: unknown }).window = this.window;
    this.input = new Input(new Picture() as unknown as HTMLElement, controls, new Devices(controls, () => this.things.map((t) => (t.plugged ? t.pad : null)), browser));
    this.input.events.on('press', (a) => this.pressed.push(a));
    this.input.events.on('using', (u) => this.using.push(u));
  }

  key(code: string, down: boolean, more: object = {}): void {
    this.window.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup', { cancelable: true }), { code, repeat: false, ...more }));
  }

  leave(): void { this.window.dispatchEvent(new Event('blur')); }
  return(): void { this.window.dispatchEvent(new Event('focus')); }

  /** One frame on the road, or in a menu. */
  frame(dt = 1 / 60, menu = false): Input['drive'] {
    this.input.menu = menu;
    this.input.driving = !menu;
    this.input.poll(dt);
    this.input.update();
    this.input.endFrame();
    return this.input.drive;
  }

  run(seconds: number, each: () => void = () => {}, menu = false): Input['drive'] {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) { each(); this.frame(1 / 60, menu); }
    return this.input.drive;
  }
}
