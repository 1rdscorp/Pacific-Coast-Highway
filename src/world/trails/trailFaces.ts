/**
 * What is printed on the signs of a trail: brown guide signs that show the way to it, the board at its trailhead, START and FINISH, and the numbers of its checkpoints. Drawn in inches, like the signs of
 * the highway in signs/faces.ts. The symbols are those of American trailheads, as on the start screen (ui/difficulty.ts): a green circle, a blue square, a black diamond.
 */
import { random } from '../../core/math';
import type { Difficulty, Side } from '../../map/types';
import { INCH, type Plate } from '../signs/faces';
import { border, COLOURS, text, textWidth } from '../signs/paint';

type G = CanvasRenderingContext2D;

const SYMBOLS: Record<Difficulty, string> = { easy: '#1f8a3f', medium: '#1f5fae', difficult: '#111111' };
const WORDS: Record<Difficulty, string> = { easy: 'EASY', medium: 'MEDIUM', difficult: 'DIFFICULT' };
/** What it takes, for the board. */
const TAKES: Record<Difficulty, string> = { easy: '4H IS ENOUGH', medium: 'TAKES 4WD, EASIER IN 4L', difficult: 'TAKES 4L AND LOCKERS' };
/** Painted letters on brown wood. */
const CREAM = '#fbeec6';
const WOOD = ['#7a563a', '#83603f', '#755136', '#886542', '#7d593c'] as const;

/** Inches. */
export const SIZES = { board: [60, 42], run: [30, 12], marker: [6, 17.7], only: [24, 8] } as const;

const plate = (key: string, [w, h]: readonly [number, number], edge: string, draw: (g: G) => void): Plate => ({ key, shape: 'rect', width: w * INCH, height: h * INCH, edge, draw });

/** The sign for how difficult it is, `size` inches wide, with a white line around it. */
function symbol(g: G, level: Difficulty, x: number, y: number, size: number): void {
  const r = size / 2;
  g.beginPath();
  if (level === 'easy') g.arc(x, y, r, 0, 2 * Math.PI);
  else if (level === 'medium') g.rect(x - 0.88 * r, y - 0.88 * r, 1.76 * r, 1.76 * r);
  else {
    g.moveTo(x, y - 1.12 * r);
    g.lineTo(x + 1.12 * r, y);
    g.lineTo(x, y + 1.12 * r);
    g.lineTo(x - 1.12 * r, y);
    g.closePath();
  }
  g.fillStyle = SYMBOLS[level];
  g.fill();
  g.strokeStyle = COLOURS.white;
  g.lineWidth = 0.1 * size;
  g.stroke();
}

/** An arrow to the left or right, `size` inches long, around a point. */
function arrow(g: G, turn: Side, x: number, y: number, size: number): void {
  const way = turn === 'r' ? 1 : -1;
  const [h, t] = [size / 2, size * 0.1];
  g.beginPath();
  g.moveTo(x - way * h, y - t);
  g.lineTo(x + way * 0.1 * size, y - t);
  g.lineTo(x + way * 0.02 * size, y - 0.34 * size);
  g.lineTo(x + way * 0.17 * size, y - 0.34 * size);
  g.lineTo(x + way * h, y);
  g.lineTo(x + way * 0.17 * size, y + 0.34 * size);
  g.lineTo(x + way * 0.02 * size, y + 0.34 * size);
  g.lineTo(x + way * 0.1 * size, y + t);
  g.lineTo(x - way * h, y + t);
  g.closePath();
  g.fill();
}

/** Breaks a text over two lines that are about equally long. */
function halves(g: G, words: string, cap: number): string[] {
  const all = words.split(' ');
  const length = (k: number): number => Math.max(textWidth(g, all.slice(0, k).join(' '), cap), textWidth(g, all.slice(k).join(' '), cap));
  const best = all.map((_, k) => k).slice(1).reduce((a, b) => (length(b) < length(a) ? b : a), 1);
  return [all.slice(0, best).join(' '), all.slice(best).join(' ')];
}

/** The name without the word "Trail" at its end, which stands below it. */
const named = (name: string): string => name.replace(/ Trail$/, '');

/** Brown guide sign: symbol, name, and an arrow on the side to which one turns. `cap` is the height of its letters: 6 inches on the highway, less where nobody is fast. */
export function turnoffPlate(name: string, level: Difficulty, turn: Side, cap: number): Plate {
  const probe = document.createElement('canvas').getContext('2d')!;
  const lines = [named(name), 'Trail'];
  const words = Math.max(...lines.map((l) => textWidth(probe, l, cap)));
  const [gap, mark, long] = [0.75 * cap, 1.9 * cap, 2.3 * cap];
  const w = Math.ceil(words + mark + long + 4 * gap);
  const h = 2 * cap + 0.62 * cap + 2 * gap;
  return plate(`trail-${name}-${turn}-${cap}`, [w, h], COLOURS.brown, (g) => {
    border(g, w, h, 0, 0.125 * cap, 0.33 * cap, COLOURS.white);
    const left = turn === 'l';
    symbol(g, level, left ? w - gap - mark / 2 : gap + mark / 2, h / 2, mark);
    g.fillStyle = COLOURS.white;
    arrow(g, turn, left ? gap + long / 2 : w - gap - long / 2, h / 2, long);
    const middle = left ? 2 * gap + long + words / 2 : 2 * gap + mark + words / 2;
    lines.forEach((l, k) => text(g, l, middle, gap + cap + k * 1.62 * cap, cap, words));
  });
}

