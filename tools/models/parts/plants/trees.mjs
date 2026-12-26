// Trees: a trunk and limbs, and clouds of foliage at their ends. The foliage is made of pictures of scanned twigs.
import { dice, mix } from './picture.mjs';
import { openPage, writePlant } from './page.mjs';
import { matchBrightness, matchShade, photograph } from './photograph.mjs';
import { billboard, lump, pick, Shape, softLight } from './shapes.mjs';

/** Places for the pictures of the whole tree from afar, between the twigs and the bark. */
const FAR = { front: { x: 4, y: 260, w: 248, h: 248 }, side: { x: 260, y: 260, w: 248, h: 248 }, above: { x: 4, y: 516, w: 160, h: 160 } };

/**
 * The trunk of the tree from afar: so many times as thick as in life, and so many metres deeper in the ground, because the land is drawn more coarsely there and may lie lower than where the tree
 * stands. It ends so many metres inside the foliage above it.
 */
const POST = { thicker: 1.25, deeper: 3, inside: 0.5 };

/** Three dark pictures that cross inside a lump, so that one does not see through it: two upright ones and one that lies flat. */
function heart(shape, rnd, [x, y, z, rx, ry, rz], share, leaves, light) {
  const a = rnd() * Math.PI;
  const [c, s] = [Math.cos(a) * rx * share, Math.sin(a) * rz * share];
  const up = ry * share * 1.15;
  const dim = (p) => light.shadeAt(p) * 0.72; // they lie in the shadow of the others as well
  for (const [right, top] of [[[c, 0, s], [0, up, 0]], [[-s, 0, c], [0, up, 0]], [[c, 0, s], [-s, 0, c]]]) shape.card([x, y, z], right, top, pick(leaves, rnd), light.normalAt, dim);
}

/** A trunk made simple: straight from below the ground to the lowest of the lumps of foliage that are right above it. */
function post(trunk, lumps) {
  const [foot] = trunk;
  /** The middle of the trunk at a height. */
  const at = (y) => {
    const k = Math.max(1, trunk.findIndex(([, up]) => up >= y));
    const [a, b] = [trunk[k - 1], trunk[k]];
    return a.map((v, i) => mix(v, b[i], Math.max(0, (y - a[1]) / (b[1] - a[1]))));
  };
  const above = lumps.flatMap(([x, y, z, rx, ry, rz]) => {
    const [tx, , tz] = at(y);
    const aside = Math.hypot((x - tx) / rx, (z - tz) / rz);
    return aside < 1 ? [y - ry * Math.sqrt(1 - aside ** 2)] : [];
  });
  const top = at(Math.min(...above) + POST.inside);
  const [thick] = at(0).slice(3);
  const down = POST.deeper / (top[1] - foot[1]);
  return [[...[0, 1, 2].map((k) => foot[k] - (top[k] - foot[k]) * down), thick * POST.thicker], [...top.slice(0, 3), top[3] * POST.thicker]];
}

/**
 * `limbs` is [[[x, y, z, thickness], ...], ...], the trunk first; `foliage(rnd)` returns lumps [x, y, z, radius x, radius y, radius z, cards]. `card` is the size of a picture,
 * metres, and `core` that of the dark ones inside a lump compared with the lump.
 */
export function tree(m, page, { seed, height, width, limbs, foliage, card, core, tilt, droop = 0, floor = -0.35, eye, own = 0.5 }) {
  const rnd = dice(seed);
  const { picture, cell, all } = openPage(page);
  const boxes = { leaves: all('leaves').map((c) => c.box), bark: cell('bark').box };
  const light = softLight(eye, { height, reach: width / 2, foot: 0.72, up: 0.35 });
  const lumps = foliage(rnd);
  const leafy = (shape, { cards, size, grow = 1 }) => {
    for (const l of lumps) lump(shape, rnd, { centre: l.slice(0, 3), radius: l.slice(3, 6).map((r) => r * grow), cards: cards(l[6]), size: card * size, tilt, droop, floor, own }, boxes, light);
  };

  const near = new Shape(picture);
  for (const l of limbs) near.limb(l, l === limbs[0] ? 7 : 3, boxes.bark, 0.85);
  for (const l of lumps) heart(near, rnd, l, core, boxes.leaves, light);
  leafy(near, { cards: (n) => n, size: 1 });

  const far = new Shape(picture);
  const frame = { width, bottom: 0, top: height };
  for (const view of Object.keys(FAR)) photograph(near, FAR[view], view, frame);
  billboard(far, { ...frame, flat: 0.72 }, FAR);
  matchBrightness(far, near, FAR, frame, 1.3); // the sky that shines through a crown close up is missing on the photographs
  // the photographs show the trunk too, but not in the small copies of them that one sees from afar: without this one crowns would hang in the air
  far.limb(post(limbs[0], lumps), 3, boxes.bark, 0.85);

  // at middle distance twigs stand round the same photographs, but not the one that lies flat: Low shows this model close up as well, where it would look like a plate
  const middle = new Shape(picture);
  middle.limb(limbs[0].filter((_, k) => k % 2 === 0 || k === limbs[0].length - 1), 3, boxes.bark, 0.85);
  billboard(middle, frame, { front: FAR.front, side: FAR.side });
  leafy(middle, { cards: (n) => Math.max(3, Math.round(n / 3)), size: 1.45, grow: 0.92 });
  matchShade(middle, near, frame, 1.35);
  writePlant(m, picture, [near, middle, far]);
}
