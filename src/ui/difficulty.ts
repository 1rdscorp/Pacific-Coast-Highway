/** How difficult a trail is, as on the signs at trailheads in America: a green circle, a blue square, a black diamond, and the word. */
import type { Difficulty } from '../map/types';
import { el } from './dom';

export const DIFFICULTY: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', difficult: 'Difficult' };
const SHAPES: Record<Difficulty, string> = { easy: '<circle cx="12" cy="12" r="9"/>', medium: '<path d="M4 4h16v16H4z"/>', difficult: '<path d="M12 1.5L22.5 12 12 22.5 1.5 12z"/>' };

/** The sign without the word, which screen readers say. */
export function difficultySign(difficulty: Difficulty): HTMLElement {
  const sign = el('i', { class: `difficulty ${difficulty}`, role: 'img', 'aria-label': DIFFICULTY[difficulty] });
  sign.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SHAPES[difficulty]}</svg>`;
  return sign;
}
