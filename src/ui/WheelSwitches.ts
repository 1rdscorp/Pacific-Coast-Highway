/**
 * Tells whoever drives a 4x4 with a steering wheel, once, where its switches can be put on the wheel. Of most wheels nobody knows which buttons there are, so at first 4L, the lockers and the winch are only
 * on the keyboard, and that is hard to reach from a wheel.
 */
import { DEFAULT_KEYS, suits, type Action } from '../config/controls';
import { recall, remember } from '../core/remember';
import type { Input } from '../input/Input';

/** What only a 4x4 has. */
const SWITCHES = (Object.keys(DEFAULT_KEYS) as Action[]).filter((a) => suits(a, '4x4') && !suits(a, 'car'));
/** Somebody has driven for so many seconds, and no other message was there meanwhile. */
const CALM = 4;

export class WheelSwitches {
  private seconds = 0;
  private told = recall('switches') !== null;

  constructor(private readonly input: Input, private readonly say: (text: string) => void) {}

  /** Once per frame while somebody drives. `quiet`: there is no message on the screen. */
  update(dt: number, quiet: boolean): void {
    const { input } = this;
    if (this.told) return;
    this.seconds = quiet && input.vehicle === '4x4' && input.using === 'wheel' ? this.seconds + dt : 0;
    if (this.seconds < CALM) return;
    this.seconds = 0;
    if (!input.wheel || input.devices.boards.some(({ kind, board }) => kind === 'wheel' && SWITCHES.some((a) => input.controls.of(board)[a].length))) return;
    this.told = true;
    remember('switches', 'told');
    this.say('To put 4L, the lockers and the winch on buttons of your wheel, press {pause} and choose Change controls, Wheel and pedals.');
  }
}
