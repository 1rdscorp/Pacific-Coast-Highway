/** Short messages that come and go. Screen readers announce them. */
import { el } from './dom';
import { withKeys } from './prompts';

/** Shown for at least this long, and longer when there is more to read. */
const LEAST_SECONDS = 3.5;
const LETTERS_PER_SECOND = 14;

export class Toasts {
  readonly root = el('p', { class: 'toast', role: 'status' });
  private timer = 0;
  /** It says something about the view that the player has at the moment. */
  private aboutView = false;

  show(text: string, aboutView = false): void {
    this.aboutView = aboutView;
    this.root.replaceChildren(...withKeys(text));
    this.root.classList.add('shown');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), Math.max(LEAST_SECONDS, text.length / LETTERS_PER_SECOND) * 1000);
  }

  /** There is something to read. */
  get shown(): boolean {
    return this.root.classList.contains('shown');
  }

  hide(): void {
    this.root.classList.remove('shown');
  }

  /** The player has another view now. Tells whether a message about the old one has been cut short by that. */
  leaveView(): boolean {
    const cut = this.aboutView && this.shown;
    if (cut) this.hide();
    return cut;
  }
}
