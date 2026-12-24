// The Point Sur light station on its rock: the 1889 sandstone lighthouse in its notch on the seaward side, and the
// keepers' buildings along the ridge above it. Positions and sizes come from the OpenStreetMap footprints; heights
// come from the game's terrain.
import { box, cylinder, put, THREE } from '../lib.mjs';
import { both, openings, shell, wallpaper } from './buildings.mjs';
import { boxFaces, noise, paint, paintwork, picture } from './roadside.mjs';

const ROOF = 0x5a5550;
const IRON = 0x1b1c1e;
const WHITEWASH = 0xd9d6cc;
const CREAM = 0xcfc4a8;
const TIMBERING = 0x4b3f35;
const STONE_TILE = 3.2; // metres of wall per picture

/** Squared sandstone blocks in eight courses, each course shifted against the next. */
function stonePixel(u, v) {
  const row = Math.floor(v * 8);
  const down = v * 8 - row;
  const shift = noise(row + 0.5, 0.5, 8, 1, 31);
  const along = ((u + shift) % 1) * 5;
  const block = Math.floor(along);
  const joint = Math.min(down, 1 - down) < 0.05 || Math.min(along - block, 1 - along + block) < 0.03;
  const tone = 0.86 + 0.24 * noise(block + 0.5, row + 0.5, 5, 8, 32) + 0.14 * (noise(u * 40, v * 40, 40, 40, 33) - 0.5);
  const warm = noise(block + 0.5, row + 0.5, 5, 8, 34) * 0.08;
  return joint ? [139, 130, 113] : [178 * tone * (1 + warm), 164 * tone, 139 * tone * (1 - warm)];
}

function materials(m) {
  const stone = m.material('sandstone', 0xffffff, { roughness: 0.92 });
  picture(m, stone, 'sandstone', 160, 128, stonePixel);
  return { stone, trim: paintwork(m, { roughness: 0.8 }), glass: m.material('glass', 0x343f43, { roughness: 0.1 }) };
}

/** Collects shapes by material while a building is put together. */
class Bin {
  stone = [];
  trim = [];
  glass = [];
  add({ stone = [], trim = [], glass = [] }) {
    this.stone.push(...stone);
    this.trim.push(...trim);
    this.glass.push(...glass);
  }
  /** Turns and moves everything collected so far. */
  move(x, y, z, turn) {
    for (const g of [...this.stone, ...this.trim, ...this.glass]) put(g, x, y, z, 0, turn, 0);
    return this;
  }
}

/** A pitched-roof building with evenly spaced windows. `skin` is 'stone' or a paint colour. */
function gabled({ w, l, eave, ridge, skin, rows = [1.5], base = 9, chimneys = [] }) {
  const { walls, roof } = shell(w, [[-l / 2, eave], [0, ridge], [l / 2, eave]], 0.45, 0.2, STONE_TILE);
  const bin = new Bin();
  bin.add(skin === 'stone' ? { stone: [walls] } : { trim: paint(skin, walls) });
  bin.add({ trim: paint(ROOF, roof), stone: [wallpaper(boxFaces(box(w - 0.1, base, l - 0.1, 0, -base / 2, 0), '+x', '-x', '+z', '-z'), STONE_TILE)] });
  const windows = (length, at) => rows.flatMap((y) => {
    const n = Math.max(1, Math.round(length / 3.4));
    return Array.from({ length: n }, (_, k) => ({ x: ((k + 0.5) / n - 0.5) * length, y, w: 0.95, h: 1.45, bars: 0 }));
  }).filter((q) => q.y < at);
  const { panes, frames } = both(openings('+z', l / 2, windows(w, eave)), openings('-z', l / 2, windows(w, eave)),
    openings('+x', w / 2, windows(l * 0.8, eave)), openings('-x', w / 2, windows(l * 0.8, eave)));
  bin.add({ trim: frames, glass: panes });
  for (const x of chimneys) bin.add({ stone: [wallpaper(box(0.9, 2.6, 0.7, x, ridge - 0.2, 0), STONE_TILE)] });
  return bin;
}

/** Upright and leaning boards on the upper floor, the half-timbered look of the head keeper's house. */
function halfTimbering(w, l, y0, y1) {
  const boards = [];
  for (const [length, at, turn] of [[w, l / 2, 0], [w, l / 2, Math.PI], [l, w / 2, Math.PI / 2], [l, w / 2, -Math.PI / 2]]) {
    const n = Math.round(length / 1.45);
    const wall = [box(length, 0.22, 0.05, 0, y0, at + 0.03), box(length, 0.2, 0.05, 0, y1 - 0.1, at + 0.03)];
    for (let k = 0; k <= n; k++) wall.push(box(0.17, y1 - y0, 0.05, (k / n - 0.5) * (length - 0.17), (y0 + y1) / 2, at + 0.03));
    boards.push(...wall.map((g) => put(g, 0, 0, 0, 0, turn, 0)));
  }
  return paint(TIMBERING, boards);
}

