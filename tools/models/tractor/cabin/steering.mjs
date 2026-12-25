// The steering wheel: a leather rim with stitches, three arms, keys, and the pad of the horn with the badge of the brand.
//
// The finished wheel stands upright round 0, x to the left, y up and z away from the driver, the way the game turns it. What faces the driver
// is easier to make with z towards him, so that is how everything is made here, and turned round at the end.
import { THREE } from '../../lib.mjs';
import { badge } from '../../sedan/badges.mjs';
import { curve, ease, evenly, lerp } from '../../shared/curves.mjs';
import { cushion, sheet } from '../../shared/solids.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { made, surfaces } from './looks.mjs';
import { STEERING } from './plan.mjs';
import { block, placed } from './shapes.mjs';

const { radius: R } = STEERING;
/** Half the thickness of the rim, across and along the axis. */
const RIM = [0.0150, 0.0165];

function rim() {
  const rows = evenly(0, 2 * Math.PI, 76).map((a) => {
    const grip = 1 + 0.09 * ease(0.62, 0.30, Math.abs(Math.sin(a) - 0.12)); // thicker where the hands hold it
    return evenly(0, 2 * Math.PI, 12).map((t) => {
      const r = R + RIM[0] * grip * Math.cos(t);
      return [r * Math.cos(a), r * Math.sin(a), RIM[1] * grip * Math.sin(t)];
    });
  });
  const outwards = (p, n) => {
    const far = Math.hypot(p[0], p[1]);
    return ((far - R) * (n[0] * p[0] + n[1] * p[1])) / far + n[2] * p[2];
  };
  // the stitches run round the inner side, where the driver sees them
  const inner = R - RIM[0] * 0.93;
  const seam = evenly(0, 2 * Math.PI, 96).map((a) => [inner * Math.cos(a), inner * Math.sin(a), RIM[1] * 0.46]);
  const faces = seam.map(([x, y]) => [-x / R, -y / R, 0.55]);
  return [...made('leather', 'charcoal', sheet(rows, outwards, 1.2)), surfaces.seam('wheel', ribbon(seam, faces, surfaces.width('wheel'), { closed: true }))];
}

/** An arm from the hub to the rim at an angle, from the right and anticlockwise: its width and how far its face stands out, each [at the hub, at the rim]. */
function arm(angle, [near, far], [low, high]) {
  const width = curve([[0.055, near], [0.10, lerp(near, far, 0.62)], [0.16, far], [R, far * 1.12]]);
  const out = curve([[0.055, low], [0.11, lerp(low, high, 0.6)], [0.17, high], [R, 0]]);
  // [across, out]
  const section = [[-0.90, -0.014], [-1, -0.007], [-0.93, -0.0015], [-0.80, 0], [0, 0.001], [0.80, 0], [0.93, -0.0015], [1, -0.007], [0.90, -0.014]];
  const rows = [...evenly(0.05, 0.17, 6), 0.19, 0.205, R - 0.006].map((r) => section.map(([y, z]) => [r, (y * width(r)) / 2, out(r) + z]));
  return sheet(rows, (_, n) => n[2], 0.8).rotateZ(angle);
}

/** What is on the keys: strokes [x, y, wide, high] in millimetres. */
const MARKS = { plus: [[0, 0, 5, 1.2], [0, 0, 1.2, 5]], minus: [[0, 0, 5, 1.2]], pause: [[-1.4, 0, 1.2, 5], [1.4, 0, 1.2, 5]], dot: [[0, 0, 2.4, 2.4]] };

/** The keys on one of the arms, s = 1 on the right: louder and quieter there, faster and slower for the cruise control on the left. */
function keys(s) {
  const list = [['plus', 0.118, 0.0065, 0.0135, 24, 17], ['minus', 0.120, -0.0135, 0.0135, 24, 17], [s > 0 ? 'dot' : 'pause', 0.146, -0.0065, 0.0105, 20, 21]];
  return list.flatMap(([mark, x, y, z, w, h]) => { // width and height in millimetres
    const place = new THREE.Matrix4().makeRotationZ(-s * 0.13).setPosition(s * x, y, z);
    const strokes = MARKS[mark].map(([a, b, c, d]) => new THREE.PlaneGeometry(c / 1000, d / 1000).translate(a / 1000, b / 1000, 0.0043));
    return placed(place, made('smooth', 'black', block(w / 1000, h / 1000, 0.004, { r: 0.0035, e: 0.0014 })), made('smooth', 'chalk', strokes));
  });
}

export function steeringWheel() {
  const pad = cushion(0.170, 0.142, 0.052, 3.4, [10, 8, 3]);
  const { position: p } = pad.attributes;
  for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) * (1 + 0.9 * p.getY(k))); // narrower at the bottom, like a shield
  pad.computeVertexNormals();
  const level = [[0.066, 0.046], [0.016, 0.005]];
  return placed(new THREE.Matrix4().makeRotationY(Math.PI), [
    ...rim(),
    ...made('soft', 'charcoal', pad.translate(0, -0.004, 0.001)),
    ...made('satin', 'iron', arm(-0.13, ...level), arm(Math.PI + 0.13, ...level), arm(-Math.PI / 2, [0.080, 0.040], [0.012, 0.004])),
    ...made('chrome', 'metal', badge(0.052, 0.002).map((g) => g.translate(0, 0.004, 0.0278))),
    // what one sees of the hub from the side
    ...made('hard', 'black', new THREE.CylinderGeometry(0.062, 0.050, 0.05, 24, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.032)),
    ...keys(1), ...keys(-1),
  ]);
}
