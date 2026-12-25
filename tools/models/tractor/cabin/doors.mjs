// The trims of the doors: padded top under the window, armrest with the switches of the windows, handle, map pocket and loudspeaker.
import { THREE } from '../../lib.mjs';
import { tube } from '../../shared/bars.mjs';
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { cushion, sheet, towards } from '../../shared/solids.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { door } from '../cabShape.mjs';
import { Kit } from './kit.mjs';
import { made, surfaces } from './looks.mjs';
import { FLOOR } from './plan.mjs';
import { around, block, circle, edge, facing, knob, lip, on, rectangle, shaped } from './shapes.mjs';

/** Front and rear edge of the door inside, z. Behind it stands the pillar. */
export const [FRONT, REAR] = [-0.560, -1.690];
/** Lower edge of the window: it rises towards the back. */
export const sill = (z) => lerp(1.962, 2.048, (z + 0.612) / (-1.60 + 0.612));
/** Height of the armrest. In front it runs up to the pad as a grip. */
const rest = (z) => 1.752 + 0.10 * ease(-0.80, -0.66, z);
/** The place on the trim at height y and z, `out` metres from the sheet of the door. For the left side. */
const at = (y, z, out) => [door(y, z) - out, y, z];

/** The four parts of the trim, from top to bottom: how each runs at z, as a list of [height, how far it stands out from the sheet]. */
const PARTS = {
  pad: (z) => [
    [0.002, 0.0125], [0.013, 0.016], [0.019, 0.040], [0.017, 0.066], [0.008, 0.082], [-0.008, 0.091], [-0.045, 0.092], [-0.082, 0.086], [-0.098, 0.074],
    [-0.102, 0.060],
  ].map(([y, out]) => [sill(z) + y, out]),
  insert(z) {
    const [top, bottom] = [sill(z), rest(z)];
    const flat = evenly(top - 0.118, bottom + 0.028, 3).map((y) => [y, 0.069]);
    return [[top - 0.099, 0.050], [top - 0.104, 0.066], ...flat, [bottom + 0.012, 0.066], [bottom + 0.004, 0.056]];
  },
  arm(z) {
    const wide = 0.060 * ease(-0.62, -0.78, z) * ease(-1.60, -1.42, z); // how far it reaches out beyond the trim
    return [
      [0.006, 0.058], [0.010, 0.068], [0.010, 0.074, 0.55], [0.005, 0.080, 0.88], [-0.008, 0.084, 1], [-0.024, 0.083, 1], [-0.037, 0.078, 0.86],
      [-0.045, 0.074, 0.5], [-0.050, 0.064], [-0.052, 0.052],
    ].map(([y, out, share = 0]) => [rest(z) + y, out + share * wide]);
  },
  lower(z) {
    const top = rest(z) - 0.049;
    return [[top, 0.050], [top - 0.008, 0.062], ...evenly(top - 0.03, 1.27, 5).map((y) => [y, 0.066]), [1.235, 0.064], [1.215, 0.052], [FLOOR + 0.005, 0.048]];
  },
};

function trims() {
  const zs = [FRONT, -0.575, ...evenly(-0.61, -1.63, 13), -1.675, REAR];
  const part = (line) => sheet(zs.map((z) => {
    const full = Math.min(ease(FRONT + 0.004, FRONT - 0.03, z), ease(REAR - 0.004, REAR + 0.03, z)); // rounded off at both ends of the door
    return line(z).map(([y, out]) => at(y, z, lerp(Math.min(out, 0.030), out, full)));
  }), towards(-1, 0, 0), 0.7);
  const seam = evenly(-0.62, -1.63, 40).map((z) => at(sill(z) - 0.060, z, 0.0915));
  return [
    ...made('leather', 'charcoal', part(PARTS.pad), part(PARTS.arm)), ...made('leather', 'sand', part(PARTS.insert)), ...made('hard', 'slate', part(PARTS.lower)),
    surfaces.seam('door', ribbon(seam, [-1, 0.05, 0], surfaces.width('door'))),
  ];
}

/** A place on the trim as one sees it from the seats: x towards the front of the truck, y up, z into the cab. */
const spot = (y, z, out) => facing(at(y, z, out), { turn: -Math.PI / 2 });

/** The lever that opens the door in its cup, and a bar to pull it shut. */
function handles(kit) {
  const cup = spot(1.885, -0.835, 0.0705);
  const rim = [[0, 0], ...edge(0.0014, 0.0034, { steps: 1 }), ...lip(0.0014, 0.0034, { inset: 0.0045, steps: 1 }), [0.0055, -0.004]];
  kit.add(cup, 'satin', 'lead', around(rectangle(0.150, 0.056, 0.020, 5), rim, { lid: null }));
  kit.add(cup, 'hard', 'soot', around(rectangle(0.1395, 0.0455, 0.016, 5), [[0, 0.0006], [0.006, 0.0002]]));
  kit.add(on(cup, 0.004, 0, 0.004), 'chrome', 'metal', cushion(0.112, 0.020, 0.012, 5, [6, 3, 2]));
  const bar = [[1.795, -1.300, 0.064], [1.800, -1.303, 0.098], [1.830, -1.305, 0.108], [1.900, -1.310, 0.108], [1.928, -1.313, 0.098], [1.934, -1.316, 0.064]];
  kit.interior.push(...made('rubber', 'charcoal', tube(bar.map((p) => at(...p)), 0.0115, { sides: 9, steps: 12 })));
}

