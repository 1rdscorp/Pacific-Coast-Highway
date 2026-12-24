// The Stage 1 stand-in car: a plain mid-size sedan with no brand. Replaced by a proper sedan in Stage 2.
//
// The lower body is one skin: a wall that follows the outline seen from above, and a deck (bonnet, boot)
// laid over it. Which part of the skin is paint, lamp, grille or door gap is decided cell by cell.
import { box, put, THREE } from '../lib.mjs';

const WHEEL = 0.33;
const AXLES = [1.35, -1.45];
const HALF = { width: 0.92, length: 2.42 };
const ARCH = 0.395; // radius of the wheel openings
const FLOOR = 0.24;

const mix = (points, z) => { // smooth curve through [z, height] pairs
  let k = points.findIndex((p) => z <= p[0]);
  if (k < 0) return points.at(-1)[1];
  if (k === 0) return points[0][1];
  const [a, b] = [points[k - 1], points[k]];
  const t = (z - a[0]) / (b[0] - a[0]);
  return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t);
};
/** Height of the bonnet, waistline and boot along the car. */
const deckLine = (z) => mix([[-2.42, 0.93], [-2.2, 1.0], [-1.7, 1.02], [0.2, 0.99], [1.0, 0.97], [1.9, 0.86], [2.42, 0.7]], z);
/** Lower edge of the body, which rises over the wheels. */
const sill = (x, z) => {
  if (Math.abs(x) < 0.8) return FLOOR + 0.03 * Math.max(0, (Math.abs(z) - 2.1) / 0.3);
  const over = AXLES.map((a) => ARCH ** 2 - (z - a) ** 2).filter((q) => q > 0).map((q) => WHEEL + Math.sqrt(q));
  return Math.max(FLOOR, ...over);
};
/** Doors: gaps at these places along the side, a centimetre wide. */
const GAPS = [0.86, -0.12, -1.02];

/** The outline from above, nose first, down the right side and back up the left. */
function outline() {
  const right = [];
  const corner = 0.42;
  for (let k = 0; k <= 8; k++) right.push([(k / 8) * (HALF.width - corner), HALF.length - 0.05 * (k / 8) ** 2]); // nose
  for (let k = 1; k <= 10; k++) {
    const a = (k / 10) * (Math.PI / 2);
    right.push([HALF.width - corner + corner * Math.sin(a), HALF.length - 0.05 - corner + corner * Math.cos(a)]);
  }
  const stops = [];
  for (let z = 1.9; z > -1.96; z -= 0.05) stops.push(z);
  for (const g of GAPS) stops.push(g + 0.005, g - 0.005);
  for (const z of stops.sort((a, b) => b - a)) right.push([HALF.width, z]);
  for (let k = 1; k <= 10; k++) {
    const a = (k / 10) * (Math.PI / 2);
    right.push([HALF.width - corner + corner * Math.cos(a), -HALF.length + 0.03 + corner - corner * Math.sin(a)]);
  }
  for (let k = 1; k <= 8; k++) right.push([(1 - k / 8) * (HALF.width - corner), -HALF.length + 0.03 * (1 - k / 8) ** 2]); // tail
  return [...right, ...right.slice(1, -1).reverse().map(([x, z]) => [-x, z])];
}

/** Joins rings of points into a smooth skin and sorts its cells by material: `pick(row, middle, column)` names it. */
function skin(rings, pick) {
  const n = rings[0].length;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings.flat(2)), 3));
  const cells = new Map();
  const all = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < n; k++) {
      const [a, b, c, d] = [r * n + k, r * n + ((k + 1) % n), (r + 1) * n + k, (r + 1) * n + ((k + 1) % n)];
      const tri = [a, b, c, b, d, c];
      all.push(...tri);
      const middle = [0, 1, 2].map((q) => (rings[r][k][q] + rings[r][(k + 1) % n][q] + rings[r + 1][k][q] + rings[r + 1][(k + 1) % n][q]) / 4);
      const name = pick(r, middle, k);
      if (!cells.has(name)) cells.set(name, []);
      cells.get(name).push(...tri);
    }
  }
  g.setIndex(all);
  g.computeVertexNormals();
  return Object.fromEntries([...cells].map(([name, index]) => {
    const used = [...new Set(index)];
    const place = new Map(used.map((v, k) => [v, k]));
    const part = new THREE.BufferGeometry();
    for (const key of ['position', 'normal']) {
      const from = g.attributes[key];
      part.setAttribute(key, new THREE.BufferAttribute(new Float32Array(used.flatMap((v) => [from.getX(v), from.getY(v), from.getZ(v)])), 3));
    }
    part.setIndex(index.map((v) => place.get(v)));
    return [name, part];
  }));
}

