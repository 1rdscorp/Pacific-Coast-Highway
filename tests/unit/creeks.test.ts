/** Small creeks: where their water stands, how it runs, how it is drawn, and that nothing grows in it. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import { RoadPath } from '../../src/map/RoadPath';
import { Creek, type WaterHere } from '../../src/map/trail/Creeks';
import type { CreekInfo, Features, RoadChannel } from '../../src/map/types';
import { Newcomers } from '../../src/render/stages';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { Keepout, type RoadSide } from '../../src/world/plants/Keepout';
import { creekRocks } from '../../src/world/trails/creekRocks';
import { Creeks } from '../../src/world/trails/Creeks';
import { CREEK_HEAD } from '../../src/world/trails/creekShader';
import { creekStrip, type Banks } from '../../src/world/trails/creekStrip';
import { functionsOf, type Value } from './runShader';

/** Runs to the east, level for the first 20 m and then down by 1 in 10, 4 m wide. */
const points = Array.from({ length: 41 }, (_, k): CreekInfo['points'][number] => [100 + k, 200, 50 - Math.max(0, k - 20) * 0.1, 4, 0.4]);
const creek = new Creek({ id: 'made-up', points });
const at = (x: number, z: number): WaterHere | null => creek.at(x, z, {} as WaterHere);
/** A bed 0.4 m deep in the middle with banks that rise by 1 in 2. */
const ground = (x: number, z: number): number => 50 - Math.max(0, x - 120) * 0.1 - 0.4 + 0.5 * Math.max(0, Math.abs(z - 200) - 1.2);

/** Corners of the strip, as long as the test wants to look at them. */
function strip(of: Creek, land: Banks): { x: number; y: number; z: number; across: number; deep: number; flow: number[]; banks: number[] }[] {
  const steps = creekStrip(of, { x: 0, z: 0 }, land, []);
  let step = steps.next();
  while (!step.done) step = steps.next();
  const { position, aCreek, aFlow, aBanks } = step.value.attributes;
  const four = (a: typeof aFlow, v: number): number[] => [a!.getX(v), a!.getY(v), a!.getZ(v), a!.getW(v)];
  return Array.from({ length: position!.count }, (_, v) => ({
    x: position!.getX(v), y: position!.getY(v), z: position!.getZ(v), across: aCreek!.getY(v), deep: aCreek!.getZ(v), flow: four(aFlow, v), banks: four(aBanks, v),
  }));
}

