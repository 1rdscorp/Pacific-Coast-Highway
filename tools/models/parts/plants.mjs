// Placeholder plants of the Big Sur coast: scrub, grass, ice plant and two trees.
//
// Every plant stands on y = 0, centred on x and z, at a typical full-grown size. The game scales and
// turns each one, and tints it towards the colour of the ground photo where it grows. Each model has
// up to three nodes: lod0 (close), lod1 (middle distance) and lod2 (far away). A model with only one
// mesh works too; it is then used at every distance. The leaves are painted by plants/leaves.mjs.
import { colour, dice, Picture } from './plants/picture.mjs';
import { bark, fans, grass, spray, sprigs, succulentMat, thicket } from './plants/leaves.mjs';
import { matchBrightness, matchShade, photograph } from './plants/photograph.mjs';
import { billboard, crown, lump, Shape, softLight } from './plants/shapes.mjs';

/** A part of a picture, in pixels. Keep 16 clear between parts: from far away their edges run together. */
const box = (x, y, w, h = w) => ({ x, y, w, h });

/** One material for the whole plant: leaves cut out of the picture, seen from both sides. */
function leafMaterial(m, name, picture) {
  const image = m.doc.createTexture(name).setImage(picture.png()).setMimeType('image/png');
  const material = m.material(name, 0xffffff, { roughness: 0.92, doubleSided: true, vertexColors: true })
    .setBaseColorTexture(image).setAlphaMode('MASK').setAlphaCutoff(0.5);
  material.getBaseColorTextureInfo().setWrapS(33071).setWrapT(33071); // clamp to the edge
  return material;
}

function write(m, picture, shapes) {
  const material = leafMaterial(m, 'leaves', picture);
  shapes.forEach((s, k) => m.mesh(`lod${k}`, [[s.geometry(), material]]));
}

/**
 * A shrub made of rounded lumps [[x, y, z, radius x, radius y, radius z, cards], ...]. `fine` makes the leaf cards of
 * the closest model that much smaller, and more of them to match.
 */
function shrub(m, { seed, height, width, lumps, card, core, tilt, foot, paint, inside, fine = 1 }) {
  const rnd = dice(seed);
  const pic = new Picture(512, 256);
  const boxes = { leaves: [box(0, 0, 248)], inside: box(392, 136, 112) };
  paint(pic, boxes.leaves[0], rnd);
  thicket(pic, boxes.inside, rnd, paint, colour(inside));
  const light = softLight([0, height * 0.25, 0], { height, reach: width / 2, foot });
  const at = ([x, y, z]) => [x, y, z];

  const near = new Shape(pic);
  for (const l of lumps) lump(near, rnd, { centre: at(l), radius: l.slice(3, 6), cards: Math.round(l[6] * fine ** 2), size: card / fine, core, tilt }, boxes, light);

  // further away: the same outline from fewer, larger leaf cards round one core, which is broad down to the ground
  const middle = new Shape(pic);
  middle.blob([0, height * 0.14, 0], [width * 0.4, height * 0.62, width * 0.4], boxes.inside, { floor: -0.2, shadeAt: (p) => light.shadeAt(p) * 0.7 });
  for (const l of lumps) lump(middle, rnd, { centre: at(l), radius: l.slice(3, 6).map((r) => r * 0.9), cards: Math.max(2, Math.round(l[6] / 3.4)), size: card * 1.55, tilt: tilt * 0.6 }, boxes, light);

  const far = new Shape(pic);
  const frame = { width: width * 1.12, bottom: -height * 0.04, top: height * 1.06 };
  const views = { front: box(264, 8, 112), side: box(392, 8, 112), above: box(264, 136, 112) };
  for (const v of Object.keys(views)) photograph(near, views[v], v, frame);
  billboard(far, { ...frame, flat: 0.55 }, views);
  matchBrightness(far, near, views, frame);
  matchShade(middle, near, frame);
  write(m, pic, [near, middle, far]);
}

/** Tufts of standing blades on cards that lean outwards. They start `root` metres underground, to stand on slopes. */
function tuft(m, { seed, height, root, width, near, far, paint }) {
  const rnd = dice(seed);
  const pic = new Picture(256, 256);
  const boxes = [box(0, 0, 256, 120), box(0, 136, 256, 120)];
  for (const b of boxes) paint(pic, b, rnd);
  const build = ({ cards, spread, lean }) => {
    const s = new Shape(pic);
    for (let k = 0; k < cards; k++) {
      const a = (k / cards) * Math.PI * (spread ? 2 : 1) + 0.3;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const out = [-d * lean, 0, c * lean];
      const up = [out[0], (height + root) / 2, out[2]];
      s.card([-d * spread + out[0], (height - root) / 2, c * spread + out[2]], [(c * width) / 2, 0, (d * width) / 2], up, boxes[k % 2],
        (p) => [p[0] * 0.8, 1, p[2] * 0.8], (p) => (p[1] < 0 ? 0.5 : 1));
    }
    return s;
  };
  write(m, pic, [build(near), build(far)]);
}

