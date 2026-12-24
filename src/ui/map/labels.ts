/** Decides where the names go: over the sea, level with their place on the road, never on top of each other. */
import type { MapSection } from '../../map/MapSection';
import type { BridgeInfo } from '../../map/types';
import { screenX, screenY, type MapView } from './picture';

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
