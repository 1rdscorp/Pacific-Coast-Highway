/**
 * The navigation in the middle of the dashboard: a map that turns so that ahead is up, with land and sea, the road and the vehicle on it,
 * the next landmark in words, and the clock.
 *
 * The map itself is painted by the graphics card for every pixel anew, from the distances to the shore that belong to every map section and
 * from a string of points along the road. So it moves smoothly and stays sharp at every size, and costs the processor next to nothing.
 * Only the lettering is a picture that is drawn now and then.
 */
import * as THREE from 'three';
import { METRES_PER_MILE } from '../../core/math';
import type { MapSection } from '../../map/MapSection';
import type { RoadPath } from '../../map/RoadPath';
import { clockTime } from '../../ui/timeWords';
import { distance, postmile } from '../../ui/words';
import type { FlatPiece } from './FlatPiece';
import { dashLight, dashNight, GLOW, IN_FRONT, SHARP } from './glow';
import { block, INK, measure, write, type Pen } from './pen';
import { Sheet, type Fineness, type Picture } from './Sheet';

/** Where the vehicle is and what comes next. */
export interface Here {
  /** On the map, metres; `heading` is clockwise from north, radians. */
  x: number;
  z: number;
  heading: number;
  /** Along the route, metres, and which way: +1 to its end, -1 back. */
  s: number;
  direction: 1 | -1;
  /** The smaller road that it is on. Then `s` and `direction` belong to that. */
  road?: RoadPath;
  place: string;
  /** No number on a smaller road: only the highway has signs with miles. */
  postmile: number;
  next: { name: string; miles: number } | null;
  /** The time of day, hours. */
  clock: number;
}

/** Metres of land for a millimetre of the screen. */
const SCALE = 5.5;
/** The vehicle stands at this share of the height, so that more of what is ahead can be seen. */
const STANDS = 0.3;
/** The road is a string of so many points, this far apart, metres. So many of them lie behind the vehicle. In a hairpin a long piece of it fits on the map. */
const POINTS = 72;
const STEP = 28;
const BEHIND = 20;
/**
 * Half the width of the road and the width of its dark edge on the map, and the radius of the ring round the next landmark, metres.
 * Wider than in the world, or nobody could see them.
 */
const WIDE = { road: 11, edge: 6, ring: 20 };
/** Height of the strip with the next landmark, millimetres. */
const STRIP = 21;
/** Height of the figures of the clock and of AM and PM, and what is between them, millimetres. */
const CLOCK = { large: 9, small: 5.6, gap: 2 };
/** The lettering is drawn no more often than every so many seconds. It is large, so fewer pixels will do for it than for the driver's display. */
const EVERY = 0.25;
const COARSER = 0.7;

const colour = (hex: string): THREE.Color => new THREE.Color(hex);
/** Land, sea, the line between them, the road behind the vehicle and ahead of it, and its edge. At night the land steps back behind the road. */
const DAY = ['#4d5648', '#22404f', '#9aa796', '#8c9290', '#f3efe2', '#1b2122'];
const NIGHT = ['#3f4a3e', '#16384f', '#86958b', '#7a817f', '#fff0d2', '#0c1011'];

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
${GLOW}
varying vec2 vUv;
/** Width and height of what the screen shows, metres of land. */
uniform vec2 extent;
/** The vehicle on the map, and which way it faces there: x to the east, y to the south. */
uniform vec2 at, ahead;
/** Distances to the shore, and where they lie on the map: corner, and one over width and height. */
uniform sampler2D shore;
uniform vec4 shorePlace;
/** From the vehicle, metres: x to its right, y ahead. */
uniform vec2 road[${POINTS}];
uniform vec2 stop;
/** Colours by day and at night: land, sea, the line between them, the road behind and ahead, and its edge. */
uniform vec3 colours[12];
uniform float dashNight;
uniform sampler2D lettering;

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 along = b - a, from = p - a;
  return length(from - along * clamp(dot(from, along) / max(dot(along, along), 1e-3), 0.0, 1.0));
}

/** 0 inside a shape and 1 outside, over the width of a pixel. */
float outside(float metres, float pixel) { return smoothstep(-0.5, 0.5, metres / pixel); }

vec3 pick(int k) { return mix(colours[k], colours[k + 6], dashNight); }

