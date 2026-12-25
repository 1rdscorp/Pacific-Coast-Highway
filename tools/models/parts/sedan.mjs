// The car: a mid-size sedan of no real brand. Its shape and everything on it is drawn by the scripts in ../sedan; here the parts
// get their materials and are put together as the game expects them.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { lettering, PIXELS, platePicture, plates } from '../sedan/badges.mjs';
import { panels } from '../sedan/bodywork.mjs';
import { chassis } from '../sedan/chassis.mjs';
import { fittings } from '../sedan/fittings.mjs';
import { interior, steeringWheel, WHEEL } from '../sedan/interior.mjs';
import { covers, lining } from '../sedan/linings.mjs';
import { bodyNet } from '../sedan/net.mjs';
import { AXLE, HUB } from '../sedan/shape.mjs';
import { mirrored } from '../shared/skin.mjs';
import { caliper, wheel } from '../sedan/wheel.mjs';
import { picture } from './roadside.mjs';

/**
 * Color and finish of everything on the car. The names of the lamps have a meaning in the game: see docs/MODELS.md.
 * Little metal in them, because on Low there is no sky for metal to reflect and it would turn black.
 */
const MATERIALS = {
  paint: [0x5c2319, { metallic: 0.3, roughness: 0.55, lacquer: { strength: 0.7, roughness: 0.06 }, vertexColors: 'small' }],
  glass: [0x0c1012, { roughness: 0.05, opacity: 0.6, vertexColors: 'small' }],
  gloss: [0x0b0c0d, { roughness: 0.12 }],
  trim: [0x17191b, { roughness: 0.8 }],
  chrome: [0xc8ccd0, { metallic: 0.8, roughness: 0.18 }],
  interior: [0xffffff, { roughness: 0.9, vertexColors: 'small' }],
  plate: [0xffffff, { roughness: 0.45 }],
  headlight: [0xdfe6ea, { roughness: 0.12 }],
  taillight: [0x8a0d0c, { roughness: 0.12 }],
  brakelight: [0x6b0a0a, { roughness: 0.12 }],
  reverselight: [0x9fa3a1, { roughness: 0.15 }],
  indicator_left: [0x8a3808, { roughness: 0.15 }],
  indicator_right: [0x8a3808, { roughness: 0.15 }],
  tyre: [0x141415, { roughness: 0.9 }],
  rim: [0xb9bdc1, { metallic: 0.55, roughness: 0.3, vertexColors: 'small' }],
  caliper: [0x7c7f82, { metallic: 0.4, roughness: 0.5 }],
};
/** From the middle of the car to the middle of a tire, meters. */
const TRACK = { front: 0.795, rear: 0.80 };

const both = (list) => list.flatMap((g) => [g, mirrored(g)]);
/** Shares corners between triangles where place, direction and color agree. Only the license plates have a picture on them. */
const welded = (list) => list.map((g) => mergeVertices(g.deleteAttribute('uv'), 1e-5));

export default [{
  id: 'sedan',
  file: 'vehicles/sedan.glb',
  about: 'The car: Dovemont Whimbrel, a mid-size sedan 4.90 m long. Front faces +Z, ground at y = 0, origin half way between the '
    + 'axles. See [Cars](#cars).',
  nodes: [
    'body', 'steering_wheel',
    'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr',
  ],
  build(m) {
    const material = Object.fromEntries(Object.entries(MATERIALS).map(([name, look]) => [name, m.material(name, ...look)]));
    /** Parts for the left side, and mirrored for the right. Only the indicators have a material for each side. */
    const placed = (list, side) => list.map(([g, name]) => (
      side > 0 ? [g, material[name] ?? material[`${name}_left`]] : [mirrored(g), material[name] ?? material[`${name}_right`]]));
    picture(m, material.plate, 'number plate', ...PIXELS, platePicture());
    const net = bodyNet();
    const cab = interior();
    const fit = fittings();
    const [left, right] = panels(net);
    const same = [...covers(net), ...lining(net), [fit.lamp, 'indicator']];
    m.mesh('body', [
      ...placed([...left, ...same], 1), ...placed([...right, ...same], -1),
      ...Object.entries(fit.both).map(([name, list]) => [both(welded(list)), material[name]]),
      ...Object.entries(fit.one).map(([name, list]) => [welded(list), material[name]]),
      [welded(both(chassis())), material.trim],
      [welded([...cab.interior, ...both(cab.sided)]), material.interior],
      [cab.gloss, material.gloss],
      [welded(lettering()), material.chrome],
      [plates(), material.plate],
    ]);
    m.mesh('steering_wheel', [[welded(steeringWheel()), material.interior]], { position: WHEEL.at, rotation: [WHEEL.tilt, 0, 0] });
    for (const [side, letter] of [[1, 'l'], [-1, 'r']]) {
      const [front, rear] = ['front', 'rear'].map((end) => ({ position: [side * TRACK[end], HUB, AXLE[end]] }));
      const first = m.mesh(`wheel_f${letter}`, wheel(side).map(([list, name]) => [welded(list), material[name]]), front);
      m.node(`wheel_r${letter}`, rear).setMesh(first.getMesh()); // the same wheel, stored once
      m.mesh(`caliper_f${letter}`, [[welded(caliper(side, -1.9)), material.caliper]], front);
      m.mesh(`caliper_r${letter}`, [[welded(caliper(side, 1.6)), material.caliper]], rear);
    }
  },
}];
