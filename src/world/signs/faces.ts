/**
 * Sign faces. Most are SVG files in public/signs that you can edit. A few carry text that changes along
 * the road (mileposts, street names, distances), so those are drawn here, in inches, to Caltrans layouts.
 */
import type { SignInfo } from '../../map/types';
import { border, COLOURS, text, textWidth } from './paint';

export const INCH = 0.0254;
type G = CanvasRenderingContext2D;

export interface Plate {
  /** Plates with the same key share one picture. */
  key: string;
  shape: 'rect' | 'diamond' | 'shield';
  /** Metres. For a diamond, corner to corner. */
  width: number;
  height: number;
  /** Colour carried past the edge so distant signs do not pick up their neighbours in the atlas. */
  edge: string;
  /** Either a picture to load... */
  svg?: string;
  /** ...or a drawing in inches from the top-left corner. */
  draw?(g: G): void;
}

export interface SignFile { about: string; plates: Record<string, { w: number; h: number; shape: Plate['shape']; edge: string }> }

const drawn = (key: string, w: number, h: number, edge: string, draw: (g: G) => void): Plate => ({ key, shape: 'rect', width: w * INCH, height: h * INCH, edge, draw });

/** Caltrans G11-7 paddle: route, county, and the mileage turned on its side. */
function postmile(label: string): Plate {
  const [county, miles] = label.includes(' ') ? (label.split(' ') as [string, string]) : ['', label];
  return drawn(`pm-${label}`, 8, 24, COLOURS.white, (g) => {
    g.fillStyle = COLOURS.black;
    text(g, '1', 4, 4.1, 2.5);
    text(g, county, 4, 8.25, 2.5, 6.6);
    g.save();
    g.translate(2.1, 9.9);
    g.rotate(Math.PI / 2);
    text(g, miles, 0, 0, 4, 8, 'left');
    g.restore();
    g.save();
    g.translate(4.2, 19);
    g.rotate(Math.PI / 2);
    text(g, '00', 0, 0, 2.5, 4.4, 'left');
    g.restore();
    g.fillRect(3.3, 18.9, 0.375, 3.9);
  });
}

/** Green or brown guide sign whose width follows its longest line. */
function guide(kind: string, colour: string, lines: string[], cap: number): Plate {
  const probe = document.createElement('canvas').getContext('2d')!;
  const w = Math.ceil(Math.max(...lines.map((l) => textWidth(probe, l, cap))) + 9);
  const h = lines.length * (cap + 3.4) + 5;
  return drawn(`${kind}-${lines.join('/')}`, w, h, colour, (g) => {
    border(g, w, h, 0, 0.75, 2, COLOURS.white);
    g.fillStyle = COLOURS.white;
    lines.forEach((l, i) => text(g, l, w / 2, 3.4 + (i + 1) * (cap + 3.4) - 2.2, cap));
  });
}

function distances(lines: [string, string][]): Plate {
  const h = lines.length * 12 + 6;
  return drawn(`distance-${lines.join('/')}`, 96, h, COLOURS.green, (g) => {
    border(g, 96, h, 0, 0.75, 2.25, COLOURS.white);
    g.fillStyle = COLOURS.white;
    lines.forEach(([name, miles], i) => {
      text(g, name, 6, 12 * (i + 1), 6, 68, 'left');
      text(g, miles, 90, 12 * (i + 1), 6, 16, 'right');
    });
  });
}

/** Breaks a long name over two lines near the middle. */
function twoLines(name: string): string[] {
  if (name.length < 15) return [name];
  const words = name.split(' ');
  const uneven = (n: number) => Math.abs(words.slice(0, n).join(' ').length - words.slice(n).join(' ').length);
  const best = words.map((_, k) => k).slice(1).reduce((a, b) => (uneven(b) < uneven(a) ? b : a), 1);
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** All plates of one sign, top to bottom. */
export function platesOf(sign: SignInfo, files: SignFile): Plate[] {
  return sign.plates.map((id) => {
    if (id === 'postmile') return postmile(sign.text ?? '');
    if (id === 'street') return guide('street', COLOURS.green, [sign.text ?? ''], 6);
    if (id === 'park') return guide('park', COLOURS.brown, twoLines(sign.text ?? ''), 6);
    if (id === 'distance') return distances(sign.lines ?? []);
    const f = files.plates[id];
    if (!f) {
      console.error(`public/signs/index.json has no plate called "${id}", so it stays blank`);
      return { key: id, shape: 'rect', width: 0.76, height: 0.76, edge: '#ffffff' };
    }
    return { key: id, shape: f.shape, width: f.w / 1000, height: f.h / 1000, edge: f.edge, svg: `${id}.svg` };
  });
}

/** Metres from the road edge up to the bottom of the lowest plate, by California practice. */
export function clearance(sign: SignInfo): number {
  const last = sign.plates[sign.plates.length - 1]!;
  if (last === 'postmile') return 0.61;
  if (last.startsWith('OM3') || last.startsWith('G11')) return 0.91;
  if (last.startsWith('OM1')) return 1.0;
  return sign.plates.length > 1 && !last.startsWith('G28') ? 1.22 : 1.52;
}
