/** Boxes on the page, how much room there is between them, and what it would cost to put something on top of them. Lengths are in CSS pixels. */
export interface Box { left: number; top: number; right: number; bottom: number }

/**
 * Something that is on the page already. What is worth 1 or more is needed: as long as there is any other way nothing may lie on it. What is worth less may
 * be covered in part, the more easily the less it is worth.
 */
export interface Taken extends Box { worth: number }

/** From this cost on a place is not good enough if there may be a better one: a fifth of something that is worth a half. */
export const TOO_MUCH = 0.1;
/** Sharing less than this with something, as a part of it, does not count as covering it. */
const TOUCH = 0.001;

export const area = ({ left, top, right, bottom }: Box): number => Math.max(0, right - left) * Math.max(0, bottom - top);
export const common = (a: Box, b: Box): Box => ({
  left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
});

/** What it costs to put these boxes, which do not overlap, where something else is. 0 if they cover nothing. */
export function cost(boxes: readonly Box[], taken: readonly Taken[]): number {
  return taken.reduce((sum, thing) => {
    const covered = boxes.reduce((total, box) => total + area(common(box, thing)), 0) / area(thing);
    return covered > TOUCH ? sum + thing.worth * (covered + Number(thing.worth >= 1)) : sum;
  }, 0);
}

/** Whether all of these are on the page, give or take a pixel. */
export const within = (boxes: readonly Box[], page: Box): boolean =>
  boxes.every(({ left, top, right, bottom }) => left > page.left - 1 && top > page.top - 1 && right < page.right + 1 && bottom < page.bottom + 1);

/** The smallest box around all of these. */
export const around = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map(({ left }) => left)), top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)), bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});

/**
 * Where there is room between two heights: every stretch of the way from `left` to `right` in which nothing is that is needed, with a gap on both sides.
 * It ends right at the edge where nothing is in the way.
 */
export function stretches({ left, top, right, bottom }: Box, taken: readonly Taken[], gap: number): { left: number; right: number }[] {
  const inTheWay = taken.filter((t) => t.worth >= 1 && t.top < bottom + gap && t.bottom > top - gap).sort((a, b) => a.left - b.left);
  const out: { left: number; right: number }[] = [];
  let from = left;
  for (const t of inTheWay) {
    if (t.left - gap > from) out.push({ left: from, right: Math.min(right, t.left - gap) });
    from = Math.max(from, t.right + gap);
  }
  if (from < right) out.push({ left: from, right });
  return out;
}
