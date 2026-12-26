// The truck: a sleeper-cab tractor of no real brand. Its shape and everything on it is drawn by the scripts in ../tractor; here
// the parts get their materials and are put together as the game expects them.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { both } from '../shared/bars.mjs';
import { mirrored } from '../shared/skin.mjs';
import { axles } from '../tractor/axles.mjs';
import { bumperNet, bumperPanels } from '../tractor/bumperPanels.mjs';
import { cabin } from '../tractor/cabin/cabin.mjs';
import { cabNet, cabPanels, fairingLining } from '../tractor/cabPanels.mjs';
import { HEX } from '../tractor/colours.mjs';
import { fairingNet, fairingPanels } from '../tractor/fairingPanels.mjs';
import { fifthWheel, fifthWheelMount, PIVOT } from '../tractor/fifthWheel.mjs';
import { fittings, NAMES, wipers } from '../tractor/fittings.mjs';
import { frame } from '../tractor/frame.mjs';
import { hoodNet, hoodPanels, lampCovers } from '../tractor/hoodPanels.mjs';
import { lamps } from '../tractor/lamps.mjs';
import { mirrors } from '../tractor/mirrors.mjs';
import { AXLES, KINGPIN, TRACK, WHEEL } from '../tractor/plan.mjs';
import { reflectorPicture } from '../tractor/reflectors.mjs';
import { LINES, wallParts } from '../tractor/wall.mjs';
import { wheel } from '../tractor/wheels.mjs';
import { paint, picture } from './roadside.mjs';

/**
 * Color and finish of everything on the truck. The names of lamps and mirrors have a meaning in the game: see docs/MODELS.md.
 * Little metal in them, because on Low there is no sky for metal to reflect and it would turn black. Where parts carry colors of
 * their own, as all that are `dull` or `metal` do, this one is multiplied with them. Hood, bumper and panels are single sheets, which
 * have to be there from below as well when the truck lies on its side: `doubleSided`.
 */
const MATERIALS = {
  paint: [0x1b484d, { metallic: 0.3, roughness: 0.55, lacquer: { strength: 0.7, roughness: 0.06 }, vertexColors: 'small', doubleSided: true }],
  glass: [0x0c1012, { roughness: 0.05, opacity: 0.6, vertexColors: 'small' }],
  gloss: [0x0b0c0d, { roughness: 0.14 }],
  dull: [0xffffff, { roughness: 0.82, vertexColors: 'small', compact: true, doubleSided: true }],
  metal: [0xc3c7ca, { metallic: 0.55, roughness: 0.3, vertexColors: 'small' }],
  headlight: [0xdfe6ea, { roughness: 0.12 }],
  taillight: [0x8a0d0c, { roughness: 0.12 }],
  brakelight: [0x6b0a0a, { roughness: 0.12 }],
  reverselight: [0x9fa3a1, { roughness: 0.15 }],
  indicator_left: [0x8a3808, { roughness: 0.15 }],
  indicator_right: [0x8a3808, { roughness: 0.15 }],
  markerlight: [0xa04a08, { roughness: 0.15 }],
  reflector: [0xffffff, { roughness: 0.4 }],
  mirror_left: [0x2b3238, { roughness: 0.05 }],
  mirror_right: [0x2b3238, { roughness: 0.05 }],
  mirror_left_wide: [0x2b3238, { roughness: 0.05 }],
  mirror_right_wide: [0x2b3238, { roughness: 0.05 }],
  mirror_left_hood: [0x2b3238, { roughness: 0.05 }],
  mirror_right_hood: [0x2b3238, { roughness: 0.05 }],
  tyre: [0x1a1a1b, { roughness: 0.92, vertexColors: 'small', compact: true }],
};

/** Materials that carry a picture. */
const PICTURED = /^(reflector|mirror_)/;
/** Shares corners between triangles where place, direction and color agree. */
const welded = (list) => list.map((g) => mergeVertices(g.deleteAttribute('uv'), 1e-5));
/** From the front axle, where the drawings begin, to the kingpin, which is the origin of the model. */
const ahead = -KINGPIN.z;

