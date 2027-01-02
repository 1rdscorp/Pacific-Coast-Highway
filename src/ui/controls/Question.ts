/**
 * Asks for a new key or button, and waits for it. Until the answer has been let go, nothing else reacts to keys and buttons. There is always a way to
 * leave everything as it is: Esc, and the button for going back on whatever else is plugged in. While a button is asked for, that one could be the
 * answer as well, so the question goes away by itself after a while.
 */
import type { Action } from '../../config/controls';
import { MENU_KEY } from '../../input/Controls';
import type { Device, Devices } from '../../input/Devices';
import { RELEASED } from '../../input/Pressed';
import { ACTION_NAMES } from '../actionNames';
import { el, Live } from '../dom';
import { commandOf } from '../menuButtons';
import { cap, withKeys, type Place } from '../prompts';
import type { BindingList } from './BindingList';
import type { Bindings } from './Bindings';
import { whyNotKey, whyNotPart } from './refusals';
import type { StatusLine } from './StatusLine';

/** A page with a list of keys or buttons. */
export interface BoardPage { readonly kind: 'keys' | 'pad' | 'wheel'; readonly bindings: Bindings; readonly list: BindingList }
/** One key or button in one of the lists. */
export interface Spot { page: BoardPage; action: Action; slot: number }
/** The new one, or that there shall be none. Null: everything stays as it is. */
export type Answer = Place | 'none' | null;

/** A question about a button waits for so long, seconds. */
const PATIENCE = 8;

/** On a steering wheel these are not buttons. */
const TURN_OR_PRESS: Partial<Record<Action, string>> = {
  left: 'Turn the wheel a quarter turn to the left, and hold it there. ', right: 'Turn the wheel a quarter turn to the right, and hold it there. ',
  throttle: 'Press the gas pedal, then let it go. ', brake: 'Press the brake pedal, then let it go. ',
};

export class Question {
  /** Takes the key or button away that is there now. */
  readonly clear = el('button', { class: 'button outline small', type: 'button', hidden: true, onclick: () => this.answer('none') });
  /** Where the answer goes to, or null while nothing is asked. */
  private spot: Spot | null = null;
  private seconds = 0;
  private readonly count = new Live(el('span', { class: 'figure', 'aria-live': 'off' }));
  private heard: { device: Device; part: string } | null = null;
  private deaf: (() => void) | null = null;
  /** A button that is held. Let go by itself it is the answer, and otherwise the next one together with it. */
  private lead: { device: Device; part: string } | null = null;
  /** The answer, or the button for going back, while it is still down. */
  private settling: Place | null = null;
  /** A Shift key that is down. It may only be there for the sign on the next key, such as + or ~. */
  private shift: string | null = null;

  /** `answered` is told what the player wants. */
  constructor(private readonly devices: Devices, private readonly line: StatusLine, private readonly answered: (spot: Spot, answer: Answer) => void) {
    devices.events.on('down', ({ device, part }) => {
      if (this.spot?.page.kind !== 'keys' || commandOf(devices, device, part) !== 'back') return;
      this.settling = { board: device.board, code: part };
      this.answer(null);
    });
    window.addEventListener('keyup', (e) => this.release(e), { capture: true });
    window.addEventListener('blur', () => { // from here on nobody tells what is let go
      this.shift = null;
      if (this.settling?.board === 'keys') this.settling = null;
    });
  }

  /** Waits for an answer. */
  get open(): boolean {
    return this.spot !== null;
  }

  /** Nothing else may react to keys and buttons. */
  get busy(): boolean {
    return this.open || this.settling !== null;
  }

