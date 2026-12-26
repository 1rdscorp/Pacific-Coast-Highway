// Bushes: rounded lumps with twigs all over them, and more of them in the shade inside. The twigs are pictures of scanned plants.
import { dice } from './picture.mjs';
import { openPage, writePlant } from './page.mjs';
import { matchBrightness, matchShade, photograph } from './photograph.mjs';
import { billboard, Shape, softLight, twigs } from './shapes.mjs';

/** Places for the pictures of the whole bush from afar, below the twigs. */
const FAR = { front: { x: 136, y: 516, w: 112, h: 120 }, side: { x: 264, y: 516, w: 112, h: 120 }, above: { x: 392, y: 516, w: 112, h: 120 } };
/** The same for its flowers. */
const FAR_PETALS = { front: { x: 200, y: 420, w: 96, h: 88 }, side: { x: 304, y: 420, w: 96, h: 88 }, above: { x: 408, y: 420, w: 96, h: 88 } };

/** Three large dark twigs that cross in the middle of a lump and reach down to the ground. */
function heart(shape, rnd, [x, y, z], [across, up], leaves, light) {
  const turn = rnd() * Math.PI;
  for (let k = 0; k < 3; k++) {
    const a = turn + (k * Math.PI) / 3;
    const { box } = leaves[k % leaves.length];
    const side = [Math.cos(a), 0, Math.sin(a)];
    shape.twig([x, -0.1 * y, z], [0, 1, 0], side, y * 1.1 + up * 1.15, across * 2.3, box, light.normalAt, (p) => 0.35 + 0.25 * light.shadeAt(p), 0.1);
  }
}

/**
 * `lumps` is [[x, y, z, radius x, radius y, radius z, twigs], ...], metres. `scale` is the size of a twig compared with the scan, `core` that of the dark inside compared
 * with its lump. `flowers`, if there are any: { share: how many for each twig, scale: as that of the twigs, up: how much they grow upwards rather than outwards, reach: how
 * far out they stand compared with the lump }.
 */
export function bush(m, page, { seed, height, width, lumps, scale = 1, core = 0.55, up = 1.1, wild = 0.3, foot = 0.4, floor = -0.35, flowers = null }) {
  const rnd = dice(seed);
  const { picture, all } = openPage(page);
  const [leaves, bloom] = [all('leaves'), flowers && all('petals')];
  const light = softLight([0, height * 0.22, 0], { height, reach: width / 2, foot, up: 0.4 });
  const sized = (list, grow) => (k) => { const { box, wide, long } = list[k % list.length]; return { box, wide: wide * grow, long: long * grow }; };
  /** Covers a bush with a share of its twigs and flowers, and makes these larger where there are fewer. */
  const dress = (shape, [share, grow], [open, wide]) => {
    for (const l of lumps) {
      const [centre, radius] = [l.slice(0, 3), l.slice(3, 6)];
      twigs(shape, rnd, { centre, radius, count: Math.max(3, Math.round(l[6] * share)), up, wild, floor }, sized(leaves, scale * grow), light);
      if (!flowers) continue;
      shape.petals = 1;
      const count = Math.max(2, Math.round(l[6] * flowers.share * open));
      twigs(shape, rnd, { centre, radius, count, up: flowers.up ?? 1.6, wild: 0.2, floor: 0, reach: flowers.reach ?? 1.12 }, sized(bloom, (flowers.scale ?? 1) * wide), light);
      shape.petals = 0;
    }
  };

  const near = new Shape(picture);
  for (const l of lumps) heart(near, rnd, l.slice(0, 3), l.slice(3, 6).map((r) => r * core), leaves, light);
  dress(near, [1, 1], [0.8, 1]);

  const frame = { width: width * 1.2, bottom: -height * 0.03, top: height * (flowers ? 1.25 : 1.12) };
  for (const view of Object.keys(FAR)) photograph(near, FAR[view], view, frame);
  const far = new Shape(picture);
  billboard(far, { ...frame, flat: 0.5 }, FAR);
  matchBrightness(far, near, FAR, frame, 0.88);

  // at middle distance twigs stand round the same photographs, but not the one that lies flat: Low shows this model close up as well, where it would look like a plate
  const middle = new Shape(picture);
  billboard(middle, frame, { front: FAR.front, side: FAR.side });
  dress(middle, [0.35, 1.3], [0.55, 1.25]);
  matchShade(middle, near, frame, 0.82); // close up a bush also lies in the shadow that it throws on itself

  if (flowers) {
    for (const view of Object.keys(FAR_PETALS)) photograph(near, FAR_PETALS[view], view, frame, true);
    far.petals = 1;
    billboard(far, { ...frame, flat: 0.5 }, FAR_PETALS);
    far.petals = 0;
  }
  writePlant(m, picture, [near, middle, far]);
}
