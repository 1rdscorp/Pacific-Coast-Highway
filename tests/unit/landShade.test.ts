/** The shade of the land close by, which Low has in place of shadow pictures: the real text of its shader against single rays of light over the finest heights of the map. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { seen, sunAt } from '../../src/conditions/sunPath';
import { Emitter } from '../../src/core/events';
import type { MapSection, TileData } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { sharedNumbers } from '../../src/render/sharedNumbers';
import { LAND_SHADE_GLSL, LandShade } from '../../src/world/atmosphere/LandShade';
import { Overhead, PERIOD } from '../../src/world/atmosphere/overhead';
import { LAND_REACH } from '../../src/world/atmosphere/ShadeMap';
import { finestTerrain, hasMap, loadRoad, manifest, SPOT } from './helpers';
import { functionsOf, type Value } from './runShader';

const CELLS = manifest().terrain.cells;
type Place = readonly [x: number, z: number];
type Heights = (x: number, z: number) => number;

/** The picture's idea of the land around a place, once every row of it has been looked up. */
function pictureOf(finestTile: (x: number, z: number) => TileData | undefined, eye: { x: number; z: number }) {
  const events = new Emitter<{ add: TileData; remove: TileData }>();
  const shade = new LandShade({ finestTile, manifest: { terrain: { cells: CELLS } }, events } as unknown as MapSection, new THREE.Vector3(), new Overhead(256, true));
  shade.lookFrom(eye);
  shade.lookUp(512);
  return { shade, events };
}
/** Between the heights of the picture, as the shader reads them. */
const between = (at: Heights): Heights => (x, z) => {
  const [i, j] = [Math.floor(x / 2) * 2, Math.floor(z / 2) * 2];
  const [u, v] = [(x - i) / 2, (z - j) / 2];
  const row = (n: number) => at(i, n) * (1 - u) + at(i + 2, n) * u;
  return row(j) * (1 - v) + row(j + 2) * v;
};
/** Height above which a place is in the sun, and how soft that is. */
const edgeOver = (height: Heights) => {
  const { landShade } = functionsOf(LAND_SHADE_GLSL, { landHeight: (p) => height(...p as [number, number]) });
  return ([x, z]: Place, towards: THREE.Vector3Like) => landShade!([x, z], [towards.x, towards.y, towards.z] as Value) as [edge: number, soft: number];
};
const up = (degrees: number, east = 1) => ({ x: east * Math.cos((degrees * Math.PI) / 180), y: Math.sin((degrees * Math.PI) / 180), z: 0 });

describe('the shade of a wall', () => {
  /** 6 m high and 20 m thick, from x = 10 on. */
  const edge = edgeOver((x) => (x > 10 && x < 30 ? 6 : 0));

  it('reaches as far and as high as the sun says', () => {
    for (const degrees of [5, 12, 30]) {
      const falls = Math.tan((degrees * Math.PI) / 180);
      for (const away of [2, 6, 11, 18, 40]) {
        const [high] = edge([10 - away, 3], up(degrees));
        // between two steps along the way to the sun it may miss the brink; and right in front of a place the level ground is all there is
        const [most, least] = [6 - away * falls, 6 - (1.3 * away + 2) * falls].map((v) => Math.max(v, -2 * falls)) as [number, number];
        expect(high, `${away} m from it, the sun ${degrees} degrees high`).toBeLessThanOrEqual(most + 1e-6);
        expect(high, `${away} m from it, the sun ${degrees} degrees high`).toBeGreaterThanOrEqual(least - 1e-6);
      }
    }
  });

  it('is on its other side when the sun is there, and level ground shades nothing', () => {
    expect(edge([4, 3], up(5, -1))[0]).toBeLessThan(-0.1);
    expect(edge([-300, 0], up(5))[0]).toBeLessThan(-0.1);
    const [high, soft] = edge([-300, 0], up(2));
    expect(high + soft, 'the sun is nearly down').toBeLessThanOrEqual(0.05);
  });
});