/** Flowering mat: a low dome with the plant seen from above. */
function mat(m, { seed, width, height, paint }) {
  const pic = new Picture(256, 256);
  paint(pic, box(0, 0, 256), dice(seed));
  const build = (rings, sides) => {
    const s = new Shape(pic);
    const put = (r, a) => {
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      const p = [(x * width) / 2, height * (1 - r ** 2.2 * 1.25), (z * width) / 2];
      return s.vertex(p, [x * 0.5, 1, z * 0.5], [128 + x * 126, 128 + z * 126], 1 - r ** 4 * 0.35);
    };
    const middle = put(0, 0);
    let last = null;
    for (const r of rings) {
      const ring = Array.from({ length: sides }, (_, k) => put(r, (k / sides) * Math.PI * 2));
      for (let k = 0; k < sides; k++) {
        const n = (k + 1) % sides;
        if (last) s.index.push(last[k], last[n], ring[n], last[k], ring[n], ring[k]);
        else s.index.push(middle, ring[n], ring[k]);
      }
      last = ring;
    }
    return s;
  };
  write(m, pic, [build([0.55, 1], 8), build([1], 6)]);
}

/** A tree: limbs [[x, y, z, thickness], ...] first, then the leafy lumps that `foliage(rnd)` returns. */
function tree(m, { seed, height, width, limbs, foliage, card, core, tilt, droop = 0, floor = -0.35, eye, paint, inside, barkColours, fine = 1 }) {
  const rnd = dice(seed);
  const pic = new Picture(512, 512);
  const boxes = { leaves: [box(0, 0, 248)], inside: box(4, 264, 112), bark: box(132, 264, 56, 240) };
  paint(pic, boxes.leaves[0], rnd);
  thicket(pic, boxes.inside, rnd, paint, colour(inside));
  bark(pic, boxes.bark, rnd, ...barkColours.map(colour));
  const light = softLight(eye, { height, reach: width / 2, foot: 0.62, up: 0.35 });
  const lumps = foliage(rnd);
  const leafy = (shape, { cards, size, grow = 1, coreSize }) => {
    for (const l of lumps) {
      lump(shape, rnd, { centre: l.slice(0, 3), radius: l.slice(3, 6).map((r) => r * grow), cards: cards(l[6]), size: card * size, core: coreSize, coreFloor: -1, tilt, droop, floor, own: 0.45 }, boxes, light);
    }
  };

  const near = new Shape(pic);
  for (const l of limbs) near.limb(l, l === limbs[0] ? 6 : 3, boxes.bark, 0.85);
  leafy(near, { cards: (n) => Math.round(n * fine ** 2), size: 1 / fine, coreSize: core });

  const middle = new Shape(pic);
  middle.limb(limbs[0].filter((_, k) => k % 2 === 0 || k === limbs[0].length - 1), 3, boxes.bark, 0.85);
  leafy(middle, { cards: (n) => Math.max(3, Math.round(n / 3)), size: 1.4, grow: 0.92, coreSize: 0 });

  const far = new Shape(pic);
  const frame = { width, bottom: 0, top: height };
  const views = { front: box(264, 8, 240), side: box(264, 264, 240), above: box(4, 392, 112) };
  for (const v of Object.keys(views)) photograph(near, views[v], v, frame);
  billboard(far, { ...frame, flat: 0.72 }, views);
  matchBrightness(far, near, views, frame);
  matchShade(middle, near, frame, 0.85);
  write(m, pic, [near, middle, far]);
}

const LODS = ['lod0', 'lod1', 'lod2'];
const entry = (id, about, nodes, build) => ({ id: `plant-${id}`, file: `plants/${id}.glb`, about, nodes, build });

