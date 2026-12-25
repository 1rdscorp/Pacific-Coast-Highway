// What one sees through the windows: seats, dashboard, door trims, roof lining, parcel shelf. All of it dark, in one material.
// The steering wheel is a part of its own, because the game turns it.
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { badge } from './badges.mjs';
import { ease, evenly } from '../shared/curves.mjs';
import { onTop } from './fittings.mjs';
import { frontFoot, rearFoot } from './lines.mjs';
import { belt } from './shape.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';

export const COLOUR = {
  cloth: 0x3b3a39, seam: 0x4a4845, plastic: 0x1f2022, soft: 0x2a2a2b, lining: 0x56544f, floor: 0x121213, badge: 0xa9adb2,
};
/** Middle of the steering wheel, and how far its axis is tilted from level, radians. */
export const WHEEL = { at: [0.37, 0.905, 0.55], tilt: 0.42, radius: 0.183 };
const SEAT = 0.37; // from the middle of the car to the middle of a front seat

/** A seat back leaning by `lean` radians, with its foot at [y, z], and a headrest on two posts. */
function back(x, [y, z], w, h, d, lean, head) {
  const turn = (g, up, out = 0) => put(put(g, 0, up, out), x, y, z, -lean);
  const [hw, hh, hd] = head;
  const post = (a) => put(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 5, 1, true), a, 0, 0);
  return [
    ...paint(COLOUR.cloth, turn(cushion(w, h, d, 4, [8, 7, 3]), h / 2)),
    ...paint(COLOUR.cloth, turn(cushion(hw, hh, hd, 3.6, [6, 5, 3]), h + 0.03 + hh / 2, 0.012)),
    ...paint(COLOUR.plastic, ...[-0.055, 0.055].map((a) => turn(post(a), h + 0.015))),
  ];
}

function seats() {
  const front = [SEAT, -SEAT].flatMap((x) => [
    ...paint(COLOUR.cloth, put(cushion(0.52, 0.18, 0.56, 5, [4, 2, 4]), x, 0.45, 0.05, -0.14)),
    ...back(x, [0.47, -0.15], 0.51, 0.59, 0.17, 0.33, [0.27, 0.175, 0.1]),
  ]);
  const rear = [
    ...paint(COLOUR.cloth, put(cushion(1.32, 0.2, 0.52, 6, [6, 2, 3]), 0, 0.43, -0.83, -0.1)),
    ...paint(COLOUR.cloth, put(cushion(1.32, 0.6, 0.18, 6, [8, 4, 2]), 0, 0.71, -1.2, -0.45)),
    ...[[-0.36, 0.27, 0.15], [0, 0.2, 0.1], [0.36, 0.27, 0.15]].flatMap(([x, w, h]) => ( // headrests, a small one in the middle
      paint(COLOUR.cloth, put(cushion(w, h, 0.09, 3.6, [6, 4, 3]), x, 0.955 + 0.6 * h, -1.385, -0.3)))),
  ];
  return [...front, ...rear];
}

/** Dashboard: one shape drawn from side to side, higher in front of the driver. */
function dashboard() {
  const across = evenly(-0.8, 0.8, 18);
  const rows = across.map((x) => {
    const foot = frontFoot(Math.min(0.62, Math.abs(x))) - 0.35 * Math.max(0, Math.abs(x) - 0.62);
    const hood = 0.035 * ease(0.2, 0.09, Math.abs(x - 0.37)); // over the instruments
    const near = 0.70 - 0.03 * ease(0.2, 0.09, Math.abs(x - 0.37)) + 0.05 * (x / 0.76) ** 2;
    const ledge = onTop(Math.abs(x), foot).p[1] - 0.003; // right up to the foot of the windscreen, or one could look out below it
    return [
      [ledge, foot], [Math.min(ledge, 0.965), foot - 0.07], [0.956 + hood, near + 0.04], [0.946 + hood, near],
      [0.925 + hood * 0.4, near + 0.012], [0.86, near + 0.035], [0.79, near + 0.02], [0.66, near + 0.045], [0.45, near + 0.14],
    ].map(([y, z]) => [x, y, z]);
  });
  const screen = put(new THREE.BoxGeometry(0.27, 0.15, 0.012), 0, 0.965, 0.665, -0.16);
  const dials = put(new THREE.PlaneGeometry(0.25, 0.068).rotateY(Math.PI), 0.37, 0.900, 0.689, -0.28);
  const column = put(new THREE.CylinderGeometry(0.04, 0.05, 0.2, 10, 1, true), 0.37, 0.865, 0.64, Math.PI / 2 + WHEEL.tilt);
  return { soft: paint(COLOUR.plastic, sheet(rows, towards(0, 1, -1), 0.9), column), gloss: [screen, dials] };
}

