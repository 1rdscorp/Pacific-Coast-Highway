// The trailer of the semi truck: a 53 ft dry van. Its parts are drawn by the scripts in ../trailer; here they get their materials
// and are put together as the game expects them.
import { both, gather, weld } from '../trailer/kit.mjs';
import { doors } from '../trailer/doors.mjs';
import { floor } from '../trailer/floor.mjs';
import { frame } from '../trailer/frame.mjs';
import { legs, LEGS_ORIGIN, sleeves } from '../trailer/legs.mjs';
import { COUPLINGS, noseFittings } from '../trailer/nose.mjs';
import { dirt, rivets, tread } from '../trailer/pictures.mjs';
import { AXLES, TRACK, TYRE } from '../trailer/plan.mjs';
import { platePicture, rear } from '../trailer/rear.mjs';
import { skirts } from '../trailer/skirts.mjs';
import { dusty, stained } from '../trailer/soil.mjs';
import { tandem } from '../trailer/tandem.mjs';
import { walls } from '../trailer/walls.mjs';
import { wheels } from '../trailer/wheel.mjs';
import { mirrored } from '../shared/skin.mjs';
import { PLATE } from '../shared/plate.mjs';
import { texture } from '../shared/pictures.mjs';
import { picture } from './roadside.mjs';

/**
 * Finish of everything on the trailer. Most colours are stored in the points of the shapes, so that parts of many colours share
 * one of these. The names of the lamps have a meaning in the game: see docs/MODELS.md. Little metal in them, because on Low there
 * is no sky for metal to reflect and it would turn black.
 */
const MATERIALS = {
  wall: [0xffffff, { roughness: 0.38, vertexColors: 'small' }],
  metal: [0xffffff, { metallic: 0.22, roughness: 0.46, vertexColors: 'small' }],
  dark: [0xffffff, { roughness: 0.85, vertexColors: 'small' }],
  reflector: [0xffffff, { roughness: 0.32, vertexColors: 'small' }],
  plate: [0xffffff, { roughness: 0.45 }],
  taillight: [0x8a0d0c, { roughness: 0.15 }],
  brakelight: [0x6b0a0a, { roughness: 0.15 }],
  markerlight: [0xa04a08, { roughness: 0.15 }],
  indicator_left: [0x8a3808, { roughness: 0.15 }],
  indicator_right: [0x8a3808, { roughness: 0.15 }],
  tyre: [0x4d4b46, { roughness: 0.92 }],
  rim: [0xffffff, { roughness: 0.55, vertexColors: 'small' }],
};

export default [{
  id: 'trailer',
  file: 'vehicles/trailer.glb',
  about: 'The trailer of the semi truck: a 53 ft dry van, 16.15 m long, with a sliding tandem axle. Front faces +Z, ground at y = 0, origin under '
    + 'the kingpin, which is 0.914 m behind the front wall. See [The trailer](#the-trailer).',
  nodes: ['body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'landing_gear', 'lines_trailer'],
  build(m) {
    const material = Object.fromEntries(Object.entries(MATERIALS).map(([name, look]) => [name, m.material(name, ...look)]));
    const [grime, relief] = [texture(m, 'dirt', dirt()), texture(m, 'rivets', rivets())];
    for (const painted of [material.wall, material.metal]) {
      painted.setBaseColorTexture(grime).setNormalTexture(relief);
      painted.getNormalTextureInfo().setTexCoord(1);
    }
    const rubber = tread();
    material.tyre.setBaseColorTexture(texture(m, 'tread', rubber.grey)).setNormalTexture(texture(m, 'tread relief', rubber.slopes));
    picture(m, material.plate, 'number plate', ...PLATE.pixels, platePicture());

    const [side, nose, end, gear] = [walls(), noseFittings(), rear(), sleeves()];
    const [rails, swing, slider, under] = [frame(), doors(), tandem(), floor()];
    const pairs = gather(side.both, rails.both, swing.both, nose.both, end.both, gear.both, slider.both, under.both, skirts());
    const single = gather(side.one, rails.one, swing.one, nose.one, end.one, gear.one, slider.one, under.one);
    const moving = legs();
    for (const list of [pairs.metal, single.metal, end.sided.metal, moving]) stained(list);
    for (const list of [pairs.dark, single.dark]) dusty(list);
    /** Lamps of one side; only the indicators have a material for each. */
    const sided = (name, way) => material[name] ?? material[`${name}_${way}`];
    const lamps = Object.entries(end.sided).flatMap(([name, list]) => (
      [[weld(list), sided(name, 'left')], [weld(list).map(mirrored), sided(name, 'right')]]));
    m.mesh('body', [
      ...Object.entries(pairs).map(([name, list]) => [both(list), material[name]]),
      ...Object.entries(single).map(([name, list]) => [weld(list), material[name]]),
      ...lamps,
    ]);
    m.mesh('landing_gear', [[weld(moving), material.metal]], { position: LEGS_ORIGIN });
    m.node('lines_trailer', { position: COUPLINGS.at });

    const [front, back] = AXLES;
    const first = m.mesh('wheel_fl', wheels().map(([list, name]) => [weld(list), material[name]]), { position: [TRACK / 2, TYRE.radius, front] });
    // the same pair three times more, stored once: those on the right are turned round
    for (const [name, x, z] of [['wheel_fr', -1, front], ['wheel_rl', 1, back], ['wheel_rr', -1, back]]) {
      m.node(name, { position: [(x * TRACK) / 2, TYRE.radius, z], rotation: [0, x < 0 ? Math.PI : 0, 0] }).setMesh(first.getMesh());
    }
  },
}];