function lighthouse(bin) {
  // terrace in the notch of the rock, with a deep retaining wall on the seaward side
  bin.add({ stone: [wallpaper(box(24, 15, 17, 0, -7.5, 0), STONE_TILE)] });
  const wing = (w, l, eave, ridge, x, z, turn) => bin.add(gabled({ w, l, eave, ridge, skin: 'stone', base: 0.2, rows: [2.1] }).move(x, 0, z, turn));
  wing(21, 7.2, 4.3, 6.7, 0, -4, 0);              // boilers for the fog signal, watch room and oil store
  wing(7.4, 7, 4.1, 6.3, -6.6, 2.8, Math.PI / 2); // seaward wing
  // the square tower stands in the middle, facing the sea
  const [side, top, z] = [5.6, 8.7, 1];
  bin.add({ stone: [
    wallpaper(boxFaces(box(side, top, side, 0, top / 2, z), '+x', '-x', '+z', '-z'), STONE_TILE),
    wallpaper(box(side + 0.5, 0.35, side + 0.5, 0, 0.4, z), STONE_TILE), wallpaper(box(side + 0.4, 0.3, side + 0.4, 0, top - 0.5, z), STONE_TILE),
    wallpaper(box(side + 0.8, 0.3, side + 0.8, 0, top - 0.15, z), STONE_TILE),
  ] });
  for (const [face, x] of [['+z', 0], ['-z', 0], ['+x', -z], ['-x', z]]) {
    const { panes, frames } = openings(face, side / 2 + (face === '+z' ? z : face === '-z' ? -z : 0), [{ x, y: 2.4, w: 0.9, h: 1.7 }, { x, y: 6.3, w: 0.9, h: 1.7 }]);
    bin.add({ glass: panes, trim: frames });
  }
  // iron gallery and lantern, painted black
  const deck = top + 0.12;
  const iron = [box(side + 1.7, 0.18, side + 1.7, 0, deck, z)];
  const reach = side / 2 + 0.78;
  for (const y of [0.55, 1.1]) for (const s of [-1, 1]) iron.push(box(reach * 2, 0.05, 0.05, 0, deck + y, z + s * reach), box(0.05, 0.05, reach * 2, s * reach, deck + y, z));
  for (let k = 0; k < 24; k++) {
    const t = ((k % 6) / 6 - 0.5) * 2 * reach;
    const [x, dz] = [[t, -reach], [reach, t], [-t, reach], [-reach, -t]][Math.floor(k / 6)];
    iron.push(box(0.05, 1.1, 0.05, x, deck + 0.55, z + dz));
  }
  const [r, sill, head] = [1.9, deck + 1.2, deck + 4];
  iron.push(cylinder(r, r, 1.2, 16, 0, deck + 0.6, z), cylinder(r + 0.18, r + 0.12, 0.22, 16, 0, head, z), cylinder(r + 0.1, 0.42, 1.25, 16, 0, head + 0.72, z),
    cylinder(0.42, 0.3, 0.3, 12, 0, head + 1.45, z), put(new THREE.SphereGeometry(0.3, 10, 7), 0, head + 1.75, z));
  for (let k = 0; k < 16; k++) {
    const a = ((k + 0.5) / 16) * Math.PI * 2;
    iron.push(put(box(0.07, head - sill, 0.07), Math.sin(a) * r, (sill + head) / 2, z + Math.cos(a) * r, 0, a, 0));
  }
  bin.add({ trim: paint(IRON, iron) });
  return { focus: [0, (sill + head) / 2, z], lens: cylinder(0.92, 0.92, 2.5, 16, 0, (sill + head) / 2, z) };
}

