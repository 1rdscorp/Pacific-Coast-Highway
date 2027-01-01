// The middle of the dashboard and what stands between the seats: the map on its foot, switches for the axles, knobs for the heater, and the two levers of a 4x4, one for the gearbox
// and one for the transfer case.
import { evenly, lerp } from '../../shared/curves.mjs';
import { block, circle, contour, lid, loft, moulding, oblong, pipe, placed, slab, spun, stroke, words } from '../../shared/forms.mjs';
import { cushion } from '../../shared/solids.mjs';
import { FLOOR } from '../tub.mjs';
import { made, on, SCREEN } from './plan.mjs';

/** The map: a tablet with thick rubber edges. What the game draws on is a flat piece of its own. */
export function screen() {
  const { wide, high, at, ...how } = SCREEN;
  const face = on(at, how);
  const foot = placed(block(0.060, 0.085, 0.045, 0.010, { steps: 2, without: ['-y'] }), [at[0], 1.195, at[2] + 0.034], [-0.25, 0, 0]);
  return {
    interior: [
      ...made('hard', 'plastic', face(slab(oblong(wide + 0.022, high + 0.022, 0.014, 4), { high: 0.018, round: 0.005, steps: 2 }).map((g) => g.translate(0, 0, -0.0190))), foot),
      ...made('hard', 'plastic', face(slab(oblong(wide + 0.022, high + 0.022, 0.014, 4), { high: 0.002, round: 0.001, steps: 1 }).map((g) => g.rotateY(Math.PI).translate(0, 0, -0.0190)))),
      ...made('gloss', 'gloss', face(slab(oblong(wide + 0.006, high + 0.006, 0.006, 3), { high: 0.0012, round: 0.0004, steps: 1 }).map((g) => g.translate(0, 0, -0.0012)))),
    ],
    screen: face(slab(oblong(wide, high, 0.004, 2), { high: 0.0006, round: 0.0002, steps: 1 }).slice(1).map((g) => g.translate(0, 0, 0.0008))),
  };
}

/** A switch with a broad lever that one can move with gloves on, and what it says above it. */
const SWITCHES = ['REAR', 'FRONT', 'SWAY', 'HILL', 'WINCH', 'LAMPS'];
function switches() {
  const face = on([0, 1.016, 0.4305], { lean: -0.06 });
  const at = (k) => (k - (SWITCHES.length - 1) / 2) * 0.033;
  const guard = (k) => block(0.0030, 0.026, 0.016, 0.0012, { without: ['-z'] }).map((g) => g.translate(at(k) + 0.0165, -0.002, 0.008));
  return [
    ...made('hard', 'switch', face(slab(oblong(0.215, 0.050, 0.009, 3), { high: 0.005, round: 0.002 }))),
    ...SWITCHES.flatMap((word, k) => [
      ...made('smooth', k < 2 ? 'red' : 'band', face(block(0.0175, 0.022, 0.010, 0.0028, { steps: 2, without: ['-z'] }).map((g) => g.rotateX(0.22).translate(at(k), -0.003, 0.0085)))),
      ...made('paper', 'print', face(words(word, 0.0036).translate(at(k), 0.0165, 0.0053))),
    ]),
    ...made('hard', 'switch', face(evenly(-1, SWITCHES.length - 1, SWITCHES.length).map(guard))),
  ];
}
/** Three knobs for the heater, large enough for gloves. */
function heater() {
  const face = on([0, 0.958, 0.4480], { lean: -0.30 });
  const ribbed = (radius) => circle(radius, 32).map(({ q, n }, k) => ({ q: k % 2 ? q.map((v) => v * 0.94) : q, n }));
  const knob = [0, 1, 2].map((k) => [0, 0.016, 0.018][k]);
  return [-0.068, 0, 0.068].flatMap((u) => [
    ...made('smooth', 'plastic', face(loft([1, 0.96, 0.90].map((size) => ribbed(0.0195).map(({ q, n }) => ({ q: q.map((v) => v * size), n }))), (k, x, y) => [u + x, y, knob[k]], { ring: true }),
      spun(contour([[0.0176, 0.018], [0, 0.018]], { flip: true }), 20).translate(u, 0, 0))),
    ...made('smooth', 'band', face(stroke([[u, 0.006], [u, 0.0165]], 0.0024).translate(0, 0, 0.0184))),
      ...made('hard', 'switch', face(spun(contour([[0.0250, -0.002], [0.0250, 0.0035, 0.001], [0.018, 0.0035]], { steps: 1, flip: true }), 24).translate(u, 0, 0))),
  ]);
}

