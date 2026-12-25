// The linings above the doors and the dashboard: pillars and roof, and the black edge that is baked onto the windshield.
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { hang } from '../../shared/hang.mjs';
import { across } from '../../shared/panels.mjs';
import { mirrored, Skin } from '../../shared/skin.mjs';
import { thin } from '../../shared/thin.mjs';
import { FRAMES, GLASS, VIEW } from '../cabPanels.mjs';
import { linedBy } from '../cabShape.mjs';
import { FRONT, REAR, sill } from './doors.mjs';
import { made } from './looks.mjs';
import { BACK } from './plan.mjs';

const { windshield, doorWindow, PRINT, SEAL } = FRAMES;
/** How far inside the sheet the lining lies, metres: beside the windows and on the front pillars, which have a trim of their own, and elsewhere. */
export const [NEAR, DEEP] = [0.017, 0.045];
/** Over the windows the sheet has a groove under the edge of the roof. There everything keeps away from it: 0 below, 1 at its height. */
export const groove = (y) => ease(2.60, 2.69, y);
const lining = linedBy((x, y, z) => {
  const away = ease(0.002, 0.048, Math.min(windshield(x, y), doorWindow(z, y))); // these distances are exact up to 5 cm only
  return lerp(NEAR, DEEP, away * Math.max(groove(y), ease(-0.96, -1.14, z)));
});
/** Below this height the dashboard takes over in front, up to so far from the middle. */
const DASH = { high: 2.1185, half: 0.83 };
const overDash = ([x, y]) => (Math.abs(x) < DASH.half ? y - DASH.high : null);
/** And below this one the trim of the door. */
const overDoor = ([, y, z]) => (z < FRONT && z > REAR ? y - sill(z) - 0.006 : null);

/** A skin on a formula, with one row of points across the truck at each of `zs`. */
function skinOf(formula, zs, cells) {
  const planes = zs.map((z) => ({ at: [0, z], to: [1, 0], eye: 2.0 }));
  return new Skin(formula).net(hang(formula, planes, { angle: -0.10, far: 2, cells }));
}
const sides = (list) => list.flatMap((g) => [g, mirrored(g)]);

/** The lining of the cab back to the curtain, with the windows cut out; walls lead from the holes out to the glass. */
function cloth() {
  const skin = skinOf(lining, [...evenly(-0.30, -1.0, 15), ...evenly(-1.08, BACK - 0.04, 9)], 26);
  skin.refine({ angle: 0.12, shortest: () => 0.012, longest: () => 0.2 });
  across(skin, VIEW.front, windshield, [-PRINT]);
  across(skin, VIEW.side, doorWindow, [-SEAL]);
  skin.cut((p, n) => (VIEW.front(p, n) ? overDash(p) : null));
  skin.cut((p, n) => (VIEW.side(p, n) ? overDoor(p) : null));
  const sort = (p, n) => {
    const [front, side] = [VIEW.front(p, n), VIEW.side(p, n)];
    if (front && windshield(...front) < -PRINT) return 'windshield';
    if (side && doorWindow(...side) < -SEAL) return 'doorWindow';
    return (front && (overDash(p) ?? 1) < 0) || (side && (overDoor(p) ?? 1) < 0) ? 'away' : 'lining';
  };
  const limits = { off: 0.0012, line: 0.001, bend: (name) => (name === 'lining' ? 0.075 : 1), depth: () => 0 };
  const zones = thin(skin, skin.t.map((t) => sort(...skin.middle(t))), limits);
  const behind = (glass) => ({ depth: glass + 0.001 - NEAR }); // from the edge of the hole a wall leads out to the glass
  const parts = skin.parts(zones, {
    away: {}, windshield: behind(GLASS.windshield), doorWindow: behind(GLASS.door), lining: { material: 'cloth', inward: true, wall: 'edge' },
  });
  return parts.flatMap(([g, kind]) => (kind === 'cloth' ? made('cloth', 'linen', sides([g])) : made('hard', 'charcoal', sides([g]))));
}

/**
 * The black edge of the windshield, a few millimetres inside the glass. From the seat one looks at it at a slant and would see the one outside
 * beside it, so it is a little wider. Its outer side, no wider than that one, shuts the hair-thin cracks between the triangles out there,
 * through which the light walls behind the seats would glitter.
 */
function print() {
  const band = (inner, inward) => {
    const outer = 0.004;
    const skin = skinOf(linedBy(() => 0.006), evenly(-0.28, -1.0, 12), 18);
    across(skin, VIEW.front, windshield, [inner, outer]);
    const zones = skin.t.map((t) => {
      const front = VIEW.front(...skin.middle(t));
      const d = front ? windshield(...front) : 1;
      return d > inner && d < outer ? 'print' : 'away';
    });
    const kept = thin(skin, zones, { off: 0.003, line: 0.002, bend: () => 0.5, depth: () => 0 });
    return skin.parts(kept, { away: {}, print: { material: 'print', inward } }).map(([g]) => g);
  };
  return made('gloss', 'piano', sides([...band(-PRINT - 0.012, true), ...band(-PRINT - 0.001, false)]));
}

export const linings = () => [...cloth(), ...print()];
