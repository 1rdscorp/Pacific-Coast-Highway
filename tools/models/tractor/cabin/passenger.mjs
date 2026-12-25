// The passenger's side of the dashboard: glove box, tray and vents, and the things that somebody left there.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../../lib.mjs';
import { tube } from '../../shared/bars.mjs';
import { evenly } from '../../shared/curves.mjs';
import { letters } from '../../shared/letters.mjs';
import { onto } from '../../shared/onto.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { NAMES } from '../fittings.mjs';
import { cab } from '../cabShape.mjs';
import { face, topAt, TRAY } from './dash.mjs';
import { Kit } from './kit.mjs';
import { made } from './looks.mjs';
import { around, block, facing, on, padded, rectangle } from './shapes.mjs';
import { vent } from './vent.mjs';

/** A place on the face of the dashboard, looking straight away from it. */
function onFace(x, y) {
  const d = 0.02;
  const across = (face(x + d, y) - face(x - d, y)) / (2 * d);
  const up = (face(x, y + d) - face(x, y - d)) / (2 * d);
  return facing([x, y, face(x, y)], { turn: Math.atan(across), lean: Math.atan(up) });
}

/** A place on top of the dashboard, looking up from it: y points ahead. */
function onTop(x, z, roll = 0) {
  const slope = (topAt(x, z + 0.03) - topAt(x, z - 0.03)) / 0.06;
  return on(facing([x, topAt(x, z), z], { lean: Math.PI / 2 - Math.atan(slope) }), 0, 0, 0, { roll });
}

/** Lays a flat shape that looks up on the curved top of the dashboard round x and z, turned by `roll`. */
function laid(g, x, z, roll) {
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  const flat = mergeVertices(g.deleteAttribute('normal'), 1e-5);
  const p = flat.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const [u, v] = [p.getX(k) * c - p.getY(k) * s, p.getX(k) * s + p.getY(k) * c];
    p.setXYZ(k, x - u, topAt(x - u, z + v) + p.getZ(k), z + v);
  }
  flat.computeVertexNormals();
  return flat;
}

/**
 * A plate on the face of the dashboard that follows its curve: `wide` by `high` round x and y, `thick`, with round corners (r). A flat one would stand
 * off where the dashboard turns away in front of the door, and sink in where it turns towards the driver.
 */
function plate(x, y, wide, high, thick, r) {
  const edge = Math.min(0.0025, thick / 2); // rounded off by so much in front
  const corner = evenly(0, Math.PI / 2, 3).map((a) => ({ along: r * (1 - Math.cos(a)), half: high / 2 - r * (1 - Math.sin(a)), out: a ? thick : thick - edge }));
  const end = [{ ...corner[0], out: SUNK }, ...corner];
  const middle = evenly(r, wide - r, 14).slice(1, -1).map((along) => ({ along, half: high / 2, out: thick }));
  const rows = [...end, ...middle, ...[...end].reverse().map((row) => ({ ...row, along: wide - row.along }))].map(({ along, half, out }) => {
    const at = x - wide / 2 + along;
    const [side, front] = [Math.min(out, thick - edge), Math.max(half - edge, half / 2)];
    return [[-half, SUNK], [-half, side], [-front, out], [front, out], [half, side], [half, SUNK]].map(([up, off]) => [at, y + up, face(at, y + up) - off]);
  });
  return sheet(rows, towards(0, 0, -1), 0.9);
}
/** The edges of such a plate reach so far into the dashboard, which is not quite as round as its curve, metres. */
const SUNK = -0.004;

