/** Three stars, of which some are earned. */
import { el } from './dom';

const STAR = 'M12 2.6l2.9 6.1 6.7.9-4.9 4.6 1.2 6.6L12 17.6l-5.9 3.2 1.2-6.6L2.4 9.6l6.7-.9z';

export function stars(earned: number): HTMLElement {
  const one = (k: number): string => `<svg viewBox="0 0 24 24" aria-hidden="true"${k < earned ? ' class="earned"' : ''}><path d="${STAR}"/></svg>`;
  const row = el('span', { class: 'stars', role: 'img', 'aria-label': `${earned} of 3 stars` });
  row.innerHTML = [0, 1, 2].map(one).join('');
  return row;
}