describe('a creek', () => {
  it('has water where it runs, at its own height, and none beside it', () => {
    expect(at(110, 201)).toMatchObject({ level: 50, tx: 1, tz: 0 });
    expect(at(130.5, 199)!.level).toBeCloseTo(48.95, 6);
    expect(at(110, 203.5)).toBeNull();
    expect(at(90, 200)).toBeNull();
    expect(creek.beside(110, 205)).toBeCloseTo(Infinity);
    expect(creek.beside(110, 202.5)).toBeCloseTo(0.5, 6);
    expect(creek.near(110, 210, 9)).toBe(true);
    expect(creek.near(110, 210, 7)).toBe(false);
  });

  it('runs faster where it falls, and the clock of its water goes with that', () => {
    expect(at(140, 200)!.speed).toBeGreaterThan(2 * at(110, 200)!.speed);
    expect(creek.time[10]!).toBeGreaterThan(creek.time[40]! - creek.time[30]!);
    for (let k = 1; k < points.length; k++) expect(creek.time[k]!).toBeGreaterThan(creek.time[k - 1]!);
  });

  it('is drawn level from bank to bank, knows its depth, foams where it falls and behind stones, and has no triangles deep under the banks', () => {
    const stone = { x: 110, y: 50, z: 200, size: 0.4 } as never;
    const steps = creekStrip(creek, { x: 120, z: 200 }, { height: ground }, [stone]);
    let step = steps.next();
    while (!step.done) step = steps.next();
    const g = step.value;
    const { position, aCreek, aFlow } = g.attributes as Record<string, { count: number; getX(k: number): number; getY(k: number): number; getZ(k: number): number; getW(k: number): number }>;
    let [foamAbove, foamBelow, steep] = [0, 0, 0];
    for (let v = 0; v < position!.count; v++) {
      const [x, y, z] = [position!.getX(v) + 120, position!.getY(v), position!.getZ(v) + 200];
      expect(y).toBeCloseTo(Math.min(50, 50 - (x - 120) * 0.1), 1);
      if (x > 104 && x < 136) expect(aCreek!.getZ(v)).toBeCloseTo(y - ground(x, z), 5);
      expect([aFlow!.getX(v), aFlow!.getY(v)]).toEqual([1, 0]);
      const foam = aCreek!.getW(v);
      if (x > 110.3 && x < 111) foamBelow = Math.max(foamBelow, foam);
      if (x > 109 && x < 109.7) foamAbove = Math.max(foamAbove, foam);
      if (x > 125 && x < 135 && Math.abs(z - 200) < 1) steep = Math.max(steep, foam);
    }
    expect(foamBelow).toBeGreaterThan(foamAbove + 0.2);
    expect(steep).toBeGreaterThan(0.05);
    const index = g.index!;
    for (let t = 0; t < index.count; t += 3) {
      const deepest = Math.max(...[0, 1, 2].map((c) => aCreek!.getZ(index.getX(t + c))));
      expect(deepest).toBeGreaterThan(-0.45);
    }
    // at both ends it seeps away
    expect(aCreek!.getZ(6)).toBe(0);
    expect(aCreek!.getZ(position!.count - 7)).toBe(0);
  });

  it('reaches the bank of a pool that is wider than it says, and runs down to the ground where there is no bank', () => {
    // to the south the bank lies 3.6 m away, and to the north the ground falls away
    const pool: Banks = { height: (_x, z) => (z > 200 ? 49.8 + 0.2 * Math.max(0, z - 202.6) : 49.8 - 0.3 * Math.max(0, 198 - z)) };
    const corners = strip(new Creek({ id: 'pool', points: points.slice(0, 21) }), pool).filter(({ x }) => x > 104 && x < 116);
    expect(Math.max(...corners.filter(({ deep }) => deep > 0).map(({ across }) => across))).toBeGreaterThan(3);
    for (const { x, y, z, across } of corners) {
      const over = y - pool.height(x, z);
      if (across > 0) expect(y).toBeCloseTo(50, 6);
      // no edge of it hangs in the air, and none stands like a wall
      const out = Math.max(...corners.filter((q) => q.x === x).map((q) => -q.across));
      if (across < 0) expect(over).toBeLessThan(0.36 * (out + across));
    }
    for (let k = 0; k < corners.length; k += 13) for (const end of [corners[k]!, corners[k + 12]!]) expect(end.deep).toBeLessThan(0);
  });

  it('runs down a steep slope as a film that is wide here and narrow there, and not along a straight line', () => {
    const steep = new Creek({ id: 'falls', points: points.map(([x, z], k) => [x, z, 50 - 0.8 * k, 2.4, 0.2]) });
    const slope: Banks = { height: (x) => 49.9 - 0.8 * (x - 100) };
    const wet = strip(steep, slope).filter(({ x, deep }) => x > 105 && x < 135 && deep > 0);
    const rows = [...new Set(wet.map(({ x }) => x))].map((x) => wet.filter((q) => q.x === x).map(({ z }) => z));
    const edges = rows.map((row) => [Math.min(...row), Math.max(...row)] as const);
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
    expect(edges.length).toBeGreaterThan(80);
    expect(spread(edges.map(([a]) => a))).toBeGreaterThan(0.4);
    expect(spread(edges.map(([a, b]) => b - a))).toBeGreaterThan(0.3);
    for (const [a, b] of edges) expect(b - a).toBeLessThan(2.4);
  });

  it('mirrors the sky along a canyon and over the sea, but not through its walls', () => {
    const SKY = [1, 2, 3], LAND = [0.07, 0.07, 0.045];
    // walls to the north and to the south that hide the sky up to 45 degrees, and a view to the east and to the west
    const canyon: Banks = { height: ground, skyline: () => [0, 90, 180, 90, 0, 90, 180, 90] };
    const mirrored = (land: Banks, dir: [number, number, number]): number => {
      const { flow, banks } = strip(creek, land)[13 * 30 + 6]!;
      const { creekLook } = functionsOf(CREEK_HEAD.slice(CREEK_HEAD.indexOf('vec3 creekLook')), { vFlow: flow, vBanks: banks, skyColour: () => SKY } as unknown as Record<string, Value>);
      const [red] = creekLook!(dir, [1, 1, 1]) as [number, number, number];
      return (red - LAND[0]!) / (SKY[0]! - LAND[0]!);
    };
    const up = (x: number, y: number, z: number): [number, number, number] => [x, y, z].map((v) => v / Math.hypot(x, y, z)) as [number, number, number];
    for (const z of [-1, 1]) {
      expect(mirrored(canyon, up(0, 0.5, z))).toBeLessThan(0.05);
      expect(mirrored(canyon, up(0, 2, z))).toBeGreaterThan(0.95);
      expect(mirrored({ height: ground }, up(0, 0.15, z))).toBeGreaterThan(0.95);
    }
    for (const x of [-1, 1]) expect(mirrored(canyon, up(x, 0.3, 0))).toBeGreaterThan(0.9);
  });

  it('has stones in its bed and along its banks, always the same ones, none of them floating, and none on a trail', () => {
    const part = { creek, from: 0, to: points.length };
    const land = (x: number, z: number) => ({ height: ground(x, z), gx: 0, gz: 0 });
    const stones = creekRocks(part, land, []);
    expect(stones.length).toBeGreaterThan(30);
    expect(creekRocks(part, land, [])).toEqual(stones);
    for (const { x, y, z, size, climb } of stones) {
      expect(Math.abs(z - 200)).toBeLessThan(2.6);
      expect(y - 0.6 * size).toBeLessThan(ground(x, z));
      expect(y + 0.6 * size).toBeGreaterThan(ground(x, z));
      expect(climb).toBe(true); // or wheels would go through what stops the body
    }
    const trail = { mayReach: () => true, locate: (x: number, z: number) => ({ s: z, d: x - 115, distance: Math.abs(x - 115) }), edge: () => 2 } as unknown as Byway;
    const beside = creekRocks(part, land, [trail]);
    expect(beside.length).toBeGreaterThan(15);
    for (const { x, size } of beside) {
      expect(Math.abs(x - 115) - size).toBeGreaterThan(2.19);
      if (Math.abs(x - 115) < 3.2) expect(size).toBeLessThan(0.19); // no more than wheels push aside
    }
  });

  it('keeps plants out of its water', () => {
    const channels = Object.fromEntries((['x', 'y', 'z'] as RoadChannel[]).map((c, k) => [c, Float32Array.from({ length: 10 }, (_, i) => (k === 0 ? i * 2 - 5000 : 0))]));
    const none = new Proxy(channels, { get: (all, name: string) => all[name] ?? new Float32Array(10) }) as never;
    const road = new RoadPath(none, 2, 2);
    const features = { guardrails: [], signs: [], buildings: [] } as unknown as Features;
    const [wet, dry] = [new Keepout(road, features, [], [creek]), new Keepout(road, features)];
    for (const keepout of [wet, dry]) keepout.enter(96, 192, 32);
    const allowed = (keepout: Keepout, x: number, z: number) => !!keepout.roadside(x, z, 0.2, {} as RoadSide);
    expect(allowed(dry, 110, 200.5)).toBe(true);
    expect(allowed(wet, 110, 200.5)).toBe(false);
    expect(allowed(wet, 110, 202.1)).toBe(false);
    expect(allowed(wet, 110, 203)).toBe(true);
  });
});

