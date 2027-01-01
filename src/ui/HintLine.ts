/**
 * The yellow line that says what to do next. It can change all the time, for example while the truck backs up to its trailer. Then
 * the figures change in their places, not too often to be read, and the box around them stays where it is.
 */
import { el } from './dom';
import { withKeys } from './prompts';

/** Figures change at every third update, which is about three times a second. */
const READABLE = 3;

export class HintLine {
  readonly node = el('p', { class: 'hint', role: 'status', hidden: true });
  private text = '';
  /** The text without its figures. Keys, such as {reset}, belong to the words. */
  words = '';
  private updates = 0;

  /** Called at every update of the display, about ten times a second. An empty text hides the line. */
  show(text: string): void {
    this.updates++;
    if (text === this.text) return;
    const parts = text.split(/\b(\d+)\b/); // words and figures in turn
    const words = parts.filter((_, i) => i % 2 === 0).join('0');
    if (words !== this.words) this.write(parts);
    else if (this.updates < READABLE) return; // one of the next updates brings the latest figures
    else this.node.querySelectorAll('.figure').forEach((figure, i) => { figure.textContent = parts[2 * i + 1]!; });
    this.text = text;
    this.words = words;
    this.updates = 0;
  }

  private write(parts: string[]): void {
    const { node } = this;
    const { style } = node;
    const counted = !!node.querySelector('.figure');
    const counts = parts.length > 1;
    node.hidden = parts.join('') === '';
    // screen readers say the line when its words change, not at every figure
    node.replaceChildren(...parts.flatMap((part, i) => (i % 2 ? el('span', { class: 'figure', 'aria-live': 'off' }, part) : withKeys(part))));
    node.classList.toggle('counts', counts);
    // from one line with figures to the next the box may grow, but it does not shrink again
    if (!counts || !counted) style.minWidth = style.minHeight = '';
  }

  /** Once the line has its place: while its figures change, the box stays as large as it is there. */
  hold(): void {
    const { node } = this;
    if (!node.querySelector('.figure')) return;
    const { width, height } = node.getBoundingClientRect();
    node.style.minWidth = `min(var(--most), ${Math.ceil(width)}px)`;
    node.style.minHeight = `${Math.ceil(height)}px`;
  }
}
