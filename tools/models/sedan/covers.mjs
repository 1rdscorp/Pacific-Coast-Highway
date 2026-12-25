// The clear covers of the lamps, flush with the body.
import { across } from '../shared/panels.mjs';
import { thin } from '../shared/thin.mjs';
import * as LINES from './lines.mjs';
import { COVER, HEAD_FRAME, TAIL_FRAME } from './zones.mjs';

const { VIEW } = LINES;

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