/** The lid with a dark joint round it, a latch, the name of the truck, and a strip of brushed metal over it. */
function gloveBox(kit) {
  const [x, y, front] = [-0.535, 1.788, 0.0098];
  kit.interior.push(
    ...made('hard', 'night', plate(x, y, 0.507, 0.167, 0.0052, 0.022)), ...made('hard', 'slate', plate(x, y, 0.499, 0.159, front, 0.0195)),
    ...made('satin', 'dim', plate(x, y + 0.101, 0.62, 0.012, 0.0055, 0.005)),
  );
  const latch = onFace(x, y + 0.048);
  kit.add(on(latch, 0, 0, front - 0.0004), 'hard', 'black', block(0.092, 0.030, 0.0022, { r: 0.010, e: 0.0015 }));
  kit.add(on(latch, 0, 0.002, front + 0.0004, { lean: -0.12 }), 'satin', 'dim', block(0.080, 0.018, 0.0055, { r: 0.007, e: 0.0025 }));
  kit.add(on(onFace(x - 0.150, y - 0.055), 0, 0, front + 0.0006), 'satin', 'metal', letters(NAMES.model.toUpperCase(), 0.0095, 0.30));
}

/** In the tray over it: a rubber liner, a torch and a pair of gloves. */
function tray(kit) {
  const { from, to, low } = TRAY;
  const floorAt = (x, back) => facing([x, low + 0.001, face(x, 1.95) + back], { lean: Math.PI / 2 });
  kit.add(floorAt((from + to) / 2, 0.082), 'rubber', 'black', block(to - from - 0.012, 0.155, 0.003, { r: 0.008, e: 0.001, steps: 1 }));
  const torch = floorAt(-0.415, 0.055);
  const tilt = Math.PI / 2 - 0.12;
  kit.add(torch, 'smooth', 0xb08f35, new THREE.CylinderGeometry(0.0125, 0.0125, 0.105, 16).rotateZ(tilt).translate(0.01, 0, 0.0165));
  kit.add(torch, 'smooth', 'black', new THREE.CylinderGeometry(0.0175, 0.0135, 0.034, 16).rotateZ(tilt).translate(-0.056, -0.008, 0.0165));
  const lines = [evenly(-1, 1, 10), evenly(-1, 1, 4), [-1, 0, 1]];
  const hidden = (a, b, c) => c <= 0;
  const creased = (a, b, c) => [a, b * (1 + 0.12 * Math.sin(a * 60)), c + 0.003 * Math.sin(a * 45 + b * 70)];
  for (const [x, colour, side, up, roll] of [[-0.655, 0x86694a, 0, 0.012, 0.25], [-0.640, 0x7d6245, 0.010, 0.026, -0.10]]) {
    kit.add(on(floorAt(x, 0.055), side, 0, up, { roll }), 'leather', colour, padded(0.165, 0.082, 0.019, { plump: 4, lines, form: creased, hidden }));
  }
}

/** On top of the dashboard: a mat with a note pad and a pen. */
function top(kit) {
  const [x, z, roll] = [-0.27, -0.585, -0.03];
  const rim = [[0, -0.002], [0.0010, 0.0024], [0.0030, 0.0034], [0.0052, 0.0026], [0.0066, 0.0008]];
  kit.add(new THREE.Matrix4(), 'rubber', 'soot', laid(around(rectangle(0.330, 0.150, 0.026, 5), rim), x, z, roll));
  const mat = onTop(x, z, roll);
  const pad = on(mat, -0.062, -0.010, 0.0012, { roll: 0.35 });
  const sharp = { r: 0.0015, e: 0.0004, steps: 1, corner: 1 };
  kit.add(pad, 'paper', 0xc9bd85, block(0.076, 0.112, 0.007, sharp));
  kit.add(on(pad, 0, 0.0505), 'hard', 0x7a3b2a, block(0.0775, 0.012, 0.0082, sharp));
  const pen = on(mat, 0.065, -0.012, 0.0055, { roll: -1.15 });
  kit.add(pen, 'smooth', 'charcoal', new THREE.CylinderGeometry(0.0042, 0.0042, 0.125, 10));
  kit.add(pen, 'satin', 'metal', new THREE.CylinderGeometry(0.0044, 0.0044, 0.006, 10).translate(0, 0.010, 0));
  kit.add(pen, 'satin', 'metal', new THREE.CylinderGeometry(0.0040, 0.0008, 0.013, 10).translate(0, -0.069, 0));
}