/** Switches on the front of the armrest. The driver has those for both windows and all mirrors, and a small stick to turn the mirrors. */
function switches(kit, driver) {
  const board = facing([door(1.76, -0.90) - 0.108, rest(-0.90) + 0.0105, -0.905], { turn: 0.03 - Math.PI / 2, lean: 1.45 });
  kit.add(board, 'lacquer', 'piano', block(0.170, 0.050, 0.0035, { r: 0.010, e: 0.0012 }));
  const keys = driver ? [[-0.052, 0.011], [-0.052, -0.011], [-0.018, 0.011], [-0.018, -0.011]] : [[-0.035, 0]];
  for (const [x, y] of keys) kit.add(on(board, x, y, 0.0035, { lean: 0.10 }), 'smooth', 'graphite', block(0.026, 0.017, 0.0045, { r: 0.003, e: 0.0014 }));
  if (!driver) return;
  kit.add(on(board, 0.036, 0, 0.0035), 'smooth', 'graphite', knob(0.0125, 0.008, { e: 0.002, sides: 26 }));
  const arrow = new THREE.Shape([[0, 0.0098], [-0.0018, 0.0072], [0.0018, 0.0072]].map((p) => new THREE.Vector2(...p)));
  for (const k of [0, 1, 2, 3]) kit.add(on(board, 0.036, 0, 0.0117, { roll: (k * Math.PI) / 2 }), 'smooth', 'chalk', new THREE.ShapeGeometry(arrow));
}

/** In the lower front corner, behind a grille of rings. It is as wide as a hand, so it has to follow the slope of the trim. */
function loudspeaker(kit) {
  const [y, z, half] = [1.465, -0.80, 0.08];
  const [across, up] = [door(y, z + half) - door(y, z - half), door(y + half, z) - door(y - half, z)].map((d) => Math.atan(d / (2 * half)));
  const place = facing(at(y, z, 0.068), { turn: -across - Math.PI / 2, lean: up });
  kit.add(place, 'hard', 'black', around(circle(0.082, 32), [[0, -0.003], [0, 0.003], [0.002, 0.005], [0.006, 0.005], [0.008, 0.003]], { lid: 0.004 }));
  for (const r of evenly(0.019, 0.071, 4)) {
    const ring = around(circle(r, 24), [[0, 0], [0.003, 0.0020], [0.006, 0]], { lid: null, crease: 0.4 });
    kit.add(on(place, 0, 0, 0.0071 - 0.047 * r), 'hard', 'iron', ring); // they follow the bulge of the cone
  }
}

/** The map pocket, with a bottle of water in it, and on the driver's side a road atlas. */
function pocket(kit, driver) {
  const place = spot(1.42, -1.245, 0.066);
  const outline = shaped([[-0.225, 0.075], [-0.215, -0.09], [-0.195, -0.110], [0.195, -0.110], [0.215, -0.09], [0.225, 0.075]]);
  kit.add(place, 'hard', 'lead', around(outline, [[0, -0.004], [0.002, 0.030], [0.006, 0.044], [0.014, 0.050]]));
  kit.add(place, 'hard', 'soot', block(0.42, 0.012, 0.0405, { r: 0.004 }).translate(0, 0.079, 0));
  const atlas = on(place, 0.045, 0.055, 0.010, { lean: 0.03, roll: 0.03 });
  if (driver) kit.add(atlas, 'paper', 0x8f3b2c, new THREE.BoxGeometry(0.215, 0.15, 0.011).toNonIndexed());
  const bottle = on(place, -0.135, 0.062, 0.024, { lean: 0.06, roll: -0.05 });
  const tin = (r0, r1, high, y) => new THREE.CylinderGeometry(r1, r0, high, 22, 1, true).translate(0, y, 0);
  kit.add(bottle, 'smooth', 0x3f7fa6, tin(0.030, 0.030, 0.17, 0), tin(0.030, 0.013, 0.026, 0.098));
  kit.add(bottle, 'smooth', 'chalk', new THREE.CylinderGeometry(0.0145, 0.0145, 0.018, 20).translate(0, 0.119, 0));
}

/** The trim of the left door. `driver` is false for the one that will be mirrored to the right side. */
export function doorTrim(driver) {
  const kit = new Kit();
  kit.interior.push(...trims());
  handles(kit);
  switches(kit, driver);
  loudspeaker(kit);
  pocket(kit, driver);
  kit.add(spot(1.30, -1.62, 0.066), 'gloss', 0x9a1c16, block(0.024, 0.070, 0.004, { r: 0.004 })); // warns others when the door is open at night
  return kit.interior;
}