describe('Creeks', () => {
  const world = (creeks: Creek[]) => {
    const scene = new THREE.Scene();
    const section = { creeks, byways: [], trails: {}, manifest: { terrain: { cells: 128 } }, tile: () => ({}), finestTile: () => null };
    const height = ground;
    return { scene, creeks: new Creeks({ root: scene, section, ground: { height, terrain: (x: number, z: number) => ({ height: height(x, z), nx: 0, ny: 1, nz: 0 }) } } as unknown as WorldContext) };
  };
  const shaders = (things: readonly THREE.Object3D[]) => things.filter((o) => ((o as THREE.Mesh).material as THREE.Material).name === 'creek').length;

  it('have their shader asked for with all others at the start, and none when the first creek comes near', () => {
    const { scene, creeks } = world([creek]);
    const newcomers = new Newcomers();
    expect(shaders(newcomers.in(scene).things)).toBe(1);
    expect(scene.children.some(({ visible }) => visible)).toBe(false);
    const far = () => creeks.update({ x: 5000, y: 50, z: 200, time: 0 } as ViewInfo);
    for (let k = 0; k < 60; k++) far();
    expect(scene.getObjectByName('creek')).toBeUndefined();
    for (let k = 0; k < 200; k++) creeks.update({ x: 300, y: 50, z: 200, time: 0 } as ViewInfo);
    expect(scene.getObjectByName('creek')!.visible).toBe(true);
    expect(newcomers.in(scene).things, 'a thing that needs a shader which nobody has asked for').toEqual([]);
    for (let k = 0; k < 60; k++) far();
    expect(scene.getObjectByName('creek')!.visible).toBe(false);
    creeks.dispose();
    expect(scene.children).toEqual([]);
  });

  it('ask for nothing where the map has no creek', () => {
    expect(new Newcomers().in(world([]).scene).things).toEqual([]);
  });
});
