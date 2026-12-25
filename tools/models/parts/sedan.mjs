// The car: a mid-size sedan of no real brand. Its shape and everything on it is drawn by the scripts in ../sedan; here the parts
// get their materials and are put together as the game expects them.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { lettering, PIXELS, platePicture, plates } from '../sedan/badges.mjs';
import { panels } from '../sedan/bodywork.mjs';
import { addCabin } from '../sedan/cabin/index.mjs';
import { EYE } from '../sedan/cabin/plan.mjs';
import { chassis } from '../sedan/chassis.mjs';
import { fittings, outsideMirror } from '../sedan/fittings.mjs';
import { interior } from '../sedan/interior.mjs';
import { covers, lining } from '../sedan/linings.mjs';
import { bodyNet } from '../sedan/net.mjs';
import { AXLE, HUB } from '../sedan/shape.mjs';
import { mirrored } from '../shared/skin.mjs';
import { Surfaces, weld } from '../shared/surfaces.mjs';
import { caliper, wheel } from '../sedan/wheel.mjs';
import { picture } from './roadside.mjs';

/**
 * Color and finish of everything on the car. The names of the lamps have a meaning in the game: see docs/MODELS.md.
 * Little metal in them, because on Low there is no sky for metal to reflect and it would turn black.
 */
const MATERIALS = {
  paint: [0x5c2319, { metallic: 0.3, roughness: 0.55, lacquer: { strength: 0.7, roughness: 0.06 }, vertexColors: 'small' }],
  glass: [0x0c1012, { roughness: 0.05, opacity: 0.6, vertexColors: 'small' }],
  mirror_left: [0x9fa6aa, { roughness: 0.04 }],
  mirror_right: [0x9fa6aa, { roughness: 0.04 }],
  interior_far: [0xffffff, { roughness: 0.9, vertexColors: 'fine' }],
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
/** Black gloss, black plastic and chrome share one material, `fittings`, and so one draw call: [color, how dull it is, how much of a metal]. */
const FITTINGS = { gloss: [0x0b0c0d, 0.12, 0], trim: [0x17191b, 0.8, 0], chrome: [0xc8ccd0, 0.18, 0.8] };
/**
 * How far the mirrors on the left and the right door are turned towards the driver, radians, and how much further back and out the right one stands, meters.
 */
const MIRRORS = [{ turn: 0.36, back: 0, out: 0 }, { turn: 0.55, back: 0.045, out: 0.0027 }];
/** From the middle of the car to the middle of a tire, meters. */
const TRACK = { front: 0.795, rear: 0.80 };

const both = (list) => list.flatMap((g) => [g, mirrored(g)]);
/** Shares corners between triangles where place, direction and color agree. Only the license plates have a picture on them. */
const welded = (list) => list.map((g) => mergeVertices(g.deleteAttribute('uv'), 1e-5));

/** The car as one sees it from outside, with a plain inside for the view from further away. `net` is the skin that bodyNet() makes. */
export function exterior(m, net) {
  const material = Object.fromEntries(Object.entries(MATERIALS).map(([name, look]) => [name, m.material(name, ...look)]));
  const surfaces = new Surfaces({}, Object.fromEntries(Object.entries(FITTINGS).map(([name, [, ...finish]]) => [name, [...finish, 0]])));
  const shiny = surfaces.plain(m, 'fittings');
  /** Shapes with the name of what they are made of become a part for Model.mesh(). Only the indicators have a material for each side. */
  const part = (list, name, side = 1) => (
    FITTINGS[name] ? [weld(surfaces.of(name, FITTINGS[name][0], list)), shiny] : [list, material[name] ?? material[`${name}_${side > 0 ? 'left' : 'right'}`]]);
  picture(m, material.plate, 'number plate', ...PIXELS, platePicture());
  const fit = fittings();
  const [left, right] = panels(net);
  const same = covers(net);
  const mirrors = [1, -1].flatMap((side, k) => Object.entries(outsideMirror([side * EYE[0], EYE[1], EYE[2]], MIRRORS[k]))
    .map(([name, list]) => part(welded(side > 0 ? list : list.map(mirrored)), name, side)));
  m.mesh('body', [
    ...[...left, ...same].map(([g, name]) => part([g], name)), ...[...right, ...same].map(([g, name]) => part([mirrored(g)], name, -1)),
    ...Object.entries(fit.both).map(([name, list]) => part(both(welded(list)), name)),
    ...Object.entries(fit.one).map(([name, list]) => part(welded(list), name)),
    ...mirrors, part(welded(both(chassis())), 'trim'), part(welded(lettering()), 'chrome'), [plates(), material.plate],
  ]);
  const cab = interior();
  m.mesh('cabin_far', [[welded([...cab.one, ...both(cab.sided), ...both(lining(net).map(([g]) => g))]), material.interior_far]]);
  for (const [side, letter] of [[1, 'l'], [-1, 'r']]) {
    const [front, rear] = ['front', 'rear'].map((end) => ({ position: [side * TRACK[end], HUB, AXLE[end]] }));
    const first = m.mesh(`wheel_f${letter}`, wheel(side).map(([list, name]) => [welded(list), material[name]]), front);
    m.node(`wheel_r${letter}`, rear).setMesh(first.getMesh()); // the same wheel, stored once
    m.mesh(`caliper_f${letter}`, [[welded(caliper(side, -1.9)), material.caliper]], front);
    m.mesh(`caliper_r${letter}`, [[welded(caliper(side, 1.6)), material.caliper]], rear);
  }
}

export default [{
  id: 'sedan',
  file: 'vehicles/sedan.glb',
  about: 'The car: Dovemont Whimbrel, a mid-size sedan 4.90 m long. Front faces +Z, ground at y = 0, origin half way between the '
    + 'axles. See [Cars](#cars).',
  nodes: [
    'body', 'cabin', 'cabin_far', 'steering_wheel', 'needle_speed', 'needle_revs', 'needle_fuel', 'needle_coolant',
    'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr',
  ],
  light: { step: 0.055, shortest: 0.045 }, // a little coarser than usual, so that the cabin stays below 70,000 triangles
  async build(m) {
    const net = bodyNet();
    exterior(m, net);
    await addCabin(m, net);
  },
}];
