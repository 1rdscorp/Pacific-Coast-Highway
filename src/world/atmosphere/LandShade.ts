/**
 * The shade of the land close by, for settings without shadow pictures: the bank of a road cut, a knoll, the brink of a cliff. ShadeMap.ts knows the hills that are further
 * away, and only every 64 metres of them.
 *
 * It is one more layer of the pictures that all materials read anyway (overhead.ts). For every two metres around the camera it tells the height above which things are in the
 * sun. So the road, the rock beside it, plants, signs and vehicles lie in one and the same shade, and where it ends halfway up a wall or a truck, it ends there on both.
 *
 * The heights come from the finest tiles of the map that have arrived. They are looked up row by row, and only those rows that have come into reach or lie on land that has just arrived. The
 * picture is painted in strips.
 */
import * as THREE from 'three';
import type { MapSection, TileData } from '../../map/MapSection';
import { Painter } from '../ocean/Painter';
import { LAYERS, type Overhead, PERIOD, PLACE_GLSL } from './overhead';
import { LAND_REACH } from './ShadeMap';
import { Strips } from './Strips';

/** Metres from one height to the next, and how many of them there are along each side. */
const [STEP, SIZE] = [2, 512];
/** Rows of heights that are looked up in one frame: at most so many, and on the way so many for every metre, which is more than ever comes into reach. So they are known ahead at any speed and frame rate. */
const ROWS = { frame: 16, metre: 20 };
/**
 * A row is good until the eye has moved by so many steps to the east or to the west: another number for each row, or all of them would be due at once. Then only those heights are looked up that
 * have come into reach. They reach 512 m to every side, and nobody asks for one that is further away than the shade reaches and a line of sight from there: 435 m.
 */
const goodFor = (row: number): number => 12 + 24 * ((row * 0.618) % 1);
/** The picture is painted in so many strips, one for every frame. */
const STRIPS = 16;
/** It goes round after 512 m, and reaches so much further than anybody looks at it, metres. When the eye has come further than that, a strip that was painted before shows the shade of another place at its edge. */
const SPARE = PERIOD.land / 2 - LAND_REACH;
/** Further than this in one frame is a jump, metres. */
const JUMP = 100;
/** How a line of sight towards the sun is followed: from so many metres on, each step a little longer than the one before, to where the hills of ShadeMap.ts begin. */
const MARCH = { from: 2, longer: 1.28, steps: 19 };
/** The edge of the shade is soft over half the width of the sun, metres up and down, and per metre of distance. */
const SOFT = { least: 0.05, more: 0.006 };
/** Where nothing is in the way, the picture says so with a height that lies this far below the ground, metres. With much more the edges of the shade would have the steps of the picture. */
const BELOW = 6;
/** Numbers in the picture are finest close to 0. So its heights are counted from a level near the camera, which is a multiple of so many metres. */
const LEVELS = 32;

/**
 * `landShade(place, towards)`: the height above which a place on the map is in the sun as far as the land close by goes, and how many metres above and below that the edge is
 * soft. Needs `landHeight(place)`.
 */
export const LAND_SHADE_GLSL = /* glsl */ `
vec2 landShade(vec2 place, vec3 towards) {
  float level = max(length(towards.xz), 1e-6);
  vec2 way = towards.xz / level;
  float climb = towards.y / level;
  vec2 best = vec2(landHeight(place) - ${BELOW.toFixed(1)}, ${SOFT.least.toFixed(2)});
  float t = ${MARCH.from.toFixed(1)};
  for (int k = 0; k < ${MARCH.steps}; k++) {
    float above = landHeight(place + way * t) - t * climb;
    if (above > best.x) best = vec2(above, ${SOFT.least.toFixed(2)} + ${SOFT.more.toFixed(4)} * t);
    t *= ${MARCH.longer.toFixed(2)};
  }
  return best;
}`;

