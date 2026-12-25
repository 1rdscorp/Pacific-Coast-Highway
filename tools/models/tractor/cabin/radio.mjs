// The CB radio over the windshield: a slim box with two knobs, tuned to channel 19, and its microphone on a clip with a coiled cord.
import { THREE } from '../../lib.mjs';
import { ease, evenly } from '../../shared/curves.mjs';
import { INKS } from './kit.mjs';
import { around, block, circle, on, padded, rectangle } from './shapes.mjs';

/** Small ribs of a grille. */
const RIB = { r: 0.0010, e: 0.0004, steps: 1, corner: 1 };

function box(kit, place) {
  kit.add(place, 'hard', 'black', block(0.185, 0.056, 0.026, { r: 0.004, e: 0.002 }));
  kit.add(place, 'lacquer', 'piano', block(0.178, 0.049, 0.0268, { r: 0.003, e: 0.001 }));
  kit.label(on(place, -0.004, 0.004, 0.0272), [0.040, 0.026], (room) => {
    room.fill([rectangle(0.040, 0.026, 0.002)()], [12, 10, 9]);
    room.text('19', 0.005, -0.001, 0.0145, [255, 122, 40]);
    room.text('CH', -0.0135, -0.0055, 0.0052, [190, 92, 34]);
  });
  kit.label(on(place, 0.057, -0.0185, 0.0272), [0.075, 0.0065], (room) => {
    room.text('VOLUME', -0.022, 0, 0.0042, INKS.white);
    room.text('SQUELCH', 0.020, 0, 0.0042, INKS.white);
  });
  for (const [x, turned] of [[0.036, 0.7], [0.075, -0.4]]) {
    kit.add(on(place, x, 0.004, 0.0268), 'smooth', 'iron', around(circle(0.0115, 24), [[0, 0], [0.0008, 0.010], [0.0022, 0.0125]]));
    kit.add(on(place, x, 0.004, 0.0396, { roll: turned }), 'smooth', 'chalk', new THREE.PlaneGeometry(0.0014, 0.007).translate(0, 0.0065, 0));
  }
  for (const y of evenly(-0.015, 0.015, 5)) kit.add(on(place, -0.060, y, 0.0268), 'hard', 'graphite', block(0.050, 0.0030, 0.0010, RIB));
}

/** The microphone hangs on its clip. */
function microphone(kit, clip) {
  kit.add(clip, 'satin', 'dim', block(0.026, 0.030, 0.006, { r: 0.004 }));
  const place = on(clip, 0, -0.012, 0.024, { roll: 0.12 });
  const lines = [evenly(-1, 1, 6), evenly(-1, 1, 6), evenly(-1, 1, 4)];
  kit.add(place, 'hard', 'black', padded(0.058, 0.076, 0.030, { plump: 4, lines, form: (x, y, z) => [x * (1 + 1.6 * y), y, z] }));
  for (const y of evenly(0.004, 0.026, 4)) kit.add(on(place, 0, y, 0.0135), 'smooth', 'iron', block(0.032, 0.0024, 0.0022, RIB));
  kit.add(on(place, 0.0275, 0.004, 0, { turn: -Math.PI / 2 }), 'smooth', 'dim', block(0.014, 0.034, 0.005, { r: 0.004 })); // the key to talk
  return place;
}

/** A coiled cord that hangs in a bow between two places, both THREE.Vector3. */
function cord(from, to) {
  const [TURNS, STEPS, COIL, WIRE] = [25, 7, 0.0055, 0.0019]; // steps of each turn; radius of the coil and of the wire, metres
  const below = (p, y, z = 0) => p.clone().add(new THREE.Vector3(0, y, z));
  const middle = below(from.clone().lerp(to, 0.5), -0.17, -0.02);
  const bow = new THREE.CatmullRomCurve3([from, below(from, -0.05), middle, below(to, -0.05, -0.012), to]);
  const steps = TURNS * STEPS;
  const { normals, binormals } = bow.computeFrenetFrames(steps);
  const points = Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    const r = COIL * ease(0, 0.06, t) * ease(1, 0.94, t);
    const a = t * TURNS * 2 * Math.PI;
    return bow.getPointAt(t).addScaledVector(normals[k], r * Math.cos(a)).addScaledVector(binormals[k], r * Math.sin(a));
  });
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, WIRE, 3);
  g.deleteAttribute('uv');
  return g;
}

/** Adds the radio to a Kit. `place` is the middle of the board that carries it. */
export function radio(kit, place) {
  const set = on(place, -0.115, 0.004);
  box(kit, set);
  const mic = microphone(kit, on(place, 0.075, 0.012));
  const ends = [new THREE.Vector3(0, -0.036, 0).applyMatrix4(mic), new THREE.Vector3(-0.085, -0.020, 0.020).applyMatrix4(set)];
  kit.add(new THREE.Matrix4(), 'rubber', 'black', cord(...ends));
}
