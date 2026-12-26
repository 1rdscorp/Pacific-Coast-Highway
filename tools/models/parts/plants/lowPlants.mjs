// Grass, small flowers, and mats that lie on the ground.
import { dice } from './picture.mjs';
import { openPage, writePlant } from './page.mjs';
import { Shape } from './shapes.mjs';

const { PI, sin, cos, sqrt } = Math;
/** Flowers of the ice plant are 8 to 10 cm wide. Those of the picture are that, but the plants of the game are a little larger than the model, a quarter more on Low, where there are fewer of them. */
const FLOWERS = 0.85;

/**
 * Pictures of blades that stand up and lean outwards. They start `root` metres underground, to stand on slopes. `near` and `far` say how many there are, how far from
 * the middle, how much they lean, and how much of the width of the picture each of them shows: another part of it on every one. The picture has several kinds of this plant
 * below one another, all of one size (`rows` in src/world/plants/species.ts); the model wears the first. Without `far` it is simple enough for every distance.
 */
export function tuft(m, page, { seed, height, root, width, near, far = null, petals = false }) {
  const rnd = dice(seed);
  const { picture, all } = openPage(page);
  const [{ box }] = all(petals ? 'petals' : 'row');
  const build = ({ cards, spread, lean, shows = 1 }) => {
    const s = new Shape(picture);
    s.petals = petals ? 1 : 0;
    for (let k = 0; k < cards; k++) {
      const a = (k / cards) * PI * 2 + (rnd() - 0.5) * 0.7;
      const [c, d] = [cos(a), sin(a)];
      const w = (width / 2) * shows;
      const h = (height + root) * (1 - 0.2 * rnd());
      const part = { ...box, x: box.x + Math.round((box.w * (1 - shows) * ((k + 0.5 * rnd()) / Math.max(1, cards - 0.5)))), w: Math.round(box.w * shows) };
      const [ox, oz] = [-d * lean, c * lean];
      const up = [ox, h / 2, oz];
      s.card([-d * spread + ox, h / 2 - root, c * spread + oz], [c * w * (k % 2 ? 1 : -1), 0, d * w * (k % 2 ? 1 : -1)], up, part, (p) => [p[0] * 0.6, 1, p[2] * 0.6], (p) => (p[1] < 0 ? 0.45 : 1));
    }
    return s;
  };
  writePlant(m, picture, far ? [build(near), build(far)] : [build(near)]);
}

/**
 * A mat of ice plant: a low dome that shows the mat from above, with leaves that stand up from it, more of them near its edge, and flowers. The simpler level has fewer and larger leaves, but the very
 * same flowers in the same places: a flower that is too large is the first thing that one sees.
 */
export function mat(m, page, { seed, width, height, leaves, flowers }) {
  const rnd = dice(seed);
  const { picture, cell, all } = openPage(page);
  const { box, wide } = cell('mat');
  const px = box.w / wide;
  const edge = Array.from({ length: 5 }, () => rnd() * 6.28);
  const rim = (a) => 0.86 + 0.09 * sin(a * 2 + edge[0]) + 0.07 * sin(a * 3 + edge[1]) + 0.05 * sin(a * 5 + edge[2]);
  const top = (r) => height * (1 - r ** 2.4 * 1.3);
  const build = (rings, sides, standing, grow = 1) => {
    const s = new Shape(picture);
    const put = (r, a) => {
      const [x, z] = [(cos(a) * r * rim(a) * width) / 2, (sin(a) * r * rim(a) * width) / 2];
      const clip = (v) => Math.min(box.w - 1, Math.max(1, v));
      const y = top(r);
      return s.vertex([x, y, z], [x * 0.35, 1, z * 0.35], [box.x + clip(box.w / 2 + (x * px * 0.98) / Math.max(1, width / wide)), box.y + clip(box.h / 2 + (z * px * 0.98) / Math.max(1, width / wide))], 1 - r ** 4 * 0.4);
    };
    const middle = put(0, 0);
    let last = null;
    for (const r of rings) {
      const ring = Array.from({ length: sides }, (_, k) => put(r, (k / sides) * PI * 2));
      for (let k = 0; k < sides; k++) {
        const n = (k + 1) % sides;
        if (last) s.index.push(last[k], last[n], ring[n], last[k], ring[n], ring[k]);
        else s.index.push(middle, ring[n], ring[k]);
      }
      last = ring;
    }
    const upright = all('leaves');
    for (let k = 0; k < standing; k++) {
      const r = sqrt((k + 0.5) / standing) * 0.97;
      const a = k * 2.39996;
      const { box: b, wide: w, long } = upright[k % upright.length];
      const [x, z] = [(cos(a) * r * rim(a) * width) / 2, (sin(a) * r * rim(a) * width) / 2];
      const turn = a + PI / 2 + (rnd() - 0.5) * 1.6;
      const lean = 0.25 + 0.5 * r;
      const h = (long / 2) * grow * (0.8 + 0.4 * rnd());
      s.card([x + cos(a) * lean * h, top(r) + h * 0.62, z + sin(a) * lean * h], [(cos(turn) * w * grow) / 2, 0, (sin(turn) * w * grow) / 2], [cos(a) * lean * h, h, sin(a) * lean * h], b, (p) => [p[0] * 0.5, 1, p[2] * 0.5], (p) => (p[1] > top(r) + h * 0.3 ? 1 : 0.55));
    }
    s.petals = 1;
    const bloom = all('petals');
    const chance = dice(seed + 1);
    for (let k = 0; k < flowers; k++) {
      const r = 0.25 + 0.6 * chance();
      const a = chance() * 6.28;
      const { box: b, wide: w } = bloom[k % bloom.length];
      const [x, z] = [(cos(a) * r * width) / 2, (sin(a) * r * width) / 2];
      const t = chance() * 6.28;
      const size = (w / 2) * FLOWERS;
      s.card([x, top(r) + 0.075, z], [cos(t) * size, 0.12 * size * (chance() - 0.5), sin(t) * size], [sin(t) * size, 0.12 * size * (chance() - 0.5), -cos(t) * size], b, () => [0, 1, 0]);
    }
    s.petals = 0;
    return s;
  };
  writePlant(m, picture, [build([0.5, 0.82, 1], 9, leaves), build([1], 8, Math.round(leaves / 7), 1.6)]);
}