/** One door trim: a sheet from the window sill down to the floor, with an armrest. The other side is a mirror image. */
function doorTrim() {
  const section = [ // [height above the belt, x]
    [0.012, 0.822], [0, 0.785], [-0.088, 0.765], [-0.198, 0.755], [-0.213, 0.70], [-0.253, 0.695], [-0.288, 0.755], [-0.668, 0.775],
  ];
  const rows = evenly(-1.5, 1.06, 10).map((z) => {
    const inward = 0.05 * (ease(-0.75, -1.2, z) + ease(-1.2, -1.5, z)); // the cabin gets narrower towards the tail
    const drop = 0.06 * ease(0.78, 0.9, z); // and in front the trim stays below the wing
    return section.map(([up, x]) => [x - inward, belt(z) + up - drop, z]);
  });
  return paint(COLOUR.soft, sheet(rows, towards(-1, 0, 0), 0.5));
}

/** Shelf behind the rear seat, floor, and the console between the front seats. */
function floorAndShelf() {
  const shelf = sheet(evenly(-0.72, 0.72, 8).map((x) => {
    const end = rearFoot(Math.min(0.6, Math.abs(x))) + 0.06 + 0.4 * Math.max(0, Math.abs(x) - 0.6);
    return [[x, 0.985, -1.36], [x, 0.992, -1.6], [x, 1.0, end]];
  }), towards(0, 1, 0));
  /** The back of the cabin, narrower at the bottom, where the wheel housings are. */
  const behind = [[1.5, 0.21, 0.89], [1.32, 0.55, 0.51]].map(([w, h, y]) => put(new THREE.PlaneGeometry(w, h), 0, y, -1.37));
  const carpet = put(new THREE.PlaneGeometry(1.6, 2.5).rotateX(-Math.PI / 2), 0, 0.27, -0.15);
  const console = put(cushion(0.21, 0.38, 0.98, 10, [3, 3, 4]), 0, 0.45, 0.22, 0.06);
  const lever = put(cushion(0.045, 0.09, 0.05, 3, [2, 2, 2]), 0, 0.68, 0.42, -0.2);
  return [...paint(COLOUR.soft, shelf), ...paint(COLOUR.floor, ...behind, carpet), ...paint(COLOUR.plastic, console, lever)];
}

/** Rear-view mirror under the windscreen. */
const mirror = () => paint(
  COLOUR.plastic, put(cushion(0.24, 0.065, 0.035, 4, [5, 3, 2]), 0, 1.29, 0.29, 0.1),
  put(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 5, 1, true), 0, 1.325, 0.30, 0.5),
);

/** Geometries by material; `sided` is for the left, and needs a mirror image on the right. */
export function interior() {
  const dash = dashboard();
  return { interior: [...seats(), ...dash.soft, ...floorAndShelf(), ...mirror()], sided: doorTrim(), gloss: dash.gloss };
}

/** The steering wheel, standing upright: its axis is z and the driver looks at it along +z. */
export function steeringWheel() {
  const { radius } = WHEEL;
  const rim = new THREE.TorusGeometry(radius, 0.0155, 8, 36);
  const pad = put(cushion(0.18, 0.125, 0.055, 3.4, [5, 4, 2]), 0, -0.005, 0.012);
  const arm = (angle, w) => put(cushion(radius - 0.05, w, 0.018, 8, [2, 2, 1]), (radius + 0.06) / 2, 0, 0.014).rotateZ(angle);
  return [
    ...paint(COLOUR.plastic, rim, pad), ...paint(COLOUR.seam, arm(0, 0.036), arm(Math.PI, 0.036), arm(-Math.PI / 2, 0.03)),
    ...paint(COLOUR.badge, badge(0.05, 0.002).map((g) => put(g, 0, -0.004, -0.0155, 0, Math.PI))),
  ];
}

