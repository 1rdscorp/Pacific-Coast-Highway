// The SUV: a mid-size 4x4 on a frame, of no real brand. The scripts in ../suv draw it; here the parts get their materials and are put together as the game expects them.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { put } from '../lib.mjs';
import { onto } from '../shared/onto.mjs';
import { plate, PLATE, platePicture } from '../shared/plate.mjs';
import { mirrored } from '../shared/skin.mjs';
import { Surfaces, weld } from '../shared/surfaces.mjs';
import { wiper } from '../shared/wiper.mjs';
import { axles } from '../suv/axles.mjs';
import { keyhole, NAMES, onTailgate } from '../suv/badges.mjs';
import { bare, dressed } from '../suv/body.mjs';
import { half, mirror, onNose, plateAt, sideWord, whole, winchHook } from '../suv/bolted.mjs';
import { addCabin } from '../suv/cabin/index.mjs';
import { COLOUR, FINISHES, made } from '../suv/finish.mjs';
import { AXLE, shape, TRACK, WHEEL } from '../suv/shape.mjs';
import * as below from '../suv/underbody.mjs';
import { caliper, wheel } from '../suv/wheel.mjs';
import { paint, picture } from './roadside.mjs';

/** Color and finish of what one sees from outside. The names of the lamps have a meaning in the game: see docs/MODELS.md. */
const MATERIALS = {
  paint: [0x59614a, { metallic: 0.3, roughness: 0.5, lacquer: { strength: 0.7, roughness: 0.06 }, vertexColors: 'small' }],
  glass: [0x0c1012, { roughness: 0.05, opacity: 0.6, vertexColors: 'small' }],
  mirror_left: [0x9fa6aa, { roughness: 0.04 }],
  mirror_right: [0x9fa6aa, { roughness: 0.04 }],
  plate: [0xffffff, { roughness: 0.45 }],
  headlight: [0xdfe6ea, { roughness: 0.12 }],
  taillight: [0x8a0d0c, { roughness: 0.12 }],
  brakelight: [0x6b0a0a, { roughness: 0.12 }],
  reverselight: [0x9fa3a1, { roughness: 0.15 }],
  indicator_left: [0x8a3808, { roughness: 0.15 }],
  indicator_right: [0x8a3808, { roughness: 0.15 }],
  reflector: [0x7a0f0d, { roughness: 0.3 }],
  tyre: [0x141415, { roughness: 0.9 }],
  rim: [0xffffff, { metallic: 0.5, roughness: 0.34, vertexColors: 'small' }],
  caliper: [0x2b2d2f, { metallic: 0.4, roughness: 0.45 }],
};

/** The windshield rolled out flat, for the wipers: its middle, and the ways up on it and straight out of it. */
const SCREEN = { middle: [0, 1.480, 0.617], up: [0, 0.713, -0.701], out: [0, 0.701, 0.713] };
function onScreen(u, v, off) {
  const flat = SCREEN.middle.map((q, k) => q + SCREEN.up[k] * v + (k ? 0 : u));
  const { p, n } = onto(shape.cabin, ...[0.3, -0.3].map((d) => flat.map((q, k) => q + SCREEN.out[k] * d)));
  return { p: p.map((q, k) => q + n[k] * off) };
}
/** Two wipers, 22 and 20 inches long. Both lie with their tips to the right, so they turn the same way. */
const WIPERS = {
  wiper_left: { pivot: [0.545, -0.338], turned: 0.02, from: 0.03, to: 0.585 },
  wiper_right: { pivot: [-0.035, -0.362], turned: 0.05, from: 0.05, to: 0.555 },
};

/** Shares corners between triangles where place, direction and color agree. Only the license plates have a picture on them. */
const welded = (list) => [list].flat(Infinity).map((g) => mergeVertices(g.attributes.uv ? g.deleteAttribute('uv') : g, 1e-5));

