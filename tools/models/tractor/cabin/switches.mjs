// What the driver's right hand finds on the middle panel: two rows of rocker switches, the steps of the engine brake, the knobs of the
// parking brakes, heating and air, sockets.
import { THREE } from '../../lib.mjs';
import { evenly, lerp } from '../../shared/curves.mjs';
import { arc, disc } from '../../shared/drawing.mjs';
import { INKS } from './kit.mjs';
import { around, block, circle, frame, knob, on, rectangle, shaped } from './shapes.mjs';
import { drawn } from './symbols.mjs';

/** Symbols of the switches from left to right. All of them are off: the game does not move them, and what is on it says on the display. */
const ROWS = [
  ['headlamps', 'markers', 'fog', 'worklamp', 'cablamp', 'mirrors', 'hazard'], ['cruise', 'engineBrake', 'traction', 'axleLock', 'lower', 'coupling'],
];
/** One switch, how far they are apart, where the first one is, and the heights of the two rows. */
const ROCKER = { wide: 0.0195, high: 0.034, apart: 0.0245, first: -0.064, rows: [0.052, 0.008] };

/** `at(x, y, out)` is a place on the panel: to the right and up from its middle, and how far off it, metres. */
function rockers(kit, at) {
  const { wide, high, apart, first, rows } = ROCKER;
  ROWS.forEach((row, k) => row.forEach((symbol, i) => {
    const [x, y] = [first + i * apart, rows[k]];
    kit.add(at(x, y), 'gloss', 'piano', frame(rectangle(wide + 0.004, high + 0.004, 0.003, 1), 0.002, 0.0022, { e: 0.0007, deep: 0.001 }));
    const cap = on(at(x, y, 0.0005), 0, 0, 0, { lean: -0.07 });
    kit.add(cap, 'smooth', 'soot', block(wide, high, 0.006, { r: 0.002, e: 0.0012, steps: 1, corner: 1 }));
    kit.label(on(cap, 0, 0, 0.0063), [0.0165, 0.030], (room) => {
      drawn(room, symbol, 0, 0.0055, 0.0140, symbol === 'hazard' ? INKS.red : INKS.white);
      room.fill([[[-0.0035, -0.0112], [-0.0035, -0.0096], [0.0035, -0.0096], [0.0035, -0.0112]]], INKS.off); // its lamp
    }, { ground: INKS.dark });
  }));
}

/** The knob beside the switch of the engine brake: three dots for weak, middle and strong. */
function engineBrakeSteps(kit, at) {
  const [x, y] = [ROCKER.first + 6 * ROCKER.apart, ROCKER.rows[1]];
  kit.label(at(x, y, 0.0006), [0.034, 0.034], (room) => {
    room.fill([disc(0.017)], INKS.dark);
    for (const [a, r] of [[-1.0, 0.0009], [0, 0.0014], [1.0, 0.0020]]) room.fill([disc(r, 0.0143 * Math.sin(a), 0.0143 * Math.cos(a))], INKS.white);
  }, { shape: new THREE.CircleGeometry(0.0168, 24) });
  kit.add(at(x, y), 'smooth', 'soot', knob(0.0115, 0.013, { e: 0.002, sides: 24 }));
  kit.add(on(at(x, y, 0.0133), 0, 0, 0, { roll: 0.5 }), 'smooth', 'chalk', new THREE.PlaneGeometry(0.0014, 0.008).translate(0, 0.005, 0));
}

/** An outline with n sides that stands on a corner; with `level` it stands on a side. `r` is from its middle to its corners, which are cut by `cut` radians. */
const cornered = (n, r, cut, level = false) => shaped(evenly(0, n, n).slice(0, -1).flatMap((k) => [-cut, 0, cut].map((d) => {
  const a = ((k + (level ? 0.5 : 0)) / n) * 2 * Math.PI + d;
  return [r * Math.cos(a), r * Math.sin(a)];
})));

