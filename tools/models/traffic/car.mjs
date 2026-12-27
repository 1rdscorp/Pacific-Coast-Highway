// Puts a car together from its design: the shell of shell.mjs with everything on and in it. For kinds that are more than that, the parts can be used by themselves.
import { dress } from './dress.mjs';
import { inside, steering } from './inside.mjs';
import { onWheel, person, WEARS } from './people.mjs';
import { shell } from './shell.mjs';
import { block, tallBlock, underside, wells } from './under.mjs';

/**
 * `size` are the settings of the vehicle (src/config/trafficModels.ts). A design has
 *   lines        for shell(); `axles` comes from the settings
 *   fine         how close together the first points of the skin lie, see Skin.net and net() in shell.mjs
 *   dress(s)     the list for dress()
 *   cabin        for inside(): seats, dashboard. An open car has none: what one sees in it is part of its outside and comes from `own`
 *   half(s), whole(s)      what is bolted on, on the left side and in the middle, as lists for write()
 *   people       places in `cabin.rows`: [{ row, seat, wears }, ...]. The first one drives
 *   own(s, level)          optional, what is in the near (0), the middle (1) or the far level (2) alone, as `only` of write(): { half, whole, inside, people }
 *   wheels       see write(), and so is `off`, for a design that may be simpler from far away
 * and gives what write() takes.
 */
export function car(design, size) {
  const s = shell({ ...design.lines, axles: size.axles });
  const { cabin } = design;
  const place = ({ row, seat }) => [cabin.rows[row].seats[seat], cabin.rows[row].y, cabin.rows[row].z];
  const people = (far) => (design.people ?? (cabin ? [{ row: 0, seat: 0, wears: WEARS.driver }] : [])).flatMap((who, k) => person({
    seat: place(who), ...who.wears, far, ...(who.legs ? { legs: who.legs } : {}), reach: k === 0 ? onWheel(...steering(place(who))) : null,
  }));
  const seats = (far) => (cabin ? inside(s, { ...cabin, far }) : []);
  const inner = size.track[0] / 2 - size.wheel.width / 2 - 0.09;
  const only = [
    { half: [underside(s, { inner })], inside: seats(false), people: people(false) },
    { whole: [block(s, inner), wells(s, inner)], inside: seats(true), people: people(true) },
    { whole: [tallBlock(s, inner)] },
  ].map((level, k) => {
    const own = design.own?.(s, k) ?? {};
    return Object.fromEntries(['half', 'whole', 'inside', 'people'].map((name) => [name, [...(level[name] ?? []), ...(own[name] ?? [])]]));
  });
  return { half: [...dress(s, s.net(design.fine), design.dress(s), design), ...design.half(s)], whole: design.whole(s), wheels: design.wheels, only,
    ...(design.off ? { off: design.off } : {}) };
}
