/** What is on the displays of a dashboard, without a page to draw them on. */
import { vi } from 'vitest';
import type { CarDisplay } from '../../src/vehicles/cockpit/CarDisplay';
import type { Pen } from '../../src/vehicles/cockpit/pen';
import type { Picture } from '../../src/vehicles/cockpit/Sheet';
import type { Dash } from '../../src/vehicles/Vehicle';

/** What a picture has where, millimetres from its left and its upper edge. Words are `long`, and are made narrower if that is more than `most`. */
export interface Drawing {
  words: { text: string; x: number; y: number; long: number; most: number; align: CanvasTextAlign; colour: string }[];
  fields: { x: number; y: number; width: number; height: number; colour: string }[];
  symbols: { x: number; y: number }[];
  /** How far something is turned, radians clockwise, and how many are upside down. */
  turns: number[];
  flips: number;
}
/** Draws a picture `wide` millimetres wide with a pen that only takes notes. */
export function drawing(picture: Picture, wide: number, high = 66): Drawing {
  // there is no page here to read symbols with
  vi.stubGlobal('document', { createElement: () => ({ content: { firstElementChild: { children: [] } } }) });
  vi.stubGlobal('Path2D', class {});
  const out: Drawing = { words: [], fields: [], symbols: [], turns: [], flips: 0 };
  const own = {
    font: '', fillStyle: '', textAlign: 'left' as CanvasTextAlign,
    measureText: (text: string) => ({ width: text.length * Number(/([\d.]+)px/.exec(own.font)![1]) * 0.6 }), // as wide as the real letters, more or less
    fillText: (text: string, x: number, y: number, most = Infinity) => out.words.push({ text, x, y, long: own.measureText(text).width, most, align: own.textAlign, colour: own.fillStyle }),
    roundRect: (x: number, y: number, width: number, height: number) => out.fields.push({ x, y, width, height, colour: own.fillStyle }),
    translate: (x: number, y: number) => out.symbols.push({ x, y }),
    rotate: (angle: number) => out.turns.push(angle),
    scale: (_: number, y: number) => { if (y < 0) out.flips++; },
  };
  picture.draw(new Proxy(own, { get: (pen, name) => Reflect.get(pen, name) ?? (() => {}) }) as unknown as Pen, wide, high);
  return out;
}

/** How often a display would be drawn anew, if `at` tells what happens at every moment. */
export function drawings(display: Pick<CarDisplay, 'update' | 'looks'>, seconds: number, at: (t: number) => [mph: number, dash: Dash], fps = 60): number {
  let [shown, count] = ['', 0];
  for (let k = 0; k < seconds * fps; k++) {
    display.update(1 / fps, ...at(k / fps));
    const looks = display.looks();
    if (looks !== shown) count++;
    shown = looks;
  }
  return count;
}
