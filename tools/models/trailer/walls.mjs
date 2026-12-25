// The big painted sheets: side walls, nose and roof. They are thin metal over posts, so between two posts the sheet bulges by a
// millimetre or so, each a little differently. That is not modelled as a shape; the directions in which light is thrown back
// (the normals) are tilted instead, and reflections break at every post as they do on a real van.
import { chance, panel, rgb, RIVETS } from './kit.mjs';
import { onSide, painted, PAINT } from './livery.mjs';
import { BOWS, DIRT, inStrip } from './pictures.mjs';
import { CORNER, FIRST_POST, HALF, NOSE, POST, REAR, SIDE, TOP, WALL } from './plan.mjs';

const unit = (v) => {
  const l = Math.hypot(...v);
  return v.map((q) => q / l);
};
/** Numbers from a to b with the ones in between that are a whole number of steps away from `first`. */
const ruled = (a, b, first, step) => {
  const out = [a];
  for (let k = Math.ceil((a - first) / step + 1e-6); first + k * step < b - 1e-6; k++) out.push(first + k * step);
  return [...out, b];
};

/** Slope of a sheet that is held at both ends of a bay and bulges by `deep` in between; t runs from 0 to 1 through the bay. */
const bulge = (deep, wide, t) => (4 * deep * (1 - 2 * t)) / wide;

/** Where a place on a wall is in the picture of the dirt and in that of the rivets. `s` is measured along the wall, from the edge of a post's share. */
export const riveting = (s, y) => ({
  uv: [s / DIRT.width, inStrip(DIRT.wall, WALL.high - y)],
  uv1: [s / POST, (WALL.low - y) / POST],
});
/** The same for a sheet without rivets: `s` along it, `down` from its upper edge. */
export const plain = (s, down, strip = DIRT.plain) => ({ uv: [s / DIRT.width, inStrip(strip, down)], uv1: [0.12, 0.12] });

const HEIGHTS = [WALL.low, 1.75, 2.15, 2.7, 3.3, WALL.high];

/** The left side wall. */
function side() {
  const begin = NOSE - FIRST_POST - RIVETS.middle * POST;
  const us = ruled(NOSE - SIDE.front, NOSE - SIDE.rear, begin, POST / 2);
  return panel(us, HEIGHTS, onSide.map((line) => (u) => line(NOSE - u)), (u, y, band, i) => {
    const s = u - begin;
    const from = (us[i] + us[i + 1]) / 2 - begin + RIVETS.middle * POST;
    const bay = Math.floor(from / POST); // between two posts
    const t = (s + RIVETS.middle * POST) / POST - bay;
    const deep = 0.0004 + 0.0014 * chance(bay * 3.7);
    const sway = 0.004 * Math.sin(y * 2.1 + bay * 1.9);
    const sheetNumber = Math.floor((from / POST - 1) / 3);
    return { p: [WALL.x, y, NOSE - u], n: unit([1, sway, bulge(deep, POST, t)]), c: painted(band, y, sheetNumber + 40), ...riveting(s, y) };
  });
}

/** The nose between its corner posts. */
function nose() {
  const wide = HALF - CORNER - 0.045;
  const us = ruled(-wide, wide, 0, POST / 2);
  return panel(us, [1.3, 1.75, 2.4, 3.2, WALL.high], [], (x, y, band, i) => {
    const bay = Math.floor((us[i] + us[i + 1]) / 2 / POST + 0.5);
    const t = x / POST + 0.5 - bay;
    const deep = 0.0005 + 0.001 * chance(bay * 5.1 + 2);
    return { p: [x, y, NOSE - 0.007], n: unit([-bulge(deep, POST, t), 0.003 * Math.sin(y * 2.4 + bay), 1]), c: painted(9, y + 0.15, bay + 90), ...riveting(x + 3 * POST, y) };
  });
}

/** The roof: one long sheet of bare aluminium, a little higher in the middle, that sags between the bows under it. */
const ROOF = { edge: HALF - 0.062, low: TOP - 0.0165, high: TOP - 0.006, front: NOSE - 0.066, rear: REAR + 0.06 };

function roof() {
  const { edge, low, high, front, rear } = ROOF;
  const vs = ruled(rear, front, front, BOWS);
  const us = [-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((s) => s * edge);
  const steep = (x) => (-2 * (high - low) * x) / edge ** 2;
  // along the roof the bays are the rows of the grid, so each is a panel of its own
  const bays = vs.slice(1).map((v1, k) => {
    const v0 = vs[k];
    const deep = 0.002 + 0.004 * chance(k * 2.3 + 7);
    const c = rgb(PAINT.roof).map((v) => v * (0.95 + 0.1 * chance(k * 1.7 + 3)));
    return panel(us, [v0, v1], [], (u, z) => ({
      p: [-u, low + (high - low) * (1 - (u / edge) ** 2), z], n: unit([steep(u), 1, bulge(deep, BOWS, (z - v0) / (v1 - v0))]), c,
      ...plain(front - z + BOWS / 2, edge - Math.abs(u), DIRT.roof),
    }));
  });
  return [...bays, ...PATCHES.map(patch)];
}

/** Pieces of aluminium tape over old holes: middle to the left and behind the nose, width and length, metres. */
const PATCHES = [[0.71, 3.12, 0.21, 0.13], [-0.32, 7.6, 0.13, 0.34], [-0.94, 11.9, 0.16, 0.16], [0.18, 14.05, 0.26, 0.12]];
function patch([x, back, wide, long], k) {
  const { edge, low, high } = ROOF;
  const c = rgb(PAINT.roof).map((v) => v * [1.22, 1.12, 1.26, 0.86][k % 4]);
  const z = NOSE - back;
  return panel([-x - wide / 2, -x + wide / 2], [z - long / 2, z + long / 2], [], (u, v) => (
    { p: [-u, low + (high - low) * (1 - (u / edge) ** 2) + 0.0014, v], n: [0, 1, 0], c, ...plain(back + u, 0.5, DIRT.plain) }));
}

export const walls = () => ({ both: { wall: [side()] }, one: { wall: [nose(), ...roof()] } });
