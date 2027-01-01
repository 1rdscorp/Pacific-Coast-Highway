/** Falling rain, splashes, and what stands in their way. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Conditions } from '../../src/conditions/Conditions';
import { gust, shower } from '../../src/conditions/gusts';
import { GRAPHICS } from '../../src/config/graphics';
import { FloatingOrigin } from '../../src/core/origin';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import { LandView } from '../../src/render/LandView';
import { WetGlass } from '../../src/render/WetGlass';
import { topSide } from '../../src/vehicles/topSide';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { APART, GroundPatch, PLACES } from '../../src/world/weather/GroundPatch';
import { Rain } from '../../src/world/weather/Rain';
import { FALLS } from '../../src/world/weather/rainShader';
import { deckAbove } from '../../src/world/weather/shelter';
import { readModel } from './cabinModel';

const DT = 1 / 60;

describe('gusts', () => {
  const seconds = Array.from({ length: 4000 }, (_, k) => k * 0.25);
  it.each([['wind', gust, 0.2, 1.8], ['rain', shower, 0.55, 1.45]] as const)('of %s are now stronger and now weaker than the average, and never change all at once', (_, strength, least, most) => {
    const all = seconds.map(strength);
    expect(all.reduce((a, b) => a + b) / all.length).toBeCloseTo(1, 1);
    expect(Math.min(...all)).toBeGreaterThan(least);
    expect(Math.max(...all)).toBeLessThan(most);
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.5);
    for (let t = 0; t < 60; t += DT) expect(Math.abs(strength(t + DT) - strength(t))).toBeLessThan(0.02);
  });
});

describe('falling rain', () => {
  const make = (rain: number, bridge: { height: number } | null = null) => {
    const origin = new FloatingOrigin();
    const road = {
      locate: () => (bridge ? { s: 100, d: 0 } : null), isBridge: () => true, edge: () => 5, height: () => bridge!.height, at: () => ({ x: 0, z: 0, tx: 0, tz: 1 }),
    };
    const ctx = {
      scene: new THREE.Scene(), origin, graphics: GRAPHICS.high, conditions: { now: { rain, wind: [2, -4] } }, atmosphere: { skylight: new THREE.Color(1, 1, 1) },
      gl: { domElement: { height: 1080 } }, section: { road },
    } as unknown as WorldContext;
    const part = new Rain(ctx, () => null);
    const camera = new THREE.PerspectiveCamera(60, 1.8);
    let time = 0;
    const step = (x: number, y: number, z: number, count = 1) => {
      for (let k = 0; k < count; k++) {
        time += DT;
        camera.position.set(origin.toLocalX(x), y, origin.toLocalZ(z));
        part.update({ camera, x, y, z, dt: DT, time, behind: null, clearing: false } as unknown as ViewInfo);
      }
    };
    return { ctx, part, step, origin, uniforms: part.mesh.material.uniforms };
  };

  it('is not there in dry weather, once its shader is ready, and is the denser the harder it rains', () => {
    const { ctx, part, step } = make(0);
    step(0, 2, 0, 5);
    expect(part.mesh.visible).toBe(false);
    const counts = [0.3, 1.5, 6].map((rain) => {
      ctx.conditions.now.rain = rain;
      step(0, 2, 0);
      expect(part.mesh.visible).toBe(true);
      return part.mesh.geometry.instanceCount;
    });
    expect(counts[0]).toBeGreaterThan(100);
    expect(counts[1]).toBeGreaterThan(1.5 * counts[0]!);
    expect(counts[2]).toBeGreaterThan(1.5 * counts[1]!);
  });

  it('falls, and leans with the wind and against the way of whoever drives', () => {
    const { step, uniforms } = make(6);
    step(0, 2, 0, 30);
    const falls = uniforms.falls!.value as THREE.Vector3[];
    falls.forEach((fall, k) => {
      expect(fall.y).toBe(-FALLS[k]!);
      expect(fall.z).toBeLessThan(0); // the wind blows to the north
      expect(Math.hypot(fall.x, fall.z)).toBeLessThan(9);
    });
    for (let k = 1; k <= 60; k++) step(0, 2, k * 25 * DT);
    expect((uniforms.eyeMoves!.value as THREE.Vector3).z).toBeCloseTo(25, 0);
    step(0, 2, 5000); // somewhere else: that was no way that one drives
    expect((uniforms.eyeMoves!.value as THREE.Vector3).length()).toBe(0);
  });

  it('goes on without a jump when the origin of the scene moves', () => {
    const { step, uniforms, origin } = make(6);
    step(0, 2, 0, 10);
    const [box] = uniforms.box!.value as THREE.Vector3[];
    /** Where the first kind of drops is on the map, within its box. */
    const onMap = () => {
      const { x, z } = (uniforms.gone!.value as THREE.Vector3[])[0]!;
      const within = (v: number, size: number) => ((v % size) + size) % size;
      return [within(x + origin.x, box!.x), within(z + origin.z, box!.z)];
    };
    const before = onMap();
    origin.focus(3000, -7000, true);
    step(0, 2, 0);
    const after = onMap();
    before.forEach((v, k) => {
      const moved = Math.abs(after[k]! - v);
      expect(Math.min(moved, box!.x - moved)).toBeLessThan(0.3); // what a drop drifts in one frame
    });
  });

  it('does not get under a bridge, but falls on its deck', () => {
    const { step, uniforms } = make(6, { height: 50 });
    step(0, 52, 0);
    expect(uniforms.wallCount!.value).toBe(0);
    step(0, 20, 0);
    expect(uniforms.wallCount!.value).toBe(3);
    const walls = (uniforms.walls!.value as THREE.Vector4[]).slice(0, 3);
    const dry = (x: number, y: number) => walls.every(({ x: a, y: b, w }) => a * x + b * y < w);
    expect(dry(0, 20)).toBe(true);
    expect(dry(0, 51)).toBe(false);
    expect(dry(4.5, 20)).toBe(false); // the wind blows a little of it in
    expect(dry(-8, 20)).toBe(false);
  });
});

