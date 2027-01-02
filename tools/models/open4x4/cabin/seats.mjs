// The seats of the open 4x4: brown covers sewn into upright channels, as one likes them where they get wet, with piping round them, on dark shells. Two in front, a bench behind.
import { THREE } from '../../lib.mjs';
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, contour, flowing, lid, lengthOf, loft, pipe, placed, spun, walked } from '../../shared/forms.mjs';
import { cushion } from '../../shared/solids.mjs';
import { FLOOR } from '../tub.mjs';
import { made, SEAT } from './plan.mjs';

/** Width of one channel, metres, and how deep the seams between them are. */
const [CHANNEL, DIP] = [0.050, 0.0085];
/** Half of a section across a seat, from its middle to `half`: channels up to `panel`, then a bolster that stands out by `soft`. Points [aside, out]. `flat` takes the channels away. */
function across(panel, half, soft, deep, flat = 0) {
  const points = [];
  const dip = DIP * (1 - flat);
  for (let u = 0; u < panel - 1e-6; u += CHANNEL / 2) {
    const seam = Math.round(u / (CHANNEL / 2)) % 2 === 1;
    if (seam) points.push([u - 0.0022, 0.0035 * (1 - flat)], [u, -dip * 0.35], [u + 0.0022, 0.0035 * (1 - flat)]);
    else points.push([u, 0.0085], ...(u + CHANNEL / 4 < panel ? [[u + CHANNEL * 0.27, 0.0068]] : []));
  }
  return [...points, [panel, -0.002], [lerp(panel, half, 0.35), soft * 0.85], [lerp(panel, half, 0.68), soft], [half - 0.008, soft * 0.45], [half, -0.018], [half - 0.004, -deep]];
}

/** A cushion to sit on along a path [z, y, radius] from the back to the front. */
function seatCushion(x, path, { panel, half, soft }) {
  const long = lengthOf(path);
  const shares = [0, 0.25, 0.5, 0.66, 0.74, 0.80, 0.86, 1];
  const spots = walked(path, shares.map((t) => t * long));
  const sections = shares.map((t) => flowing(across(panel, half, soft * (1 - 0.75 * ease(0.55, 0.85, t)), 0.085, ease(0.80, 1, t)), { pieces: 1 }));
  return [1, -1].map((s) => loft(sections, (k, u, v) => [x + s * u, spots[k].q[1] + spots[k].n[1] * v, spots[k].q[0] + spots[k].n[0] * v]));
}

/** A backrest: closed rings round it, from its foot to its top edge, which is rounded. It leans back by `lean` and stands on `foot` [z, y]. */
function backrest(x, { foot: [fz, fy], lean, tall, panel, half, soft, thick = 0.085, drop = 0.03 }) {
  const TOP = 0.034;
  const slices = [...[0, 0.18, 0.42, 0.66, 0.86, 1].map((t) => [t * (tall - TOP), 0]),
    ...[0.4, 0.75, 1].map((t) => [tall - TOP + TOP * Math.sin((t * Math.PI) / 2), TOP * (1 - Math.cos((t * Math.PI) / 2))])];
  const rings = slices.map(([h, inset]) => {
    const t = h / tall;
    const b = soft * ease(0, 0.16, t) * (1 - 0.7 * ease(0.55, 0.95, t));
    const w = lerp(0.96, 1, ease(0, 0.2, t)) * lerp(1, 0.86, ease(0.60, 1, t));
    const front = across(panel, half / w, b, 0.05, ease(0.84, 0.95, t)).map(([u, v]) => [u > panel ? u * w : u, v]);
    const row = flowing([...front.slice(0, -1), [half * w, -0.045], [half * w - 0.018, -thick], [half * w * 0.5, -thick - 0.006], [0, -thick - 0.006]], { pieces: 1 });
    const whole = [...row, ...row.slice(1, -1).reverse().map(({ q, n }) => ({ q: [-q[0], q[1]], n: [-n[0], n[1]] }))];
    const middle = -thick * 0.45;
    return whole.map(({ q: [u, v], n }) => ({ q: [u * (1 - inset / half), middle + (v - middle) * (1 - inset / (thick * 0.62))], n }));
  });
  const lay = (k, u, v) => {
    const h = slices[k][0] - drop * Math.abs(u / half) ** 2.4 * ease(0.6, 1, slices[k][0] / tall);
    return [x + u, fy + Math.cos(lean) * h + Math.sin(lean) * v, fz - Math.sin(lean) * h + Math.cos(lean) * v];
  };
  const top = rings.at(-1).map(({ q }) => ({ p: lay(slices.length - 1, ...q) }));
  return [loft(rings, lay, { ring: true }), lid(top, [0, Math.cos(lean), -Math.sin(lean)])];
}

