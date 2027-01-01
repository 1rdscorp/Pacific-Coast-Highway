// The seat belts in front: from the hoop behind the shoulders down to the seat, with the tongue hanging on them, and the buckles beside the console.
import { vec } from '../../shared/skin.mjs';
import { block, contour, moulding, net, oblong, placed, slab } from '../../shared/forms.mjs';
import { made, on } from './plan.mjs';

const { cross, minus, unit } = vec;
const WIDE = 0.047;
/** Webbing along points [x, y, z], each with the direction in which its width lies. Seen from both sides. */
export function webbing(points, ways, thick = 0.0008) {
  const rows = points.map((p, k) => {
    const along = unit(minus(points[Math.min(points.length - 1, k + 1)], points[Math.max(0, k - 1)]));
    const side = unit(minus(ways[k], along.map((v) => v * vec.dot(ways[k], along))));
    const out = cross(along, side);
    const at = (s, t) => p.map((v, i) => v + side[i] * s * (WIDE / 2) + out[i] * t * thick);
    return [[-1, 1, out], [1, 1, out], [1, -1, out.map((v) => -v)], [-1, -1, out.map((v) => -v)]].map(([s, t, n]) => ({ p: at(s, t), n }));
  });
  return [net(rows.map((r) => r.slice(0, 2))), net(rows.map((r) => r.slice(2)))];
}

/** Where a belt comes out of its loop on the hoop, on the left. */
export const LOOP = [0.700, 1.360, -0.560];
/** One belt that nobody wears, on the left; the other side is a mirror image. */
export function hanging() {
  const down = [LOOP, [0.680, 1.20, -0.515], [0.655, 1.00, -0.440], [0.640, 0.82, -0.350], [0.640, 0.66, -0.300]];
  const turn = { turn: -0.9 };
  return [
    ...made('cloth', 'belt', webbing(down, down.map(() => [0.35, 0, 1]))),
    ...made('hard', 'plastic', placed(block(0.060, 0.085, 0.032, 0.010, { steps: 2 }), [LOOP[0] + 0.030, LOOP[1] + 0.012, LOOP[2] - 0.028])),
    ...made('satin', 'metal', on([LOOP[0] - 0.006, LOOP[1], LOOP[2] + 0.006],
      turn)(moulding(oblong(0.044, 0.010, 0.004, 2), contour([[0, -0.0012], [0.0008, 0.0014, 0.0009], [0.0058, 0.0014, 0.0010], [0.0064, -0.0012]], { steps: 1 })))),
    ...on([0.668, 1.10, -0.474], turn)(...made('hard', 'plastic', slab(oblong(0.052, 0.028, 0.008, 2), { high: 0.008, round: 0.0025 })),
      ...made('chrome', 'chrome', slab(oblong(0.024, 0.034, 0.003, 2), { high: 0.002, round: 0.0006 }).map((g) => g.translate(0, -0.028, 0.003)))),
  ];
}
/** The buckle on its stalk, between the left seat and the console. */
export const buckle = () => placed([...made('hard', 'plastic', block(0.022, 0.080, 0.038, 0.005, { without: ['-y'] })),
  ...made('smooth', 'red', block(0.013, 0.010, 0.028, 0.003, { without: ['-y'] }).map((g) => g.translate(0, 0.038, 0)))], [0.126, 0.830, -0.215], [-0.25, 0, 0.05]);
