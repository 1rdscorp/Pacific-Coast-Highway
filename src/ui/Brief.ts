/** The white plate beside the list of lessons: what to do in the one that is chosen, and what counts. */
import type { LessonSpec } from '../modes/types';
import { el } from './dom';
import { withKeys } from './prompts';

export class Brief {
  readonly root = el('section', { class: 'plate brief', 'aria-label': 'The lesson', 'aria-live': 'polite', hidden: true });

  show({ title, brief, counts, vehicle }: LessonSpec): void {
    this.root.replaceChildren(
      el('h2', {}, title), el('p', { class: 'with' }, vehicle === 'car' ? 'With the car' : vehicle === 'truck-full' ? 'With the full truck' : 'With the empty truck'),
      ...brief.map((text) => el('p', {}, ...withKeys(text))),
      el('h3', {}, 'What counts'), el('ul', {}, ...counts.map((text) => el('li', {}, ...withKeys(text)))),
    );
  }
}