/** At the corner itself: the same symbol and the same arrow, and nothing to read. */
export function cornerPlate(level: Difficulty, turn: Side, cap: number): Plate {
  const [gap, mark, long] = [0.75 * cap, 2.2 * cap, 3.2 * cap];
  const [w, h] = [mark + long + 3 * gap, mark + 2 * gap];
  return plate(`trail-corner-${level}-${turn}-${cap}`, [w, h], COLOURS.brown, (g) => {
    border(g, w, h, 0, 0.125 * cap, 0.33 * cap, COLOURS.white);
    const left = turn === 'l';
    symbol(g, level, left ? w - gap - mark / 2 : gap + mark / 2, h / 2, mark);
    g.fillStyle = COLOURS.white;
    arrow(g, turn, left ? gap + long / 2 : w - gap - long / 2, h / 2, long);
  });
}

/** Below the one with the name. */
export const onlyPlate = (cap: number): Plate => {
  const [w, h] = [4 * cap, 1.34 * cap];
  return plate(`trail-only-${cap}`, [w, h], COLOURS.brown, (g) => {
    border(g, w, h, 0, 0.09 * cap, 0.25 * cap, COLOURS.white);
    g.fillStyle = COLOURS.white;
    text(g, '4x4 ONLY', w / 2, 0.97 * cap, 0.62 * cap, w - 0.5 * cap);
  });
};

/** Planks with their grain, always the same ones for the same board. */
function planks(g: G, w: number, h: number, seed: number): void {
  const any = random(seed);
  WOOD.forEach((colour, k) => {
    const [top, high] = [(k * h) / WOOD.length, h / WOOD.length];
    g.fillStyle = colour;
    g.fillRect(0, top, w, high);
    for (let n = 0; n < 26; n++) {
      const y = top + high * any();
      g.strokeStyle = any() < 0.6 ? `rgba(20, 10, 4, ${0.1 + 0.2 * any()})` : `rgba(210, 170, 120, ${0.04 + 0.08 * any()})`;
      g.lineWidth = 0.05 + 0.13 * any();
      g.beginPath();
      const from = w * (any() * 1.2 - 0.2);
      g.moveTo(from, y);
      g.bezierCurveTo(from + 0.2 * w, y + any() - 0.5, from + 0.4 * w, y + any() - 0.5, from + w * (0.3 + 0.7 * any()), y + 0.6 * (any() - 0.5));
      g.stroke();
    }
    g.fillStyle = 'rgba(12, 6, 2, 0.75)';
    g.fillRect(0, top + high - 0.16, w, 0.16);
  });
}

/** The board: name, how difficult it is, how long, what it is like and what it takes. */
export function boardPlate({ name, level, miles, blurb }: { name: string; level: Difficulty; miles: number; blurb: string }): Plate {
  const [w, h] = SIZES.board;
  return plate(`trail-board-${name}`, SIZES.board, WOOD[2], (g) => {
    planks(g, w, h, name.length);
    border(g, w, h, 1.1, 0.28, 1.2, CREAM);
    g.fillStyle = CREAM;
    const [middle, wide] = [w / 2, w - 7];
    text(g, named(name).toUpperCase(), middle, 7.9, 4.6, wide);
    text(g, 'TRAIL', middle, 12.5, 2.6);
    for (const from of [4, middle + 7.5]) g.fillRect(from, 11, middle - 11.5, 0.3);
    symbol(g, level, 12, 20.3, 9);
    g.fillStyle = CREAM;
    text(g, WORDS[level], 20.5, 20.4, 4.4, 33, 'left');
    text(g, `${miles.toFixed(1)} MILES, 4x4 ONLY`, 20.5, 24.9, 2.3, 33, 'left');
    halves(g, blurb, 2.1).forEach((l, k) => text(g, l, middle, 30.2 + 3.3 * k, 2.1, wide));
    text(g, TAKES[level], middle, h - 3.9, 2.3, wide);
  });
}

/** START, and FINISH with the squares of a flag at its ends. */
export function runPlate(what: 'start' | 'finish'): Plate {
  const [w, h] = SIZES.run;
  return plate(`trail-${what}`, SIZES.run, COLOURS.brown, (g) => {
    g.fillStyle = COLOURS.white;
    if (what === 'finish') {
      const q = h / 6;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) for (const x of [i * q, w - (i + 1) * q]) g.fillRect(x, j * q, q, q);
    } else border(g, w, h, 0, 0.6, 1.5, COLOURS.white);
    g.fillStyle = COLOURS.white;
    text(g, what.toUpperCase(), w / 2, 8.3, 4.6, w - (what === 'finish' ? 10 : 5));
  });
}

/** The sheet on the front and the back of a marker post: the number in black on white, which one reads from afar, the symbol, and a band of yellow. */
export function markerPlate(number: number, level: Difficulty): Plate {
  const [w, h] = SIZES.marker;
  const post = '#5d3a20';
  return plate(`trail-marker-${level}-${number}`, SIZES.marker, post, (g) => {
    g.fillStyle = post;
    g.fillRect(0, 0, w, h);
    g.fillStyle = COLOURS.white;
    g.fillRect(0.3, 0.4, w - 0.6, 7.2);
    g.fillStyle = COLOURS.black;
    text(g, String(number), w / 2, 6.55, 5.1, w - 1.2);
    symbol(g, level, w / 2, 10.9, 4.1);
    g.fillStyle = '#f2c230';
    g.fillRect(0.3, 14.2, w - 0.6, 2.6);
  });
}
