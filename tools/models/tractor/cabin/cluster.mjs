// The panel behind the steering wheel: revs and speed large, between them the display over the air in the tanks of the brakes, and lower down
// oil and water on the left, fuel and the air that the pedal sends to the brakes on the right. The turbocharger has its dial beside the panel,
// where the dashboard turns. When the truck brakes hard its nose dips, and the lowest dials leave the picture: those are water and fuel.
import { THREE } from '../../lib.mjs';
import { dial, INK, needle, ring } from '../../shared/dials.mjs';
import { Kit } from './kit.mjs';
import { CENTRE, CLUSTER } from './plan.mjs';
import { around, edge, frame, on, placed, rectangle } from './shapes.mjs';

/** The panel: width and height, and how far its middle is below the middle of the large dials. Metres, like all lengths here. */
const BOARD = { wide: 0.546, high: 0.246, low: -0.008 };

/** Large and small dials: radius of the face, height and width of the figures, ring and needle, and pieces round the edge. */
const LARGE = {
  radius: 0.060, figures: 0.0105, narrow: 1, ring: { wide: 0.0045, high: 0.007 }, needle: { long: 0.048, tail: 0.005, wide: 0.0034, cap: 0.0075 }, sides: 44,
};
const SMALL = {
  radius: 0.029, figures: 0.009, narrow: 0.76, ring: { wide: 0.0035, high: 0.005 }, needle: { long: 0.022, tail: 0.003, wide: 0.0028, cap: 0.0045 }, sides: 23,
};

/** Name of a small dial, and under it in smaller letters what it counts. */
const name = (text) => ({ text, size: 0.0062, y: -0.56, weight: 700 });
const red = (from, to) => ({ from, to, colour: INK.red });

/** Place on its panel (to the right and up) and face of every gauge: see dial(). Scales and turns come from src/config/gauges.ts. */
const GAUGES = {
  needle_revs: {
    at: [-0.120, -0.004], size: LARGE, numbers: 500, write: (v) => `${v / 100}`, marks: [500, 100], unit: { text: 'RPM x100', size: 0.0055, y: -0.45 },
    zones: [{ from: 1100, to: 1600, colour: INK.green }, red(2100, 2500)],
  },
  needle_speed: { at: [0.120, -0.004], size: LARGE, numbers: 10, marks: [10, 5, 1], unit: { text: 'MPH', size: 0.0072, y: -0.45 } },
  needle_air_front: { at: [-0.0345, -0.058], size: SMALL, numbers: 50, marks: [50, 25], unit: name('FRONT'), under: 'AIR', zones: [red(0, 60)] },
  needle_air_rear: { at: [0.0345, -0.058], size: SMALL, numbers: 50, marks: [50, 25], unit: name('REAR'), under: 'AIR', zones: [red(0, 60)] },
  needle_fuel: {
    at: [0.1585, -0.1], size: SMALL, numbers: [0, 0.5, 1], write: (v) => ({ 0: 'E', 0.5: '1/2', 1: 'F' })[v], marks: [0.25],
    unit: { ...name('FUEL'), y: -0.62 }, zones: [red(0, 0.125)],
  },
  needle_oil: { at: [-0.2125, -0.057], size: SMALL, numbers: 50, marks: [50, 25], unit: name('OIL'), under: 'PSI', zones: [red(0, 10)] },
  needle_coolant: {
    at: [-0.1585, -0.1], size: SMALL, numbers: [100, 175, 250], marks: [[100, 175, 250], 25], unit: name('WATER'), under: '\u00b0F', zones: [red(225, 250)],
  },
  needle_braking: { at: [0.2125, -0.057], size: SMALL, numbers: 50, marks: [50, 25], unit: name('BRAKE'), under: 'PSI' },
  needle_boost: { at: [-0.150, 0.118], panel: CENTRE, size: SMALL, numbers: 20, marks: [20, 10], unit: name('BOOST'), under: 'PSI' },
};
/** The display between the large dials: middle, width and height of the picture that the game draws. */
const DISPLAY = { at: [0, 0.033], wide: 0.100, high: 0.066 };

/** { interior, gauge, display: geometries by material; needles: [{ name, shapes, stand }] }. `scales` is the truck's entry in gauges.ts. */
export function cluster(drawing, scales) {
  const kit = new Kit(drawing);
  const board = on(CLUSTER, 0, BOARD.low);
  kit.add(board, 'hard', 'black', around(rectangle(BOARD.wide, BOARD.high, 0.05, 6), [[0, -0.002], ...edge(0.003, 0.004)]));
  kit.add(board, 'hard', 'night', around(rectangle(BOARD.wide + 0.006, BOARD.high + 0.006, 0.053, 6), [[0, -0.003], [0.005, -0.003]], { lid: null }));

  const needles = Object.entries(GAUGES).map(([key, { at: [x, y], panel = CLUSTER, size, under, ...look }]) => {
    const { radius, figures, narrow, sides } = size;
    const where = on(panel, x, y, 0.006);
    const { face, room, stand } = dial(drawing, { ...look, scale: scales[key], radius, figures, narrow, sides });
    if (under) room.text(under, 0, radius * -0.80, 0.0048, INK.soft, { gap: 0.1 });
    kit.gauge.push(...placed(where, face));
    kit.add(where, 'satin', 'steel', ring(radius, { ...size.ring, deep: 0.004, sides }));
    return { name: key, shapes: needle(drawing, size.needle), stand: stand(where, 0.0025) };
  });

  const { at: [x, y], wide, high } = DISPLAY;
  const rim = frame(rectangle(wide + 0.008, high + 0.008, 0.005), 0.004, 0.0045, { e: 0.001, deep: 0 });
  kit.add(on(CLUSTER, x, y, 0.004), 'gloss', 'piano', rim);
  return { ...kit, needles, display: placed(on(CLUSTER, x, y, 0.0065), new THREE.PlaneGeometry(wide, high)) };
}
