/** How a delivery or a lesson went: stars, the points and what they were lost for, and where to go from here. */
import type { Result } from '../modes/types';
import { clock } from '../modes/Delivery';
import { el } from './dom';
import { withKeys } from './prompts';
import { stars } from './stars';

export interface ResultActions { again(): void; next(): void; menu(): void; close(): void }

export class ResultPanel {
  private readonly plate = el('div', { class: 'plate result' });
  readonly root = el('section', { class: 'cover', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How it went', hidden: true }, this.plate);

  constructor(private readonly actions: ResultActions) {}

  open({ title, headline, passed, score, stars: earned, lines, seconds, before, best, tip, next }: Result): void {
    const { actions } = this;
    const button = (text: string, go: () => void, main = false) => el('button', { class: `button ${main ? 'primary' : 'outline'}`, type: 'button', onclick: go }, text);
    const after = next && passed;
    this.plate.replaceChildren(
      el('header', {}, el('div', {}, el('p', {}, title), el('h2', {}, headline)), stars(earned)),
      el('p', { class: 'points' }, el('b', {}, String(score)), el('span', {}, 'of 100 points'),
        el('span', { class: 'aside' }, [`${clock(seconds)} min`, best ? (before === null ? 'your first time through' : `better than ${before}`) : before === null ? '' : `your best: ${before}`].filter(Boolean).join(', '))),
      el('table', {}, el('tbody', {}, ...lines.map(({ what, says, lost }) => el('tr', { class: lost ? 'lost' : '' }, el('th', { scope: 'row' }, what), el('td', {}, says), el('td', {}, lost ? `\u2212${lost}` : '0'))))),
      ...(tip ? [el('p', { class: 'tip' }, el('b', {}, 'Next time: '), ...withKeys(tip))] : []),
      el('div', { class: 'ways' }, ...(after ? [button(`Next: ${next.title}`, () => actions.next(), true)] : []), button('Again', () => actions.again(), !after), button('Menu', () => actions.menu()), button('Drive on', () => actions.close())),
    );
    this.root.hidden = false;
    this.plate.querySelector<HTMLElement>('.button')!.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }
}
