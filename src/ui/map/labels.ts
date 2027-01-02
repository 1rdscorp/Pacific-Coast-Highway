/** Decides where the names go: over the sea, level with their place on the road, never on top of each other. And the signs of the trails, on the other side. */
import type { MapSection } from '../../map/MapSection';
import type { BridgeInfo } from '../../map/types';
import { screenX, screenY, type MapView } from './picture';
import type { RouteOutline } from './RouteOutline';

export interface MapStop {
  name: string;
  s: number;
  /** Set where the place is, or stands at, a bridge. */
  bridge: BridgeInfo | null;
  go: () => void;
}

export interface PlacedLabel {
  stop: MapStop;
  /** Right-hand end and middle height of the text, pixels. */
  right: number; y: number;
  /** The stop's mark on the road. */
  nodeX: number; nodeY: number;
}

/** The sign of a trail. */
export interface PlacedSign {
  /** Its left end and middle height, pixels. */
  left: number; y: number;
  /** The place on the trail that it belongs to. */
  nodeX: number; nodeY: number;
}

/** In pixels, on the map. */
export interface Box { left: number; top: number; right: number; bottom: number }
const apart = (a: Box, b: Box): boolean => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

/** How far out to sea to look for headlands and rocks the text must clear, metres. */
const SEARCH = 5000;

/** `lineHeight` and `gap` are in pixels. */
export function placeLabels(stops: MapStop[], section: MapSection, view: MapView, lineHeight: number, gap: number): PlacedLabel[] {
  const labels = stops.map((stop) => {
    const p = section.road.at(stop.s);
    const y = screenY(view, p.z);
    return { stop, right: 0, y, nodeX: screenX(view, p.x), nodeY: y };
  }).sort((a, b) => a.y - b.y);

  // push neighbours apart a little at a time until every line has room
  for (let round = 0; round < 60; round++) {
    for (let i = 1; i < labels.length; i++) {
      const overlap = lineHeight - (labels[i]!.y - labels[i - 1]!.y);
      if (overlap <= 0) continue;
      labels[i - 1]!.y -= overlap / 2;
      labels[i]!.y += overlap / 2;
    }
  }
  for (const l of labels) l.right = screenX(view, westernmostLand(section, view, l, lineHeight)) - gap;
  return labels;
}

/** Map x of the first land met when coming in from the sea, anywhere along the height of the text. */
function westernmostLand(section: MapSection, view: MapView, label: PlacedLabel, lineHeight: number): number {
  const node = view.x0 + label.nodeX / view.scale;
  let west = node;
  for (let k = -2; k <= 2; k++) {
    const z = view.z0 + (label.y + (k / 4) * lineHeight) / view.scale;
    for (let x = node - SEARCH; x < west; x += 16) if (section.shoreDistance(x, z) < 0) west = x;
  }
  return west;
}

/**
 * Signs for the trails, each as near to its trail as it can be: inland of all roads at its height, so that it hides none of them, clear of the other signs and of whatever lies on the map already (`taken`),
 * and inside the window. In a narrow one that may be a little above or below. `width` of a sign, `height` and `gap` are in pixels.
 */
export function placeSigns(trails: readonly { line: RouteOutline; width: number }[], roads: readonly RouteOutline[], taken: readonly Box[], view: MapView, height: number, gap: number): PlacedSign[] {
  const points = roads.flatMap(({ x, z }) => Array.from(x, (at, k) => ({ x: screenX(view, at), y: screenY(view, z[k]!) })));
  const choices = trails.map(({ line, width }) => {
    const trail = Array.from(line.x, (at, k) => ({ x: screenX(view, at), y: screenY(view, line.z[k]!) }));
    const all: { sign: PlacedSign; box: Box; far: number }[] = [];
    for (let y = height / 2; y <= view.height - height / 2; y += height / 6) {
      const left = points.reduce((most, p) => (Math.abs(p.y - y) < height / 2 + gap / 2 ? Math.max(most, p.x) : most), 0) + gap;
      const box = { left, top: y - height / 2, right: left + width, bottom: y + height / 2 };
      if (box.right > view.width - gap / 2 || !taken.every((other) => apart(box, other))) continue;
      const [node, far] = trail.reduce<[typeof trail[number], number]>(([best, least], p) => {
        const d = Math.hypot(p.x - left, p.y - y);
        return d < least ? [p, d] : [best, least];
      }, [trail[0]!, Infinity]);
      all.push({ sign: { left, y, nodeX: node.x, nodeY: node.y }, box, far });
    }
    return all.sort((a, b) => a.far - b.far);
  });

  let best = choices.map((all) => all[0]); // on top of each other, if there is no room for all of them
  let least = Infinity;
  const choose = (chosen: (typeof choices)[number], far: number): void => {
    if (chosen.length === choices.length) [best, least] = [chosen, far];
    else for (const one of choices[chosen.length]!) {
      if (far + one.far >= least) return;
      if (chosen.every(({ box }) => apart(box, one.box))) choose([...chosen, one], far + one.far);
    }
  };
  choose([], 0);
  return best.map((one, k) => one?.sign ?? { left: view.width - trails[k]!.width, y: height / 2, nodeX: view.width, nodeY: height / 2 });
}
