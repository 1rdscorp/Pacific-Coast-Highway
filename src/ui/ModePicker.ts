/** What kind of drive it shall be: driving around, a delivery, or a lesson. Maps without deliveries and lessons do not show it. */
import type { ModeId } from '../modes/types';
import { el } from './dom';

export const MODE_NAMES: Record<ModeId, string> = { free: 'Free Drive', offroad: 'Off-Road', delivery: 'Delivery', school: 'Driving School' };

export class ModePicker {
  readonly root: HTMLElement;
  private readonly inputs = new Map<ModeId, HTMLInputElement>();

  constructor(modes: readonly ModeId[], pick: (mode: ModeId) => void) {
    this.root = el('fieldset', { class: 'modes', hidden: modes.length < 2 }, el('legend', { class: 'visually-hidden' }, 'What to do'),
      ...modes.map((mode) => {
        const input = el('input', { type: 'radio', name: 'mode', value: mode, onchange: () => pick(mode) });
        this.inputs.set(mode, input);
        return el('label', {}, input, el('b', {}, MODE_NAMES[mode]));
      }));
  }

  show(mode: ModeId): void {
    this.inputs.get(mode)!.checked = true;
  }
}