/** A camera that films the road, stuck to the windshield near its upper edge, with its cable. */
function camera(kit) {
  const x = -0.05;
  const glass = (y) => onto(cab, [x, y, 0.6], [x, y, -1.8]).p[2] - 0.009; // the inner side
  const y = 2.600;
  const lean = Math.atan((glass(y + 0.02) - glass(y - 0.02)) / 0.04); // of the glass: its upper edge is further back
  kit.add(facing([x, y, glass(y)], { lean }), 'hard', 'black', block(0.050, 0.044, 0.007, { r: 0.006, e: 0.002 }));
  kit.add(facing([x, y - 0.004, glass(y) - 0.004]), 'hard', 'black', block(0.026, 0.022, 0.030, { r: 0.004 }));
  const body = facing([x, y - 0.012, glass(y) - 0.046], { lean: -0.05 });
  const lines = [evenly(-1, 1, 6), evenly(-1, 1, 6), [-1, -0.8, 0.8, 1]];
  kit.add(body, 'hard', 'black', padded(0.082, 0.046, 0.030, { plump: 5, lines }));
  kit.add(on(body, 0, 0, 0.0142), 'gloss', 'piano', block(0.056, 0.030, 0.0014, { r: 0.003, e: 0.0004, steps: 1 }));
  const cable = [[x - 0.036, y - 0.004, glass(y) - 0.040], ...[y + 0.03, y + 0.06, y + 0.095].map((h) => [x - 0.045, h, glass(h) - 0.004])];
  kit.interior.push(...made('rubber', 'black', tube(cable, 0.0018, { sides: 4, steps: 6 })));
}

/** The papers of the load on a clipboard, on the seat beside the driver. */
function clipboard(kit) {
  const board = on(facing([-0.60, 1.672, -1.255], { lean: Math.PI / 2 - 0.10 }), -0.02, 0, 0, { roll: -0.22 });
  kit.add(board, 'wood', 0x6b4a2e, block(0.228, 0.318, 0.004, { r: 0.008, e: 0.0012, steps: 1 }));
  kit.add(on(board, 0, 0.140, 0.004), 'chrome', 'metal', block(0.105, 0.028, 0.0075, { r: 0.006, e: 0.003 }));
  const SMALLER = 5; // the paper takes little room in the picture
  const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map((p) => p.map((v) => v / SMALLER));
  const page = on(board, 0, -0.010, 0.0048).multiply(new THREE.Matrix4().makeScale(SMALLER, SMALLER, 1));
  kit.label(page, [0.208 / SMALLER, 0.272 / SMALLER], (sheet) => {
    const ink = [62, 68, 76];
    sheet.text('BILL OF LADING', 0, 0.115 / SMALLER, 0.0115 / SMALLER, ink, { weight: 800 });
    for (const [k, y] of evenly(0.086, -0.115, 11).entries()) {
      sheet.fill([box(-0.090, y - 0.0009, 0.090, y + 0.0009)], [150, 154, 158]);
      if (k % 3) sheet.fill([box(-0.086, y + 0.003, -0.046 + 0.027 * ((k * 5) % 4), y + 0.0085)], ink, 0.75); // an entry on the line
    }
  }, { ground: [226, 224, 215] });
  const pen = on(board, -0.055, -0.035, 0.0092, { roll: -0.5 });
  kit.add(pen, 'smooth', 0x24476e, new THREE.CylinderGeometry(0.0040, 0.0040, 0.13, 10));
  kit.add(pen, 'smooth', 0x24476e, new THREE.CylinderGeometry(0.0040, 0.0006, 0.012, 10).translate(0, -0.071, 0));
}

export function passengerSide(drawing) {
  const kit = new Kit(drawing);
  for (const x of [-0.786, -0.236]) vent(kit, onFace(x, 1.950), 0.078, 0.082);
  for (const group of [gloveBox, tray, top, camera, clipboard]) group(kit);
  return kit;
}