/** The knobs of the parking brakes, as in every American truck: a yellow diamond for the truck, and one for the trailer that is red and eight-sided. */
function parkingBrakes(kit, at) {
  const y = -0.078;
  const profile = [[0.006, 0], [0.0012, 0.002], [0, 0.004], [0, 0.011], [0.0010, 0.0135], [0.0035, 0.0150], [0.0085, 0.0142]];
  for (const [x, colour, outline, words] of [
    [-0.074, 'yellow', cornered(4, 0.0280, 0.13), ['PARKING', 'BRAKE']],
    [-0.008, 'red', cornered(8, 0.0245, 0.05, true), ['TRAILER', 'AIR']],
  ]) {
    kit.add(at(x, y), 'satin', 'dim', around(circle(0.017, 24), [[0, 0], [0, 0.002], [0.0015, 0.003]]));
    kit.add(at(x, y), 'chrome', 'metal', around(circle(0.0065, 16), [[0, 0], [0, 0.016]], { lid: null }));
    kit.add(at(x, y, 0.012), 'hard', colour, around(outline, profile, { lid: -0.0006 }));
    kit.label(at(x, y + 0.038, 0.0008), [0.058, 0.0165], (room) => {
      words.forEach((word, k) => room.text(word, 0, 0.0038 - 0.0080 * k, 0.0062, INKS.white, { gap: 0.08 }));
    }, { ground: INKS.dark });
  }
}

/** Fan, warmth, and where the air comes out: three knobs, each on a dial of eleven strokes. */
function climate(kit, at) {
  const strokes = 11;
  [['fan', 0.6], ['heat', -0.9], ['mode', 1.5]].forEach(([symbol, turned], i) => {
    const [x, y] = [0.062 + i * 0.056, -0.078];
    kit.label(at(x, y, 0.0006), [0.054, 0.054], (room) => {
      room.fill([disc(0.027)], INKS.dark);
      for (let k = 0; k < strokes; k++) {
        const a = lerp(-2.2, 2.2, (k + 0.5) / strokes);
        const share = k / (strokes - 1);
        const colour = symbol === 'heat' ? INKS.blue.map((v, q) => lerp(v, INKS.red[q], share)) : INKS.soft;
        room.fill([arc(0.0225, 0.0225 + (symbol === 'fan' ? 0.0012 + 0.0028 * share : 0.0022), a - 0.13, a + 0.13)], colour);
      }
      drawn(room, symbol, 0, -0.0218, 0.0085, INKS.white, 0.09);
    }, { shape: new THREE.CircleGeometry(0.0268, 28) });
    kit.add(at(x, y), 'satin', 'dim', around(circle(0.0195, 28), [[0, 0], [0, 0.004], [0.001, 0.005], [0.0025, 0.005]], { lid: null }));
    const profile = [[0, 0], [0.0008, 0.012], [0.0020, 0.0145], [0.0045, 0.0155]];
    kit.add(at(x, y, 0.004), 'smooth', 'soot', around(circle(0.0170, 28), profile, { lid: -0.0012 }));
    kit.add(on(at(x, y, 0.0198), 0, 0, 0, { roll: -turned }), 'smooth', 'chalk', new THREE.PlaneGeometry(0.0018, 0.009).translate(0, 0.0095, 0));
  });
}

/** Two round sockets for 12 volts, one of them open, and a small one with two slots for telephones. */
function sockets(kit, at) {
  const y = -0.133;
  const rim = [[0, 0], [0, 0.003], [0.0012, 0.0042], [0.0032, 0.0042], [0.0036, 0.003], [0.0036, -0.004]];
  for (const x of [0.062, 0.104]) kit.add(at(x, y), 'satin', 'dim', around(circle(0.0150, 22), rim, { lid: null }));
  kit.add(at(0.062, y), 'smooth', 'black', knob(0.0112, 0.0062, { e: 0.0015, crown: 0.0006 }));
  kit.label(at(0.062, y, 0.0070), [0.017, 0.009], (room) => room.text('12V', 0, 0, 0.0058, INKS.white), { ground: [38, 39, 42] });
  kit.add(at(0.104, y, 0.0006), 'hard', 'night', new THREE.CircleGeometry(0.0118, 22));
  kit.add(at(0.146, y), 'gloss', 'piano', frame(rectangle(0.026, 0.016, 0.003, 2), 0.002, 0.0022, { e: 0.0007, deep: 0 }));
  for (const s of [-1, 1]) {
    kit.add(at(0.146 + s * 0.0055, y, 0.0005), 'smooth', 0x3c6fb0, block(0.0058, 0.0085, 0.0008, { r: 0.0006, e: 0.0003, steps: 1, corner: 1 }));
  }
}

/** Adds all of them to a Kit. */
export function switches(kit, at) {
  for (const group of [rockers, engineBrakeSteps, parkingBrakes, climate, sockets]) group(kit, at);
}

