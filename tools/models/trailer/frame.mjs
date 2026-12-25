// The metal round the painted sheets: rails above and below them, the rounded corner posts in front and the frame of the doors.
import { rounded } from '../shared/curves.mjs';
import { along, aroundFront, bar, beam, gather, lean, panel, plate, rail, rgb, RIVETS } from './kit.mjs';
import { CORNER, HALF, hem, HEM, NOSE, REAR, SIDE, TOP, WALL } from './plan.mjs';
import { onRail, stripes } from './tape.mjs';

/** Bare aluminium, and steel dipped in zinc. */
export const METAL = { rail: 0xbcc0c2, edge: 0x9da2a5, zinc: 0xa6abae, dark: 0x3b3f42 };

/** The upper rail: a deep strip along the walls that is rolled over onto the roof. */
const upper = () => [
  [HALF - 0.066, TOP - 0.0168], [HALF - 0.038, TOP - 0.0158], [HALF - 0.016, TOP - 0.0215], [HALF - 0.0045, TOP - 0.034],
  [HALF - 0.0005, TOP - 0.052], [HALF - 0.0005, WALL.high + 0.007], [HALF - 0.004, WALL.high - 0.005], [WALL.x, WALL.high - 0.007],
];
const { rail: ALU, edge: EDGE, zinc: ZINC } = METAL;
const UPPER = [{ hex: ALU }, { hex: ALU }, { hex: ALU }, { hex: ALU }, { hex: ALU, rivets: { at: 0.74, big: 1.15 } }, { hex: EDGE }, { hex: EDGE }];

/**
 * The lower rail: rivets above, a sunken strip for the reflecting tape, and a thick lip that forklifts and docks may scrape along.
 * In front, over the tractor, its lower edge is higher.
 */
const lower = (z) => {
  const y = hem(z);
  return [
    [WALL.x, WALL.low + 0.012], [HALF - 0.0045, WALL.low + 0.008], [HALF - 0.0045, 1.366], [HALF - 0.0015, 1.36], [HALF - 0.0015, 1.336],
    [HALF - 0.0045, 1.33], [HALF - 0.0045, 1.32], [HALF - 0.0045, 1.27], [HALF - 0.0045, 1.262], [HALF - 0.0005, 1.257],
    [HALF, 1.25], [HALF, y + 0.024], [HALF - 0.004, y + 0.008], [HALF - 0.012, y], [HALF - 0.095, y],
  ];
};
const LOWER = [
  { hex: EDGE }, { hex: ALU, rivets: { at: 0.5, big: 1.5 } }, { hex: EDGE }, { hex: ALU }, { hex: EDGE }, { hex: ALU },
  onRail(ALU), { hex: ALU }, { hex: EDGE }, { hex: ALU }, { hex: ALU, rivets: { at: 0.5, big: 1.5 } }, { hex: ALU }, { hex: EDGE }, { hex: METAL.dark },
];

function sideRails() {
  const { front, rear } = SIDE;
  return gather(
    rail(upper, [...aroundFront(), ...along(front, rear)], UPPER),
    rail(lower, along(...new Set([front, ...HEM.step, rear, ...stripes(front, rear)].sort((a, b) => b - a))), LOWER),
  );
}

/** A front corner: a quarter-round aluminium post with a flange on either side that is riveted to the sheets. */
function cornerPost() {
  const FLANGE = 0.052;
  const r = CORNER - 0.001;
  const [toWall, toNose] = [HALF - 0.0015 - WALL.x, 0.0075]; // the edges reach down to the sheets, or one could look in behind them
  const arc = r * (Math.PI / 2);
  // round the corner from the side to the front: how far round, and what is there
  const us = [-FLANGE - 0.004, -FLANGE, ...Array.from({ length: 9 }, (_, k) => (arc * k) / 8), arc + FLANGE, arc + FLANGE + 0.004];
  const [cx, cz] = [HALF - CORNER, NOSE - CORNER];
  const c = rgb(ALU);
  const place = (u) => {
    if (u <= 0) return { p: [cx + r - (u < -FLANGE - 1e-6 ? toWall : 0), cz + u], n: [1, 0] };
    if (u >= arc) return { p: [cx - (u - arc), cz + r - (u > arc + FLANGE + 1e-6 ? toNose : 0)], n: [0, 1] };
    const a = u / r;
    return { p: [cx + r * Math.cos(a), cz + r * Math.sin(a)], n: [Math.cos(a), Math.sin(a)] };
  };
  const skin = panel(us, [HEM.front, WALL.high - 0.004], [], (u, y, _, i) => {
    const { p, n } = place(u);
    const flange = i === 1 || i === us.length - 3;
    const across = i === 1 ? u + FLANGE / 2 : u - arc - FLANGE / 2;
    return { p: [p[0], y, p[1]], n: [n[0], 0, n[1]], c, uv: flange ? [RIVETS.column + across / RIVETS.size, -y / RIVETS.size] : [0, 0] };
  }, true);
  // closed below, because one can see it from there when the truck lies on its side
  const foot = [[cx + r, cz - FLANGE], ...Array.from({ length: 9 }, (_, k) => place((arc * k) / 8).p), [cx - FLANGE, cz + r], [cx - FLANGE, cz - FLANGE]];
  return { metal: [skin, ...plate(EDGE, foot, 0.004, 'xz', HEM.front + 0.002)] };
}