const fragmentShader = /* glsl */ `
uniform highp sampler2D heights; // four neighbours in each pixel, going round and round
uniform vec3 towards; // to the sun or the moon
uniform float level;
float heightAt(ivec2 at) {
  at &= ${SIZE - 1};
  return texelFetch(heights, ivec2(at.x >> 2, at.y), 0)[at.x & 3];
}
float landHeight(vec2 place) {
  vec2 at = place / ${STEP.toFixed(1)}, low = floor(at), f = at - low;
  ivec2 k = ivec2(low);
  return mix(mix(heightAt(k), heightAt(k + ivec2(1, 0)), f.x), mix(heightAt(k + ivec2(0, 1)), heightAt(k + 1), f.x), f.y);
}
${LAND_SHADE_GLSL}
${PLACE_GLSL}
void main() {
  vec2 shade = landShade(placeHere(), towards);
  gl_FragColor = vec4(shade.x - level, shade.y, 0.0, 1.0);
}`;

/** The heights that a row or a column of a picture stands for that goes round and round: `k` is its number, and `at` the place of the eye, in steps. */
const nearest = (k: number, at: number): number => k + SIZE * Math.round((at - k) / SIZE);

export class LandShade {
  /** Metres above the sea, row by row. */
  private readonly heights = new Float32Array(SIZE * SIZE);
  private readonly texture = new THREE.DataTexture(this.heights, SIZE / 4, SIZE, THREE.RGBAFormat, THREE.FloatType);
  private readonly painter: Painter;
  private readonly strips = new Strips(STRIPS);
  private readonly eye = new THREE.Vector2(Infinity, 0);
  /** For each row how many steps south it lies on the map, and its first column that is known, steps to the east. NaN if it has to be looked up again. */
  private readonly known = new Float64Array(2 * SIZE).fill(NaN);
  /** The next row whose turn it is. */
  private next = 0;
  private level = NaN;
  /** Where the eye was when strips were painted last, and how many more of them have to be painted by now because it has come so far since. */
  private readonly paintedAt = new THREE.Vector2(Infinity, 0);
  private due = 0;
  /** Nothing of the picture is right any more. */
  private outdated = true;
  /** None of the heights that the graphics card has is right any more. */
  private elsewhere = true;
  private readonly off: () => void;