describe.skipIf(!hasMap)('the land beside the road', () => {
  let road: RoadPath;
  let tile: (x: number, z: number) => TileData | undefined;
  let height: Heights;
  beforeAll(async () => {
    road = await loadRoad();
    const land = await finestTerrain();
    tile = (x, z) => { const t = land.tile(0, Math.floor(x / CELLS), Math.floor(z / CELLS)); return t && Object.assign(t, { size: CELLS }); };
    height = (x, z) => {
      const t = tile(x, z);
      if (!t) return 0;
      const [u, v] = [x - t.x0, z - t.z0];
      const [c, r] = [Math.floor(u), Math.floor(v)];
      const at = (i: number, j: number) => t.heights[(j + 1) * (CELLS + 3) + i + 1]!;
      return (at(c, r) * (1 - u + c) + at(c + 1, r) * (u - c)) * (1 - v + r) + (at(c, r + 1) * (1 - u + c) + at(c + 1, r + 1) * (u - c)) * (v - r);
    };
  });

  /** How far the picture's idea of the land is off at most, up to so many metres from the eye on both axes. */
  const wrong = (shade: LandShade, eye: { x: number; z: number }, reach: number) => {
    let most = 0;
    for (let dx = -reach; dx <= reach; dx += 26) for (let dz = -reach; dz <= reach; dz += 26) {
      const [x, z] = [2 * Math.round((eye.x + dx) / 2), 2 * Math.round((eye.z + dz) / 2)];
      most = Math.max(most, Math.abs(shade.heightAt(x, z) - Math.max(0, height(x, z))));
    }
    return most;
  };

  it('is known around the eye, wherever that goes, and anew when more of the map arrives', () => {
    const [here, there] = [road.at(1500), road.at(1620)];
    const { shade, events } = pictureOf(tile, here);
    expect(wrong(shade, here, 200)).toBeLessThan(1e-3);
    shade.lookFrom(there);
    shade.lookUp(512);
    expect(wrong(shade, there, 200)).toBeLessThan(1e-3);
    expect(shade.lookUp(512), 'all of it is known').toBe(0);
    events.emit('add', tile(there.x, there.z)!);
    expect(shade.lookUp(512), 'the rows of one tile').toBeGreaterThan(CELLS / 2 - 2);
    expect(shade.lookUp(512)).toBe(0);
    shade.dispose();
  });

  it('is looked up only where it comes into reach: a few rows for every car length', () => {
    const { shade } = pictureOf(tile, road.at(1500));
    const { heights, texture } = shade as unknown as { heights: Float32Array; texture: THREE.DataTexture };
    const onTheCard = heights.slice();
    texture.clearUpdateRanges();
    let [rows, sent] = [0, 0];
    for (let s = 1500; s < 2500; s += 0.6) { // 80 mph, 60 frames a second
      shade.lookFrom(road.at(s));
      const now = shade.lookUp(16);
      expect(now, `at ${s.toFixed(0)} m`).toBeLessThan(16); // none is left waiting
      rows += now;
      for (const { start, count } of texture.updateRanges) { // as three.js hands them on: whole pixels, each in one row
        const [first, pixels] = [Math.floor(start / 4), Math.ceil(count / 4)];
        expect(Math.floor(first / 128)).toBe(Math.floor((first + pixels - 1) / 128));
        onTheCard.set(heights.subarray(4 * first, 4 * (first + pixels)), 4 * first);
        sent += 4 * pixels;
      }
      texture.clearUpdateRanges();
    }
    expect(rows / 1000, 'rows for a metre of road').toBeLessThan(6);
    expect(sent / 1000, 'heights for a metre of road').toBeLessThan(500);
    expect(onTheCard.every((height, k) => height === heights[k]), 'the card has them all').toBe(true);
    shade.dispose();
  });

  it('gets to the graphics card as a whole after a jump, also when nobody paints the first frames there', () => {
    const { shade } = pictureOf(tile, road.at(1500));
    const { heights, texture } = shade as unknown as { heights: Float32Array; texture: THREE.DataTexture };
    const card = new Float32Array(heights.length);
    const gl = {
      getRenderTarget: () => null, setRenderTarget: () => {},
      render: () => { // as three.js does it: without any range it hands on everything
        for (const { start, count } of texture.updateRanges.length ? texture.updateRanges : [{ start: 0, count: heights.length }]) card.set(heights.subarray(start, start + count), start);
        texture.clearUpdateRanges();
      },
    } as unknown as THREE.WebGLRenderer;
    const wrong = () => heights.reduce((sum, height, k) => sum + Number(Math.abs(height - card[k]!) > 1), 0);
    for (const [s, unpainted] of [[1500, 0], [9300, 0], [3000, 1], [13000, 12]] as const) {
      for (let k = 0; k <= unpainted; k++) shade.follow(road.at(s + 3 * k));
      shade.paint(gl, 1);
      expect(wrong(), `heights of another place at ${s} m, after ${unpainted} frames without a picture`).toBe(0);
    }
    shade.dispose();
  });

  it.each([30, 10])('is known as far as shade comes from at 100 mph and %i frames a second, and nobody looks at it again while the eye stands still', (frames) => {
    const { shade } = pictureOf(tile, road.at(1000));
    const step = 44.7 / frames;
    let most = 0;
    for (let s = 1000; s <= 2200; s += step) {
      shade.follow(road.at(s));
      if (s % 40 < step) most = Math.max(most, wrong(shade, road.at(s), 430));
    }
    expect(most).toBeLessThan(1e-3);
    shade.follow(road.at(2200));
    const looks = vi.spyOn(shade, 'row' as never);
    for (let k = 0; k < 10; k++) shade.follow(road.at(2200));
    expect(looks).not.toHaveBeenCalled();
    shade.dispose();
  });

  /** A card that notes for every row of the picture from where it has been painted last. */
  const cardThatNotes = (shade: LandShade) => {
    const { overhead: { target, size } } = shade as unknown as { overhead: Overhead };
    const from = Array.from({ length: size }, () => new THREE.Vector2(Infinity, 0));
    const gl = {
      getRenderTarget: () => null, setRenderTarget: () => {},
      render: (scene: THREE.Scene) => {
        const { material } = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
        const at = (material.uniforms.middle!.value as THREE.Vector2).clone().multiplyScalar(PERIOD.land / size);
        const [first, rows] = target.scissorTest ? [target.scissor.y, target.scissor.w] : [0, size];
        for (let k = first; k < first + rows; k++) from[k] = at;
      },
    } as unknown as THREE.WebGLRenderer;
    return { gl, off: ({ x, z }: { x: number; z: number }) => Math.max(...from.map((at) => Math.max(Math.abs(at.x - x), Math.abs(at.y - z)))) };
  };

  it.each([['60 frames a second', 60, 0], ['8 frames a second', 8, 0], ['60 frames a second, of which none is painted for 20 seconds', 60, 1200]])('shows nowhere the shade of another place at 110 mph and %s', (_, frames, unpainted) => {
    const { shade } = pictureOf(tile, road.at(1000));
    const { gl, off } = cardThatNotes(shade);
    for (let k = 0, s = 1000; s < 2800; k++, s += 49 / frames) {
      shade.follow(road.at(s));
      if (k > 300 && k < 300 + unpainted) continue;
      shade.paint(gl, k % 4 ? 0 : 4); // as the atmosphere asks for it
      // the picture goes round: what is in it for a place at the edge of its reach stands for that place only as long as the eye has not come further than this
      expect(off(road.at(s)), `at ${s.toFixed(0)} m`).toBeLessThan(PERIOD.land / 2 - LAND_REACH + 49 / frames);
    }
    shade.dispose();
  });

  it('is painted anew in the frame in which its heights are counted from another level, and the shaders know that level by then', () => {
    const { shade } = pictureOf(tile, road.at(12000));
    const { target } = (shade as unknown as { overhead: Overhead }).overhead;
    const painted: { level: number; whole: boolean }[] = [];
    const gl = {
      getRenderTarget: () => null, setRenderTarget: () => {},
      render: (scene: THREE.Scene) => {
        const { material } = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
        painted.push({ level: material.uniforms.level!.value as number, whole: !target.scissorTest });
      },
    } as unknown as THREE.WebGLRenderer;
    const levels = new Set<number>();
    let before = NaN;
    for (let s = 12000; s < 17000; s += 5) {
      shade.follow(road.at(s));
      const told = sharedNumbers.overheadFrame[2]!; // the renderer hands them over now
      shade.paint(gl, 1);
      expect(sharedNumbers.overheadFrame[2]).toBe(told);
      expect(painted.at(-1), `at ${s} m`).toEqual({ level: told, whole: told !== before });
      levels.add((before = told));
    }
    expect(levels.size).toBeGreaterThan(3);
    shade.dispose();
  });

  it('shades the road, its sides and the rock in the cuts as single rays of light do', () => {
    let [same, all, dark] = [0, 0, 0];
    for (const [s, hours] of [[1500, 19.8], [1500, 17], [9322, 17], [9322, 19.2], [4000, 9]] as const) {
      const sun = seen(sunAt(SPOT, hours));
      const flat = Math.hypot(sun.x, sun.z);
      const middle = road.at(s);
      const { shade } = pictureOf(tile, middle);
      const edge = edgeOver(between((x, z) => shade.heightAt(x, z)));
      for (let ahead = -20; ahead <= 40; ahead += 6) for (let d = -21; d <= 21; d += 3) {
        const { x, z } = road.offset(s + ahead, d);
        // the road itself lies above the trench that the map has under it
        const y = (Math.abs(d) < road.edge(s + ahead, d) ? road.height(s + ahead, d) : height(x, z)) + 0.15;
        let lit = true;
        for (let t = 0.5; t < 160 && lit; t += 0.5) lit = height(x + (sun.x / flat) * t, z + (sun.z / flat) * t) < y + (sun.y / flat) * t;
        all++;
        dark += Number(!lit);
        same += Number(y > edge([x, z], sun)[0] === lit);
      }
      shade.dispose();
    }
    expect(dark / all).toBeGreaterThan(0.25);
    expect(dark / all).toBeLessThan(0.75);
    expect(same / all, `of ${all} places, ${dark} of them in the shade`).toBeGreaterThan(0.92);
  });
});
