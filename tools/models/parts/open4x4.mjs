// The open 4x4: short, without a roof, on two beam axles, of no real brand. The scripts in ../open4x4 draw it; here the parts get their materials and are put together as the game
// expects them.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { put, THREE } from '../lib.mjs';
import { arms, axle, caliper, shock, spring } from '../open4x4/axles.mjs';
import { handles, skin } from '../open4x4/body.mjs';
import { below } from '../open4x4/chassis.mjs';
import { addCabin } from '../open4x4/cabin/index.mjs';
import { sign } from '../open4x4/cabin/steering.mjs';
import { driver } from '../open4x4/driver.mjs';
import { bumperInFront, PLATE as FRONT, winchHook } from '../open4x4/front.mjs';
import { bolted, hoop, onGlass, tubes, windshield } from '../open4x4/hoop.mjs';
import { outside } from '../open4x4/mirrors.mjs';
import { AXLE, fitted, HEX, isFitting, outer, TIRE, TRACK } from '../open4x4/plan.mjs';
import { behind, highLamp, PLATE as BACK } from '../open4x4/rear.mjs';
import { outside as skinAt } from '../open4x4/shape.mjs';
import { tubInside } from '../open4x4/tub.mjs';
import { LOOK, wheel } from '../open4x4/wheel.mjs';
import { shadedByHand } from '../shared/bake.mjs';
import { oblong, placed, slab } from '../shared/forms.mjs';
import { laid, letters } from '../shared/letters.mjs';
import { onto } from '../shared/onto.mjs';
import { plate, PLATE, platePicture } from '../shared/plate.mjs';
import { mirrored } from '../shared/skin.mjs';
import { weld } from '../shared/surfaces.mjs';
import { wiper } from '../shared/wiper.mjs';
import { paint, picture } from './roadside.mjs';

/** Invented names. Change them here and run `npm run models -- open4x4`. The plate has room for 7 characters. */
const NAMES = { model: 'SURFBIRD', plate: 'LOWTIDE', slogan: 'THE COAST ROAD' };

/** Color and finish of what one sees from outside. The names of the lamps have a meaning in the game: see docs/MODELS.md. */
const MATERIALS = {
  paint: [0xffffff, { metallic: 0.2, roughness: 0.5, lacquer: { strength: 0.7, roughness: 0.06 }, vertexColors: 'small' }],
  glass: [0x0c1012, { roughness: 0.05, opacity: 0.35, vertexColors: 'small' }],
  mirror_left: [0x9fa6aa, { roughness: 0.04 }],
  mirror_right: [0x9fa6aa, { roughness: 0.04 }],
  plate: [0xffffff, { roughness: 0.45 }],
  headlight: [0xdfe6ea, { roughness: 0.12 }],
  taillight: [0x8a0d0c, { roughness: 0.12 }],
  brakelight: [0x6b0a0a, { roughness: 0.12 }],
  reverselight: [0x9fa3a1, { roughness: 0.15 }],
  indicator_left: [0x8a3808, { roughness: 0.15 }],
  indicator_right: [0x8a3808, { roughness: 0.15 }],
  tyre: [0xffffff, { roughness: 0.92, vertexColors: 'small', compact: true }],
  rim: [0xffffff, { metallic: 0.15, roughness: 0.42, vertexColors: 'small', compact: true }],
};
const onTail = (x, y) => onto(skinAt, [x, y, -3], [x, y, -1]);
const onNose = (x, y) => onto(skinAt, [x, y, 3], [x, y, 1]);
const both = (list) => list.flatMap((g) => [g, mirrored(g)]);
const welded = (list) => [list].flat(Infinity).map((g) => mergeVertices(g.deleteAttribute('uv'), 1e-5));
/** Shapes that were drawn in shades of gray, in the color of the body. */
function tinted(hex, g) {
  const c = new THREE.Color(hex).toArray();
  const { array } = g.attributes.color;
  for (let k = 0; k < array.length; k++) array[k] *= c[k % 3];
  return g;
}

