// Second sheets behind and over the skin: the lining of roof and pillars, and the clear covers of the lamps.
import { THREE } from '../lib.mjs';
import { across } from '../shared/panels.mjs';
import { thin } from '../shared/thin.mjs';
import { COLOUR } from './interior.mjs';
import * as LINES from './lines.mjs';
import { belt, lower } from './shape.mjs';
import { bar, COVER, HEAD_FRAME, inWindow, PRINT, RUBBER, TAIL_FRAME } from './zones.mjs';

const { BARS, VIEW } = LINES;
/** Thickness of roof and pillars, metres. */
const THICK = 0.03;
/** The lining hides this much more of the side windows than the bar between the doors, metres. */
const POST = 0.012;

/** Clear covers over all lamps, flush with the body. */
export function covers(net) {
  const skin = net.copy().keep(([, y, z]) => Math.abs(z) > 1.5 && y > 0.6 && y < 1);
  skin.halve((a, b, length) => length > 0.025); // or an edge could span a whole lamp without noticing it
  across(skin, VIEW.tail, LINES.tailLamp, [-TAIL_FRAME]);
  across(skin, VIEW.nose, LINES.headlamp, [-HEAD_FRAME]);
  const sort = (p, n) => {
    const [tail, nose] = [VIEW.tail(p, n), VIEW.nose(p, n)];
    return (tail && LINES.tailLamp(...tail) < -TAIL_FRAME) || (nose && LINES.headlamp(...nose) < -HEAD_FRAME) ? 'cover' : 'away';
  };
  const limits = { off: 0.0008, line: 0.0005, bend: (name) => (name === 'away' ? 1 : 0.03), depth: () => 0 };
  const zones = thin(skin, skin.t.map((t) => sort(...skin.middle(t))), limits);
  return skin.parts(zones, { away: {}, cover: { material: 'glass', tint: COVER } });
}

/** The inside of roof and pillars: the same shape a little further in, with the same windows cut out. */
export function lining(net) {
  const skin = net.copy();
  /** Positive on the cabin. Nothing where the windscreen meets the dashboard: there one sees the edge of the glass. */
  const cabinOnly = (p) => {
    const front = p[2] > LINES.frontFoot(Math.min(p[0], 0.6)) - 0.075;
    return front || p[1] < (p[2] > 0.7 ? belt(p[2]) + 0.03 : 0.9) ? null : lower(...p) - 0.003;
  };
  const post = bar([BARS.middle[0], BARS.middle[1] + POST]);
  skin.cut(cabinOnly);
  across(skin, VIEW.side, LINES.sideWindows, [-RUBBER]);
  across(skin, VIEW.side, post, [0], (q) => inWindow(q) && Math.abs(q[0] - BARS.middle[0]) < 0.3);
  for (const line of [LINES.windscreen, LINES.rearWindow]) across(skin, VIEW.top, line, [-PRINT]);
  const sort = (p, n) => {
    const [side, top] = [VIEW.side(p, n), VIEW.top(p, n)];
    if ((cabinOnly(p) ?? -1) < 0) return 'away';
    if (side && LINES.sideWindows(...side) < -RUBBER && post(...side) > 0) return 'opening';
    return top && Math.min(LINES.windscreen(...top), LINES.rearWindow(...top)) < -PRINT ? 'opening' : 'lining';
  };
  const limits = { off: 0.004, line: 0.002, bend: (name) => (name === 'lining' ? 0.2 : 1), depth: () => THICK };
  const zones = thin(skin, skin.t.map((t) => sort(...skin.middle(t))), limits);
  return skin.parts(zones, {
    away: { depth: THICK }, opening: { depth: 0.003 },
    lining: { material: 'interior', depth: THICK, inward: true, wall: 'interior', tint: new THREE.Color(COLOUR.lining).toArray() },
  });
}
