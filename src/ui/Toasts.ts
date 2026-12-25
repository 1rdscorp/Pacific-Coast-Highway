/** Short messages that come and go. Screen readers announce them. */
import { el } from './dom';
import { withKeys } from './prompts';

/** Shown for at least this long, and longer when there is more to read. */
const LEAST_SECONDS = 3.5;
const LETTERS_PER_SECOND = 14;

export class Toasts {
  readonly root = el('p', { class: 'toast', role: 'status' });
  private timer = 0;

  show(text: string): void {
    this.root.replaceChildren(...withKeys(text));
    this.root.classList.add('shown');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), Math.max(LEAST_SECONDS, text.length / LETTERS_PER_SECOND) * 1000);
  }

  hide(): void {
    this.root.classList.remove('shown');
  }
}