export default [{
  id: 'open4x4',
  file: 'vehicles/open4x4.glb',
  about: 'The open 4x4: Tarnwick Surfbird, 4.27 m long with the spare wheel, on two beam axles. Front faces +Z, ground at y = 0, origin half way between the axles. See [Cars](#cars).',
  nodes: [
    'cabin', 'cabin_far', 'steering_wheel', 'needle_speed', 'needle_revs', 'needle_fuel', 'needle_coolant', 'wiper_left', 'wiper_right',
    'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr',
    'axle_front', 'axle_rear', 'spring_fl', 'spring_fr', 'spring_rl', 'spring_rr', 'shock_fl', 'shock_fr', 'shock_rl', 'shock_rr', 'winch_hook', 'driver',
  ],
  light: { step: 0.055, shortest: 0.045, far: { step: 0.13, shortest: 0.08 } },
  async build(m) {
    const material = Object.fromEntries(Object.entries(MATERIALS).map(([name, look]) => [name, m.material(name, ...look)]));
    const shiny = outer.plain(m, 'fittings');
    /** Shapes with the name of what they are made of become a part for Model.mesh(). Indicators and mirrors have a material for each side. */
    const part = (list, name, side = 1) => {
      if (isFitting(name)) return [weld(fitted(name, null, name === 'dull' ? list : list.map((g) => g.deleteAttribute('color')))), shiny]; // only what is dull brings a color along
      return [list, material[name] ?? material[`${name}_${side > 0 ? 'left' : 'right'}`]];
    };
    picture(m, material.plate, 'number plate', ...PLATE.pixels, platePicture(NAMES.plate, NAMES.slogan));
    const left = skin().map(([g, name]) => [name === 'paint' ? tinted(HEX.sea, g) : g, name]);
    const screen = windshield();
    const arch = hoop();
    const foam = (list) => [paint(HEX.foam, welded(list)), material.paint];
    const lamps = both([0.541, 0.631].flatMap((x) => placed(slab(oblong(0.078, 0.062, 0.014, 3), { high: 0.012, round: 0.004, steps: 2 }), [x, 0.930, onNose(x, 0.930).p[2] - 0.034])));
    const mirrors = outside();
    const inside = await addCabin(m);
    const skins = left.flatMap(([g]) => [g, mirrored(g)]);
    const tub = shadedByHand(tubInside(), [...skins, ...inside, ...tubInside()], { rays: 200, step: 0.07, shortest: 0.11 });
    m.mesh('body', [
      ...left.map(([g, name]) => part([g], name)), ...left.map(([g, name]) => part([mirrored(g)], name, -1)),
      foam(screen.paint), foam(arch.paint), [weld(fitted('dull', HEX.trim, screen.inner)), shiny], [weld(fitted('rubber', HEX.rubber, screen.rubber)), shiny],
        [weld(paint(0xffffff, screen.glass)), material.glass],
      [weld([...fitted('satin', HEX.trim, arch.dark, tubes(), both(handles())), ...bolted(), ...mirrors.fittings]), shiny], [mirrors.glass.left, material.mirror_left],
        [mirrors.glass.right, material.mirror_right],
      [weld([...below(), ...tub, ...bumperInFront(), ...behind()]), shiny],
      [lamps, material.headlight], [highLamp(), material.brakelight],
      [weld(fitted('satin', HEX.badge, laid(sign(0.165), onNose, 0, 0.918, 0.0015), laid([letters(NAMES.model, 0.040, 0.16)], onTail, -0.585, 0.683, 0.0015))), shiny],
      [[put(plate(), ...BACK.at, 0, Math.PI), put(plate(), ...FRONT.at)], material.plate],
    ]);
    for (const [name, u] of [['wiper_left', 0.60], ['wiper_right', -0.03]]) {
      const { at, list } = wiper(onPane, { pivot: [u, 0.012], turned: 0.05, from: 0.03, to: 0.53 });
      m.mesh(name, [[weld(fitted('dull', HEX.trim, list)), shiny]], { position: at });
    }
    const shapes = wheel();
    const painted = (...names) => names.flatMap((n) => paint(LOOK[n], welded(shapes[n])));
    let rolling = null; // one shape for all four: on the right it is turned round
    for (const [side, letter] of [[1, 'l'], [-1, 'r']]) {
      for (const [end, name] of [['front', 'f'], ['rear', 'r']]) {
        const place = { position: [side * TRACK, TIRE.radius, AXLE[end]] };
        const turned = { ...place, rotation: [0, side > 0 ? 0 : Math.PI, 0] };
        if (rolling) m.node(`wheel_${name}${letter}`, turned).setMesh(rolling);
        else rolling = m.mesh(`wheel_${name}${letter}`, [[painted('tire', 'tread', 'words'), material.tyre], [painted('face', 'dark', 'inner', 'disc', 'hat', 'nuts'), material.rim]],
          turned).getMesh();
        m.mesh(`caliper_${name}${letter}`, [[weld(caliper(side, end)), shiny]], place);
        m.mesh(`spring_${name}${letter}`, [[weld(spring(side, end)), shiny]]);
        m.mesh(`shock_${name}${letter}`, [[weld(shock(side, end)), shiny]]);
      }
    }
    for (const end of ['front', 'rear']) m.mesh(`axle_${end}`, [[weld(axle(end)), shiny]]);
    for (const [name, shapes] of arms()) m.mesh(name, [[weld(shapes), shiny]]);
    m.mesh('winch_hook', [[weld(winchHook()), shiny]]);
    m.mesh('driver', [[weld(driver()), shiny]]);
  },
}];

/** The windshield rolled out flat, for the wipers: u metres to the left of the middle and v up from its foot, `off` metres above it. */
function onPane(u, v, off) {
  const tall = Math.hypot(0.552, 0.292);
  return { p: onGlass(u / 0.715, v / tall, off) };
}