  ask(spot: Spot): void {
    this.end();
    const { page: { kind, bindings, list }, action, slot } = spot;
    const name = ACTION_NAMES[action];
    const has = bindings.placesOf(action)[slot];
    this.spot = spot;
    if (this.settling?.board === 'keys') this.settling = null; // it only repeats itself, and that is no answer
    if (kind === 'keys') this.line.ask([...withKeys(`Press ${has ? 'the new' : 'a'} key for ${name}. {back} `), ...(has ? ['keeps ', { ...has, action }, '.'] : ['leaves it as it is.'])]);
    else {
      this.deaf = this.devices.listen(kind, (device, part) => { this.heard = { device, part }; }, kind === 'wheel' && (action === 'left' || action === 'right'));
      this.seconds = PATIENCE;
      this.count.text(String(PATIENCE));
      const what = (kind === 'wheel' && TURN_OR_PRESS[action]) || `Press ${has ? 'the new' : 'a'} button for ${name}${kind === 'pad' ? ', or move a stick' : ''}. `;
      this.line.ask([what, 'Wait ', this.count.node, ' seconds to leave it as it is.']);
    }
    list.wait({ action, slot, says: kind === 'keys' ? 'Press a key' : 'Press a button', label: this.line.spoken });
    this.clear.replaceChildren(...(has ? ['Take ', cap(has, action, true), ' away'] : []));
    this.clear.hidden = !has;
  }

  /** No answer is needed any more. */
  end(): void {
    this.deaf?.();
    this.spot?.page.list.wait(null);
    this.spot = this.deaf = this.heard = this.shift = this.lead = null;
    this.clear.hidden = true;
  }

  private answer(answer: Answer): void {
    const spot = this.spot!;
    this.end();
    this.answered(spot, answer);
  }

  /** A key went down anywhere on the page. Returns whether it was meant for this question alone. */
  takes(e: KeyboardEvent): boolean {
    const { spot, settling } = this;
    if (settling?.board === 'keys') {
      // it repeats itself while it is held, and what is pressed together with it is not meant for anything
      if (e.code !== MENU_KEY && (e.repeat || e.code !== settling.code)) return true;
      this.settling = null;
    }
    if (!spot) return false;
    if (e.code === MENU_KEY) {
      if (!e.repeat) this.answer(null);
      return true;
    }
    if (spot.page.kind !== 'keys') return false;
    if (e.repeat) return true;
    const place = { board: 'keys', code: e.code };
    this.shift = /^Shift/.test(e.code) ? e.code : null;
    if (this.shift) return true;
    const why = whyNotKey(e, spot.action);
    if (why) this.refuse(why);
    else {
      this.settling = place;
      this.answer(place);
    }
    return true;
  }

  private release(e: KeyboardEvent): void {
    const { settling, shift } = this;
    if (settling?.board === 'keys' && e.code === settling.code) {
      this.settling = null;
      e.preventDefault(); // Space would press the button that has the focus again
    }
    if (e.code === shift) this.answer({ board: 'keys', code: shift });
  }

  /** Once per frame, after the devices have been read. */
  update(dt: number): void {
    const { spot, settling, heard } = this;
    if (settling && settling.board !== 'keys' && this.devices.read(settling.board, settling.code) <= RELEASED) this.settling = null;
    if (heard) this.hear(heard.device, heard.part);
    else if (spot && this.lead) {
      if (this.devices.read(this.lead.device.board, this.lead.part) <= RELEASED) this.take(this.lead.device, this.lead.part);
    }
    else if (spot && spot.page.kind !== 'keys') {
      this.seconds -= dt;
      if (this.seconds <= 0) this.answer(null);
      else this.count.text(String(Math.ceil(this.seconds)));
    }
  }

  private hear(device: Device, part: string): void {
    const { lead, spot } = this;
    this.heard = null;
    if (!lead && this.devices.mayLead(device.board, part)) {
      this.lead = { device, part };
      const { action } = spot!;
      this.line.ask(['Let go to use ', { board: device.board, code: part, action }, ' alone. Or hold it and press another button, to use both together.']);
      this.deaf = this.devices.listen(spot!.page.kind as Device['kind'], (next, other) => { this.heard = { device: next, part: other }; });
    } else this.take(device, lead && lead.device.board === device.board && lead.part !== part ? `${lead.part}&${part}` : part);
  }

  private take(device: Device, part: string): void {
    const spot = this.spot!;
    const place = { board: device.board, code: part };
    if (this.devices.read(place.board, part) > RELEASED) this.settling = place;
    const why = whyNotPart(spot.action, commandOf(this.devices, device, part));
    if (!why) return this.answer(place);
    this.ask(spot);
    this.refuse(why);
  }

  private refuse(why: string): void {
    const { page, action } = this.spot!;
    this.line.ask([`${why} Press another ${page.kind === 'keys' ? 'key' : 'button'} for ${ACTION_NAMES[action]}.`]);
  }
}