describe('the windows of a vehicle under a bridge', () => {
  it('get no more rain while there is a deck above them', () => {
    const vehicle = { object: new THREE.Group(), bodies: [{ rigid: { linvel: () => ({ x: 0, y: 0, z: 0 }) } }], speed: 0 } as unknown as Vehicle;
    const glass = new WetGlass(GRAPHICS.high, new LandView());
    glass.carry(vehicle);
    const falls = () => (glass as unknown as { rain: number }).rain;
    const conditions = { now: { rain: 6 }, jumps: 0 } as unknown as Conditions;
    glass.follow(DT, conditions, false);
    expect(falls()).toBeGreaterThan(2);
    glass.follow(DT, conditions, true);
    expect(falls()).toBe(0);
    glass.follow(DT, conditions, false);
    expect(falls()).toBeGreaterThan(2);
  });

  it('are under a deck only within its edges and well below it', () => {
    const road = { locate: (x: number) => ({ s: 100, d: x }), isBridge: () => true, edge: () => 5, height: () => 50 } as unknown as RoadPath;
    expect(deckAbove(road, 0, 20, 0)).toEqual({ s: 100, height: 50 });
    expect(deckAbove(road, 6, 20, 0)).toBeNull();
    expect(deckAbove(road, 0, 51, 0)).toBeNull();
    expect(deckAbove({ ...road, isBridge: () => false } as unknown as RoadPath, 0, 20, 0)).toBeNull();
    expect(deckAbove({ ...road, locate: () => null } as unknown as RoadPath, 0, 20, 0)).toBeNull();
  });
});

describe('the ground that drops splash on', () => {
  /** A slope with a road on it from north to south, a bridge over it for z above 40, and a creek with a foot of water between 5 and 6.5 metres beside the middle of the road. */
  const ground = {
    section: { road: { isBridge: (s: number) => s > 40, edge: () => 5 } },
    sample: (x: number, z: number) => ({ height: 10 + 0.1 * x, ny: 1, surface: Math.abs(x) < 4 ? 'asphalt' : 'grass', bridge: false, s: z, d: x, water: x > 5 && x < 6.5 ? 0.3 : 0 }),
  } as unknown as Ground;
  const read = ({ texture }: GroundPatch, i: number, j: number) => {
    const mod = (v: number) => ((v % PLACES) + PLACES) % PLACES;
    return [...(texture.image.data as Float32Array).subarray(4 * (mod(j) * PLACES + mod(i)), 4 * (mod(j) * PLACES + mod(i)) + 2)];
  };

  it('is known all around the camera after some frames, wherever that goes', () => {
    const patch = new GroundPatch(ground);
    for (const [x, z] of [[0, 0], [3, 7], [-20, 25], [400, -300]] as const) {
      for (let k = 0; k < 12; k++) patch.follow(x, z, 12);
      for (const [dx, dz] of [[0, 0], [12, 12], [-14, 3], [9, -15]] as const) {
        const [i, j] = [Math.round((x + dx) / APART), Math.round((z + dz) / APART)];
        expect(read(patch, i, j)[0]).toBeCloseTo(10 + 0.1 * i * APART, 3);
      }
    }
  });

  it('is measured bit by bit, and not again while nobody moves', () => {
    const patch = new GroundPatch(ground);
    let asked = 0;
    const { sample } = ground;
    ground.sample = (...at: Parameters<Ground['sample']>) => {
      asked++;
      return sample(...at);
    };
    patch.follow(0, 0, 12);
    expect(asked).toBeLessThanOrEqual(160);
    for (let k = 0; k < 20; k++) patch.follow(0, 0, 12);
    expect(asked).toBe(PLACES * PLACES);
    ground.sample = sample;
  });

  it('is the water where a creek runs', () => {
    const patch = new GroundPatch(ground);
    for (let k = 0; k < 12; k++) patch.follow(0, 0, 12);
    const i = Math.round(5.6 / APART);
    expect(read(patch, i, 0)[0]).toBeCloseTo(10.3 + 0.1 * i * APART, 3);
    expect(read(patch, i, 0)[1]).toBeGreaterThan(0.5);
  });

  it('has splashes on asphalt, none in the grass, and none under the bridge', () => {
    const patch = new GroundPatch(ground);
    for (let k = 0; k < 12; k++) patch.follow(0, 36, 12);
    expect(read(patch, 0, 36)[1]).toBe(1);
    expect(read(patch, 12, 36)[1]).toBe(0);
    expect(read(patch, 0, Math.ceil(45 / APART))[1]).toBe(0);
  });
});

describe('the top side of a vehicle', () => {
  it('is its hood, its roof and its trunk, and nothing that lies under them', async () => {
    const model = await readModel('sedan');
    const places = topSide(model, 256);
    const all = Array.from({ length: places.length / 3 }, (_, k) => [...places.subarray(3 * k, 3 * k + 3)] as [number, number, number]);
    expect(all.length).toBe(256);
    const [hood, roof, trunk] = [all.filter(([, , z]) => z > 1.1), all.filter(([, y]) => y > 1.3), all.filter(([, , z]) => z < -1.9)];
    for (const part of [hood, roof, trunk]) expect(part.length).toBeGreaterThan(20);
    for (const [, y] of all) expect(y).toBeGreaterThan(0.6);
    // the seats are under the roof
    for (const [x, y, z] of all) if (Math.abs(x) < 0.4 && Math.abs(z + 0.4) < 0.4) expect(y).toBeGreaterThan(1.38);
  });
});
