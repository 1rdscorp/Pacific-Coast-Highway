// Steel W-beam guardrail on timber posts, to the dimensions of the Midwest Guardrail System that Caltrans uses.
// In every model here the traffic side faces +Z, the front of the steel is at z = 0, the rail runs along X and the
// ground is at y = 0. Keep the sizes in step with RAIL in src/world/structures/RoadsideRail.ts.
import { box, cylinder, put, THREE } from '../lib.mjs';
import { boxFaces, noise, paint, paintwork, picture, sheeting, stripedBoard } from './roadside.mjs';

const PANEL = 3.81;              // joint to joint
const MIDDLE = 0.79 - 0.156;     // height of the middle of the steel; its top is at 0.79
const DEPTH = 0.083;
const THICK = 0.004;
const HOLLOW = 0.3;              // depth of the wave at the back compared with the front, see beam()
const POST = { w: 0.152, d: 0.203, top: 0.8, bottom: -1.35 };
const BLOCK = { h: 0.356, d: 0.203 };

// The W seen from the end, from the middle upwards: [height above the middle, depth behind the front].
const HALF = [[0, -DEPTH], [0.018, -DEPTH], [0.03, -0.074], [0.062, -0.014], [0.072, -0.003], [0.083, 0], [0.107, 0],
  [0.118, -0.004], [0.128, -0.016], [0.147, -0.062], [0.156, -0.07]];
const whole = (half) => [...half.slice(1).reverse(), ...half.map(([y, z]) => [-y, z])]; // top to bottom
const WAVE = whole(HALF);
const WAVE_FAR = whole([[0, -0.07], [0.095, 0], [0.156, -0.07]]);

/** How far across the unrolled sheet each point of a wave lies, 0 at the top edge and 1 at the bottom. */
function unrolled(wave) {
  const run = [0];
  for (let k = 1; k < wave.length; k++) run.push(run[k - 1] + Math.hypot(wave[k][0] - wave[k - 1][0], wave[k][1] - wave[k - 1][1]));
  return run.map((v) => v / run.at(-1));
}

/**
 * The steel as a closed shell, with vertices at each x in `xs`. `flat(x)` presses the wave flat: 0 = full W, 1 = a plate.
 *
 * The back has the same W, only shallower. With the true shape its steep flanks would turn towards a driver looking
 * down at the rail, and where antialiasing softens the outline of the front their sunlit slivers would glitter through.
 */
function beam(xs, wave = WAVE, flat = () => 0) {
  const across = unrolled(wave);
  const n = wave.length;
  const position = [];
  const normal = [];
  const uv = [];
  const index = [];
  /** Which way the sheet faces at point k of an outline: square to it, towards the traffic. */
  const facing = (w, k) => {
    const [a, b] = [w[Math.max(0, k - 1)], w[Math.min(n - 1, k + 1)]];
    return new THREE.Vector2(b[1] - a[1], a[0] - b[0]).normalize();
  };
  xs.forEach((x, i) => {
    const front = wave.map(([y, z]) => [y, z + (-DEPTH + 0.004 - z) * flat(x)]);
    const back = front.map(([y, z], k) => [y, k % (n - 1) ? -DEPTH - THICK + (z + DEPTH) * HOLLOW : z - THICK]); // the edges stay thin
    // Once round the shell: down the front, under the bottom edge, up the back and over the top edge. Both edges are
    // shaded like the front; shaded like the back, they would draw a dotted line of sunlight along the rail.
    const ring = [
      ...front.map((p, k) => [p, facing(front, k), k]), [back[n - 1], facing(front, n - 1), n - 1],
      ...back.map((p, k) => [p, facing(back, k).negate(), k]).reverse(), [back[0], facing(front, 0), 0],
    ];
    for (const [[y, z], out, k] of ring) {
      position.push(x, MIDDLE + y, z);
      normal.push(0, out.x, out.y);
      uv.push(x / PANEL + 0.5, across[k]);
    }
    for (let j = 0; i && j < ring.length; j++) {
      if (j === n || j === 2 * n) continue; // where the shading changes there are two points in one place
      const next = (j + 1) % ring.length;
      const [p, q] = [(i - 1) * ring.length, i * ring.length];
      index.push(p + j, p + next, q + next, p + j, q + next, q + j);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Domed bolt heads, six triangles each, sitting on the sheet at the given heights above its middle. */
function bolts(x, heights, r = 0.017) {
  return heights.map((h) => {
    const k = Math.max(1, HALF.findIndex(([y]) => y >= Math.abs(h)));
    const [a, b] = [HALF[k - 1], HALF[k]];
    const z = a[1] + ((b[1] - a[1]) * (Math.abs(h) - a[0])) / (b[0] - a[0]);
    const tilt = Math.atan2(b[1] - a[1], b[0] - a[0]) * Math.sign(h || 1);
    const head = put(new THREE.ConeGeometry(r, 0.012, 6, 1, true), 0, 0, 0.006, Math.PI / 2);
    head.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(head.attributes.position.count * 2).fill(0.3), 2));
    return put(head, x, MIDDLE + h, z, tilt);
  });
}

/** A baulk of timber whose picture keeps its natural size: 0.25 m across the grain, 1.6 m along it. */
function timber(w, h, d, x, y, z, ...faces) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let k = 0; k < uv.count; k++) {
    const [a, b] = size[k >> 2];
    uv.setXY(k, (uv.getX(k) * a) / 0.25 + (k >> 2) * 0.37, (uv.getY(k) * b) / 1.6 + x * 0.41);
  }
  return put(faces.length ? boxFaces(g, ...faces) : g, x, y, z);
}