/** The big shells, which take most of the time: { left, right }, each [[geometry, material name], ...]. */
function shells() {
  const nets = { cab: cabNet(), hood: hoodNet(), bumper: bumperNet(), fairing: fairingNet() };
  const cut = [cabPanels(nets.cab), hoodPanels(nets.hood), bumperPanels(nets.bumper), fairingPanels(nets.fairing)];
  const same = [...fairingLining(nets.cab), ...lampCovers(nets.hood)];
  return { left: [...cut.flatMap(([l]) => l), ...same], right: [...cut.flatMap(([, r]) => r), ...same].map(([g, name]) => [mirrored(g), name]) };
}

async function assemble(m, { left, right }) {
  const material = Object.fromEntries(Object.entries(MATERIALS).map(([name, look]) => [name, m.material(name, ...look)]));
  picture(m, material.reflector, 'license plate and tape', ...reflectorPicture(NAMES.plate, NAMES.slogan));
  const parts = [...left, ...right];
  /** Parts by the name of their material. Those with a picture on them have to stay as they are. */
  const add = (list) => {
    for (const [name, geometries] of Object.entries(list)) parts.push(...(PICTURED.test(name) ? geometries : welded(geometries)).map((g) => [g, name]));
  };
  const sets = [lamps(), fittings(), mirrors()];
  for (const { both: left } of sets) add(Object.fromEntries(Object.entries(left).map(([name, geometries]) => [name, both(geometries)])));
  for (const { one, sided } of sets) {
    add(one ?? {});
    for (const [name, geometries] of Object.entries(sided ?? {})) add({ [`${name}_left`]: geometries, [`${name}_right`]: geometries.map(mirrored) });
  }
  for (const set of [wallParts(), frame(), axles(), fifthWheelMount()]) add(set);
  m.mesh('body', parts.map(([g, name]) => [g.translate(0, 0, ahead), material[name]]));
  await cabin(m, ahead);
  const place = ([x, y, z]) => ({ position: [x, y, z + ahead] });
  /** What a node is made of, from { material name: [geometry, ...] }. */
  const looks = (list) => Object.entries(list).map(([name, geometries]) => [welded(geometries), material[name]]);
  m.mesh('fifth_wheel', looks(fifthWheel()), place(PIVOT));
  for (const { name, at, list } of wipers()) m.mesh(name, looks({ dull: paint(HEX.rubber, ...list) }), place(at));
  for (const [name, at] of Object.entries(LINES)) m.node(`lines_${name}`, place(at));
  // each kind of wheel is stored once; on the right it stands turned round
  const drives = [['m', AXLES.drive[0]], ['r', AXLES.drive[1]]];
  for (const [kind, axles, track] of [['steer', [['f', AXLES.front]], TRACK.front], ['drive', drives, TRACK.rear]]) {
    let mesh = null;
    for (const [axle, z] of axles) {
      for (const [side, letter] of [[1, 'l'], [-1, 'r']]) {
        const stand = { ...place([side * track, WHEEL.radius, z]), rotation: [0, side > 0 ? 0 : Math.PI, 0] };
        if (mesh) m.node(`wheel_${axle}${letter}`, stand).setMesh(mesh);
        else mesh = m.mesh(`wheel_${axle}${letter}`, looks(wheel(kind)), stand).getMesh();
      }
    }
  }
}

/** The needles on the dashboard; what they show is in src/config/gauges.ts. */
const NEEDLES = ['speed', 'revs', 'fuel', 'coolant', 'oil', 'boost', 'air_front', 'air_rear', 'braking'].map((name) => `needle_${name}`);

export default [{
  id: 'tractor',
  file: 'vehicles/tractor.glb',
  about: 'The truck: Harraven Homeward, a sleeper-cab tractor 8.65 m long. Front faces +Z, ground at y = 0, origin under the kingpin of the '
    + 'trailer, 5.61 m behind the front axle. See [The truck](#the-truck).',
  nodes: [
    'cabin', 'cabin_far', 'steering_wheel', ...NEEDLES, 'fifth_wheel', 'lines_cab', 'lines_hook', 'wiper_left', 'wiper_right',
    'wheel_fl', 'wheel_fr', 'wheel_ml', 'wheel_mr', 'wheel_rl', 'wheel_rr',
  ],
  // a little coarser than usual, so that the cabin stays below 70,000 triangles, and much coarser for the plain one
  light: { step: 0.055, shortest: 0.045, far: { step: 0.12, shortest: 0.08 } },
  build: (m) => assemble(m, shells()),
}];
