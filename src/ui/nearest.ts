/** Which of several things on the page lies next to the left, to the right, above or below: for moving about without a mouse. */
export type Way = 'up' | 'down' | 'left' | 'right';
export interface Box { left: number; top: number; right: number; bottom: number }

/** A gap to the side counts so many times as much as one ahead, and being off centre a little. */
const ASIDE = 3;
const OFF_CENTRE = 0.15;

/** The number of the box that lies next to `from` in this direction, or -1. */
export function nearest(from: Box, boxes: readonly Box[], way: Way): number {
  const me = turned(from, way);
  let best = -1;
  let least = Infinity;
  boxes.forEach((box, i) => {
    const it = turned(box, way);
    // boxes may overlap a little, but what is mostly beside is not ahead
    const overlap = Math.min(me.far - me.near, it.far - it.near) / 2;
    if (it.near < me.far - overlap || it.near + it.far <= me.near + me.far) return;
    const ahead = Math.max(0, it.near - me.far);
    const gap = Math.max(0, it.low - me.high, me.low - it.high);
    const centre = Math.abs(it.low + it.high - me.low - me.high) / 2;
    const cost = ahead + ASIDE * gap + OFF_CENTRE * centre;
    if (cost < least) {
      least = cost;
      best = i;
    }
  });
  return best;
}

/** The box seen by somebody who walks this way: how far ahead it begins and ends, and how far it reaches to the sides. */
function turned({ left, top, right, bottom }: Box, way: Way): { near: number; far: number; low: number; high: number } {
  if (way === 'right') return { near: left, far: right, low: top, high: bottom };
  if (way === 'left') return { near: -right, far: -left, low: top, high: bottom };
  if (way === 'down') return { near: top, far: bottom, low: left, high: right };
  return { near: -bottom, far: -top, low: left, high: right };
}