// [what, x, z] on the map and the ground height there, then the direction of the long side and the size.
const LIGHTHOUSE_AT = [589.11, 7885.79];
const RIDGE = [
  { what: 'oil house', at: [632.9, 7919.9], y: 75, along: [0.75, 0.66], w: 6, l: 4, eave: 2.8, ridge: 4, skin: 'stone' },
  { what: 'carpenter and blacksmith shop', at: [750.8, 7968.7], y: 103, along: [0.62, -0.78], w: 11.1, l: 6.3, eave: 3.1, ridge: 5.2, skin: WHITEWASH },
  { what: 'barn', at: [771.7, 7982.5], y: 99.8, along: [0.725, 0.688], w: 10.8, l: 8.4, eave: 3.6, ridge: 6.8, skin: WHITEWASH, rows: [1.7] },
  { what: 'pump house', at: [810.9, 7998.6], y: 104.8, along: [0.7, 0.71], w: 5, l: 4.8, eave: 2.7, ridge: 4.3, skin: WHITEWASH },
  { what: 'hoist engine house', at: [831.5, 8007.9], y: 102.7, along: [0.71, -0.7], w: 7, l: 5.9, eave: 3.3, ridge: 5.4, skin: 'stone' },
  { what: "assistant keepers' three-storey house", at: [833, 8022], y: 101, along: [0.76, 0.65], w: 17, l: 12.5, eave: 7.6, ridge: 12.2, skin: 'stone', rows: [1.6, 4.2, 6.6], chimneys: [-5.5, 0, 5.5] },
  { what: "head keeper's house", at: [846.2, 8037.4], y: 100.7, along: [0.92, -0.39], w: 11.8, l: 8.7, eave: 5.7, ridge: 8.8, skin: CREAM, rows: [1.6, 4.3], chimneys: [-3], timbered: [3, 5.6] },
  { what: 'mess hall', at: [863.7, 8048.1], y: 101, along: [0.57, 0.82], w: 16.4, l: 7.3, eave: 2.9, ridge: 4.6, skin: CREAM },
];

/** Tank on a braced timber frame, the tallest thing on the ridge. */
function waterTower() {
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => box(0.28, 13, 0.28, a * 1.7, 0.5, b * 1.7));
  const braces = [0, 1, 2, 3].flatMap((k) => [2.2, 5.4].flatMap((y) => [
    put(box(3.4, 0.16, 0.12, 0, y + 1.5, 1.7), 0, 0, 0, 0, (k * Math.PI) / 2, 0), put(put(box(4.6, 0.12, 0.08), 0, y, 1.7, 0, 0, 0.75), 0, 0, 0, 0, (k * Math.PI) / 2, 0)]));
  return paint(0x6f5f50, legs, braces).concat(paint(0x5f5146, box(4.6, 0.3, 4.6, 0, 7.1, 0)), paint(0x7d6a57, cylinder(2.25, 2.2, 3.3, 20, 0, 8.9, 0)), paint(ROOF, cylinder(2.5, 0.12, 1, 20, 0, 11.05, 0)));
}

export default [{
  id: 'point-sur-lighthouse',
  file: 'landmarks/point-sur-lighthouse.glb',
  about: 'Point Sur Lighthouse: square sandstone tower with a black iron lantern between two low wings. 24 x 17 m terrace, 15 m from terrace to the ball on the lantern, front (+Z) faces the sea, terrace at y = 0 with a retaining wall 15 m deep. The empty node "focus" marks the light.',
  nodes: ['focus'],
  build(m) {
    const { stone, trim, glass } = materials(m);
    const bin = new Bin();
    const { focus, lens } = lighthouse(bin);
    m.mesh('lighthouse', [[bin.stone, stone], [bin.trim, trim], [bin.glass, glass], [lens, m.material('lens', 0xdfe9e2, { roughness: 0.15, emissive: 0xfff2d0, emissiveStrength: 0.35 })]]);
    m.node('focus', { position: focus });
  },
}, {
  id: 'point-sur-station',
  file: 'landmarks/point-sur-station.glb',
  about: 'The keepers\' buildings on top of Point Sur rock, all in one model. Placed without turning: +X is east, +Z is south, y = 0 is sea level, and the origin is below the lighthouse. Foundations reach 9 m down so nothing floats when the rock is drawn coarsely.',
  build(m) {
    const { stone, trim, glass } = materials(m);
    const all = new Bin();
    const place = ([x, z]) => [x - LIGHTHOUSE_AT[0], z - LIGHTHOUSE_AT[1]];
    for (const b of RIDGE) {
      const bin = gabled(b);
      if (b.timbered) {
        bin.add({ trim: halfTimbering(b.w, b.l, ...b.timbered), stone: [wallpaper(boxFaces(box(b.w + 0.06, b.timbered[0] - 0.1, b.l + 0.06, 0, b.timbered[0] / 2 - 0.05, 0), '+x', '-x', '+z', '-z'), STONE_TILE)] });
      }
      const [x, z] = place(b.at);
      all.add(bin.move(x, b.y, z, Math.atan2(-b.along[1], b.along[0])));
    }
    const [tx, tz] = place([817.6, 7986.7]);
    all.add({ trim: waterTower().map((g) => put(g, tx, 105.2, tz, 0, 0.62, 0)) });
    const [cx, cz] = place([803.4, 7989.5]);
    all.add({ trim: paint(0xa39d90, cylinder(3.5, 3.5, 6, 24, cx, 104.6, cz), cylinder(3.7, 3.7, 0.25, 24, cx, 107.6, cz)) });
    m.mesh('station', [[all.stone, stone], [all.trim, trim], [all.glass, glass]]);
  },
}];
