/** The line under the tabs of the controls screen: what one can do here, what is being asked, or what has just happened, with a button that takes it back. */
import { el } from '../dom';
import { cap, withKeys } from '../prompts';
import type { News, Said } from './Bindings';

type Parts = (Said[number] | Node)[];

export class StatusLine {
  readonly node: HTMLElement;
  private readonly text = el('p', { role: 'status' });
  private readonly button = el('button', { class: 'button outline small', type: 'button', onclick: () => this.takeBack() }, 'Undo');
  private undo: News['undo'];
  /** What it says while nothing happens, or null if it says something else now. */
  private resting: string | null = null;

  /** `undone` is called when the player has taken something back. `more` are other buttons at the end of the line. */
  constructor(private readonly undone: () => void, ...more: HTMLElement[]) {
    this.node = el('div', { class: 'line' }, this.text, this.button, ...more);
  }

  /** Nothing is being asked, and nothing has happened that the player may still want to read or take back. */
  get rests(): boolean {
    return this.resting !== null;
  }

  /** Nothing has happened. The text may name {actions}. */
  rest(text: string): void {
    if (text === this.resting) return; // or screen readers would say it again whenever a slider moves
    this.write(withKeys(text), '');
    this.resting = text;
  }

  ask(parts: Parts): void {
    this.write(parts, 'ask');
  }

  tell({ says, undo }: News): void {
    this.write(says, 'news', undo);
  }

  /** The button that takes back what has just happened gets the focus. */
  focusUndo(): void {
    this.button.focus();
  }

  /** What a screen reader says: drawings have a name for that, and what is printed on them is for the eyes. */
  get spoken(): string {
    const copy = this.text.cloneNode(true) as HTMLElement;
    for (const node of copy.querySelectorAll('[aria-hidden]')) node.remove();
    return copy.textContent!;
  }

  private write(parts: Parts, look: string, undo?: News['undo']): void {
    this.undo = undo;
    this.resting = null;
    this.button.hidden = !undo;
    this.text.className = look;
    this.text.replaceChildren(...parts.map((part) => (typeof part === 'string' || part instanceof Node ? part : cap(part, part.action, true))));
  }

  private takeBack(): void {
    this.undo!();
    this.tell({ says: ['Undone.'] });
    this.undone();
  }
}
