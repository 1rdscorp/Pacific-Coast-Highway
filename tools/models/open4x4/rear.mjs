// The back of the open 4x4: bumper with a hitch, and the spare wheel on its carrier with a brake lamp above it.
import { put } from '../lib.mjs';
import { both, drum } from '../shared/bars.mjs';
import { curve, evenly, lerp } from '../shared/curves.mjs';
import { block, lid, loft, outline, pipe, placed } from '../shared/forms.mjs';
import { fitted, HEX } from './plan.mjs';
import { LOOK, wheel } from './wheel.mjs';

/** The beam from the middle outwards: [metres from the middle, height below, above, z behind, z ahead]. */
const BEAM = [[0, 0.500, 0.632, -2.030, -1.900], [0.60, 0.500, 0.632, -2.030, -1.900], [0.76, 0.526, 0.630, -2.000, -1.870], [0.86, 0.556, 0.626, -1.935, -1.800],
  [0.890, 0.575, 0.620, -1.880, -1.750]];
const lines = [1, 2, 3, 4].map((k) => curve(BEAM.map((row) => [row[0], row[k]])));
const sectionAt = (x) => {
  const [low, high, behind, ahead] = lines.map((f) => f(x));
  return outline([[behind, high, 0.022], [behind - 0.004, lerp(low, high, 0.42), 0.05], [behind + 0.020, low, 0.018], [ahead, low, 0.010], [ahead, high, 0.014]], 2);
};
function bumper() {
  const last = BEAM.at(-1)[0];
  const xs = [0, 0.5, ...evenly(0.58, last, 9)];
  const arm = loft(xs.map(sectionAt), (k, z, y) => [xs[k], y, z], { ring: true });
  // its end is drawn in towards the middle of the beam and closed
  const middle = [-1.815, 0.598];
  const tip = sectionAt(last).map(({ q: [z, y], n }) => ({ q: [lerp(middle[0], z, 0.7), lerp(middle[1], y, 0.55)], n }));
  const end = loft([sectionAt(last), tip], (k, z, y) => [last + 0.016 * k, y, z], { ring: true });
  const closed = lid(tip.map(({ q: [z, y] }) => ({ p: [last + 0.016, y, z] })), [1, 0, 0]);
  // a rough strip to step on
  return [both([arm, end, closed]), placed(block(1.14, 0.005, 0.085, 0.002, { without: ['-y'] }), [0, 0.634, -1.965])];
}

/** The middle of the spare wheel, whose outside looks back. */
export const SPARE = [0, 1.080, -2.120];
const onTail = (list) => list.map((g) => put(g, ...SPARE, 0, Math.PI / 2, 0));
/** The wheel behind is drawn with everything else that is neither paint nor glass: it never turns. */
export function spare() {
  const { tire, tread, words, face, dark, inner, nuts } = wheel();
  return [...fitted('rubber', LOOK.tire, onTail(tire)), ...fitted('rubber', LOOK.tread, onTail(tread)), ...fitted('rubber', LOOK.words, onTail(words)), ...fitted('lacquer', LOOK.face, onTail(face)), ...fitted('lacquer', LOOK.inner, onTail(inner)),
    ...fitted('gloss', 0x141516, onTail(dark)), ...fitted('steel', LOOK.nuts, onTail(nuts))];
}
const carrier = () => [
  ...placed(block(0.30, 0.34, 0.070, 0.020, { steps: 2 }), [0, 1.050, -1.965]), drum([0, 1.080, -1.97], [0, 1.080, -2.06], 0.105, { sides: 20 }),
  // two hinges on the left, and the handle on the right
  ...[0.740, 1.010].flatMap((y) => [drum([0.566, y - 0.045, -1.944], [0.566, y + 0.045, -1.944], 0.013, { sides: 8 }), ...placed(block(0.11, 0.050, 0.014, 0.004), [0.505, y, -1.944])]),
  ...placed(block(0.100, 0.034, 0.030, 0.010, { steps: 2 }), [-0.480, 0.905, -1.950]),
];
/** The brake lamp stands on a post that comes up behind the spare wheel, so that whoever follows sees it over the tire. */
export const highLamp = () => placed(block(0.230, 0.022, 0.012, 0.003, { steps: 1, without: ['+z'] }), [0, 1.520, -2.040]);
const post = () => [...pipe([[0, 1.16, -1.985], [0, 1.34, -1.982], [0, 1.47, -2.000], [0, 1.512, -2.016]], 0.012, { sides: 8, steps: 8, flat: 2, up: [0, 0, 1] }),
  ...placed(block(0.244, 0.034, 0.024, 0.006), [0, 1.520, -2.022])];

/** The license plate hangs on the bumper: higher up the spare wheel would hide half of it. */
export const PLATE = { at: [0.400, 0.566, -2.048] };
export const behind = () => [
  ...fitted('satin', HEX.beam, bumper()), ...fitted('satin', HEX.trim, carrier(), post()),
  ...fitted('satin', HEX.frame, placed(block(0.080, 0.080, 0.16, 0.006), [0, 0.560, -1.985])), ...fitted('dull', 0x060606, placed(block(0.052, 0.052, 0.004, 0.001), [0, 0.560, -2.0665])),
  ...fitted('satin', HEX.hook, both(pipe([[0.640, 0.575, -2.01], [0.640, 0.590, -2.065], [0.640, 0.555, -2.085], [0.640, 0.520, -2.055], [0.640, 0.535, -2.01]], 0.0105,
    { sides: 8, steps: 12, up: [1, 0, 0] }))),
  ...fitted('dull', HEX.trim, placed(block(0.326, 0.170, 0.012, 0.003), [PLATE.at[0], PLATE.at[1], PLATE.at[2] + 0.008])),
  ...spare(),
];
