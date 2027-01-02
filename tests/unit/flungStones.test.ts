/** Stones that a spinning tyre throws up: backwards, onto the ground, and gone after a while. */
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Surface } from '../../src/map/types';
import type { TyreContact, Vehicle } from '../../src/vehicles/Vehicle';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import type { Batch } from '../../src/world/rocks/Rocks';
import { FlungStones } from '../../src/world/trails/FlungStones';
import { COLOURS } from '../../src/world/trails/trailRocks';

/** The ground rises by 1 in 5 to the south, and the vehicle looks up that slope. */
const GROUND = (z: number): number => 10 + 0.2 * (z - 2000);
let batch: Batch | null;
let tyre: TyreContact;
let stones: FlungStones;
const run = (seconds: number, dt = 1 / 60): void => { for (let t = 0; t < seconds; t += dt) stones.update({ dt } as ViewInfo); };
/** Where they are on the map now. */
const places = (): { x: number; y: number; z: number; size: number }[] => Array.from({ length: batch?.mesh.visible ? batch.count : 0 }, (_, k) => {
  const [x, y, z, size] = batch!.place.slice(k * 4, k * 4 + 4) as unknown as [number, number, number, number];
  return { x: x + batch!.mesh.position.x, y, z: z + batch!.mesh.position.z, size };
});

beforeEach(() => {
  batch = null;
  const handful = (_shape: number, many: number): Batch => {
    const g = new THREE.InstancedBufferGeometry();
    const made: Batch = { mesh: new THREE.Mesh(g), count: 0, place: new Float32Array(many * 4), turn: new Float32Array(many * 4), colour: new Uint8Array(many * 4), soil: new Uint8Array(many * 4), lean: new Uint8Array(many * 4) };
    for (const [name, list] of [['aPlace', made.place], ['aTurn', made.turn], ['aColour', made.colour], ['aSoil', made.soil], ['aLean', made.lean]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(list, 4));
    return (batch = made);
  };
  tyre = { touching: true, x: 1005, y: 10, z: 2000, nx: 0, ny: 1, nz: 0, surface: 'gravel', width: 0.25, load: 5000, speed: 0.3, slide: 6 } as TyreContact;
  const vehicle = { tyres: [tyre], object: new THREE.Object3D(), speed: 0.3 } as unknown as Vehicle;
  const ctx = { graphics: { name: 'medium' }, ground: { height: (_x: number, z: number) => GROUND(z) } } as unknown as WorldContext;
  stones = new FlungStones(ctx, { handful }, () => vehicle);
});

describe('stones behind a spinning tyre', () => {
  it('fly back from it, and never through the ground', () => {
    let behind = 0;
    for (let k = 0; k < 120; k++) {
      run(1 / 60);
      for (const { x, y, z, size } of places()) {
        expect(y).toBeGreaterThan(GROUND(z));
        expect(size).toBeLessThan(0.05);
        expect(Math.abs(x - 1005)).toBeLessThan(2.5);
        behind = Math.min(behind, z - 2000);
      }
    }
    expect(places().length).toBeGreaterThan(5);
    expect(places().length).toBeLessThanOrEqual(20);
    expect(behind).toBeLessThan(-1);
  });

  it('are not taken away in the air when more are thrown than there can be: every one of them comes down first', () => {
    tyre.slide = 12;
    const lands = new Set<number>();
    let gone = 0;
    let before = new Map<number, number>();
    for (let k = 0; k < 240; k++) {
      run(1 / 60);
      const now = new Map(places().map(({ y, z, size }) => [size, y - GROUND(z)])); // its size tells one stone from the other
      for (const [size, high] of now) if (high < size) lands.add(size);
      for (const [size, high] of before) if (!now.has(size)) { gone++; expect(high, 'it was still in the air').toBeLessThan(0.05); }
      before = now;
    }
    expect(lands.size).toBeGreaterThan(20);
    expect(gone).toBeGreaterThan(5);
  });

  it('are as light as the stones in the soil: on level ground that is far below, under the open sky', () => {
    run(1.5);
    expect(batch!.count).toBeGreaterThan(3);
    for (let k = 0; k < batch!.count; k++) {
      expect([...batch!.colour.slice(k * 4, k * 4 + 4)]).toEqual([...COLOURS.stone, 0]);
      expect(batch!.soil[k * 4 + 3]).toBe(255);
      for (const c of [0, 1]) expect((batch!.lean[k * 4 + c]! / 255) * 2 - 1).toBeCloseTo(0, 1);
    }
  });

  it('come to rest, lie for a while and are gone, and then nothing is drawn any more', () => {
    run(1.5);
    tyre.slide = 0;
    run(2);
    const lie = places();
    expect(lie.length).toBeGreaterThan(3);
    run(0.2);
    expect(places().slice(0, 3)).toEqual(lie.slice(0, 3));
    run(6);
    expect(places()).toEqual([]);
    expect(batch!.mesh.visible).toBe(false);
  });

  it('come to rest and are gone as well where there are only four pictures a second', () => {
    run(1.5, 0.25);
    expect(places().length).toBeGreaterThan(3);
    tyre.slide = 0;
    run(25, 0.25);
    expect(places()).toEqual([]);
  });

  it('are pushed on by a locked one', () => {
    Object.assign(tyre, { speed: 6, slide: 6 });
    run(1);
    const all = places();
    expect(all.length).toBeGreaterThan(3);
    for (const { z } of all) expect(z).toBeGreaterThan(1999.8);
  });

  it.each([['asphalt', 6, true, 0], ['rock', 6, true, 0], ['gravel', 0.4, true, 0], ['gravel', 6, false, 0], ['gravel', 6, true, 120]] as [Surface, number, boolean, number][])('there are none on %s at %s m/s, touching: %s, under %s mm of water', (surface, slide, touching, water) => {
    Object.assign(tyre, { surface, slide, touching, water });
    run(2);
    expect(places()).toEqual([]);
  });
});
