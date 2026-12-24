// Coastal houses and outbuildings. Each model is one simple wing at a natural size; the game stretches copies a little,
// and combines several, to fill the real footprint of each building.
//
// Front (+Z) is the side with the view. The floor is at y = 0. The foundation is a separate model ("house-base"),
// because every house needs a different one to meet its slope.
import { box, cylinder, extrude, put, THREE } from '../lib.mjs';
import { boxFaces, noise, paint, paintwork, picture } from './roadside.mjs';

const ROOF = 0x57534d;
const TRIM = 0x3d3a36;
const DECK = 0x7a6a58;
const STONE = 0x86796a;

/** Pale vertical boards; the game multiplies them by the colour of each house. */
function sidingPixel(u, v) {
  const board = Math.floor(u * 8);
  const across = u * 8 - board;
  const tone = 0.86 + 0.2 * noise(board + 0.5, 0.5, 8, 1, 21);
  const grain = 1 + 0.14 * (noise(u * 64, v * 3, 64, 3, 22) - 0.5);
  const joint = across < 0.09 ? 0.55 : 1;
  return [236, 232, 226].map((c) => c * tone * grain * joint);
}

/** The three materials every house uses. */
function materials(m) {
  const siding = m.material('siding', 0xffffff, { roughness: 0.9 });
  picture(m, siding, 'boards', 128, 64, sidingPixel);
  return { siding, trim: paintwork(m, { roughness: 0.85 }), glass: m.material('glass', 0x3d4b50, { roughness: 0.08, metallic: 0.1 }) };
}

/** Lays a wall picture so that boards or stones keep their natural size: `tile` metres of wall per picture. */
export function wallpaper(g, tile = 1.6) {
  const { position: p, normal: n, uv } = g.attributes;
  for (let k = 0; k < p.count; k++) uv.setXY(k, (Math.abs(n.getX(k)) > 0.5 ? p.getZ(k) : p.getX(k)) / tile, -p.getY(k) / tile);
  return g;
}

/** Walls whose top follows a line of [z, height] points, and a roof of thickness `t` that oversails them. */
export function shell(w, top, over, t = 0.16, tile = 1.6) {
  const [first, last] = [top[0], top.at(-1)];
  const walls = put(extrude([[first[0], -0.15], [last[0], -0.15], ...[...top].reverse()], w), 0, 0, 0, 0, -Math.PI / 2, 0);
  // carry both edges of the roof on past the walls at the same slope
  const beyond = ([z0, y0], [z1, y1]) => { const s = over / Math.abs(z1 - z0); return [z0 + (z0 - z1) * s, y0 + (y0 - y1) * s]; };
  const line = [beyond(first, top[1]), ...top.slice(1, -1), beyond(last, top.at(-2))];
  const roof = put(extrude([...line, ...line.map(([z, y]) => [z, y + t]).reverse()], w + over * 1.4), 0, 0.01, 0, 0, -Math.PI / 2, 0);
  return { walls: wallpaper(walls, tile), roof };
}

/** Windows or doors on a wall: `side` is '+z', '-z', '+x' or '-x', `at` how far out that wall is. */
export function openings(side, at, list) {
  const turn = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 }[side];
  const place = (g) => put(put(g, 0, 0, at), 0, 0, 0, 0, turn, 0);
  const visible = ['+x', '-x', '+y', '-y', '+z'];
  const panes = [];
  const frames = [];
  for (const { x, y, w, h, bars = 0, solid = null } of list) {
    frames.push(...paint(TRIM, place(boxFaces(box(w + 0.18, h + 0.18, 0.05, x, y, 0.025), ...visible))));
    if (solid !== null) frames.push(...paint(solid, place(boxFaces(box(w, h, 0.03, x, y, 0.05), '+z'))));
    else panes.push(place(boxFaces(box(w, h, 0.03, x, y, 0.05), '+z')));
    for (let k = 1; k <= bars; k++) frames.push(...paint(TRIM, place(boxFaces(box(0.07, h, 0.04, x - w / 2 + (w * k) / (bars + 1), y, 0.07), '+x', '-x', '+z'))));
  }
  return { panes, frames };
}

export const both = (...sets) => ({ panes: sets.flatMap((s) => s.panes), frames: sets.flatMap((s) => s.frames) });

