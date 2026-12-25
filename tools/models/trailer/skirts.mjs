// The panels between legs and wheels that keep the wind from under the trailer: plastic sheets with a rubber lip, on struts.
import { lerp } from '../shared/curves.mjs';
import { vec } from '../shared/skin.mjs';
import { blend, panel, pipe, rgb } from './kit.mjs';
import { BLACK } from './floor.mjs';
import { PAINT } from './livery.mjs';
import { HALF, HEM } from './plan.mjs';
import { plain } from './walls.mjs';

/** Outer face, and where the panels begin and end at their upper and at their lower edge. They have to clear legs and tyres. */
const SKIRT = { x: HALF - 0.026, y: [0.335, HEM.rear + 0.004], front: [-4.15, -3.5], rear: [-9.62, -10.02], lip: 0.055, panels: 4 };
const DUST = rgb(0x968c7c);
const { unit } = vec;

export function skirts() {
  const { x, y: [low, high], front, rear, lip, panels } = SKIRT;
  /** The place a share t of the way from front to rear at height y. */
  const at = (t, y) => {
    const up = (y - low) / (high - low);
    return lerp(lerp(front[0], front[1], up), lerp(rear[0], rear[1], up), t);
  };
  const ts = Array.from({ length: panels * 2 + 1 }, (_, k) => k / (panels * 2));
  const ys = [low, 0.45, 0.62, 0.85, high];
  const dirty = (y) => 0.12 + 0.42 * Math.max(0, 1 - (y - low) / 0.6) ** 1.4;
  const outside = panel(ts, ys, [], (t, y) => {
    const z = at(t, y);
    return { p: [x, y, z], n: [1, 0, 0], c: blend(rgb(PAINT.white), DUST, dirty(y)), ...plain(1.9 - z, 1.3 + ((high - y) / (high - low)) * 1.2) };
  });
  const sheet = (out, y0, y1, c, flip) => panel([0, 1], [y0, y1], [], (t, y) => ({ p: [out, y, at(t, y)], n: [flip ? -1 : 1, 0, 0], c }), flip);
  /** A strip over the joint of two panels. */
  const batten = (t) => {
    const z = at(t, 0.7);
    return panel([-z - 0.03, -z + 0.03], ys, [], (u, y) => (
      { p: [x + 0.003, y, -u], n: unit([1, 0, u < -z ? 0.35 : -0.35]), c: blend(rgb(PAINT.white), DUST, dirty(y) + 0.16), ...plain(2 + u, 1.3 + ((high - y) / (high - low)) * 1.2) }));
  };
  const inside = rgb(0x2a2927);
  const rubber = rgb(0x121314);
  const seams = Array.from({ length: panels - 1 }, (_, k) => (k + 1) / panels);
  const struts = Array.from({ length: panels * 2 }, (_, k) => (k + 0.5) / (panels * 2));
  return {
    wall: [outside, ...seams.map(batten)],
    dark: [
      sheet(x - 0.006, low, high, inside, true),
      sheet(x - 0.001, low - lip, low + 0.012, rubber, false), sheet(x - 0.005, low - lip, low + 0.012, rubber, true),
      ...struts.flatMap((t) => pipe(BLACK, [[x - 0.026, 0.52, at(t, 0.8)], [x - 0.43, high + 0.02, at(t, 0.8)]], 0.013, 5, { ends: false })),
    ],
  };
}
