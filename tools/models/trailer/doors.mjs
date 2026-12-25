// The two swing doors with everything that is bolted to them. The upper and lower ends of the four lock rods turn hooks into
// keepers on the frame; the handles lie flat against the doors.
import { evenly, rounded } from '../shared/curves.mjs';
import { bar, beam, blend, gather, lean, panel, pipe, rgb, RIVETS, round } from './kit.mjs';
import { BACK, FRAME, METAL } from './frame.mjs';
import { onDoors, painted } from './livery.mjs';
import { DOOR, HALF, REAR, TOP } from './plan.mjs';
import { across, TAPE } from './tape.mjs';
import { plain } from './walls.mjs';

/** The painted panel of the left door, inside its aluminium edge and the black rubber seal round that. */
const PANEL = { x: [0.03, HALF - FRAME.post - 0.024], y: [FRAME.sill[1] + 0.032, TOP - FRAME.header - 0.024] };
const EDGE = 0.013;
const RUBBER = 0x232527;
/** Middle of the hinges and of the rods. */
const HINGES = [1.52, 2.27, 3.03, 3.8];
const RODS = [0.14, 0.66];
const ROD = { radius: 0.0155, z: REAR - 0.024, y: [FRAME.sill[1] - 0.09, TOP - 0.036] };
const FILM = rgb(0x8f877a);

/** `side` is 1 for the left door. The two are dirty in different places. */
function door(side) {
  const [x0, x1] = PANEL.x;
  const [y0, y1] = PANEL.y;
  const us = evenly(x0, x1, 14).map((x) => -side * x).sort((a, b) => a - b);
  const skin = panel(us, [y0, 1.6, 1.95, 2.4, 2.9, 3.45, y1], onDoors.map((line) => (u) => line(-u)), (u, y, band) => {
    // the air that swirls behind a van leaves a film of dust, most of it low down and near the middle
    const film = 0.24 * Math.exp(-(y - y0) / 0.42) + 0.05 * (1 - Math.abs(u) / HALF);
    return { p: [-u, y, DOOR], n: [0, 0, -1], c: blend(painted(band, y + 0.3, 7 + side), FILM, film), ...plain(1.3 + side * 1.21 + u, ((y1 - y) / (y1 - y0)) * 2.5) };
  });
  return skin;
}

/** Edge and seal of the left door, flush with its panel: small steps would only make thin lines that flicker from afar. */
function edges() {
  const [[x0, x1], [y0, y1]] = [PANEL.x, PANEL.y];
  const ring = (hex, inner, outer) => {
    const [a0, a1, b0, b1] = [x0 - inner, x1 + inner, y0 - inner, y1 + inner];
    const [c0, c1, d0, d1] = [x0 - outer, x1 + outer, y0 - outer, y1 + outer];
    const deep = [DOOR, DOOR + 0.02];
    return [
      ...bar(hex, [c0, a0], [d0, d1], deep, '-z'), ...bar(hex, [a1, c1], [d0, d1], deep, '-z'),
      ...bar(hex, [a0, a1], [d0, b0], deep, '-z'), ...bar(hex, [a0, a1], [b1, d1], deep, '-z'),
    ];
  };
  return { metal: ring(METAL.rail, 0, EDGE), dark: ring(RUBBER, EDGE, 0.0305) };
}

/** A strap with bolts on the left door, the leaf on the corner post and the pin between them. */
function hinge(y) {
  const [near, pin] = [1.05, HALF - FRAME.post + 0.012];
  const strap = panel([-pin, -near], [y - 0.038, y + 0.038], [], (u, v) => ({
    p: [-u, v, DOOR - 0.013], n: [0, 0, -1], c: rgb(METAL.rail), uv: [RIVETS.column + (v - y) / (RIVETS.size * 0.62), (u + 0.02) / (RIVETS.size * 0.62)],
  }));
  return [
    strap, ...bar(METAL.edge, [near, pin], [y - 0.038, y + 0.038], [DOOR - 0.013, DOOR], '-x', '+y', '-y'),
    ...round(METAL.rail, [[0, -0.044], [0.0135, -0.044], [0.0135, 0.044], [0, 0.044]], 8, 'y', [pin, y, REAR - 0.004], { crease: 0.9 }),
    ...bar(METAL.rail, [pin, HALF - 0.012], [y - 0.034, y + 0.034], [REAR - 0.009, REAR + 0.002], '-z', '+x', '+y', '-y'),
  ];
}

