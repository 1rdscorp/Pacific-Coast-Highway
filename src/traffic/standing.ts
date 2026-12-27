/** The queue that stands ahead of the player: with one key he can have the road clear. */
import type { Driver } from './Driver';
import { ALONG } from './gaps';
import type { Highway } from './Highway';

/** Slower than this somebody stands, or only creeps up, m/s. */
const STANDS = 1;
/** Those who stand no further apart than this belong to one queue, and nobody looks for its beginning further away than `most`, metres. */
const APART = 45;
const MOST = 600;

/** Everybody who stands in this lane ahead of a place along the route, up to the first one, and whoever has come to a stop in front of that one from the other side. Gives how many metres that reaches. */
export function standing(road: Highway, s: number, way: 1 | -1, out: Driver[]): number {
  const lane = road.lane(way);
  const x = lane.s(s);
  const list = road.on(way);
  out.length = 0;
  let end = x;
  for (let k = list.length - 1; k >= 0; k--) {
    const c = list[k]!;
    if (c.x < x || c.left > ALONG || c.right < 0) continue;
    if (c.speed > STANDS || c.rear > end + APART || c.x > x + MOST) break;
    out.push(c);
    end = Math.max(end, c.x);
  }
  for (const c of road.strays) if (c.way !== way && c.speed < STANDS && Math.abs(lane.length - c.x - end) < APART) out.push(c);
  return end - x;
}
