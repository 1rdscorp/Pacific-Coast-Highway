/** How many others are on the road: five steps side by side, and what each of them is like. It works at once, also in the middle of a drive. */
import type { TrafficLevel } from '../config/traffic';
import { el, Live } from './dom';

interface Texts { name: string; alone?: string; like: string }
/**
 * `like`: when the real road is that full (counts of the State of California; docs/notes/traffic.md). In a shallow window there is no room for the line that says what all this is about: there the first step
 * says it, in its `alone`, and what each of them is like comes in a message.
 */
export const TRAFFIC_TEXTS: Record<TrafficLevel, Texts> = {
  none: { name: 'None', alone: 'No traffic', like: 'The road to yourself' },
  light: { name: 'Light', like: 'Like an early morning' },
  normal: { name: 'Normal', like: 'Like an average day' },
  busy: { name: 'Busy', like: 'Like a summer Saturday' },
  full: { name: 'Full', like: 'Like a holiday weekend' },
};

export class TrafficPicker {
  readonly root: HTMLElement;
  private readonly inputs = new Map<TrafficLevel, HTMLInputElement>();
  private readonly like = new Live(el('span'));

  /** `say`: what has been chosen, in words, if the player cannot read it here. */
  constructor(pick: (level: TrafficLevel) => void, say: (text: string) => void) {
    this.root = el('fieldset', { class: 'traffic' }, el('legend', { class: 'visually-hidden' }, 'Traffic'),
      el('p', {}, el('b', { 'aria-hidden': 'true' }, 'Traffic'), this.like.node),
      ...(Object.entries(TRAFFIC_TEXTS) as [TrafficLevel, Texts][]).map(([level, { name, alone, like }]) => {
        const input = el('input', {
          type: 'radio', name: 'traffic', value: level, title: like,
          onchange: () => {
            pick(level);
            if (!this.like.node.checkVisibility()) say(level === 'none' ? like : `Traffic ${like.replace('Like', 'like')}`);
          },
        });
        this.inputs.set(level, input);
        return el('label', {}, input, ...(alone ? [el('b', { class: 'alone' }, alone)] : []), el('b', {}, name));
      }));
  }

  show(level: TrafficLevel): void {
    this.inputs.get(level)!.checked = true;
    this.like.text(TRAFFIC_TEXTS[level].like);
  }
}