export default [
  entry('coyote-brush', 'Dense rounded evergreen shrub, 1.1 m tall and 1.9 m wide.', LODS, (m) => shrub(m, {
    seed: 11, height: 1.12, width: 1.95, card: 0.68, core: 0.78, tilt: 0.75, foot: 0.45, inside: 0x2c3820,
    lumps: [[0, 0.5, 0, 0.62, 0.56, 0.62, 13], [0.48, 0.36, 0.2, 0.42, 0.4, 0.44, 7], [-0.42, 0.38, -0.26, 0.46, 0.42, 0.42, 7], [-0.12, 0.3, 0.52, 0.4, 0.34, 0.36, 5]],
    paint: (pic, b, rnd) => spray(pic, b, rnd, { twigs: 300, leaves: 7, length: 11, width: 6.4, dark: colour(0x46532c), light: colour(0x93a05c), stem: colour(0x6b5a40), open: 0.6 }),
  })),
  entry('sagebrush', 'Loose grey-green shrub with thread-like leaves, 0.85 m tall and 1.4 m wide.', LODS, (m) => shrub(m, {
    seed: 23, height: 0.88, width: 1.42, card: 0.62, core: 0.66, tilt: 0.95, foot: 0.45, inside: 0x3d4434, fine: 1.5,
    lumps: [[0, 0.36, 0, 0.46, 0.44, 0.44, 11], [0.36, 0.27, -0.2, 0.3, 0.32, 0.32, 6], [-0.34, 0.28, 0.2, 0.32, 0.32, 0.3, 6]],
    paint: (pic, b, rnd) => sprigs(pic, b, rnd, { branches: 26, needles: 34, length: 34, width: 3.4, dark: colour(0x5f6a52), light: colour(0xaab495), stem: colour(0x6d6350), angle: 0.6, tuft: 6 }),
  })),
  entry('coffeeberry', 'Tall leafy shrub, 1.9 m tall and 2.3 m wide. Also stands in for willow thickets.', LODS, (m) => shrub(m, {
    seed: 37, height: 1.95, width: 2.4, card: 0.95, core: 0.76, tilt: 0.8, foot: 0.4, inside: 0x28361a,
    lumps: [[0, 1.05, 0, 0.72, 0.84, 0.7, 13], [0.55, 0.72, 0.28, 0.5, 0.62, 0.5, 7], [-0.5, 0.8, -0.3, 0.54, 0.66, 0.5, 7], [-0.2, 0.5, 0.62, 0.46, 0.5, 0.42, 6]],
    paint: (pic, b, rnd) => spray(pic, b, rnd, { twigs: 190, leaves: 7, length: 17, width: 9, dark: colour(0x33461f), light: colour(0x7a9148), stem: colour(0x5a4030), open: 0.65 }),
  })),
  entry('grass', 'Tuft of dry grass, 0.5 m tall.', LODS.slice(0, 2), (m) => tuft(m, {
    seed: 41, height: 0.5, root: 0.1, width: 0.86, near: { cards: 3, spread: 0.05, lean: 0.06 }, far: { cards: 2, spread: 0, lean: 0 },
    paint: (pic, b, rnd) => grass(pic, b, rnd, { blades: 78, height: 0.93, width: 3.6, base: colour(0x4f4a28), green: colour(0x86904c), dry: colour(0xcdb878), dryness: 0.7, heads: 0.16 }),
  })),
  entry('bunchgrass', 'Dense clump of tall grass, 0.95 m tall.', LODS.slice(0, 2), (m) => tuft(m, {
    seed: 43, height: 0.95, root: 0.16, width: 1.3, near: { cards: 6, spread: 0.12, lean: 0.14 }, far: { cards: 3, spread: 0.04, lean: 0.05 },
    paint: (pic, b, rnd) => grass(pic, b, rnd, { blades: 130, height: 0.94, width: 3, base: colour(0x4a4726), green: colour(0x8a9250), dry: colour(0xd2bd80), dryness: 0.6, heads: 0.1, lean: 0.5 }),
  })),
  entry('ice-plant', 'Low flowering mat, 2.4 m across and 0.16 m high.', LODS.slice(0, 2), (m) => mat(m, {
    seed: 53, width: 2.4, height: 0.16,
    paint: (pic, b, rnd) => succulentMat(pic, b, rnd, { shoots: 900, dark: colour(0x4b6636), light: colour(0x92aa60), red: colour(0xa2503a), flowers: 26, petals: colour(0xd66aa4) }),
  })),
  entry('cypress', 'Wind-swept Monterey cypress with a flat top, 9 m tall. It leans towards +Z, away from the wind.', LODS, (m) => tree(m, {
    seed: 61, height: 9.4, width: 11, card: 1.75, core: 0.8, tilt: 0.75, floor: -0.2, eye: [0, 4.6, 0.7],
    limbs: [
      [[0, -0.5, -0.9, 0.46], [0.05, 1.2, -0.7, 0.36], [-0.05, 2.9, -0.2, 0.3], [0.1, 4.6, 0.5, 0.22], [0, 7, 1.0, 0.1]],
      [[0, 1.8, -0.5, 0.2], [1.4, 3.6, -0.2, 0.14], [2.6, 5.2, 0.4, 0.07]], [[0, 2.2, -0.4, 0.19], [-1.4, 3.9, 0.3, 0.13], [-2.7, 5.3, 0.9, 0.06]],
      [[0, 2.8, 0, 0.17], [0.5, 4.3, 1.8, 0.12], [0.7, 5.4, 3.4, 0.05]], [[0, 3.2, 0, 0.14], [-0.5, 4.8, -1.3, 0.1], [-0.7, 5.9, -2.2, 0.05]],
    ],
    foliage: (rnd) => [
      ...crown(rnd, 15, { centre: [0, 5.3, 1.0], radius: [3.7, 2.7, 3.7], lumpSize: [1.6, 0.8], cards: 10, from: -0.1, to: 0.95 }),
      [0.2, 6.1, 0.8, 2.3, 1.2, 2.3, 5], [0.6, 4.4, 4.1, 1.3, 0.6, 1.2, 8], [-2.9, 4.6, 0.2, 1.2, 0.6, 1.2, 8],
    ],
    inside: 0x2a3820, barkColours: [0x4d443b, 0x9c9184],
    paint: (pic, b, rnd) => fans(pic, b, rnd, { count: 420, needles: 8, length: 30, width: 3.4, dark: colour(0x2b3c21), light: colour(0x6f864c), fan: 1.5, rough: 0.3 }),
  })),
  entry('pine', 'Monterey pine with an open rounded crown, 14 m tall.', LODS, (m) => tree(m, {
    seed: 71, height: 15, width: 10, card: 1.95, core: 0.62, tilt: 1.1, droop: 0.05, floor: -0.35, eye: [0, 8, 0], fine: 1.4,
    limbs: [
      [[0, -0.5, 0, 0.36], [0.06, 3, 0.05, 0.29], [-0.05, 6.5, 0.1, 0.22], [0.1, 10, 0, 0.14], [0, 13.6, 0, 0.05]],
      [[0, 4.6, 0, 0.1], [1.4, 5.5, 0.6, 0.07], [2.9, 6.4, 1.2, 0.03]], [[0, 5.2, 0, 0.1], [-1.5, 6.1, 0.2, 0.07], [-3, 6.9, 0.4, 0.03]],
      [[0, 6.2, 0, 0.09], [0.3, 7.1, -1.6, 0.06], [0.6, 7.9, -2.9, 0.03]], [[0, 6.8, 0, 0.09], [-0.4, 7.8, 1.5, 0.06], [-0.6, 8.6, 2.6, 0.03]],
    ],
    foliage: (rnd) => [
      ...crown(rnd, 21, { centre: [0, 9.2, 0], radius: [3.0, 4.7, 3.0], lumpSize: [1.45, 0.62], cards: 8, from: -0.8, to: 0.95 }),
      [0, 14, 0, 0.9, 0.9, 0.9, 7], [0, 9.2, 0, 1.6, 3.0, 1.6, 4],
    ],
    inside: 0x2c3a1e, barkColours: [0x3f352c, 0x8a7a69],
    paint: (pic, b, rnd) => sprigs(pic, b, rnd, { branches: 17, needles: 46, length: 34, width: 2.6, dark: colour(0x34491f), light: colour(0x869a52), stem: colour(0x5a4634), angle: 0.95, tuft: 26 }),
  })),
  entry('alder', 'Broadleaf creek tree with a rounded crown, 9.5 m tall.', LODS, (m) => tree(m, {
    seed: 83, height: 10, width: 8.8, card: 1.5, core: 0.74, tilt: 0.95, floor: -0.5, eye: [0, 4.6, 0],
    limbs: [
      [[0, -0.4, 0, 0.22], [0.1, 1.6, 0.05, 0.17], [-0.05, 3.4, 0, 0.13], [0.05, 5.4, 0.05, 0.08], [0, 8, 0, 0.03]],
      [[0, 1.8, 0, 0.09], [1.1, 3.2, 0.5, 0.06], [2.2, 4.4, 0.9, 0.02]], [[0, 2.2, 0, 0.09], [-1.1, 3.7, -0.4, 0.06], [-2.1, 5, -0.8, 0.02]],
    ],
    foliage: (rnd) => [
      ...crown(rnd, 17, { centre: [0, 5.7, 0], radius: [2.6, 3.2, 2.6], lumpSize: [1.4, 1.2], cards: 10, from: -0.8, to: 0.92 }),
      [0, 5.6, 0, 2.2, 2.7, 2.2, 5],
    ],
    inside: 0x33451f, barkColours: [0x6a655c, 0xb0aa9e],
    paint: (pic, b, rnd) => spray(pic, b, rnd, { twigs: 330, leaves: 7, length: 11, width: 7.5, dark: colour(0x3a4f24), light: colour(0x8ba654), stem: colour(0x5a4a38), open: 0.75, rough: 0.34 }),
  })),
];