/** One rod with its hooks, their keepers and the brackets that hold it. */
function rod(x) {
  const { radius, z, y: [low, high] } = ROD;
  const hook = (y, up) => [
    ...beam(METAL.edge, rounded([[x - 0.03, z - 0.02, 0.012], [x + 0.036, z - 0.02, 0.012], [x + 0.036, REAR - 0.004], [x - 0.03, REAR - 0.004]], { step: 0.9 }), 'y', y - 0.026, y + 0.026),
    ...bar(METAL.zinc, [x - 0.052, x + 0.056], [y - 0.045 * up - 0.012, y - 0.045 * up + 0.012], [REAR - 0.034, REAR + 0.001], '-z', '+x', '-x', '+y', '-y'),
  ];
  const guide = (y) => [
    ...bar(METAL.edge, [x - 0.05, x + 0.05], [y - 0.02, y + 0.02], [DOOR - 0.012, DOOR], '-z', '+x', '-x', '+y', '-y'),
    ...bar(METAL.edge, [x - 0.023, x + 0.023], [y - 0.017, y + 0.017], [z - 0.02, DOOR - 0.01], '-z', '+x', '-x', '+y', '-y'),
  ];
  return [
    ...round(METAL.rail, [[radius, 0], [radius, high - low]], 8, 'y', [x, low, z], { crease: 0.9 }),
    ...hook(low + 0.012, -1), ...hook(high - 0.004, 1), ...[1.42, 2.28, 3.06, 3.86].flatMap(guide),
  ];
}

/** The handle of a rod: a flat bar that swings round with the rod, held by a catch on the door. */
function handle(x) {
  const y = 1.63;
  const z = ROD.z;
  return [
    ...pipe(METAL.rail, [[x, y, z], [x + 0.05, y, z - 0.014], [x + 0.37, y, z - 0.008]], 0.0125, 6),
    ...bar(METAL.edge, [x - 0.026, x + 0.03], [y - 0.03, y + 0.03], [z - 0.024, z + 0.02], '-z', '+x', '-x', '+y', '-y'),
    ...bar(METAL.edge, [x + 0.235, x + 0.285], [y - 0.045, y + 0.034], [z - 0.024, DOOR], '-z', '+x', '-x', '+y', '-y'),
  ];
}

/** White corners at the top, so that at night one sees how high the trailer is. */
const corners = () => {
  const [x, y] = [PANEL.x[1] - 0.035, PANEL.y[1] - 0.04];
  const { white, width } = TAPE;
  const z = [DOOR - 0.0012, DOOR];
  return [...bar(white, [x - 0.3, x], [y - width, y], z, '-z'), ...bar(white, [x - width, x], [y - width - 0.3, y - width - 0.006], z, '-z')];
};

export function doors() {
  const one = gather(...[1, -1].map((side) => ({ wall: [door(side)] })), {
    reflector: [...across(-PANEL.x[1] + 0.012, -PANEL.x[0], PANEL.y[0] + 0.036, DOOR), ...across(PANEL.x[0], PANEL.x[1] - 0.012, PANEL.y[0] + 0.036, DOOR)],
  });
  const bolted = [...HINGES.flatMap(hinge), ...RODS.flatMap(rod), ...RODS.flatMap(handle)];
  const pair = gather(edges(), { metal: lean(bolted, BACK), reflector: corners() });
  return { both: pair, one };
}