  /** `towards` is the direction to the main light. */
  constructor(private readonly section: Pick<MapSection, 'finestTile' | 'manifest' | 'events'>, towards: THREE.Vector3, private readonly overhead: Overhead) {
    this.painter = new Painter('LandShade', {
      heights: { value: this.texture }, towards: { value: towards }, level: { value: 0 },
      middle: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2(overhead.size, PERIOD.land / overhead.size) },
    }, fragmentShader);
    this.off = section.events.on('add', (tile) => this.forget(tile));
  }

  /**
   * Call it in every frame, before the shaders get the numbers that they share: the level belongs to them, and has to go out together with a picture that is counted from it. `eye` is a map
   * position.
   */
  follow(eye: { x: number; z: number }): void {
    const way = Math.hypot(eye.x - this.eye.x, eye.z - this.eye.y);
    const jumped = !(way < JUMP);
    this.lookFrom(eye);
    this.lookUp(jumped ? SIZE : Math.max(ROWS.frame, Math.ceil(way * ROWS.metre)));
    const ground = this.heightAt(eye.x, eye.z);
    const climbed = !(Math.abs(ground - this.level) < LEVELS);
    if (climbed) this.level = Math.round(ground / LEVELS) * LEVELS;
    this.overhead.level = this.level;
    this.outdated ||= climbed;
    this.elsewhere ||= jumped;
  }

  /**
   * Paints the next strips, so `many` of them, or with Infinity all of it at once. It is more of them if the eye has come so far that they would be too late: at high speed with few frames a second,
   * or where the game went on without painting. After a jump, or when the level is another one, it is all of it anyway.
   */
  paint(gl: THREE.WebGLRenderer, many: number): void {
    const { overhead, painter, strips, eye, paintedAt } = this;
    const { middle, level } = painter.material.uniforms;
    (middle!.value as THREE.Vector2).copy(eye).multiplyScalar(overhead.size / PERIOD.land);
    level!.value = this.level;
    if (this.elsewhere) this.texture.clearUpdateRanges(); // all of them go to it, also if some more were looked up in frames that nobody painted
    this.elsewhere = false;
    this.due += (eye.distanceTo(paintedAt) / SPARE) * STRIPS;
    paintedAt.copy(eye);
    const now = Math.max(many, Math.floor(this.due));
    if (this.outdated || !(now < STRIPS)) {
      strips.all(gl, painter, overhead.target, LAYERS.land);
      this.due = 0;
    } else {
      strips.paint(gl, painter, overhead.target, now, LAYERS.land);
      this.due = Math.max(0, this.due - now);
    }
    this.outdated = false;
  }

  /** Height of the land at a map position close to the eye, metres, as good as the picture knows it. */
  heightAt(x: number, z: number): number {
    const wrap = (v: number) => Math.round(v / STEP) & (SIZE - 1);
    return this.heights[wrap(z) * SIZE + wrap(x)]!;
  }

  /** The place on the map around which it looks at the land. */
  lookFrom({ x, z }: { x: number; z: number }): void {
    this.eye.set(x, z);
  }

  /** Looks up the rows of heights that are not good any more, the next `most` of them. Tells how many there were. */
  lookUp(most: number): number {
    const { known, eye } = this;
    const edge = eye.x / STEP - SIZE / 2;
    const west = Math.floor(edge) + 1; // the first column in reach
    let done = 0;
    for (let k = 0; k < SIZE && done < most; k++, this.next = (this.next + 1) % SIZE) {
      const r = this.next;
      const south = nearest(r, eye.y / STEP);
      const before = known[2 * r] === south ? known[2 * r + 1]! : NaN;
      if (Math.abs(edge - before) < goodFor(r)) continue;
      known[2 * r] = south;
      known[2 * r + 1] = west;
      if (!(Math.abs(west - before) < SIZE)) this.row(r, south, west, west + SIZE);
      else if (west > before) this.row(r, south, before + SIZE, west + SIZE);
      else this.row(r, south, west, before);
      done++;
    }
    return done;
  }

  /** Land has arrived: what was known of it has to be looked up again. */
  private forget({ z0, size }: TileData): void {
    for (let r = 0; r < SIZE; r++) {
      const z = this.known[2 * r]! * STEP;
      if (z >= z0 && z <= z0 + size) this.known[2 * r] = NaN;
    }
  }

  /** Looks up a part of a row: the columns from one number of steps to the east up to another. */
  private row(r: number, south: number, from: number, to: number): void {
    const { heights, section, texture } = this;
    const { cells } = section.manifest.terrain;
    const wide = cells + 3; // tiles have a border of one height
    const z = south * STEP;
    let end = -Infinity; // of the tile that it is in
    let tile: TileData | undefined;
    for (let c = from; c < to; c++) {
      const x = c * STEP;
      const o = r * SIZE + (c & (SIZE - 1));
      if (x >= end) {
        tile = section.finestTile(x, z);
        const size = tile?.size ?? cells;
        end = (Math.floor(x / size) + 1) * size;
      }
      if (!tile) {
        heights[o] = 0;
        continue;
      }
      const [u, v] = [(x - tile.x0) / tile.spacing, (z - tile.z0) / tile.spacing];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const h = tile.heights;
      const k = (j + 1) * wide + i + 1;
      const top = h[k]! + (h[k + 1]! - h[k]!) * (u - i);
      const bottom = h[k + wide]! + (h[k + wide + 1]! - h[k + wide]!) * (u - i);
      heights[o] = Math.max(0, top + (bottom - top) * (v - j)); // the sea is level
    }
    // four heights are one pixel, and the row goes round
    const [first, last] = to - from > SIZE - 4 ? [0, SIZE - 1] : [from & (SIZE - 4), ((to - 1) & (SIZE - 1)) | 3];
    if (first <= last) texture.addUpdateRange(r * SIZE + first, last + 1 - first);
    else for (const [a, b] of [[first, SIZE], [0, last + 1]] as const) texture.addUpdateRange(r * SIZE + a, b - a);
    texture.needsUpdate = true;
  }

  dispose(): void {
    this.off();
    this.painter.dispose();
    this.texture.dispose();
  }
}
