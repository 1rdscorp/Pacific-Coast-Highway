/** What is being pressed on a gamepad or a wheel right now, and what that does: a line beside the drawing. */
import { DEFAULT_KEYS, type Action } from '../../config/controls';
import type { Device } from '../../input/Devices';
import type { Input } from '../../input/Input';
import { RELEASED } from '../../input/Pressed';
import { ACTION_NAMES } from '../actionNames';
import { el } from '../dom';
import { cap, prompts, type Place } from '../prompts';

const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];
/** The line stays for so many seconds after everything has been let go. */
const STAYS = 3;

export class Doing {
  readonly node = el('p', { class: 'doing' });
  /** Parts that are down. */
  private held: Place[] = [];
  private quiet = Infinity;
  /** The parts that the line is about. */
  private written = '';

  constructor(private readonly input: Input, kind: Device['kind']) {
    input.devices.events.on('down', ({ device, part }) => {
      if (device.kind !== kind) return;
      this.release();
      this.held.push({ board: device.board, code: part });
    });
    prompts.on('change', () => { // the parts do something else now, or have other names: what is let go already is told no more
      this.written = '';
      this.quiet = Infinity;
    });
  }

  /** Something is down. */
  get busy(): boolean {
    return this.held.length > 0;
  }

  /** Whether a part that does this is down. */
  does(action: Action): boolean {
    return this.held.some(({ board, code }) => this.input.controls.of(board)[action].includes(code));
  }

  private release(): void {
    this.held = this.held.filter(({ board, code }) => this.input.devices.read(board, code) > RELEASED);
  }

  /** Once per frame. */
  update(dt: number): void {
    this.release();
    const { held, node } = this;
    this.quiet = held.length ? 0 : this.quiet + dt;
    if (!held.length && this.quiet < STAYS) return;
    const text = JSON.stringify(held);
    if (text === this.written) return;
    this.written = text;
    node.replaceChildren(...held.map((place) => {
      const does = ACTIONS.filter((a) => this.input.controls.of(place.board)[a].includes(place.code));
      return el('span', {}, cap(place, does[0]), does.length ? does.map((a) => ACTION_NAMES[a]).join(', or ') : 'Does nothing yet');
    }));
  }
}
