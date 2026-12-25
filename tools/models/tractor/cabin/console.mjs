// The low console under the middle of the dashboard, with two cup holders, a coffee to go and a pair of sunglasses.
import { THREE } from '../../lib.mjs';
import { tube } from '../../shared/bars.mjs';
import { Kit } from './kit.mjs';
import { around, circle, edge, facing, on, rectangle, shaped } from './shapes.mjs';

/** Middle of its top. */
const TOP = facing([-0.012, 1.655, -0.905], { turn: 0.30, lean: Math.PI / 2 - 0.02 });
/** Where the cups stand, metres from there. */
const HOLDERS = [[-0.092, 0.010], [0.002, 0.010]];
/** One glass of the sunglasses. */
const LENS = [[0.026, 0.004], [0.020, 0.019], [-0.018, 0.021], [-0.026, 0.008], [-0.020, -0.015], [0.006, -0.021], [0.022, -0.012]];

/** A paper cup on a place, with a sleeve and a lid. */
function coffee(kit, place) {
  const wall = (r0, r1, from, to) => around(circle(r1, 26), [[r1 - r0, from], [0, to]], { lid: null });
  kit.add(place, 'paper', 0xf0ece2, wall(0.0355, 0.0415, 0, 0.098));
  kit.add(place, 'paper', 0x8a5f3b, wall(0.0382, 0.0412, 0.022, 0.070));
  const lid = [[0.0005, 0.094], [0, 0.098], [0.0010, 0.1005], [0.0035, 0.1015], [0.0045, 0.107], [0.0065, 0.1095], [0.0085, 0.1085], [0.0100, 0.1055]];
  kit.add(place, 'smooth', 'black', around(circle(0.0440, 26), lid));
}

function sunglasses(kit, place) {
  for (const s of [-1, 1]) {
    kit.add(on(place, s * 0.031, 0, 0.012, { lean: -0.9 }), 'lens', 0x1c2226, around(shaped(LENS), [[0, 0], [0.001, 0.002]]));
    kit.add(place, 'hard', 'black', tube([[s * 0.058, 0.004, 0.022], [s * 0.050, 0.02, 0.006], [s * -0.03, 0.026, 0.003]], 0.0018, { sides: 6, steps: 8 }));
  }
}

export function cupConsole() {
  const kit = new Kit();
  const body = [[0.03, -0.45], [0.012, -0.12], [0.002, -0.04], [0, -0.018], ...edge(0.006, 0)]; // from the floor up
  kit.add(TOP, 'hard', 'lead', around(rectangle(0.30, 0.20, 0.035, 4), body, { lid: null }));
  kit.add(TOP, 'rubber', 'black', around(rectangle(0.288, 0.188, 0.030, 5), [[0, -0.0005], [0.004, -0.0025]]));
  const rim = [[0, -0.002], [0.0005, 0.0025], [0.002, 0.0035], [0.004, 0.0035], [0.0055, 0.002], [0.006, -0.002]];
  for (const [x, y] of HOLDERS) {
    kit.add(on(TOP, x, y), 'satin', 'dim', around(circle(0.0445, 28), rim, { lid: null }));
    kit.add(on(TOP, x, y, 0.0004), 'hard', 'night', new THREE.CircleGeometry(0.039, 28));
  }
  coffee(kit, on(TOP, ...HOLDERS[1], 0.0006));
  sunglasses(kit, on(TOP, 0.098, 0.018, 0.004, { roll: 1.25 }));
  return kit;
}