const post = (x, ...faces) => timber(POST.w, POST.top - POST.bottom, POST.d, x, (POST.top + POST.bottom) / 2, -DEPTH - BLOCK.d - POST.d / 2, ...faces);
const block = (x) => timber(POST.w, BLOCK.h, BLOCK.d, x, MIDDLE, -DEPTH - BLOCK.d / 2, '+x', '-x', '+y', '-y', '+z');

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const SPLICE_ROWS = [0.138, 0.046, -0.046, -0.138];
const SPLICE_X = 0.108; // from the joint

/** Weathered zinc: mottled grey, grime running down the lower half, a seam where panels lap and rust round the bolts. */
function steelPixel(u, v) {
  const x = u * PANEL;
  let g = 168 + 30 * (noise(u * 22, v * 3, 22, 3, 1) - 0.5) + 22 * (noise(u * 190, v * 12, 190, 12, 2) - 0.5);
  g -= 30 * smooth(0.4, 1, v) * noise(u * 70, v * 2, 70, 2, 3);
  g -= 46 * smooth(0.012, 0, Math.abs(x - 0.159));
  let rust = 0.35 * smooth(0.66, 0.95, noise(u * 34, v * 2, 34, 2, 4)) * smooth(0.55, 1, v);
  const across = unrolled(WAVE);
  for (const row of SPLICE_ROWS) {
    const at = across[WAVE.findIndex(([y]) => y <= row)];
    for (const joint of [SPLICE_X, PANEL - SPLICE_X]) {
      const below = v - at;
      rust = Math.max(rust, smooth(0.045, 0.01, Math.abs(x - joint)) * smooth(-0.03, 0, below) * smooth(0.2, 0.02, below) * 0.62 * noise(u * 120, v * 9, 120, 9, 5 + row));
    }
  }
  return [g + (118 - g) * rust, g * 1.005 + (86 - g) * rust, g + (62 - g) * rust];
}

/** Old treated timber: grey-brown with long grain and dark cracks. */
function timberPixel(u, v) {
  const grain = noise(u * 20, v * 4, 20, 4, 11);
  const fine = noise(u * 32, v * 40, 32, 40, 12);
  const crack = smooth(0.74, 0.9, noise(u * 12, v * 3, 12, 3, 13));
  const k = 1 + 0.32 * (grain - 0.5) + 0.2 * (fine - 0.5) - 0.34 * crack;
  return [134 * k, 121 * k, 106 * k];
}

function steelAndTimber(m) {
  const steel = m.material('steel', 0xffffff, { metallic: 0.18, roughness: 0.52 });
  const wood = m.material('timber', 0xffffff, { roughness: 0.92 });
  picture(m, steel, 'weathered steel', 512, 64, steelPixel);
  picture(m, wood, 'weathered timber', 64, 256, timberPixel);
  return { steel, wood };
}

