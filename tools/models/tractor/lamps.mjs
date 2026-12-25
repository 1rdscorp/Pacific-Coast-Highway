// Lamps: what is inside the headlamps, the fog lamps, the five amber lamps on the roof and the lamps at the end of the frame.
// Every lamp is drawn looking along +x and then turned to where it belongs.
import { box, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { evenly } from '../shared/curves.mjs';
import { onto } from '../shared/onto.mjs';
import { mirrored } from '../shared/skin.mjs';
import { sheet, towards, turned } from '../shared/solids.mjs';
import { bumper } from './bumperShape.mjs';
import { cab } from './cabShape.mjs';
import { HEX } from './colours.mjs';
import { hood } from './hoodShape.mjs';
import { FRAME } from './plan.mjs';

const ahead = towards(1, 0, 0);
/** Moves a lamp to `at` and turns it so that it looks along `to`. */
function aimed(g, at, to) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...to).normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), q, new THREE.Vector3(1, 1, 1)));
}
/** A domed lens of radius r. */
const lens = (r, high, sides = 16) => turned(evenly(1, 0, 3).map((t) => [r * t, high * (1 - t ** 2.4)]), sides, { facing: ahead, crease: 1 });
/** A bright bowl round a lens: its rim, and the way down to the lens. */
const bowl = (r0, r1, deep, sides = 18) => turned([
  [r1, -0.004], [r1 - 0.004, 0], [r1 - 0.009, -0.003], [(r0 + r1) / 2, -deep * 0.55], [r0, -deep],
], sides, { facing: ahead, crease: 0.5 });
/** A flat ring with a rounded edge that holds a lamp. */
const collar = (r0, r1) => turned([[r1, -0.010], [r1, 0.003], [r1 - 0.004, 0.006], [r0, 0.003]], 16, { facing: ahead, crease: 0.6 });

/** The place on the fender that one looks at from `turn` radians round its corner, at a height, `deep` metres below the surface. */
function round(turn, y, deep) {
  const { p, n } = onto(hood, [0.70 + 0.9 * Math.sin(turn), y, 0.70 + 0.9 * Math.cos(turn)], [0.70, y, 0.55]);
  return [p[0] - n[0] * deep, p[1], p[2] - n[2] * deep];
}

/** Inside a headlamp: two round lights in bright bowls, a line of light along the lower edge, and the turn signal round the corner. */
function headlamp() {
  const eyes = [[0.795, 0.984], [0.957, 0.998]].map(([x, y]) => [x, y, onto(hood, [x, y, 1.5], [x, y, 0.5]).p[2] - 0.032]);
  const look = [0.10, 0, 1];
  const line = evenly(0, 1.32, 10).map((a) => [-0.007, 0.007].map((dy) => round(a, 0.9165 + 0.009 * a + dy, 0.026)));
  const bar = [[-0.009, 0.040], [-0.005, 0.030], [0.005, 0.030], [0.009, 0.040]]; // [up, how deep]
  const signal = [-0.026, 0, 0.026].map((up) => sheet(evenly(0.98 + up, 1.44 + up * 0.6, 5).map((a) => (
    bar.map(([dy, deep]) => round(a, 1.018 + 0.05 * (a - 1) + up + dy, deep)))), towards(1, 0, 0.6), 0.5));
  const sleeve = turned([[0.062, -0.002], [0.060, -0.060]], 16);
  return {
    headlight: [...eyes.map((at) => aimed(lens(0.037, 0.020).translate(-0.030, 0, 0), at, look)), sheet(line, towards(0.6, 0, 1))],
    metal: paint(0xffffff, ...eyes.map((at) => aimed(bowl(0.037, 0.062, 0.030), at, look))),
    gloss: eyes.map((at) => aimed(sleeve.clone(), at, look)),
    indicator: signal,
  };
}

/** Five amber lamps on the roof over the windshield: three in the middle and one on each side. */
function roofLamps() {
  /** A flat oval, `size` times as big as a lens. */
  const oval = (size, high) => {
    const rows = [[1, -0.006], [1, high * 0.45], [0.86, high * 0.9], [0.5, high], [0, high * 1.02]].map(([s, h]) => (
      evenly(0, 2 * Math.PI, 14).map((a) => {
        const [c, d] = [Math.cos(a), Math.sin(a)].map((v) => Math.sign(v) * Math.abs(v) ** 0.7 * s * size);
        return [h, d * 0.026, c * 0.068];
      })));
    return sheet(rows, (p, n) => n[0] + 50 * (n[1] * p[1] + n[2] * p[2]), 0.9);
  };
  const lamps = [0, 0.178, 0.775].map((x) => {
    const y = 2.835 - 0.03 * (x / 0.775) ** 2;
    const { p, n } = onto(cab, [x, y, 0.4], [x, y, -2]);
    return { x, lens: aimed(oval(1, 0.026), p, n), foot: aimed(oval(1.13, 0.008), p, n) };
  });
  const all = (part) => lamps.flatMap((l) => (l.x === 0 ? [l[part]] : [l[part], mirrored(l[part])]));
  return { lens: all('lens'), foot: all('foot') };
}

/** A fog lamp in its pocket: a place on the front of the bumper, [x, y]. */
function fogLamp() {
  const [x, y] = [0.905, 0.634];
  const { p, n } = onto(bumper, [x, y, 1.6], [x, y, 0.4]);
  const at = p.map((v, k) => v - n[k] * 0.022);
  const look = [n[0] * 0.8, 0, 1];
  return { lens: aimed(lens(0.041, 0.014), at, look), ring: aimed(collar(0.041, 0.052), at, look) };
}

/** Three round lamps on each side under the end of the frame: turn signal, stop and tail lamp, and the white one for reversing. */
function tailLamps() {
  const [y, z, r] = [0.655, FRAME.end - 0.012, 0.051];
  const place = { signal: 0.385, stop: 0.262, reverse: 0.139 };
  const back = (g, x) => aimed(g, [x, y, z], [0, 0, -1]);
  const outer = turned([[r, 0.002], [r * 0.93, 0.008], [r * 0.68, 0.012], [r * 0.66, 0.009]], 16, { facing: ahead, crease: 0.9 });
  return {
    panel: box(0.94, 0.135, 0.02, 0, y, z + 0.012),
    collars: Object.values(place).map((x) => back(collar(r, r + 0.012), x)),
    signal: back(lens(r, 0.013), place.signal), reverse: back(lens(r, 0.013), place.reverse),
    stop: back(lens(r * 0.66, 0.012), place.stop), tail: back(outer, place.stop), // the stop lamp in the middle, the tail lamp round it
  };
}

/**
 * By material: `both` for the left, with a mirror image on the right, `one` for the rest, and `sided` for what has a material of its
 * own on each side.
 */
export function lamps() {
  const [head, tail, roof, fog] = [headlamp(), tailLamps(), roofLamps(), fogLamp()];
  return {
    both: {
      headlight: [...head.headlight, fog.lens], metal: [...head.metal, ...paint(0x6a6e72, fog.ring)],
      gloss: head.gloss, brakelight: [tail.stop], taillight: [tail.tail], reverselight: [tail.reverse],
      dull: paint(HEX.rubber, ...tail.collars),
    },
    sided: { indicator: [...head.indicator, tail.signal] },
    one: { markerlight: roof.lens, dull: [...paint(HEX.rubber, ...roof.foot), ...paint(HEX.frame, tail.panel)] },
  };
}