const LEAN = 0.27;
const FRONT = { foot: [-0.235, 0.795], lean: LEAN, tall: 0.560, panel: 0.1375, half: 0.240, soft: 0.034 };
/** A place on a backrest, [height, z]: so far up along it, and out of it to the front. */
const onBack = ({ foot: [z, y], lean }, up, out) => [y + Math.cos(lean) * up + Math.sin(lean) * out, z - Math.sin(lean) * up + Math.cos(lean) * out];
function frontSeat(x) {
  const path = contour([[-0.255, SEAT.y - 0.002], [0.00, SEAT.y - 0.006, 0.5], [0.255, SEAT.y + 0.022, 0.045], [0.300, SEAT.y - 0.060, 0.08], [0.282, SEAT.y - 0.145]], { steps: 3 });
  const [hy, hz] = onBack(FRONT, 0.690, -0.040);
  const [py, pz] = onBack(FRONT, 0.545, -0.045);
  const posts = [-0.052, 0.052].flatMap((u) => placed(spun(contour([[0.006, 0.10], [0.006, 0]]), 8), [x + u, py, pz], [-(Math.PI / 2 + LEAN), 0, 0]));
  const back = backrest(x, FRONT);
  const cover = back.map((g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
  // piping where the channels end and the bolsters begin, up over the top edge, wherever that is, and down behind it to the shell
  const edge = (s) => {
    const u = x + s * 0.139;
    const middle = [0.47, -0.045]; // in the thick of the backrest, below its top edge
    const way = (a) => new THREE.Vector3(0, Math.sin(a) * Math.cos(LEAN) + Math.cos(a) * Math.sin(LEAN), Math.cos(a) * Math.cos(LEAN) - Math.sin(a) * Math.sin(LEAN));
    const over = evenly(0.35, 3.6, 13).map((a) => {
      const ray = new THREE.Raycaster(new THREE.Vector3(u, ...onBack(FRONT, ...middle)), way(a));
      return ray.ray.at(ray.intersectObjects(cover).at(-1).distance + 0.0015, new THREE.Vector3()).toArray();
    });
    const [low, end] = [[[0.01, 0.003], [0.16, 0.003], [0.34, 0.003], [0.45, 0.003]], [[0.42, -0.080]]].map((list) => list.map((q) => [u, ...onBack(FRONT, ...q)]));
    return pipe([...low, ...over, ...end], 0.0042, { sides: 6, steps: 38, up: [1, 0, 0] });
  };
  return [
    ...made('leather', 'seat', seatCushion(x, path, { panel: 0.1375, half: 0.245, soft: 0.030 }), back,
      placed(cushion(0.250, 0.165, 0.092, 3.6, [9, 7, 4]), [x, hy, hz], [-LEAN + 0.08, 0, 0])),
    ...made('leather', 'piping', edge(1), edge(-1)), ...made('satin', 'metal', posts),
    // the shell, and the rails on which it slides
    ...made('hard', 'shell', placed(block(0.440, 0.120, 0.470, 0.020, { steps: 2, without: ['+y'] }), [x, 0.690, 0.005]),
      placed(block(0.430, 0.400, 0.030, 0.012, { steps: 1, without: ['+z'] }), [x, ...onBack(FRONT, 0.235, -0.088)], [-LEAN, 0, 0])),
    ...made('satin', 0x3c3c3c, [-0.17, 0.17].flatMap((u) => [...placed(block(0.040, 0.030, 0.500, 0.005), [x + u, FLOOR.front + 0.016, 0.010]),
      ...[-0.18, 0.20].flatMap((z) => placed(block(0.030, 0.130, 0.060, 0.006), [x + u, 0.580, z]))])),
  ];
}

/** The bench between the boxes over the rear wheels. */
const BENCH = { foot: [-1.255, 0.905], lean: 0.24, tall: 0.400, panel: 0.3875, half: 0.480, soft: 0.022, thick: 0.070, drop: 0.018 };
function bench() {
  const [, y] = BENCH.foot;
  const path = contour([[-1.270, y], [-1.05, y - 0.006, 0.5], [-0.865, y + 0.016, 0.045], [-0.825, y - 0.060, 0.06], [-0.840, FLOOR.rear + 0.010]], { steps: 3 });
  return [
    ...made('leather', 'seat', seatCushion(0, path, BENCH), backrest(0, BENCH)),
    // what it stands on, and the back of its backrest
    ...made('hard', 'shell', placed(block(0.900, 0.110, 0.380, 0.015, { without: ['+y'] }), [0, FLOOR.rear + 0.056, -1.050]),
      placed(block(0.900, 0.300, 0.022, 0.010, { without: ['+z'] }), [0, ...onBack(BENCH, 0.190, -0.078)], [-BENCH.lean, 0, 0])),
  ];
}

export const seats = () => [...frontSeat(SEAT.x), ...frontSeat(-SEAT.x), ...bench()];
