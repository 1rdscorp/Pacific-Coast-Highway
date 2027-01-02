// The seat belts in front: from the reel in the pillar between the doors up to the loop beside the head, and down again to the seat, with the tongue hanging on them; and their buckles beside the console.
import { put } from '../../lib.mjs';
import { vec } from '../../shared/skin.mjs';
import { block, contour, facing, moulding, net, oblong, placed, slab } from '../../shared/forms.mjs';
import { THICK } from './lining.mjs';
import { made, SEAT, wallAt } from './plan.mjs';

const { cross, minus, unit } = vec;
const WIDE = 0.047;

/** Webbing along points [x, y, z], each with the direction in which its width lies. Both faces are there, `thick` metres from its middle. */
export function webbing(points, ways, thick = 0.0008) {
  const rows = points.map((p, k) => {
    const along = unit(minus(points[Math.min(points.length - 1, k + 1)], points[Math.max(0, k - 1)]));
    const side = unit(minus(ways[k], along.map((v) => v * (ways[k][0] * along[0] + ways[k][1] * along[1] + ways[k][2] * along[2]))));
    const out = cross(along, side);
    const at = (s, t) => p.map((v, i) => v + side[i] * s * (WIDE / 2) + out[i] * t * thick);
    return [[-1, 1, out], [1, 1, out], [1, -1, out.map((v) => -v)], [-1, -1, out.map((v) => -v)]].map(([s, t, n]) => ({ p: at(s, t), n }));
  });
  return [net(rows.map((r) => r.slice(0, 2))), net(rows.map((r) => r.slice(2)))];
}

const Z = -0.178;
/** On the lining of the pillar between the doors, `off` metres away from it. */
const on = (y, off) => [wallAt(y, Z) - THICK - off, y, Z];
/** Where a belt comes out of its loop beside the head, on the left. */
export const LOOP = on(1.425, 0.014);

/** One belt that nobody wears, on the left; the other side is a mirror image. */
function hanging() {
  const reel = [[0.776, 0.94, Z + 0.004], [0.776, 1.10, Z + 0.003], [...on(1.28, 0.006)], LOOP];
  const down = [LOOP, [0.772, 1.27, -0.166], [0.760, 1.04, -0.150], [0.752, 0.84, -0.138], [0.748, 0.66, -0.132]];
  const lengthwise = [0, 0, 1];
  const inner = oblong(0.046, 0.011, 0.004, 2);
  return [
    ...made('cloth', 'belt', webbing(reel.map(([x, y, z]) => [x + 0.004, y, z]), reel.map(() => lengthwise)), webbing(down.map(([x, y, z]) => [x - 0.008, y, z]), down.map(() => lengthwise))),
    // the loop beside the head, on a cover that slides up and down in the pillar
    ...facing([
      ...made('hard', 'plastic', slab(oblong(0.046, 0.096, 0.012, 3), { high: 0.012, round: 0.004 }).map((g) => put(g, 0, 0.022, -0.018))),
      ...made('satin', 'metal', moulding(inner, contour([[0, -0.0012], [0.0008, 0.0016, 0.0009], [0.0060, 0.0016, 0.0010], [0.0066, -0.0012]], { steps: 1 }))),
    ], [LOOP[0] - 0.002, LOOP[1], LOOP[2]], { turn: -Math.PI / 2 }),
    // the tongue that goes into the buckle, half way down
    ...facing([...made('hard', 'plastic', slab(oblong(0.054, 0.030, 0.006, 2), { high: 0.008, round: 0.0025 })),
      ...made('chrome', 'chrome', slab(oblong(0.025, 0.034, 0.003, 2), { high: 0.002, round: 0.0006 }).map((g) => g.translate(0, -0.030, 0.003)))],
      [down[2][0] - 0.010, down[2][1] + 0.02, down[2][2] - 0.002], { turn: -Math.PI / 2 }),
  ];
}

/** The buckle on its stalk, between seat and console. */
const buckle = () => placed([
  ...made('hard', 'plastic', block(0.024, 0.085, 0.040, 0.005, { without: ['-y'] })),
  ...made('smooth', 'red', block(0.014, 0.010, 0.030, 0.003, { steps: 1, without: ['-y'] }).map((g) => put(g, 0, 0.040, 0))),
], [SEAT - 0.248, 0.890, -0.085], [0.30, 0, 0.04]);

/** Geometries for the left; the right side is a mirror image. */
export const belts = () => [...hanging(), ...buckle()];
