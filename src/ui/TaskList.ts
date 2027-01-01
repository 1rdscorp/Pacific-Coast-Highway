/** The deliveries, the lessons, or the trails: one below the other, each with the best that the player has done so far. */
import { starsFor } from '../modes/ScoreCard';
import { el } from './dom';
import { stars } from './stars';

/** `sign` stands before its title. */
export interface Task { id: string; title: string; blurb: string; sign?: HTMLElement }

/** What stands at the end of a line: the stars for the best score, or that there is none yet. */
export const scoreMark = (score: number | null): HTMLElement[] => (score === null ? [el('small', {}, 'New')] : [stars(starsFor(score, true)), el('small', {}, String(score))]);

export class TaskList {
  readonly root: HTMLElement;
  private readonly marks = new Map<string, HTMLElement>();
  private readonly inputs = new Map<string, HTMLInputElement>();
  private readonly title = el('legend');

  constructor(private readonly name: 'job' | 'lesson' | 'trail', tasks: readonly Task[], private readonly pick: (id: string) => void) {
    this.root = el('fieldset', { class: 'tasks' }, this.title, ...tasks.map(({ id, title, blurb, sign }, k) => {
      const mark = el('span', { class: 'mark' });
      const input = el('input', { type: 'radio', name, value: id, checked: k === 0, onchange: () => this.pick(id) });
      this.marks.set(id, mark);
      this.inputs.set(id, input);
      return el('label', { class: 'task' }, input, el('b', {}, ...(sign ? [sign] : []), title), el('span', { class: 'task-blurb' }, blurb), mark);
    }));
  }

  get chosen(): string {
    return this.root.querySelector<HTMLInputElement>(`input[name="${this.name}"]:checked`)?.value ?? '';
  }

  choose(id: string): void {
    const input = this.inputs.get(id);
    if (input) input.checked = true;
  }

  /** `best`: what stands at the end of each line. */
  show(title: string, best: (id: string) => HTMLElement[]): void {
    this.title.textContent = title;
    for (const [id, mark] of this.marks) {
      mark.replaceChildren(...best(id));
    }
  }
}
