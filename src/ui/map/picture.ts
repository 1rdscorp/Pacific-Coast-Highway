/** Draws the still part of the route map: land and sea, the road, and a mark at every named place. North is up. */
import type { BridgeInfo } from '../../map/types';
import { ASPHALT, CENTRELINE, css, DEEP, INK, PAPER } from './colours';
import type { PlacedLabel, PlacedSign } from './labels';
import type { Relief } from './relief';
import type { RouteOutline } from './RouteOutline';

/** Which part of the world the map shows. Map x is east and map z is south, so both simply scale. */
export interface MapView {
  width: number; height: number;
  /** Pixels per metre. */
  scale: number;
  /** Map position of the top left corner. */
  x0: number; z0: number;
}

export const screenX = (v: MapView, x: number): number => (x - v.x0) * v.scale;
export const screenY = (v: MapView, z: number): number => (z - v.z0) * v.scale;

/** Metres of country shown beyond each end of the road. */
export const MARGIN = 1300;
/** The road sits right of the middle, which leaves open sea for the labels. */
const ROAD_AT = 0.64;

/** Shows the whole road. `eastEdge` is where the terrain data ends; nothing beyond it is shown. */
export function fitView(width: number, height: number, route: RouteOutline, eastEdge: number): MapView {
  const scale = Math.min(height / (route.south - route.north + 2 * MARGIN), width / (route.east - route.west + 2 * MARGIN));
  const right = Math.min((route.west + route.east) / 2 + ((1 - ROAD_AT) * width) / scale, eastEdge);
  return { width, height, scale, x0: right - width / scale, z0: (route.north + route.south - height / scale) / 2 };
}

/** Matches a canvas to its box on screen, sharp on dense displays, and returns a context that draws in CSS pixels. */
export function prepare(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const g = canvas.getContext('2d')!;
  g.scale(ratio, ratio);
  g.lineJoin = g.lineCap = 'round';
  return g;
}

/** A smaller road. A trail is drawn as a row of dashes. */
export interface Smaller { line: RouteOutline; trail: boolean }

/** `unit` is the size of 1rem in pixels: line weights grow with the text. */
export function drawPicture(
  canvas: HTMLCanvasElement, view: MapView, route: RouteOutline, labels: PlacedLabel[], relief: Relief | null, unit: number, smaller: readonly Smaller[], signs: readonly PlacedSign[],
): void {
  const g = prepare(canvas, view.width, view.height);
  g.fillStyle = css(DEEP);
  g.fillRect(0, 0, view.width, view.height);
  if (relief) {
    g.imageSmoothingQuality = 'high';
    g.drawImage(relief.image, screenX(view, relief.x0), screenY(view, relief.z0), (relief.x1 - relief.x0) * view.scale, (relief.z1 - relief.z0) * view.scale);
  }

  g.strokeStyle = INK;
  g.lineWidth = unit * 0.065;
  for (const [x, { y, nodeX, nodeY }] of [...labels.map((l) => [l.right + unit * 0.35, l] as const), ...signs.map((sign) => [sign.left, sign] as const)]) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(nodeX, nodeY);
    g.stroke();
  }

  for (const { line: one, trail } of smaller) {
    const line = new Path2D();
    for (let k = 0; k < one.count; k++) line.lineTo(screenX(view, one.x[k]!), screenY(view, one.z[k]!));
    for (const [colour, width] of [[PAPER, 0.36], [ASPHALT, 0.18]] as const) {
      g.strokeStyle = colour;
      g.lineWidth = unit * width;
      if (trail && colour === ASPHALT) g.setLineDash([unit * 0.16, unit * 0.3]);
      g.stroke(line);
      g.setLineDash([]);
    }
  }
  const road = new Path2D();
  for (let k = 0; k < route.count; k++) road.lineTo(screenX(view, route.x[k]!), screenY(view, route.z[k]!));
  for (const [colour, width] of [[PAPER, 0.62], [ASPHALT, 0.4], [CENTRELINE, 0.1]] as const) {
    g.strokeStyle = colour;
    g.lineWidth = unit * width;
    g.stroke(road);
  }

  for (const l of labels) {
    if (l.stop.bridge) drawBridge(g, view, route, l.stop.bridge, unit);
    else drawDot(g, l.nodeX, l.nodeY, unit);
  }
}

function drawDot(g: CanvasRenderingContext2D, x: number, y: number, unit: number): void {
  g.beginPath();
  g.arc(x, y, unit * 0.29, 0, Math.PI * 2);
  g.fillStyle = PAPER;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = unit * 0.15;
  g.stroke();
}

/** A parapet along each side of the road, long enough to see even where the bridge is only a few pixels. */
function drawBridge(g: CanvasRenderingContext2D, view: MapView, route: RouteOutline, bridge: BridgeInfo, unit: number): void {
  const p = route.road.at((bridge.s0 + bridge.s1) / 2);
  const half = Math.max(((bridge.s1 - bridge.s0) / 2) * view.scale, unit * 0.36);
  const side = unit * 0.4;
  g.save();
  g.translate(screenX(view, p.x), screenY(view, p.z));
  g.rotate(p.heading); // the road now runs up the canvas
  for (const [colour, width] of [[PAPER, 0.44], [INK, 0.2]] as const) {
    g.strokeStyle = colour;
    g.lineWidth = unit * width;
    g.beginPath();
    for (const x of [-side, side]) {
      g.moveTo(x, -half);
      g.lineTo(x, half);
    }
    g.stroke();
  }
  g.restore();
}