function lowerBody() {
  const plan = outline();
  // the wall bulges a little at the hips and tucks in at the sills
  const wall = [0, 0.12, 0.3, 0.48, 0.6, 0.7, 0.8, 0.9, 1].map((t) => plan.map(([x, z]) => {
    const tuck = 1 - 0.035 * (1 - t) ** 3 - 0.03 * t ** 4;
    const low = sill(x, z);
    const y = low + (deckLine(z) - 0.045 - low) * t;
    return [x * tuck, y, z * (1 - 0.012 * (1 - t) ** 3 - 0.02 * t ** 4)];
  }));
  const deck = [wall.at(-1), ...[0.985, 0.95, 0.86, 0.66, 0.4, 0.15, 0].map((k) => plan.map(([x, z]) => {
    const [px, pz] = [x * k * 0.97, z * k * 0.98];
    return [px, deckLine(pz) - 0.045 * Math.max(0, (k - 0.9) / 0.1) ** 1.5 + 0.02 * (1 - (px / HALF.width) ** 2), pz];
  }))];
  // rows of the wall, counted from the ground: 0 is the lowest strip, 7 the one under the waistline
  const sides = skin(wall, (row, [x, , z], k) => {
    const out = Math.abs(x);
    if (z > 1.98 && out > 0.42 && (row === 4 || row === 5)) return 'headlamp';
    if (z < -2.02 && out > 0.42 && (row === 5 || row === 6)) return 'taillamp';
    if (z > 2.2 && out < 0.5 && row >= 1 && row <= 3) return 'trim'; // grille
    if (Math.abs(z) > 1.92 && row === 0) return 'trim'; // lower edge of the bumpers
    const along = (plan[k][1] + plan[(k + 1) % plan.length][1]) / 2;
    return out > 0.8 && GAPS.some((g) => Math.abs(along - g) < 0.004) ? 'trim' : 'paint';
  });
  return [sides, skin(deck, () => 'paint')];
}

/** Windows, pillars and roof between the waistline and the roof edge. */
function cabin() {
  // corners of one half, front to back: at the waist, then at the roof
  const waist = [[0.0, 1.1], [0.66, 1.02], [0.83, 0.62], [0.85, -0.08], [0.85, -0.16], [0.83, -1.0], [0.66, -1.62], [0.0, -1.7]];
  const roof = [[0.0, 0.32], [0.53, 0.26], [0.6, 0.08], [0.62, -0.1], [0.62, -0.18], [0.6, -0.74], [0.52, -0.98], [0.0, -1.03]];
  const kind = ['glass', 'paint', 'glass', 'trim', 'glass', 'paint', 'glass'];
  const parts = { glass: [], paint: [], trim: [] };
  const tri = (list, ...points) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.flat()), 3));
    g.computeVertexNormals();
    list.push(g);
  };
  const low = (p) => [p[0], deckLine(p[1]) - 0.02, p[1]];
  const high = (p) => [p[0], 1.405 + 0.02 * (1 - (p[0] / 0.62) ** 2), p[1]];
  for (const s of [1, -1]) {
    const m = ([x, y, z]) => [x * s, y, z];
    for (let k = 0; k < waist.length - 1; k++) {
      const [a, b, c, d] = [low(waist[k]), low(waist[k + 1]), high(roof[k]), high(roof[k + 1])].map(m);
      tri(parts[kind[k]], ...(s > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
      const top = (p) => m([p[0], high(p)[1] + 0.035 * (1 - (p[0] / 0.75) ** 2), p[1]]);
      const [e, f] = [top([roof[k][0] * 0.94, roof[k][1] * 0.94 - 0.02]), top([roof[k + 1][0] * 0.94, roof[k + 1][1] * 0.94 - 0.02])];
      const middle = [0, 1.46, -0.36];
      tri(parts.paint, ...(s > 0 ? [c, d, e, d, f, e, e, f, middle] : [c, e, d, d, e, f, e, middle, f]));
    }
  }
  return parts;
}

/** Tyre with rounded shoulders, a dark barrel and five double spokes. `out` is the side that faces away from the car. */
function wheel(out) {
  const ring = (profile, segments) => new THREE.LatheGeometry(profile.map(([r, x]) => new THREE.Vector2(r, x)), segments).rotateZ(-Math.PI / 2);
  const tyre = ring([[0.225, -0.1], [0.3, -0.105], [0.324, -0.085], [WHEEL, -0.04], [WHEEL, 0.04], [0.324, 0.085], [0.3, 0.105], [0.225, 0.1]], 32);
  const barrel = ring([[0.0, 0.02], [0.2, 0.02], [0.225, 0.1], [0.236, 0.103]], 32);
  const lip = ring([[0.214, 0.094], [0.228, 0.106], [0.238, 0.104]], 32);
  const spokes = Array.from({ length: 10 }, (_, k) => put(box(0.02, 0.16, 0.026), 0.082, 0.138, 0, 0, 0, 0.12).applyMatrix4(
    new THREE.Matrix4().makeRotationX((Math.floor(k / 2) * 2 * Math.PI) / 5 + (k % 2 ? 0.16 : -0.16))));
  const hub = ring([[0.0, 0.092], [0.055, 0.088], [0.062, 0.06]], 16);
  const face = (g) => (out > 0 ? g : g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)));
  return { tyre, dark: face(barrel), metal: [lip, hub, ...spokes].map(face) };
}