export default [{
  id: 'house-long',
  file: 'buildings/house-long.glb',
  about: 'Long low house wing: board walls, shallow pitched roof. 12 m along X, 7 m deep, floor at y = 0, view side faces +Z. The material called "siding" is tinted per house.',
  build(m) {
    const { siding, trim, glass } = materials(m);
    const { walls, roof } = shell(12, [[-3.5, 2.6], [0, 3.58], [3.5, 2.6]], 0.7);
    const { panes, frames } = both(
      openings('+z', 3.5, [{ x: -3.9, y: 1.15, w: 2.6, h: 2.1, bars: 1 }, { x: 0.3, y: 1.15, w: 3.4, h: 2.1, bars: 2 }, { x: 4.2, y: 1.45, w: 1.9, h: 1.3, bars: 1 }]),
      openings('-z', 3.5, [{ x: -4, y: 1.6, w: 1.4, h: 0.9 }, { x: -0.6, y: 1.05, w: 0.95, h: 2.05, solid: 0x4a4038 }, { x: 3.6, y: 1.6, w: 1.4, h: 0.9 }]),
      openings('+x', 6, [{ x: 0.6, y: 1.5, w: 1.6, h: 1.2, bars: 1 }]),
      openings('-x', 6, [{ x: -0.4, y: 1.5, w: 1.6, h: 1.2, bars: 1 }]),
    );
    m.mesh('house', [[walls, siding], [[...paint(ROOF, roof), ...paint(STONE, box(1.3, 2.4, 0.7, 2.7, 3.35, -1.1)), ...frames], trim], [panes, glass]]);
  },
}, {
  id: 'house-view',
  file: 'buildings/house-view.glb',
  about: 'House wing with a wall of glass under a roof that rises towards the view (+Z), and a deck in front of it. 9 m along X, 8 m deep without the 2.6 m deck, floor at y = 0. Deck posts reach 8 m down.',
  build(m) {
    const { siding, trim, glass } = materials(m);
    const { walls, roof } = shell(9, [[-4, 2.45], [4, 3.75]], 0.9, 0.2);
    const { panes, frames } = both(
      openings('+z', 4, [{ x: -2.85, y: 1.3, w: 2.5, h: 2.4, bars: 1 }, { x: 0, y: 1.3, w: 2.8, h: 2.4, bars: 1 }, { x: 2.85, y: 1.3, w: 2.5, h: 2.4, bars: 1 }, { x: 0, y: 3.1, w: 8.2, h: 0.75, bars: 5 }]),
      openings('-z', 4, [{ x: -2.2, y: 1.55, w: 1.8, h: 0.8 }, { x: 1.9, y: 1.05, w: 0.95, h: 2.05, solid: 0x4a4038 }]),
      openings('+x', 4.5, [{ x: -1.6, y: 1.45, w: 2.2, h: 1.5, bars: 1 }]),
      openings('-x', 4.5, [{ x: 1.6, y: 1.45, w: 2.2, h: 1.5, bars: 1 }]),
    );
    const deck = [box(9, 0.2, 2.6, 0, -0.14, 5.3), box(9, 0.07, 0.12, 0, 0.98, 6.55), box(9, 0.04, 0.04, 0, 0.65, 6.55), box(9, 0.04, 0.04, 0, 0.35, 6.55)];
    for (const side of [-1, 1]) deck.push(box(0.12, 0.07, 2.5, side * 4.44, 0.98, 5.3), box(0.04, 0.04, 2.5, side * 4.44, 0.5, 5.3));
    for (const x of [-4.4, -1.47, 1.47, 4.4]) deck.push(boxFaces(box(0.14, 9, 0.14, x, -3.5, 6.5), '+x', '-x', '+z', '-z'));
    m.mesh('house', [[walls, siding], [[...paint(ROOF, roof), ...paint(DECK, deck), ...frames], trim], [panes, glass]]);
  },
}, {
  id: 'cabin',
  file: 'buildings/cabin.glb',
  about: 'Small cabin or garage with a wide door. 6 m along X, 5.5 m deep, floor at y = 0, door faces +Z.',
  build(m) {
    const { siding, trim, glass } = materials(m);
    const { walls, roof } = shell(6, [[-2.75, 2.45], [0, 3.55], [2.75, 2.45]], 0.45);
    const { panes, frames } = both(
      openings('+z', 2.75, [{ x: -0.9, y: 1.12, w: 2.9, h: 2.15, solid: 0x6d655b }, { x: 2, y: 1.5, w: 0.9, h: 1 }]),
      openings('+x', 3, [{ x: 0, y: 1.5, w: 1.1, h: 0.95, bars: 1 }]),
      openings('-x', 3, [{ x: 0, y: 1.5, w: 1.1, h: 0.95, bars: 1 }]),
    );
    m.mesh('cabin', [[walls, siding], [[...paint(ROOF, roof), ...frames], trim], [panes, glass]]);
  },
}, {
  id: 'barn',
  file: 'buildings/barn.glb',
  about: 'Board barn with a steep roof and double doors. 12 m along X, 8 m deep, floor at y = 0, doors face +X and +Z.',
  build(m) {
    const { siding, trim } = materials(m);
    const { walls, roof } = shell(12, [[-4, 3.2], [0, 5.7], [4, 3.2]], 0.5);
    const { frames } = both(
      openings('+x', 6, [{ x: 0, y: 1.6, w: 3.2, h: 3.1, solid: 0x5f5449, bars: 1 }]),
      openings('+z', 4, [{ x: -2.5, y: 1.3, w: 1.6, h: 2.5, solid: 0x5f5449 }, { x: 2.5, y: 1.8, w: 1, h: 0.9, solid: 0x2b2723 }]),
    );
    m.mesh('barn', [[walls, siding], [[...paint(0x6a635b, roof), ...frames], trim]]);
  },
}, {
  id: 'water-tank',
  file: 'buildings/water-tank.glb',
  about: 'Redwood water tank with iron hoops and a low cone roof. 7.6 m across, 4.6 m tall, floor at y = 0.',
  build(m) {
    const hoops = [0.5, 1.4, 2.3, 3.2, 3.8].map((y) => put(new THREE.CylinderGeometry(3.62, 3.62, 0.07, 24, 1, true), 0, y, 0));
    m.mesh('tank', [[[
      ...paint(0x7b6654, put(new THREE.CylinderGeometry(3.55, 3.6, 4, 24, 1, true), 0, 2, 0)), ...paint(0x3b3733, hoops),
      ...paint(0x6d675f, cylinder(3.85, 0.1, 0.75, 24, 0, 4.36, 0)),
    ], paintwork(m, { roughness: 0.9 })]]);
  },
}, {
  id: 'house-base',
  file: 'buildings/house-base.glb',
  about: 'Foundation: a 1 m cube with its top at y = 0. The game stretches it to the size of a house and down into the slope.',
  build(m) {
    m.mesh('base', [[boxFaces(box(1, 1, 1, 0, -0.5, 0), '+x', '-x', '+z', '-z', '+y'), m.material('shared:concrete', 0xffffff, { roughness: 0.95 })]]);
  },
}];
