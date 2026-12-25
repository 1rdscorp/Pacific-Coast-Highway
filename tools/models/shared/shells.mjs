// From a net to finished parts: everything that happens to one of the big shells that a vehicle is made of.
import { across, seam } from './panels.mjs';
import { thin } from './thin.mjs';

/**
 * The rounded front of a vehicle, unrolled like a sheet of paper: turns a point into w, which runs from the middle outwards, round the
 * corner as an arc of radius `r` about { x, z }, and on along the side.
 */
export const unroll = ({ x: cx, z: cz, r }) => ([x, , z]) => {
  const along = z - cz;
  if (x <= cx) return x;
  return along > 0 ? cx + r * Math.atan2(x - cx, along) : cx + (r * Math.PI) / 2 - along;
};

/**
 * The whole way from a net to finished parts for the left and the right side, each [[geometry, material name], ...]:
 *   cuts      [[view, line, levels, where, step], ...] for across(), or functions that cut the skin themselves
 *   seams     [{ view, line, leftOnly }, ...] and `gap`, both for seam()
 *   zone      names the zone of a place: zone(point, normal)
 *   styles    what each zone is made of, see Skin.parts()
 *   shade     optional, how bright the paint is at a place: shade(point, normal)
 *   limits    how much the skin may be thinned out afterwards, see thin(); `bend` holds the radians by zone or material
 */
export function panelled(net, { cuts = [], seams = [], gap, zone, styles, shade = () => 1, limits }) {
  for (const cut of cuts) {
    if (typeof cut === 'function') cut(net);
    else across(net, ...cut);
  }
  for (const s of seams) seam(net, s, gap);
  net.p.forEach((p, k) => net.shade.set(k, (net.shade.get(k) ?? 1) * shade(p, net.n[k])));
  const bend = (name) => limits.bend[name] ?? limits.bend[styles[name].material] ?? limits.bend.others;
  const depth = (name) => styles[name].depth ?? 0;
  const zones = thin(net, net.t.map((t) => zone(...net.middle(t))), { off: limits.off, line: limits.line, bend, depth });
  return [net.parts(zones, styles), net.parts(zones, styles, true)];
}
