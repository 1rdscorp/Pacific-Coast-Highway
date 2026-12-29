// The supercar: a car of no real brand with twelve cylinders behind the driver, who sits in the middle. The scripts in ../supercar draw it; here the parts get their materials and are put together as the
// game expects them.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { put, THREE } from '../lib.mjs';
import { laid, letters } from '../shared/letters.mjs';
import { onto } from '../shared/onto.mjs';
import { plate, PLATE, platePicture } from '../shared/plate.mjs';
import { mirrored } from '../shared/skin.mjs';
import { Surfaces, weld } from '../shared/surfaces.mjs';
import { contour, pipe, spun } from '../shared/forms.mjs';
import { wiper } from '../shared/wiper.mjs';
import { mirror } from '../traffic/fittings.mjs';
import { skin } from '../supercar/body.mjs';
import { addCabin, leaves } from '../supercar/cabin.mjs';
import { chassis } from '../supercar/chassis.mjs';
import { AXLE, outside, RADIUS, shape, TRACK } from '../supercar/shape.mjs';
import { caliper, wheel } from '../supercar/wheel.mjs';
import { paint, picture } from './roadside.mjs';

/** Invented names. Change them here and run `npm run models -- supercar`. The plate has room for 7 characters. */
const NAMES = { brand: 'LINDENMOOR', model: 'PRATINCOLE', plate: 'V12PCH', slogan: 'THE COAST ROAD' };

/** Colour and finish of what one sees from outside. The names of the lamps have a meaning in the game: see docs/MODELS.md. */
const MATERIALS = {
  paint: [0x0f4d57, { metallic: 0.3, roughness: 0.5, lacquer: { strength: 0.75, roughness: 0.05 }, vertexColors: 'small' }],
  glass: [0x0c1012, { roughness: 0.05, opacity: 0.55, vertexColors: 'small' }],
  mirror_left: [0x9fa6aa, { roughness: 0.04 }],
  mirror_right: [0x9fa6aa, { roughness: 0.04 }],
  plate: [0xffffff, { roughness: 0.45 }],
  headlight: [0xdfe6ea, { roughness: 0.12 }],
  taillight: [0x8a0d0c, { roughness: 0.12 }],
  brakelight: [0x6b0a0a, { roughness: 0.12 }],
  reverselight: [0x9fa3a1, { roughness: 0.15 }],
  indicator_left: [0x8a3808, { roughness: 0.15 }],
  indicator_right: [0x8a3808, { roughness: 0.15 }],
  tyre: [0x141415, { roughness: 0.9 }],
  rim: [0xffffff, { metallic: 0.5, roughness: 0.32, vertexColors: 'small' }],
  caliper: [0x9a7430, { metallic: 0.4, roughness: 0.45 }],
};
/** Black gloss, black plastic and chrome share one material, `fittings`, and so one draw call: [colour, how dull it is, how much of a metal]. */
const FITTINGS = { gloss: [0x0b0c0d, 0.12, 0], dull: [0x17191b, 0.8, 0], chrome: [0xc8ccd0, 0.18, 0.8] };

const onTail = (x, y) => onto(outside, [x, y, -3], [x, y, -1]);
const onNose = (x, y) => onto(outside, [x, y, 3], [x, y, 1]);
/** The windshield rolled out flat, for the wiper: its middle, and the ways up on it and straight out of it. */
const SCREEN = { middle: [0, 0.935, 0.728], up: [0, 0.427, -0.904], out: [0, 0.904, 0.427] };
function onScreen(u, v, off) {
  const flat = SCREEN.middle.map((q, k) => q + SCREEN.up[k] * v + (k ? 0 : u));
  const { p, n } = onto(shape.cabin, ...[0.3, -0.3].map((d) => flat.map((q, k) => q + SCREEN.out[k] * d)));
  return { p: p.map((q, k) => q + n[k] * off) };
}
/** One large wiper, whose axle stands a little to the left of the middle. */
const WIPER = { pivot: [0.30, -0.375], turned: 0.02, from: 0.03, to: 0.660 };

/** Nothing of a mirror reaches through the door: what would is drawn back to its surface, and the end of its foot is left out. */
function onTheDoor(g) {
  const { position: p } = g.attributes;
  const inside = Array.from({ length: p.count }, (_, k) => outside(p.getX(k), p.getY(k), p.getZ(k)) < 0);
  inside.forEach((yes, k) => { if (yes) p.setX(k, shape.wide(p.getY(k), p.getZ(k)) + 0.001); });
  const index = [...(g.index?.array ?? inside.keys())];
  g.setIndex(index.filter((_, k) => !index.slice(k - (k % 3), k - (k % 3) + 3).every((v) => inside[v])));
}

const both = (list) => list.flatMap((g) => [g, mirrored(g)]);
const welded = (list) => [list].flat().map((g) => mergeVertices(g.deleteAttribute('uv'), 1e-5));