export default [{
  id: 'guardrail-panel',
  file: 'roadside/guardrail-panel.glb',
  about: 'One guardrail panel with its two posts, near version. 3.81 m along X and centered on it, traffic side faces +Z with the front of the steel at z = 0, top of the steel 0.79 m above the ground (y = 0), posts reach 1.35 m into the ground. The game bends copies of it round corners, so keep a few cuts along the length, and call the material of the sheet "steel".',
  build(m) {
    const { steel, wood } = steelAndTimber(m);
    const xs = [-0.5, -0.25, 0, 0.25, 0.5].map((t) => t * PANEL);
    const joints = [-1, 1].flatMap((side) => bolts(side * (PANEL / 2 - SPLICE_X), SPLICE_ROWS));
    const quarter = PANEL / 4;
    m.mesh('guardrail', [
      [[beam(xs), ...joints, ...bolts(-quarter, [0], 0.024), ...bolts(quarter, [0], 0.024)], steel],
      [[-quarter, quarter].flatMap((x) => [post(x, '+x', '-x', '+y', '+z', '-z'), block(x)]), wood],
    ]);
  },
}, {
  id: 'guardrail-panel-far',
  file: 'roadside/guardrail-panel-far.glb',
  about: 'The same guardrail panel with very few triangles, for the distance. Same size and origin as guardrail-panel.',
  build(m) {
    const posts = [-PANEL / 4, PANEL / 4].map((x) => boxFaces(box(POST.w, 1.6, 0.4, x, 0, -DEPTH - 0.2), '+x', '-x', '-z', '+z'));
    m.mesh('guardrail', [[[...paint(0xa3a5a1, beam([-PANEL / 2, PANEL / 2], WAVE_FAR)), ...paint(0x82766a, posts)],
      paintwork(m, { roughness: 0.6, metallic: 0.15 })]]);
  },
}, {
  id: 'rail-reflector',
  file: 'roadside/rail-reflector.glb',
  about: 'Small reflector in the hollow of a guardrail, about 11 cm tall. Its two faces look along the rail, to +X and -X. Same origin as guardrail-panel. The material called "reflector" shines in headlights.',
  build(m) {
    // the hollow is this wide at the back and in front: [behind the front of the steel, half the height]
    const outline = [[-0.078, 0.018], [-0.012, 0.056]];
    const shape = new THREE.Shape([...outline, ...outline.toReversed().map(([z, h]) => [z, -h])].map(([z, h]) => new THREE.Vector2(-z, h)));
    const face = (side) => {
      const g = new THREE.ShapeGeometry(shape);
      if (side < 0) g.scale(-1, 1, 1).setIndex([...g.index.array].reverse());
      return put(g, side * 0.001, MIDDLE, 0, 0, (side * Math.PI) / 2, 0);
    };
    m.mesh('reflector', [[[face(1), face(-1)], m.material('reflector', 0xdcdcd6, { roughness: 0.25 })]]);
  },
}, {
  id: 'guardrail-end',
  file: 'roadside/guardrail-end.glb',
  about: 'Crash terminal for the end of a guardrail. The rail meets it at x = 0 and it reaches to x = 1.6, where a striped plate faces oncoming traffic (+X). Traffic side faces +Z, ground at y = 0. The game mirrors it for the other end. The material called "reflector" shines in headlights.',
  build(m) {
    const z = -DEPTH / 2;
    // a box that widens from the rail to the head: [x, half height, half depth]
    const throat = [[0.42, 0.17, 0.062], [1.25, 0.2, 0.11]];
    const corners = throat.flatMap(([x, h, d]) => [[x, h, d], [x, -h, d], [x, -h, -d], [x, h, -d]]);
    const chute = new THREE.BufferGeometry();
    chute.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap((k) => {
      const [a, b, c, d] = [k, (k + 1) % 4, ((k + 1) % 4) + 4, k + 4].map((q) => corners[q]);
      return [a, b, c, a, c, d].flat();
    }), 3));
    chute.computeVertexNormals();
    const stripes = stripedBoard(0.46, 0.53, 0.105, [0xe3a90f, 0x141414], true).map((g) => put(g, 1.602, MIDDLE, z, 0, Math.PI / 2, 0));
    const cable = put(cylinder(0.013, 0.013, 1.02, 6), 0.52, 0.3, z - 0.02, 0, 0, 1.05);
    m.mesh('terminal', [[[
      ...paint(0xa3a5a1, beam([0, 0.45]), put(chute, 0, MIDDLE, z), box(0.3, 0.5, 0.4, 1.4, MIDDLE, z), box(0.05, 0.54, 0.47, 1.574, MIDDLE, z)),
      ...paint(0x868a88, box(0.1, 1.7, 0.15, 0.3, -0.39, z), box(0.1, 1.55, 0.15, 1.15, -0.34, z), box(0.85, 0.07, 0.07, 0.72, 0.05, z), cable),
    ], paintwork(m, { roughness: 0.55, metallic: 0.15 })], [stripes, sheeting(m, { roughness: 0.55, metallic: 0.15 })]]);
  },
}, {
  id: 'guardrail-shoe',
  file: 'roadside/guardrail-shoe.glb',
  about: 'Where a guardrail meets a bridge: the rail flattens into a plate with five bolts. The rail meets it at x = 0 and it reaches to x = 0.85. Traffic side faces +Z, ground at y = 0. The game mirrors it for the other end.',
  build(m) {
    const xs = [0, 0.12, 0.24, 0.36, 0.48, 0.85];
    const heads = [[0.56, 0.09], [0.56, -0.09], [0.67, 0], [0.78, 0.09], [0.78, -0.09]]
      .map(([x, y]) => put(cylinder(0.022, 0.022, 0.014, 6), x, MIDDLE + y, -DEPTH + 0.01, Math.PI / 2));
    m.mesh('shoe', [[[...paint(0xa3a5a1, beam(xs, WAVE, (x) => smooth(0.1, 0.48, x))), ...paint(0x7d807d, heads)],
      paintwork(m, { roughness: 0.55, metallic: 0.15 })]]);
  },
}];