void main() {
  vec2 p = (vUv - vec2(0.5, ${STANDS.toFixed(3)})) * extent;
  float pixel = max(length(fwidth(p)) * 0.7, 1e-3); // in metres of land
  vec2 place = at + ahead * p.y + vec2(-ahead.y, ahead.x) * p.x;
  // stored as five times the root of the distance, with 90 for the shoreline itself; more is sea
  float code = texture2D(shore, (place - shorePlace.xy) * shorePlace.zw).r * 255.0 - 90.0;
  float metres = code * abs(code) / 25.0;
  vec3 colour = mix(pick(0), pick(1), outside(code, max(fwidth(code), 1e-3)));
  colour = mix(pick(2), colour, smoothstep(0.0, 2.2 * pixel + 4.0, abs(metres))); // a pale line along the water

  float passed = 1e6, front = 1e6; // metres to the road behind the vehicle and ahead of it
  for (int k = 0; k < ${POINTS - 1}; k++) {
    float d = segment(p, road[k], road[k + 1]);
    if (k < ${BEHIND}) passed = min(passed, d); else front = min(front, d);
  }
  float wide = max(${WIDE.road.toFixed(1)}, 1.4 * pixel);
  float rim = max(${WIDE.edge.toFixed(1)}, pixel);
  vec3 coming = pick(4), edge = pick(5);
  colour = mix(edge, colour, outside(min(passed, front) - wide - rim, pixel));
  colour = mix(pick(3), colour, outside(passed - wide, pixel));
  colour = mix(coming, colour, outside(front - wide, pixel));
  float ring = distance(p, stop) - ${WIDE.ring.toFixed(1)};
  colour = mix(edge, colour, outside(ring - 1.6 * rim, pixel));
  colour = mix(coming, colour, outside(ring, pixel));

  vec4 words = texture2D(lettering, vUv);
  gl_FragColor.rgb = glow(words.rgb + colour * (1.0 - words.a));
  ${SHARP}
}`;

/** The eight points of the compass, clockwise from north. */
const POINTS_OF_COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** The letters change when the heading has gone this far past the middle between two of them, in eighths of a turn. */
const SLACK = 0.1;

export class MapScreen implements Picture {
  private readonly sheet: Sheet;
  private readonly uniforms = {
    extent: { value: new THREE.Vector2() }, at: { value: new THREE.Vector2() }, ahead: { value: new THREE.Vector2(0, -1) },
    shore: { value: null as THREE.DataTexture | null }, shorePlace: { value: new THREE.Vector4() },
    road: { value: Array.from({ length: POINTS }, () => new THREE.Vector2()) }, stop: { value: new THREE.Vector2(0, -1e6) },
    colours: { value: [...DAY, ...NIGHT].map(colour) },
    lettering: { value: null as THREE.Texture | null },
  };
  private section: MapSection | null = null;
  private here: Here | null = null;
  private letters = 0;

  constructor(private readonly piece: FlatPiece) {
    const { width, height } = piece;
    this.sheet = new Sheet(this, width, height, EVERY);
    this.sheet.texture.premultiplyAlpha = true;
    this.uniforms.lettering.value = this.sheet.texture;
    this.uniforms.extent.value.set(width, height).multiplyScalar(1000 * SCALE);
    const material = new THREE.ShaderMaterial({ name: 'screen', vertexShader, fragmentShader, uniforms: { ...this.uniforms, dashLight, dashNight }, ...IN_FRONT });
    piece.wear(material, () => this.sheet.refresh());
  }

  setFineness({ pixels, anisotropy }: Fineness): void {
    this.sheet.setFineness({ pixels: pixels * COARSER, anisotropy });
  }

  tick(dt: number): void {
    this.sheet.tick(dt);
  }

  wake(): void {
    this.sheet.wake();
  }

  /** Moves the map. Ten times a second is plenty. */
  guide(section: MapSection, here: Here): void {
    if (section !== this.section) this.chart(section);
    this.here = here;
    const { x, z, heading, s, direction, next } = here;
    const { at, ahead, road, stop } = this.uniforms;
    at.value.set(x, z);
    ahead.value.set(Math.sin(heading), -Math.cos(heading));
    const lay = (point: THREE.Vector2, along: number) => {
      const p = (here.road ?? section.road).at(along, spot);
      const [dx, dz] = [p.x - x, p.z - z];
      point.set(dz * ahead.value.x - dx * ahead.value.y, dx * ahead.value.x + dz * ahead.value.y);
    };
    road.value.forEach((point, k) => lay(point, s + (k - BEHIND) * STEP * direction));
    if (next) lay(stop.value, s + next.miles * METRES_PER_MILE * direction);
    else stop.value.set(0, -1e6);
    const eighths = (((heading / (Math.PI / 4)) % 8) + 8) % 8;
    const off = Math.abs(eighths - this.letters);
    if (Math.min(off, 8 - off) > 0.5 + SLACK) this.letters = Math.round(eighths) % 8;
  }

  private chart(section: MapSection): void {
    this.section = section;
    const { x0, z0, step, w, h } = section.manifest.shore;
    const shore = new THREE.DataTexture(section.shore as Uint8Array<ArrayBuffer>, w, h, THREE.RedFormat);
    shore.magFilter = shore.minFilter = THREE.LinearFilter;
    shore.needsUpdate = true;
    this.uniforms.shore.value?.dispose();
    this.uniforms.shore.value = shore;
    this.uniforms.shorePlace.value.set(x0 - step / 2, z0 - step / 2, 1 / (w * step), 1 / (h * step)); // the first value belongs to the middle of its pixel
  }

  private get words(): { title: string; far: string; mile: string; time: string } {
    const { next, place, postmile: mile, clock } = this.here!;
    return { title: next?.name ?? place, far: next ? distance(next.miles) : '', mile: Number.isFinite(mile) ? `Mile ${postmile(mile)}` : '', time: clockTime(clock) };
  }

  looks(): string {
    if (!this.here) return '';
    const { title, far, mile, time } = this.words;
    return `${title}|${far}|${mile}|${time}|${this.letters}`;
  }

  draw(pen: Pen, width: number, height: number): void {
    pen.clearRect(0, 0, width, height);
    this.drawArrow(pen, width / 2, height * (1 - STANDS));
    if (!this.here) return;
    const { title, far, mile, time } = this.words;
    pen.fillStyle = INK.ground;
    pen.fillRect(0, 0, width, STRIP);
    // the distance comes first: in the truck the right end of the screen lies outside the picture while one looks ahead
    const from = far ? 13 + write(pen, far, 7, STRIP / 2, 10, { colour: INK.yellow }) : 7;
    write(pen, title, from, STRIP / 2, 10, { weight: 600, most: width - 7 - from });
    const low = height - 21;
    block(pen, 5, low - 18, 53, 16, INK.ground);
    this.drawClock(pen, time, 31.5, low - 10);
    block(pen, 5, low, 27, 16, INK.ground);
    write(pen, POINTS_OF_COMPASS[this.letters]!, 18.5, low + 8, 9.5, { align: 'center' });
    if (!mile) return; // a smaller road has no signs with miles
    block(pen, width - 61, low, 56, 16, INK.ground);
    write(pen, mile, width - 33, low + 8, 8.5, { align: 'center', weight: 600, most: 52 });
  }

  /** The time around x, with a small AM or PM at its end. */
  private drawClock(pen: Pen, time: string, x: number, y: number): void {
    const [figures, half] = time.split(' ') as [string, string];
    const { large, small, gap } = CLOCK;
    const from = x - (measure(pen, figures, large) + gap + measure(pen, half, small)) / 2;
    const wide = write(pen, figures, from, y, large);
    write(pen, half, from + wide + gap, y + (large - small) / 2, small); // both stand on the same line
  }

  /** The vehicle: an arrowhead that points up. */
  private drawArrow(pen: Pen, x: number, y: number): void {
    const head = new Path2D(`M${x} ${y - 10}l8 18-8-4.6-8 4.6z`);
    pen.lineJoin = 'round';
    pen.lineWidth = 4;
    pen.strokeStyle = INK.ground;
    pen.stroke(head);
    pen.fillStyle = '#ff8a3c';
    pen.fill(head);
  }

  set visible(on: boolean) {
    this.piece.visible = on;
  }

  get middle(): THREE.Vector3 {
    return this.piece.middle;
  }

  dispose(): void {
    this.sheet.dispose();
    this.uniforms.shore.value?.dispose();
    this.piece.dispose();
  }
}

const spot = {} as ReturnType<MapSection['road']['at']>;
