/**
 * Drawing on the screens of a dashboard. They are looked at from 70 cm, where a millimetre is hardly more than a pixel. So everything is
 * large, bold and bright on black. Lengths are in millimetres, x to the right and y down.
 */
import { drawing } from '../../ui/dom';

export type Pen = CanvasRenderingContext2D;

/** The warning colours are those of the plates on the screen. */
export const INK = { ground: '#07090b', text: '#edf0ed', faint: '#7f888b', block: '#2e363a', red: '#ff5f4c', yellow: '#fccc2d', green: '#6fe0ac', blue: '#7db4ff' };

/** Capitals and figures of Overpass are this high, as a share of the size of the font, and a figure takes this much room from one to the next. */
const CAPITAL = 0.7;
const FIGURE = 0.86;

export interface Lettering {
  colour?: string;
  align?: CanvasTextAlign;
  /** 800 for figures and warnings, 600 for the rest. */
  weight?: 600 | 800;
  /** Words that would be wider than this are made narrower. */
  most?: number;
}

/** How wide letters are whose capitals are `high`. */
export function measure(pen: Pen, words: string, high: number, weight: Lettering['weight'] = 800): number {
  pen.font = `${weight} ${high / CAPITAL}px Overpass, sans-serif`;
  return pen.measureText(words).width;
}

/** Such letters, with their middle at the height y. Returns how wide they are. */
export function write(
  pen: Pen, words: string, x: number, y: number, high: number, { colour = INK.text, align = 'left', weight = 800, most }: Lettering = {},
): number {
  const wide = measure(pen, words, high, weight);
  pen.textAlign = align;
  pen.fillStyle = colour;
  pen.fillText(words, x, y + high / 2, most);
  return Math.min(wide, most ?? Infinity);
}

/** A number that ends at x. Every figure has a place of its own, so that the others keep still when one of them changes. */
export function count(pen: Pen, number: string, x: number, y: number, high: number, colour = INK.text): void {
  let right = x;
  for (const sign of [...number].reverse()) {
    const wide = high * (/\d/.test(sign) ? FIGURE : 0.42);
    write(pen, sign, right - wide / 2, y, high, { colour, align: 'center' });
    right -= wide;
  }
}

/** Clears a picture and lays out what is made for the given size on it, as large as it fits, in the middle. */
export function fit(pen: Pen, width: number, height: number, size: { width: number; height: number }): void {
  pen.fillStyle = INK.ground;
  pen.fillRect(0, 0, width, height);
  const scale = Math.min(width / size.width, height / size.height);
  pen.translate((width - size.width * scale) / 2, (height - size.height * scale) / 2);
  pen.scale(scale, scale);
}

/** A filled block with slightly round corners. */
export function block(pen: Pen, x: number, y: number, width: number, height: number, colour: string): void {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.roundRect(x, y, width, height, Math.min(width, height) * 0.16);
  pen.fill();
}

interface Stroke { path: Path2D; line: number | null; rule: CanvasFillRule }
interface Word { text: string; x: number; y: number; size: number; wide: number }

/** Lines of symbols are drawn a little heavier than on the plates of the screen, because they are smaller here. */
const LINE = 2.5;
const symbols = new Map<string, (Stroke | Word)[]>();

/** Reads the few kinds of SVG elements that the symbols of this game are made of. */
function read(svg: string): (Stroke | Word)[] {
  return [...drawing(`<svg>${svg}</svg>`).children].map((node) => {
    const text = (name: string) => node.getAttribute(name);
    const number = (name: string) => Number(text(name) ?? 0);
    if (node.tagName === 'text') return { text: node.textContent!, x: number('x'), y: number('y'), size: number('font-size'), wide: number('textLength') };
    const path = new Path2D();
    if (node.tagName === 'circle') path.arc(number('cx'), number('cy'), number('r'), 0, 2 * Math.PI);
    else path.addPath(new Path2D(text('d')!), (node as SVGPathElement).transform.baseVal.consolidate()?.matrix);
    const line = node.classList.contains('line') ? LINE : text('fill') === 'none' ? number('stroke-width') : null;
    return { path, line, rule: text('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero' };
  });
}

/** A symbol of the game, from its SVG source, with the origin of its own coordinates at x, y. `scale` is the length of one of its units. */
export function symbol(pen: Pen, svg: string, x: number, y: number, scale: number, colour: string): void {
  let parts = symbols.get(svg);
  if (!parts) symbols.set(svg, (parts = read(svg)));
  pen.save();
  pen.translate(x, y);
  pen.scale(scale, scale);
  pen.fillStyle = pen.strokeStyle = colour;
  pen.lineCap = 'round';
  for (const part of parts) {
    if ('text' in part) spell(pen, part);
    else if (part.line === null) pen.fill(part.path, part.rule);
    else {
      pen.lineWidth = part.line;
      pen.stroke(part.path);
    }
  }
  pen.restore();
}

/** The letters in a symbol stand round x, spread or squeezed until they are `wide`. */
function spell(pen: Pen, { text, x, y, size, wide }: Word): void {
  pen.font = `800 ${size}px Overpass, sans-serif`;
  pen.textAlign = 'left';
  const own = pen.measureText(text).width;
  const gap = wide ? (wide - own) / (text.length - 1) : 0;
  let at = x - (own + gap * (text.length - 1)) / 2;
  for (const letter of text) {
    pen.fillText(letter, at, y);
    at += pen.measureText(letter).width + gap;
  }
}
