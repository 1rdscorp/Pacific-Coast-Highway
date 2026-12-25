// What is over the windshield: the shelf with its lockers and the radio (radio.mjs), sun visors, lamps, and the cord of the horn.
import { THREE } from '../../lib.mjs';
import { tube } from '../../shared/bars.mjs';
import { evenly, lerp, root } from '../../shared/curves.mjs';
import { onto } from '../../shared/onto.mjs';
import { cushion, sheet } from '../../shared/solids.mjs';
import { cab, door, lining, within } from '../cabShape.mjs';
import { INKS, Kit } from './kit.mjs';
import { made } from './looks.mjs';
import { radio } from './radio.mjs';
import { around, bent, block, circle, edge, facing, knob, on, rectangle } from './shapes.mjs';

/** Half the length of the shelf, and its curvature: it follows the bend of the windshield (1 / radius in metres). */
const [HALF, BEND] = [0.935, 0.48];
/** The shelf from the side: [height, how far behind the windshield]. Its face over the driver's forehead leans back. */
const UNDER = [[2.690, 0.085], [2.722, 0.215]];
const FACE = [[2.733, 0.232], [2.872, 0.372]];
const SECTION = [[2.712, 0.030], [2.690, 0.046], [2.686, 0.060], ...UNDER, [2.7265, 0.226], ...FACE, [2.886, 0.380], [2.900, 0.376], [2.905, 0.360]];

/** The windshield at its upper edge inside: z at x. */
function glass(x) {
  const a = Math.min(Math.abs(x), 0.86);
  return onto(cab, [a, 2.68, 0.6], [a, 2.68, -1.8]).p[2];
}
/** A place on one of the two flat parts of the shelf: at x, and a share of the way from its front edge to its rear one. */
function against([a, b], x, share) {
  const turn = Math.atan((glass(x + 0.05) - glass(x - 0.05)) / 0.1);
  const lean = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  return facing([x, lerp(a[0], b[0], share), glass(x) - lerp(a[1], b[1], share)], { turn, lean });
}

function shelf(kit) {
  const rows = evenly(-HALF, HALF, 30).map((x) => SECTION.map(([y, back]) => {
    const z = glass(x) - back;
    return within([Math.sign(x) * Math.min(Math.abs(x), door(y, z) - 0.012), y, z]);
  }));
  kit.interior.push(...made('soft', 'linen', sheet(rows, (_, n) => -n[1] - n[2], 0.5)));
  for (const x of [0.60, -0.62]) {
    kit.add(against(FACE, x, 0.5), 'hard', 'oat', bent(BEND, block(0.40, 0.150, 0.008, { r: 0.014, e: 0.0025, corner: 5 })));
    kit.add(on(against(FACE, x, 0.36), 0, 0, 0.010), 'satin', 'dim', block(0.085, 0.018, 0.009, { r: 0.007, e: 0.003 }));
  }
  const board = against(FACE, 0, 0.5);
  kit.add(board, 'hard', 'black', bent(BEND, around(rectangle(0.42, 0.160, 0.018, 5), [[0, -0.002], ...edge(0.003, 0.005)])));
  radio(kit, on(board, 0, 0, 0.005));
}

/** Two reading lamps beside the radio, and the lamp in the roof. */
function lamps(kit) {
  const rim = [[0, 0], [0.001, 0.005], [0.004, 0.007], [0.007, 0.006], [0.008, 0.002]];
  for (const x of [0.245, -0.27]) {
    const place = against(FACE, x, 0.55);
    kit.add(on(place, 0, 0, 0.005), 'satin', 'dim', around(circle(0.029, 24), rim, { lid: null }));
    kit.add(place, 'lens', 'milk', new THREE.SphereGeometry(0.030, 18, 3, 0, 2 * Math.PI, 0, 0.75).rotateX(Math.PI / 2).translate(0, 0, -0.015));
  }
  const z = -1.42;
  const roof = facing([0, root((y) => lining(0, y, z), 2.5, 3.9) - 0.004, z], { lean: 0.38 - Math.PI / 2 });
  kit.add(roof, 'hard', 'oat', block(0.26, 0.12, 0.020, { r: 0.022, e: 0.008, corner: 4 }));
  kit.add(on(roof, 0, 0, 0.0195), 'lens', 'milk', block(0.17, 0.066, 0.005, { r: 0.012, e: 0.003, corner: 4 }));
  for (const x of [-0.108, 0.108]) kit.add(on(roof, x, 0, 0.019), 'smooth', 'charcoal', block(0.022, 0.034, 0.005, { r: 0.004 }));
}

/** Folded up under the shelf, each with the lid of a small mirror. On the driver's a sticker reminds him how high the trailer is. */
function visors(kit) {
  for (const x of [0.49, -0.49]) {
    const place = on(against(UNDER, x, 0.64), 0, 0, 0.003);
    kit.add(place, 'cloth', 0xa29b8e, block(0.58, 0.148, 0.020, { r: 0.030, e: 0.008, crown: 0.001, steps: 4, corner: 6 }));
    kit.add(on(place, 0, -0.012, 0.0205), 'hard', 'oat', block(0.155, 0.075, 0.0022, { r: 0.006, e: 0.001, steps: 1 }));
    if (x > 0) kit.label(on(place, 0.175, -0.018, 0.0216, { roll: 0.02 }), [0.100, 0.036], (room) => {
      room.text('VEHICLE HEIGHT', 0, 0.0085, 0.0075, INKS.dark, { weight: 700, narrow: 0.9 });
      room.text('13 FT 6 IN', 0, -0.0055, 0.0125, INKS.dark, { weight: 800 });
    }, { ground: [150, 136, 74] });
  }
}

/** The cord of the air horn, which hangs from the roof beside the driver's window. */
function hornCord(kit) {
  const [x, z] = [0.80, -1.07];
  const roof = root((y) => lining(x, y, z), 2.4, 3.2);
  const [end, thread] = [2.575, [[x, roof + 0.01, z], [x + 0.002, roof - 0.06, z - 0.002], [x, 2.61, z], [x, 2.58, z]]];
  kit.interior.push(...made('rubber', 'black', tube(thread, 0.0016, { sides: 4, steps: 5 })));
  kit.add(facing([x, end, z]), 'smooth', 'red', cushion(0.017, 0.045, 0.017, 2.6, [3, 6, 3]));
  kit.add(facing([x, roof - 0.002, z], { lean: -Math.PI / 2 }), 'hard', 'oat', knob(0.014, 0.007, { e: 0.003, sides: 16 }));
}

export function overhead(drawing) {
  const kit = new Kit(drawing);
  for (const group of [shelf, lamps, visors, hornCord]) group(kit);
  return kit;
}