export default [{
  id: 'supercar',
  file: 'vehicles/supercar.glb',
  about: 'The supercar: Lindenmoor Pratincole, 4.32 m long, with the driver in the middle. Front faces +Z, ground at y = 0, origin half way between the axles. See [Cars](#cars).',
  nodes: [
    'cabin', 'cabin_far', 'steering_wheel', 'needle_speed', 'needle_revs', 'needle_fuel', 'needle_coolant', 'needle_oil',
    'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr', 'wiper_middle',
  ],
  light: { step: 0.055, shortest: 0.045, far: { step: 0.13, shortest: 0.08 } },
  async build(m) {
    const material = Object.fromEntries(Object.entries(MATERIALS).map(([name, look]) => [name, m.material(name, ...look)]));
    const surfaces = new Surfaces({}, Object.fromEntries(Object.entries(FITTINGS).map(([name, [, ...finish]]) => [name, [...finish, 0]])));
    const shiny = surfaces.plain(m, 'fittings');
    /** Shapes with the name of what they are made of become a part for Model.mesh(). Indicators and mirrors have a material for each side. */
    const part = (list, name, side = 1) => (FITTINGS[name] ? [weld(surfaces.of(name, FITTINGS[name][0], list)), shiny]
      : [name === 'paint' ? list.map((g) => (g.attributes.color ? g : paint(0xffffff, g)[0])) : list, material[name] ?? material[`${name}_${side > 0 ? 'left' : 'right'}`]]);
    picture(m, material.plate, 'number plate', ...PLATE.pixels, platePicture(NAMES.plate, NAMES.slogan));

    const left = skin();
    const inner = TRACK.front - 0.1175 - 0.075;
    const [y, z] = [0.745, 0.880]; // where the arm of the mirror stands on the fender
    const door = shape.wide(y, z);
    const arm = pipe([[door - 0.004, y, z], [door + 0.030, y + 0.045, z + 0.004], [door + 0.085, y + 0.095, z + 0.008]], 0.0125, { sides: 10, steps: 8, flat: 1.7, up: [0, 0, 1] });
    const beside = [...mirror(shape, { at: [y, z], size: [0.195, 0.108, 0.125], out: 0.035, up: 0.125, turn: 0.50 }).slice(0, 2), [arm, 'dull'], [chassis(inner)[0], 'dull']];
    for (const [list] of beside.slice(0, -1)) list.forEach(onTheDoor);
    const pipes = spun(contour([[0.036, -0.06], [0.036, 0.004, 0.002], [0.040, 0.006, 0.002], [0.042, 0.002], [0.042, -0.10]], { steps: 1 }), 20);
    const tips = [0.052, 0.150].map((x) => put(pipes.clone(), x, 0.330, -2.070, 0, Math.PI, 0));
    const bore = [0.052, 0.150].map((x) => put(new THREE.CircleGeometry(0.036, 18), x, 0.330, -2.050, 0, Math.PI, 0));
    const [rear, front] = [onTail(0, 0.540).p[2] - 0.006, onNose(0, 0.330).p[2] + 0.004];
    m.mesh('body', [
      ...left.map(([g, name]) => part([g], name)), ...left.map(([g, name]) => part([mirrored(g)], name, -1)),
      ...beside.flatMap(([list, name]) => [part(welded(list), name), part(welded(list).map(mirrored), name, -1)]),
      part(welded(both(tips)), 'chrome'), part(welded(both(bore)), 'gloss'),
      part(welded([...laid(leaves(0.085), onTail, 0, 0.735, 0.0225 - 0.020), ...laid(leaves(0.075), onNose, 0, 0.440, 0.001), ...laid([letters(NAMES.brand, 0.0150, 0.70)], onTail, 0, 0.650, 0.0015 - 0.020), ...laid([letters(NAMES.model, 0.0210, 0.12)], onTail, -0.55, 0.585, 0.0015)]), 'chrome'),
      [[put(plate(), 0, 0.535, rear, 0.10, Math.PI), put(plate(), 0, 0.345, front, -0.02)], material.plate],
    ]);
    const { at, list } = wiper(onScreen, WIPER);
    m.mesh('wiper_middle', [part(welded(list), 'dull')], { position: at });
    for (const [side, letter] of [[1, 'l'], [-1, 'r']]) {
      for (const [end, name, where] of [['front', 'f', -1.9], ['rear', 'r', 1.6]]) {
        const place = { position: [side * TRACK[end], RADIUS[end], AXLE[end]] };
        m.mesh(`wheel_${name}${letter}`, wheel(side, end).map(([shapes, finish]) => [welded(shapes), material[finish]]), place);
        m.mesh(`caliper_${name}${letter}`, [[welded(caliper(side, end, where)), material.caliper]], place);
      }
    }
    await addCabin(m, left);
  },
}];
