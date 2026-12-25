/** The list of everything that can be done, with its keys or its button. Each of them is a button that asks for another one. */
import type { Action } from '../../config/controls';
import { ACTION_NAMES } from '../actionNames';
import { drawing, el } from '../dom';
import { groupsOfActions } from '../keyList';
import { cap, placeName } from '../prompts';
import type { Bindings } from './Bindings';

/** An arrow that goes round and back. */
const AGAIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="line" d="M6.2 9.2A7 7 0 1 1 5 13.5"/><path d="M3.4 4.6v7h7z"/></svg>';

export interface ListActions {
  change(action: Action, slot: number): void;
  clear(action: Action, slot: number): void;
  reset(action: Action): void;
}

interface Row {
  action: Action;
  node: HTMLElement;
  slots: { frame: HTMLElement; button: HTMLButtonElement }[];
  /** What the slots say and look like at the moment. */
  shown: string[];
  again: HTMLButtonElement;
}

export class BindingList {
  readonly node: HTMLElement;
  private readonly rows: Row[] = [];
  /** Where the page waits for a new key at the moment, and what stands there instead of the button. */
  private waiting: { row: Row; slot: number; ear: HTMLElement } | null = null;

  /** `slots` is how many keys an action can have. `word` is what a player calls them. */
  constructor(private readonly bindings: Bindings, private readonly slots: 1 | 2, private readonly word: 'key' | 'button', private readonly actions: ListActions) {
    this.node = el('div', { class: 'bindings' }, ...groupsOfActions().map(({ title, actions }) => (
      el('section', {}, el('h3', {}, title), el('ul', {}, ...actions.map((action) => this.row(action)))))));
    this.show();
  }

  private row(action: Action): HTMLElement {
    const slots = Array.from({ length: this.slots }, (_, slot) => {
      const button = el('button', {
        type: 'button', class: 'slot',
        onclick: () => this.actions.change(action, slot),
        onkeydown: (e) => {
          const { key } = e as KeyboardEvent;
          if (key === 'Delete' || key === 'Backspace') this.actions.clear(action, slot);
        },
      });
      return { frame: el('span', { class: 'frame' }, button), button };
    });
    const again = el('button', { type: 'button', class: 'again', onclick: () => { slots[0]!.button.focus(); this.actions.reset(action); } }, drawing(AGAIN));
    const node = el('li', { 'data-action': action }, el('span', {}, ACTION_NAMES[action]), again, ...slots.map(({ frame }) => frame));
    this.rows.push({ action, node, slots, shown: [], again });
    return node;
  }

  /**
   * Brings every row up to date. What has not changed stays as it is: a click only counts if the thing under the mouse is the same when the button
   * goes down and when it comes up.
   */
  show(): void {
    for (const { action, node, slots, shown, again } of this.rows) {
      const name = ACTION_NAMES[action];
      const places = this.bindings.placesOf(action);
      node.classList.toggle('bare', this.bindings.isBare(action));
      again.hidden = !this.bindings.isChanged(action);
      again.title = `Reset ${name}`;
      again.setAttribute('aria-label', again.title);
      slots.forEach(({ button }, slot) => {
        const place = places[slot];
        const label = `${name}, ${slot ? 'second ' : ''}${this.word}: ${place ? placeName(place, action) : 'none'}`;
        const drawn = place && cap(place, action, true);
        const looks = `${label} ${drawn?.outerHTML}`; // the right trigger is called that on every gamepad, but not every one has RT on it
        if (looks === shown[slot]) return;
        shown[slot] = looks;
        button.classList.toggle('empty', !place);
        button.replaceChildren(drawn ?? (slot ? '+' : `No ${this.word}`));
        button.setAttribute('aria-label', label);
        button.title = place ? '' : slot ? `Add a second ${this.word}` : '';
      });
    }
  }

  /**
   * A row waits for its new key. In its place stands something that is no button, because screen readers keep the letters for
   * themselves while the focus is on a button. Null for `at` when that is over.
   */
  wait(at: { action: Action; slot: number; says: string; label: string } | null): void {
    if (this.waiting) {
      const { row, slot, ear } = this.waiting;
      const back = ear.contains(document.activeElement);
      ear.remove();
      row.node.classList.remove('waiting'); // before anything in the row can have the focus again
      row.slots[slot]!.button.hidden = false;
      if (back) row.slots[slot]!.button.focus({ preventScroll: true });
      this.waiting = null;
    }
    const row = at && this.rows.find(({ action }) => action === at.action);
    if (!row) return;
    const { frame, button } = row.slots[at.slot]!;
    const ear = el('span', { class: 'ear', role: 'application', tabindex: -1, 'aria-label': at.label }, at.says);
    button.hidden = true;
    frame.append(ear);
    row.node.classList.add('waiting');
    this.waiting = { row, slot: at.slot, ear };
    ear.focus({ preventScroll: true });
  }

  /** Gives a key the focus. */
  focus(action: Action, slot: number): void {
    this.rows.find((row) => row.action === action)?.slots[slot]?.button.focus({ preventScroll: true });
  }

  /** Lights the rows of what is being used right now. */
  light(on: (action: Action) => boolean): void {
    for (const { action, node } of this.rows) node.classList.toggle('lit', on(action));
  }

  /** The action whose row has the focus or the mouse on it. */
  get pointed(): Action | null {
    return this.rows.find(({ node }) => node.matches(':focus-within, :hover'))?.action ?? null;
  }
}
