// The seat belts in front: from the reel in the pillar between the doors up to the loop beside the head, and down again to the seat, with the tongue hanging on
// them; and their buckles beside the console.
import { put } from '../../lib.mjs';
import { vec } from '../../shared/skin.mjs';
import { block, contour, facing, moulding, net, oblong, placed, slab } from '../../shared/forms.mjs';
import { HEX, SEAT, surfaces } from './plan.mjs';

const { cross, minus, unit } = vec;
const WIDE = 0.047;

/** Webbing along points [x, y, z], each with the direction in which its width lies. Both faces and the thin edges are there. */
function webbing(points, ways) {
  const rows = points.map((p, k) => {
    const along = unit(minus(points[Math.min(points.length - 1, k + 1)], points[Math.max(0, k - 1)]));
    const side = unit(minus(ways[k], along.map((v) => v * (ways[k][0] * along[0] + ways[k][1] * along[1] + ways[k][2] * along[2]))));
    const out = cross(along, side);
    const at = (s, t) => p.map((v, i) => v + side[i] * s * (WIDE / 2) + out[i] * t * 0.0008);
    return [[-1, 1, out], [1, 1, out], [1, -1, out.map((v) => -v)], [-1, -1, out.map((v) => -v)]].map(([s, t, n]) => ({ p: at(s, t), n }));
  });
  return [net(rows.map((r) => r.slice(0, 2))), net(rows.map((r) => r.slice(2)))];
}

/** One belt that nobody wears, on the left; the other side is a mirror image. */
function hanging() {
  const LOOP = [0.733, 1.105, -0.180];
  const reel = [[0.746, 0.62, -0.170], [0.744, 0.80, -0.172], [0.742, 0.98, -0.176], LOOP];
  const down = [LOOP, [0.726, 0.95, -0.168], [0.716, 0.72, -0.150], [0.708, 0.52, -0.135], [0.712, 0.36, -0.130]];
  const lengthwise = [0, 0, 1];
  const plate = oblong(0.052, 0.030, 0.008, 2);
  const inner = oblong(0.044, 0.010, 0.004, 2);
  return [
    ...surfaces.of(
      'cloth', HEX.belt, webbing(reel.map(([x, y, z]) => [x + 0.004, y, z]), reel.map(() => lengthwise)),
      webbing(down.map(([x, y, z]) => [x - 0.008, y, z]), down.map(() => lengthwise)),
    ),
    // the loop beside the head, on a cover that slides up and down in the pillar
    ...facing([
      ...surfaces.of('hard', HEX.plastic, slab(oblong(0.044, 0.092, 0.015, 3), { high: 0.012, round: 0.004 }).map((g) => put(g, 0, 0.020, -0.018))),
      ...surfaces.of(
        'satin', HEX.metal, moulding(inner, contour([[0, -0.0012], [0.0008, 0.0014, 0.0009], [0.0058, 0.0014, 0.0010], [0.0064, -0.0012]], { steps: 1 })),
      ),
    ], [LOOP[0] - 0.002, LOOP[1], LOOP[2]], { turn: -Math.PI / 2, roll: 0 }),
    // the tongue that goes into the buckle, half way down
    ...facing([
      ...surfaces.of('hard', HEX.plastic, slab(plate, { high: 0.008, round: 0.0025 })), ...surfaces.of(
        'chrome', HEX.chrome, slab(oblong(0.024, 0.034, 0.003, 2), { high: 0.002, round: 0.0006 }).map((g) => g.translate(0, -0.030, 0.003)),
      ),
    ], [down[2][0] - 0.010, down[2][1] + 0.02, down[2][2] - 0.002], { turn: -Math.PI / 2 }),
  ];
}

/** The buckle on its stalk, between seat and console. */
function buckle() {
  const [x, y, z] = [SEAT - 0.243, 0.545, -0.065];
  const body = [
    ...surfaces.of('hard', HEX.plastic, block(0.024, 0.085, 0.040, 0.005, { without: ['-y'] })),
    ...surfaces.of('smooth', HEX.red, block(0.014, 0.010, 0.030, 0.003, { steps: 1, without: ['-y'] }).map((g) => put(g, 0, 0.040, 0))),
  ];
  return placed(body, [x, y, z], [0.30, 0, 0.04]);
}

/** Geometries for the left; the right side is a mirror image. */
export const belts = () => [...hanging(), ...buckle()];