/** The lowest part of the nose: a galvanised beam whose lip lies on the tractor's plate, and the rail above the front wall. */
const noseBeam = () => ({
  metal: lean(beam(ZINC, rounded([[NOSE - 0.03, 1.318], [NOSE - 0.003, 1.318, 0.004], [NOSE - 0.001, 1.305], [NOSE - 0.001, 1.212, 0.012], [NOSE - 0.02, 1.19], [NOSE - 0.03, 1.19]], { step: 0.6 }),
    'x', -(HALF - CORNER - 0.04), HALF - CORNER - 0.04, { caps: false }), AHEAD, (_, [, up]) => up > 0),
});

/**
 * On Low there are no shadows, and the sun would draw glittering lines along every edge at the back of the trailer although the van
 * is in the way. So the narrow sides of what is there look half way to the back. The thin ledges on the nose look half way ahead: they
 * are finer than one dot of the picture and would show as dashes.
 */
export const BACK = [0, 0, -1.1];
export const AHEAD = [0, 0, 1.1];

/** The casting at each upper rear corner, seen from the side. */
const CASTING = rounded([
  [REAR + 0.006, TOP - 0.24], [REAR + 0.1, TOP - 0.24, 0.02], [REAR + 0.13, TOP - 0.17, 0.03], [REAR + 0.32, TOP - 0.17, 0.02], [REAR + 0.34, TOP - 0.045, 0.02], [REAR + 0.1, TOP - 0.004], [REAR + 0.006, TOP - 0.004],
], { step: 0.7 });

/** The frame of the doors: two posts, the header over them and the sill under them. */
export const FRAME = { post: 0.078, header: 0.066, sill: [1.062, 1.298] };

function doorFrame() {
  const { post, header, sill: [low, high] } = FRAME;
  const deep = REAR + 0.085;
  const side = rounded([[HALF - post, REAR, 0.006], [HALF, REAR, 0.008], [HALF, deep], [HALF - post, deep]], { step: 0.8 });
  const top = rounded([[REAR - 0.012, TOP - header, 0.004], [REAR - 0.012, TOP, 0.01], [deep, TOP], [deep, TOP - header]], { step: 0.8 });
  const sill = rounded([
    [REAR, high, 0.01], [deep + 0.02, high], [deep + 0.02, low + 0.01], [deep, low], [REAR + 0.02, low], [REAR, low + 0.012, 0.01],
  ], { step: 0.8 });
  return {
    both: { metal: lean(beam(ZINC, side, 'y', high - 0.002, TOP - header + 0.002, { caps: false }), BACK, ([x]) => x < HALF - 0.02) },
    one: {
      metal: [
        ...lean(beam(ZINC, top, 'x', -HALF, HALF), BACK, ([x, y]) => y < TOP - 0.02 && Math.abs(x) < HALF - 0.01),
        ...lean(beam(ZINC, sill, 'x', -HALF, HALF), BACK, ([, y], [, up]) => y > high - 0.02 && up > 0),
        ...[1, -1].flatMap((s) => [
          // the ends of the rails run into plates that tie posts, sill and header together
          ...bar(ZINC, [s * (HALF - 0.012), s * (HALF + 0.0005)], [low, high + 0.13], [REAR + 0.01, REAR + 0.24], s > 0 ? '+x' : '-x', '+z', '-y', '+y'),
          ...plate(ZINC, CASTING, 0.012, 'zy', s * (HALF - 0.005)),
        ]),
      ],
    },
  };
}

/** A dark box inside the van. Between two sheets a computer may leave a gap finer than a hair, and daylight must not shine through it. */
const core = () => ({ dark: bar(0x101112, [0.04 - HALF, HALF - 0.04], [1.27, TOP - 0.05], [REAR + 0.045, NOSE - 0.065]) });

export function frame() {
  const doors = doorFrame();
  return { both: gather(sideRails(), cornerPost(), doors.both), one: gather(noseBeam(), doors.one, core()) };
}
