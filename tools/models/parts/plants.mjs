// Plants of the Big Sur coast: scrub, grass, flowers, ice plant and trees.
//
// Every plant stands on y = 0, centred on x and z, at a typical full-grown size. The game scales and
// turns each one, and tints its leaves towards the colour of the ground photo where it grows. Each model has
// up to three nodes: lod0 (close), lod1 (middle distance) and lod2 (far away). A model with only one
// mesh works too; it is then used at every distance. The leaves are photographs of scanned plants: tools/plants.
import { bush } from './plants/bushes.mjs';
import { mat, tuft } from './plants/lowPlants.mjs';
import { crown } from './plants/shapes.mjs';
import { tree } from './plants/trees.mjs';

const LODS = ['lod0', 'lod1', 'lod2'];
const entry = (id, about, nodes, build) => ({ id: `plant-${id}`, file: `plants/${id}.glb`, about, nodes, build });

export default [
  entry('coyote-brush', 'Dense rounded evergreen shrub, 1.1 m tall and 2 m wide.', LODS, (m) => bush(m, 'coyote-brush', {
    seed: 11, height: 1.12, width: 2, scale: 0.95, core: 0.7,
    lumps: [[0, 0.5, 0, 0.66, 0.58, 0.66, 20], [0.5, 0.34, 0.2, 0.44, 0.4, 0.46, 11], [-0.44, 0.36, -0.28, 0.48, 0.42, 0.44, 11], [-0.14, 0.28, 0.54, 0.42, 0.34, 0.38, 8]],
  })),
  entry('sagebrush', 'Loose gray-green shrub with thread-like leaves, 0.95 m tall and 1.5 m wide.', LODS, (m) => bush(m, 'sagebrush', {
    seed: 23, height: 0.95, width: 1.5, scale: 0.9, core: 0.6, up: 1.2, wild: 0.4,
    lumps: [[0, 0.34, 0, 0.48, 0.52, 0.46, 17], [0.36, 0.24, -0.2, 0.32, 0.38, 0.34, 10], [-0.34, 0.25, 0.2, 0.34, 0.38, 0.32, 10]],
  })),
  entry('coffeeberry', 'Tall leafy shrub, 2 m tall and 2.4 m wide. Also stands in for poison oak, blueblossom and willow thickets.', LODS, (m) => bush(m, 'coffeeberry', {
    seed: 37, height: 2, width: 2.4, scale: 1.15, core: 0.7, up: 1.3,
    lumps: [[0, 1.0, 0, 0.74, 0.92, 0.72, 22], [0.55, 0.68, 0.28, 0.52, 0.68, 0.52, 12], [-0.5, 0.76, -0.3, 0.56, 0.7, 0.52, 12], [-0.2, 0.46, 0.62, 0.48, 0.52, 0.44, 9]],
  })),
  entry('lizard-tail', 'Low dome with narrow leaves and flat golden flower heads, 0.6 m tall and 1.2 m wide.', LODS, (m) => bush(m, 'lizard-tail', {
    seed: 47, height: 0.62, width: 1.25, scale: 0.85, core: 0.7, flowers: { share: 1.15, scale: 0.72, reach: 1.06 },
    lumps: [[0, 0.2, 0, 0.46, 0.38, 0.46, 13], [0.32, 0.13, 0.16, 0.3, 0.29, 0.3, 7], [-0.3, 0.14, -0.14, 0.32, 0.3, 0.3, 7]],
  })),
  entry('lupine', 'Bush lupine: gray-green, with upright spikes of yellow flowers, 1.3 m tall and 1.7 m wide.', LODS, (m) => bush(m, 'lupine', {
    seed: 59, height: 1.25, width: 1.75, scale: 1.1, core: 0.65, flowers: { share: 0.9, scale: 1, up: 2.2, reach: 1.2 },
    lumps: [[0, 0.5, 0, 0.6, 0.56, 0.6, 16], [0.42, 0.34, 0.2, 0.42, 0.42, 0.42, 9], [-0.4, 0.36, -0.2, 0.44, 0.44, 0.42, 9]],
  })),
  entry('monkeyflower', 'Sticky monkeyflower: dark narrow leaves and orange flowers, 0.8 m tall and 1.1 m wide.', LODS, (m) => bush(m, 'monkeyflower', {
    seed: 67, height: 0.8, width: 1.15, scale: 0.95, core: 0.65, up: 1.4, flowers: { share: 0.8, scale: 0.85, up: 1.2, reach: 1.06 },
    lumps: [[0, 0.3, 0, 0.4, 0.44, 0.4, 14], [0.28, 0.2, 0.14, 0.28, 0.32, 0.28, 8], [-0.26, 0.22, -0.12, 0.28, 0.32, 0.28, 8]],
  })),
  entry('grass', 'Tuft of grass, 0.5 m tall. Its picture shows four kinds below one another: dry, half dry, short and green, and weeds.', LODS.slice(0, 2), (m) => tuft(m, 'grass', {
    seed: 41, height: 0.47, root: 0.06, width: 0.95, near: { cards: 4, spread: 0.05, lean: 0.12, shows: 0.55 }, far: { cards: 2, spread: 0.04, lean: 0.09, shows: 0.8 },
  })),
  entry('bunchgrass', 'Dense clump of tall grass, 0.95 m tall.', LODS.slice(0, 1), (m) => tuft(m, 'bunchgrass', {
    seed: 43, height: 0.95, root: 0.1, width: 1.3, near: { cards: 5, spread: 0.1, lean: 0.12, shows: 0.8 },
  })),
  entry('wildflowers', 'Low flowers, 0.3 m tall. The picture shows four kinds below one another: poppies, paintbrush, seaside daisies and yellow daisies.', LODS.slice(0, 1), (m) => tuft(m, 'wildflowers', {
    seed: 73, height: 0.27, root: 0.04, width: 0.6, near: { cards: 4, spread: 0.06, lean: 0.03, shows: 0.55 },
  })),
  entry('mustard', 'Wild mustard: thin branching stalks with a haze of small yellow flowers, 0.95 m tall. The picture shows two of them below one another.', LODS.slice(0, 1), (m) => tuft(m, 'mustard', {
    seed: 79, height: 0.9, root: 0.05, width: 0.8, petals: true, near: { cards: 3, spread: 0.05, lean: 0.03 },
  })),
  entry('pampas', 'Pampas grass: a fountain of narrow leaves with tattered plumes, 2.5 m tall. The picture shows two of them below one another.', LODS.slice(0, 1), (m) => tuft(m, 'pampas', {
    seed: 89, height: 2.5, root: 0.1, width: 2.6, near: { cards: 4, spread: 0.04, lean: 0.03 },
  })),
  entry('ice-plant', 'Mat of ice plant, 1.9 m across and 0.2 m high, with fat leaves and large flowers.', LODS.slice(0, 2), (m) => mat(m, 'ice-plant', {
    seed: 53, width: 1.9, height: 0.1, leaves: 42, flowers: 5,
  })),
  entry('cypress', 'Wind-swept Monterey cypress with a flat top, 9 m tall. It leans toward +Z, away from the wind.', LODS, (m) => tree(m, 'cypress', {
    seed: 61, height: 9.4, width: 11, card: 1.75, core: 0.95, tilt: 0.7, floor: -0.2, eye: [0, 4.6, 0.7],
    limbs: [
      [[0, -0.5, -0.9, 0.46], [0.05, 1.2, -0.7, 0.36], [-0.05, 2.9, -0.2, 0.3], [0.1, 4.6, 0.5, 0.22], [0, 7, 1.0, 0.1]],
      [[0, 1.8, -0.5, 0.2], [1.4, 3.6, -0.2, 0.14], [2.6, 5.2, 0.4, 0.07]], [[0, 2.2, -0.4, 0.19], [-1.4, 3.9, 0.3, 0.13], [-2.7, 5.3, 0.9, 0.06]],
      [[0, 2.8, 0, 0.17], [0.5, 4.3, 1.8, 0.12], [0.7, 5.4, 3.4, 0.05]], [[0, 3.2, 0, 0.14], [-0.5, 4.8, -1.3, 0.1], [-0.7, 5.9, -2.2, 0.05]],
    ],
    foliage: (rnd) => [
      ...crown(rnd, 15, { centre: [0, 5.3, 1.0], radius: [3.7, 2.7, 3.7], lumpSize: [1.6, 0.8], cards: 10, from: -0.1, to: 0.95 }),
      [0.2, 6.1, 0.8, 2.3, 1.2, 2.3, 5], [0.6, 4.4, 4.1, 1.3, 0.6, 1.2, 8], [-2.9, 4.6, 0.2, 1.2, 0.6, 1.2, 8],
    ],
  })),
  entry('pine', 'Monterey pine with an open rounded crown, 14 m tall.', LODS, (m) => tree(m, 'pine', {
    seed: 71, height: 15, width: 10.4, card: 1.95, core: 0.95, tilt: 0.9, droop: 0.05, floor: -0.35, eye: [0, 8, 0],
    limbs: [
      [[0, -0.5, 0, 0.36], [0.06, 3, 0.05, 0.29], [-0.05, 6.5, 0.1, 0.22], [0.1, 10, 0, 0.14], [0, 13.6, 0, 0.05]],
      [[0, 4.6, 0, 0.1], [1.4, 5.5, 0.6, 0.07], [2.9, 6.4, 1.2, 0.03]], [[0, 5.2, 0, 0.1], [-1.5, 6.1, 0.2, 0.07], [-3, 6.9, 0.4, 0.03]],
      [[0, 6.2, 0, 0.09], [0.3, 7.1, -1.6, 0.06], [0.6, 7.9, -2.9, 0.03]], [[0, 6.8, 0, 0.09], [-0.4, 7.8, 1.5, 0.06], [-0.6, 8.6, 2.6, 0.03]],
    ],
    foliage: (rnd) => [
      ...crown(rnd, 21, { centre: [0, 9.2, 0], radius: [3.0, 4.7, 3.0], lumpSize: [1.45, 0.62], cards: 12, from: -0.8, to: 0.95 }),
      [0, 14, 0, 0.9, 0.9, 0.9, 7], [0, 9.2, 0, 1.6, 3.0, 1.6, 4],
    ],
  })),
  entry('alder', 'Broadleaf creek tree with a rounded crown, 9.5 m tall.', LODS, (m) => tree(m, 'alder', {
    seed: 83, height: 10, width: 8.8, card: 1.5, core: 0.95, tilt: 0.95, floor: -0.5, eye: [0, 4.6, 0],
    limbs: [
      [[0, -0.4, 0, 0.22], [0.1, 1.6, 0.05, 0.17], [-0.05, 3.4, 0, 0.13], [0.05, 5.4, 0.05, 0.08], [0, 8, 0, 0.03]],
      [[0, 1.8, 0, 0.09], [1.1, 3.2, 0.5, 0.06], [2.2, 4.4, 0.9, 0.02]], [[0, 2.2, 0, 0.09], [-1.1, 3.7, -0.4, 0.06], [-2.1, 5, -0.8, 0.02]],
    ],
    foliage: (rnd) => [
      ...crown(rnd, 17, { centre: [0, 5.7, 0], radius: [2.6, 3.2, 2.6], lumpSize: [1.4, 1.2], cards: 10, from: -0.8, to: 0.92 }),
      [0, 5.6, 0, 2.2, 2.7, 2.2, 5],
    ],
  })),
];
