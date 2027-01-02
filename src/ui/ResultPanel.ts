/** How a delivery or a lesson went: stars, the points and what they were lost for, and where to go from here. */
import type { Result } from '../modes/types';
import { clock } from '../modes/Delivery';
import { el } from './dom';
import { withKeys } from './prompts';
import { stars } from './stars';

/**
 * A trail ends at full speed: whoever pulls the parking brake behind the last sign, or shifts, means the vehicle, and not the button that has just come up in front of him. So nothing that is pressed
 * counts for so long, milliseconds.
 */
const NEW = 1000;

export interface ResultActions { again(): void; next(): void; menu(): void; close(): void }

export class ResultPanel {
  private readonly plate = el('div', { class: 'plate result' });
  readonly root = el('section', { class: 'cover', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How it went', hidden: true }, this.plate);

  private openedAt = -Infinity;

  constructor(private readonly actions: ResultActions) {}

  /** It has only just come up. */
  get isNew(): boolean {
    return performance.now() - this.openedAt < NEW;
  }

  open({ title, headline, passed, score, stars: earned, lines, seconds, before, best, tip, next, joined = false }: Result): void {
    const { actions } = this;
    const button = (text: string, go: () => void, main = false) => el('button', { class: `button ${main ? 'primary' : 'outline'}`, type: 'button', onclick: go }, text);
    const after = next && passed;
    const faster = Math.max(1, Math.round((before ?? 0) - seconds));
    const timed = earned === null;
    const compared = best ? (before === null ? 'your first time through' : timed ? `${faster} second${faster === 1 ? '' : 's'} faster than before` : `better than ${before}`)
      : before === null ? '' : `your best: ${timed ? clock(before) : before}`;
    const cost = (lost: number): string => (!lost ? (timed ? '' : '0') : timed ? `+${clock(lost)}` : `\u2212${lost}`);
    this.plate.replaceChildren(
      el('header', {}, el('div', {}, el('p', {}, title), el('h2', {}, headline)), ...(timed ? [] : [stars(earned)])),
      el('p', { class: 'points' }, el('b', {}, timed ? clock(seconds) : String(score)), el('span', {}, timed ? 'minutes' : 'of 100 points'),
        el('span', { class: 'aside' }, [...(timed ? [] : [`${clock(seconds)} min`]), compared].filter(Boolean).join(', '))),
      el('table', {}, el('tbody', {}, ...lines.map(({ what, says, lost }) => el('tr', { class: lost ? 'lost' : '' }, el('th', { scope: 'row' }, what), el('td', {}, says), el('td', {}, cost(lost)))))),
      ...(tip ? [el('p', { class: 'tip' }, el('b', {}, 'Next time: '), ...withKeys(tip))] : []),
      el('div', { class: 'ways' },
        ...(joined ? [button('Drive on', () => actions.close(), true)] : after ? [button(`Next: ${next.title}`, () => actions.next(), true)] : []),
        button('Again', () => actions.again(), !joined && !after), button('Menu', () => actions.menu()), ...(joined ? [] : [button('Drive on', () => actions.close())])),
    );
    this.root.hidden = false;
    this.openedAt = performance.now();
    this.plate.querySelector<HTMLElement>('.button')!.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }
}