/** The console on the tunnel: [z, half its width, height] from the dashboard back to the box for the arms. Between the two places of CUPS its top is open. */
const CONSOLE = [[0.560, 0.118, 0.905], [0.440, 0.116, 0.850], [0.330, 0.112, 0.800], [0.078, 0.108, 0.786], [-0.038, 0.106, 0.797], [-0.100, 0.106, 0.806]];
const CUPS = { from: 3, x: 0.049, radius: 0.0375, deep: 0.055 };
const LEVERS = { gear: [-0.034, 0.262], range: [0.056, 0.214] };
/** Height of its top at a place z. */
function topAt(z) {
  const k = CONSOLE.findIndex(([to]) => to <= z);
  const [[a, , h], [b, , i]] = [CONSOLE[k - 1], CONSOLE[k]];
  return lerp(h, i, (z - a) / (b - a));
}
function console() {
  const section = ([, half, high], open = false) => {
    const whole = contour([[-half - 0.012, FLOOR.front], [-half, high, 0.022], [half, high, 0.022], [half + 0.012, FLOOR.front]], { steps: 3 });
    return open ? [whole.slice(0, 5), whole.slice(-5)] : [whole];
  };
  const part = (stations, pick = 0, open = false) => loft(stations.map((q) => section(q, open)[pick]), (k, x, y) => [x, y, stations[k][0]]);
  const [front, gap, rear] = [CONSOLE.slice(0, CUPS.from + 1), CONSOLE.slice(CUPS.from, CUPS.from + 2), CONSOLE.slice(CUPS.from + 1)];
  const back = lid(section(CONSOLE.at(-1))[0].map(({ q }) => ({ p: [q[0], q[1], CONSOLE.at(-1)[0]] })), [0, 0, -1]);
  const middle = (gap[0][0] + gap[1][0]) / 2;
  const lean = Math.atan2(gap[1][2] - gap[0][2], gap[0][0] - gap[1][0]);
  /** Shapes that were drawn on paper, lying on top of the console: u to the right of whoever sits there, v ahead. */
  const lying = (x, z, tip, ...shapes) => placed(shapes, [x, topAt(z), z], [-Math.PI / 2 + tip, 0, 0]);
  const holes = [1, -1].map((s) => circle(CUPS.radius, 20).map(({ q, n }) => ({ q: [q[0] + s * CUPS.x, q[1]], n })));
  const cups = holes.flatMap((hole) => [moulding(hole, contour([[0, 0.002], [-0.003, -CUPS.deep]], { flip: true })), lid(hole.map(({ q }) => ({ p: [...q, -CUPS.deep] })), [0, 0, 1])]);
  const gate = (x, z, wide, long) => lying(x, z, slope(z), slab(oblong(wide, long, 0.010, 3), { high: 0.004, round: 0.0012 }));
  const boot = (x, z, r) => lying(x, z, 0, spun(contour([[r, 0.003], [r * 0.95, 0.010, 0.006], [r * 0.62, 0.022, 0.01], [r * 0.60, 0.027], [0.007, 0.046]], { steps: 2, flip: true }), 16));
  const [gx, gz] = LEVERS.gear;
  const [rx, rz] = LEVERS.range;
  return [
    ...made('hard', 'lower', part(front), part(gap, 0, true), part(gap, 1, true), part(rear), back),
    ...made('rubber', 'plastic', lying(0, middle, lean, slab(oblong(0.208, 0.126, 0.016, 3), { high: 0.005, round: 0.002, holes, deep: 0.003 }))),
      ...made('rubber', 'shade', lying(0, middle, lean, cups)),
    ...made('hard', 'plastic', placed(block(0.206, 0.320, 0.300, 0.014, { steps: 2, without: ['-y', '+y'] }), [0, 0.680, -0.250])),
      ...made('leather', 'seat', placed(cushion(0.214, 0.058, 0.320, 5, [5, 2, 6]), [0, 0.850, -0.255])),
    ...made('satin', 'metal', gate(gx, gz, 0.058, 0.110), gate(rx, rz, 0.074, 0.128)), ...made('rubber', 'plastic', boot(gx, gz, 0.025), boot(rx, rz, 0.0165)),
    ...made('satin', 'metal', pipe([[gx, topAt(gz) + 0.03, gz], [gx, topAt(gz) + 0.10, gz - 0.018], [gx, topAt(gz) + 0.145, gz - 0.028]], 0.0062),
      pipe([[rx, topAt(rz) + 0.02, rz], [rx, topAt(rz) + 0.07, rz - 0.012], [rx, topAt(rz) + 0.108, rz - 0.022]], 0.0052)),
    ...made('leather', 'rim', placed(block(0.078, 0.032, 0.040, 0.014, { steps: 3 }), [gx, topAt(gz) + 0.152, gz - 0.030], [0.25, 0, 0])),
      ...made('smooth', 'red', placed(block(0.006, 0.014, 0.014, 0.003), [gx + 0.041, topAt(gz) + 0.154, gz - 0.030])),
    ...made('smooth', 'band', placed(cushion(0.034, 0.042, 0.034, 2.4, [4, 4, 4]), [rx, topAt(rz) + 0.126, rz - 0.026])),
    // the pattern of the transfer case on the plate to the right of its lever, as one reads it from the seat
    ...['2H', '4H', 'N', '4L'].flatMap((word, k) => {
      const z = rz + 0.045 - 0.030 * k;
      return made('paper', 0x161616, lying(rx - 0.0262, z, slope(z), words(word, 0.0095).rotateZ(Math.PI).translate(0, 0, 0.0043)));
    }),
  ];
}
/** How far the top of the console leans at a place, radians. */
const slope = (z) => Math.atan2(topAt(z - 0.01) - topAt(z + 0.01), 0.02);

/** Two pedals and a rest for the left foot. */
const pedals = () => {
  const pad = (x, y, z, w, h) => placed(block(w, h, 0.012, 0.004), [x, y, z], [0.50, 0, 0]);
  const arm = (x, y, z) => pipe([[x, y, z + 0.008], [x, y + 0.13, z + 0.045], [x, y + 0.24, z + 0.050]], 0.007, { sides: 6, steps: 8 });
  return [
    ...made('rubber', 'plastic', pad(0.380, 0.665, 0.600, 0.085, 0.060), pad(0.265, 0.645, 0.620, 0.050, 0.110), pad(0.545, 0.620, 0.640, 0.075, 0.180)),
    ...made('hard', 'plastic', arm(0.380, 0.665, 0.600), arm(0.265, 0.690, 0.620)),
  ];
};

export const centre = () => [...switches(), ...heater(), ...console(), ...pedals()];