export default [{
  id: 'test-car',
  file: 'vehicles/test-car.glb',
  about: 'Stage 1 stand-in sedan. 4.85 m long, front faces +Z, ground at y = 0, centred on x and z.',
  nodes: ['body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'],
  build(m) {
    const material = {
      paint: m.material('paint', 0x2c5f78, { metallic: 0.3, roughness: 0.34 }),
      glass: m.material('glass', 0x0c1114, { metallic: 0.1, roughness: 0.08 }),
      trim: m.material('trim', 0x141618, { roughness: 0.8 }),
      headlamp: m.material('headlamp', 0xe9eef0, { roughness: 0.15, emissive: 0xffffff, emissiveStrength: 0.25 }),
      taillamp: m.material('taillamp', 0x9c1512, { roughness: 0.25, emissive: 0x7a0c08 }),
      tyre: m.material('tyre', 0x141414, { roughness: 0.95 }),
      rim: m.material('rim', 0xb8bcc0, { metallic: 0.85, roughness: 0.32 }),
    };
    const parts = [...lowerBody(), cabin()].flatMap((p) => Object.entries(p).map(([name, g]) => [g, material[name]]));
    parts.push([[
      box(1.26, 0.55, 3.9, 0, 0.53, 0), // underside, seen through the wheel openings
      ...AXLES.flatMap((z) => [box(0.26, 0.07, 0.82, 0.745, 0.765, z), box(0.26, 0.07, 0.82, -0.745, 0.765, z)]), // roofs of the wheel wells
      box(0.5, 0.115, 0.03, 0, 0.56, -2.415), // number plate recess
      box(0.06, 0.03, 0.08, 0.87, 1.0, 0.72), box(0.06, 0.03, 0.08, -0.87, 1.0, 0.72),
    ], material.trim]);
    parts.push([[box(0.2, 0.13, 0.1, 0.98, 1.06, 0.72), box(0.2, 0.13, 0.1, -0.98, 1.06, 0.72)], material.paint]);
    m.mesh('body', parts);
    for (const [name, side, z] of [['wheel_fl', 1, AXLES[0]], ['wheel_fr', -1, AXLES[0]], ['wheel_rl', 1, AXLES[1]], ['wheel_rr', -1, AXLES[1]]]) {
      const w = wheel(side);
      m.mesh(name, [[w.tyre, material.tyre], [w.dark, material.trim], [w.metal, material.rim]], { position: [side * 0.79, WHEEL, z] });
    }
  },
}];