/** The SUV as one sees it from outside. `left` is the left half of its skin, a list that dressed() in ../suv/body.mjs gives. */
export function exterior(m, left) {
  const material = Object.fromEntries(Object.entries(MATERIALS).map(([name, look]) => [name, m.material(name, ...look)]));
  const surfaces = new Surfaces({}, FINISHES);
  const shiny = surfaces.plain(m, 'fittings');
  /** Shapes, what they are made of and their colour become a part for Model.mesh(). Indicators and mirrors have a material for each side. */
  const part = ([list, name, hex], side = 1) => (FINISHES[name] ? [weld(surfaces.of(name, hex ?? COLOUR[name], list)), shiny]
    : [name === 'paint' ? list.map((g) => (g.attributes.color ? g : paint(0xffffff, g)[0])) : list, material[name] ?? material[`${name}_${side > 0 ? 'left' : 'right'}`]]);
  const bothSides = ([list, ...look]) => [part([welded(list), ...look]), part([welded(list).map(mirrored), ...look], -1)];
  picture(m, material.plate, 'number plate', ...PLATE.pixels, platePicture(NAMES.plate, NAMES.slogan));

  const bar = onNose(0, 0.977).p[2];
  m.mesh('body', [
    ...left.map(([g, name]) => part([[g], name])), ...left.map(([g, name]) => part([[mirrored(g)], name], -1)),
    ...[...half(), ...below.half()].flatMap(bothSides), ...[...whole(), ...below.whole()].map(([list, ...look]) => part([welded(list), ...look])),
    ...[1, -1].flatMap((side) => mirror(side).map(([list, ...look]) => part([side > 0 ? welded(list) : welded(list).map(mirrored), ...look], side))),
    part(made('chrome', 0xa9adb1, welded([...onTailgate(), ...sideWord(NAMES.version)]))), part(made('chrome', 0xa9adb1, put(keyhole(0.150), 0, 0.977, bar + 0.004))),
    [[put(plate(), ...plateAt(), 0, Math.PI)], material.plate],
  ]);
  for (const [name, spec] of Object.entries(WIPERS)) {
    const { at, list } = wiper(onScreen, spec);
    m.mesh(name, [part(made('dull', null, welded(list)))], { position: at });
  }
  for (const [name, parts] of [...axles(), ['winch_hook', winchHook()]]) m.mesh(name, parts.map(([list, ...look]) => part([welded(list), ...look])));
  for (const [side, letter] of [[1, 'l'], [-1, 'r']]) {
    const [front, rear] = ['front', 'rear'].map((end) => ({ position: [side * TRACK, WHEEL.radius, AXLE[end]] }));
    const first = m.mesh(`wheel_f${letter}`, wheel(side).map(([shapes, finish]) => [welded(shapes), material[finish]]), front);
    m.node(`wheel_r${letter}`, rear).setMesh(first.getMesh()); // the same wheel, stored once
    m.mesh(`caliper_f${letter}`, [[welded(caliper(side, -1.9)), material.caliper]], front);
    m.mesh(`caliper_r${letter}`, [[welded(caliper(side, 1.6)), material.caliper]], rear);
  }
}

export default [{
  id: 'suv',
  file: 'vehicles/suv.glb',
  about: 'The SUV: Stavelock Crossbill, a mid-size 4x4 on a frame, 4.93 m long with its tow loops. Front faces +Z, ground at y = 0, origin half way between the axles. See [The 4x4s](#the-4x4s).',
  nodes: [
    'cabin', 'cabin_far', 'steering_wheel', 'needle_speed', 'needle_revs', 'needle_fuel', 'needle_coolant',
    'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr', 'wiper_left', 'wiper_right',
    'axle_rear', 'spring_fl', 'spring_fr', 'spring_rl', 'spring_rr', 'shock_fl', 'shock_fr', 'shock_rl', 'shock_rr', 'arm_lower_fl', 'arm_lower_fr', 'arm_upper_fl', 'arm_upper_fr', 'winch_hook', 'driver',
  ],
  light: { step: 0.060, shortest: 0.050, far: { step: 0.13, shortest: 0.08 } },
  async build(m) {
    const skin = bare();
    const lining = skin.copy();
    exterior(m, dressed(skin));
    await addCabin(m, lining);
  },
}];
