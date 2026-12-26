/**
 * The land for miles around, one height every 64 metres. It is there from the start, for the whole section. Two things go by it: hills that stand between a place and the
 * low sun, further away than shadow pictures reach (ShadeMap), and clouds, which like to stand over hills (clouds.glsl.ts).
 */
import * as THREE from 'three';
import { clamp, smoothstep } from '../../core/math';
import type { MapSection } from '../../map/MapSection';

/**
 * How a line of sight towards the sun is followed: from so many metres on, each step a little longer than the one before. What is nearer than that is up to the shadow
 * pictures, and to the slope of the ground itself. Shaders do the same (HILL_SHADE_GLSL).
 */
const MARCH = { from: 160, longer: 1.09, steps: 48 };
/** The earth is round: over the square of a distance in metres the land sinks by so much. The air bends light round it a little, which is in the number. */
const ROUND = 6.8e-8;
/** Edges of the shade of hills are soft over half the width of the sun, and over what 64 metres leave out: metres up and down, and per metre of distance. */
const SOFT = { least: 5, more: 0.006 };

export class Hills {
  constructor(
    /** Map position of the first height, and the way from one to the next, metres. */
    readonly x0: number, readonly z0: number, readonly step: number,
    /** Heights from west to east and from north to south. */
    readonly columns: number, readonly rows: number, readonly heights: Float32Array,
  ) {}

  /** From the coarsest tiles, which cover the whole section. The sea counts as level. */
  static of(section: MapSection): Hills {
    const { cells, levels } = section.manifest.terrain;
    const level = levels - 1;
    const step = 2 ** level;
    const tiles = [...section.refs.values()].filter(([l]) => l === level);
    const [i0, j0] = [1, 2].map((k) => Math.min(...tiles.map((t) => t[k]!))) as [number, number];
    const [i1, j1] = [1, 2].map((k) => Math.max(...tiles.map((t) => t[k]!))) as [number, number];
    const columns = (i1 - i0 + 1) * cells + 1;
    const rows = (j1 - j0 + 1) * cells + 1;
    const heights = new Float32Array(columns * rows);
    for (const [, i, j] of tiles) {
      const tile = section.tile(level, i, j);
      if (!tile) continue;
      for (let r = 0; r <= cells; r++) {
        for (let c = 0; c <= cells; c++) heights[((j - j0) * cells + r) * columns + (i - i0) * cells + c] = Math.max(0, tile.heights[(r + 1) * (cells + 3) + c + 1]!);
      }
    }
    return new Hills(i0 * cells * step, j0 * cells * step, step, columns, rows, heights);
  }

  /** Height of the land at a map position, metres. Beyond the edge it goes on as it is there. */
  height(x: number, z: number): number {
    const { columns, rows, heights } = this;
    const u = clamp((x - this.x0) / this.step, 0, columns - 1.001);
    const v = clamp((z - this.z0) / this.step, 0, rows - 1.001);
    const [c, r] = [Math.floor(u), Math.floor(v)];
    const k = r * columns + c;
    const top = heights[k]! + (heights[k + 1]! - heights[k]!) * (u - c);
    const bottom = heights[k + columns]! + (heights[k + columns + 1]! - heights[k + columns]!) * (u - c);
    return top + (bottom - top) * (v - r);
  }

  /** Share of the sun, 0 to 1, that hills further away let through to a map position at height `y`. `towards` points to the sun. */
  reaches(x: number, y: number, z: number, towards: { x: number; y: number; z: number }): number {
    const flat = Math.max(1e-6, Math.hypot(towards.x, towards.z));
    const [ex, ez, climb] = [towards.x / flat, towards.z / flat, towards.y / flat];
    let [high, soft] = [-Infinity, 0];
    for (let k = 0, t = MARCH.from; k < MARCH.steps; k++, t *= MARCH.longer) {
      const above = this.height(x + ex * t, z + ez * t) - t * (climb + t * ROUND);
      if (above > high) [high, soft] = [above, SOFT.least + SOFT.more * t];
    }
    return smoothstep(high - soft, high + soft, y);
  }

  /** The same heights for shaders, with smaller pictures for averages over miles. */
  texture(): THREE.DataTexture {
    const half = Uint16Array.from(this.heights, THREE.DataUtils.toHalfFloat);
    const t = new THREE.DataTexture(half, this.columns, this.rows, THREE.RedFormat, THREE.HalfFloatType);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }

  /** For shaders: what turns a map position into one on that texture, as offset and scale. */
  frame(): THREE.Vector4 {
    const { columns, rows, step } = this;
    return new THREE.Vector4(-this.x0 + step / 2, -this.z0 + step / 2, 1 / (columns * step), 1 / (rows * step));
  }
}

/**
 * `hillHeight(place, blur)`: height of the land at a map position, averaged over 64 metres times two to the power of blur.
 * `hillShade(place, towards)`: the height above which that place is in the sun, and how many metres above and below that the edge is soft.
 */
export const HILL_SHADE_GLSL = /* glsl */ `
uniform sampler2D hillMap;
uniform vec4 hillFrame;
float hillHeight(vec2 place, float blur) { return textureLod(hillMap, (place + hillFrame.xy) * hillFrame.zw, blur).r; }
vec2 hillShade(vec2 place, vec3 towards) {
  float level = max(length(towards.xz), 1e-6);
  vec2 way = towards.xz / level;
  float climb = towards.y / level;
  vec2 best = vec2(-1e5, 0.0);
  float t = ${MARCH.from.toFixed(1)};
  for (int k = 0; k < ${MARCH.steps}; k++) {
    float above = hillHeight(place + way * t, 0.0) - t * (climb + t * ${ROUND.toExponential(2)});
    if (above > best.x) best = vec2(above, ${SOFT.least.toFixed(1)} + ${SOFT.more.toFixed(4)} * t);
    t *= ${MARCH.longer.toFixed(3)};
  }
  return best;
}`;
