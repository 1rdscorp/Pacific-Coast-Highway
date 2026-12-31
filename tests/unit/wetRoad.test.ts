/** What a wet road is drawn with: the numbers that go with every row of its mesh, and the tracks that tyres leave in the water. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { lerp } from '../../src/core/math';
import { FloatingOrigin } from '../../src/core/origin';
import { WaterTracks } from '../../src/effects/WaterTracks';
import type { MapSection } from '../../src/map/MapSection';
import { Puddles, WHEEL_PATHS } from '../../src/map/puddles';
import { bareBeside } from '../../src/map/roadEdge';
import type { TyreContact } from '../../src/vehicles/Vehicle';
import { setWet } from '../../src/world/atmosphere/wet';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { Road } from '../../src/world/road/Road';
import { buildRoadStrip } from '../../src/world/road/RoadMesher';
import { dressRows } from '../../src/world/road/rowDress';
import { WATER_GLSL } from '../../src/world/road/waterShader';
import type { Terrain } from '../../src/world/terrain/Terrain';
import { finestTerrain, loadRoad, manifest } from './helpers';

const PIECE = 128;

describe('what every row of the road knows', () => {
  const section = async () => ({ road: await loadRoad(), manifest: manifest(), finestTile: () => undefined }) as unknown as MapSection;

  it('is how much water gathers there, so that puddles are drawn where the tyres feel them', async () => {
    const map = await section();
    const { road } = map;
    const puddles = Puddles.on(road);
    const furthest = { 1: 0, 4: 0 };
    for (const step of [1, 4] as const) {
      for (let s0 = 0; s0 + PIECE < road.length; s0 += 7 * PIECE) {
        const strip = buildRoadStrip(road, s0, s0 + PIECE, step);
        const { hard, soft } = dressRows(map, strip, s0, s0 + PIECE, null);
        const rows = hard.length / 4 / strip.across;
        // halfway between two rows the graphics card has the average of both
        for (let r = 0; r + 1 < rows; r++) {
          const [a, b] = [r * strip.across, (r + 1) * strip.across];
          const there = puddles.at(s0 + (r + 0.5) * step);
          for (let k = 0; k < 6; k++) {
            const [list, size, n] = k < 4 ? [hard, 4, k] : [soft, 3, k - 4];
            furthest[step] = Math.max(furthest[step], Math.abs(lerp(list[a * size + n]!, list[b * size + n]!, 0.5) - there[k]!));
          }
        }
      }
    }
    // 1 is 44 mm of water, so these are less than half a millimetre close by, and one and a half where rows are 4 m apart
    expect(furthest[1]).toBeLessThan(0.01);
    expect(furthest[4]).toBeLessThan(0.035);
  });

  it('joins from one piece of road to the next, and belongs to the right side of it', async () => {
    const map = await section();
    const { road } = map;
    for (let s = PIECE; s + PIECE < road.length; s += 5 * PIECE) {
      const [one, two] = [buildRoadStrip(road, s - PIECE, s, 1), buildRoadStrip(road, s, s + PIECE, 4)];
      const [before, after] = [dressRows(map, one, s - PIECE, s, null), dressRows(map, two, s, s + PIECE, null)];
      const last = before.hard.length / 4 - one.across;
      for (let c = 0; c < one.across; c++) {
        for (let k = 0; k < 4; k++) expect(before.hard[(last + c) * 4 + k]!).toBeCloseTo(after.hard[c * 4 + k]!, 5);
        for (let k = 0; k < 3; k++) expect(before.soft[(last + c) * 3 + k]!).toBeCloseTo(after.soft[c * 3 + k]!, 5);
        const side = one.road[(last + c) * 4]! < 0 ? -1 : 1;
        expect(before.soft[(last + c) * 3 + 2]!).toBeCloseTo(bareBeside(road, s, side), 5);
      }
    }
  });

  it('is read with a sharper copy of the noise, but by the very formula of the tyres', () => {
    expect(WATER_GLSL).toContain('float puddleLevel(sampler2D noise, float d, float s,');
    expect(WATER_GLSL).toContain('vec4 blotches = lowSpots(noise, d, s);');
    // at the same place as the tyres, but as if the pixel were smaller
    const [, share] = /textureGrad\(noise, puddlePlace\(d, s\), \(puddlePlace\(stepX\.x, stepX\.y\) - none\) \* ([\d.]+)/.exec(WATER_GLSL)!;
    expect(Number(share)).toBeGreaterThan(0.1);
    expect(Number(share)).toBeLessThan(0.6);
  });
});

describe('the second coat of a wet road, in which the world is mirrored', () => {
  const make = async (quality: 'low' | 'high') => {
    const path = await loadRoad();
    const section = Object.assign(await finestTerrain(), { road: path, byways: [], refs: new Map(), finestTile: () => undefined });
    const ctx = {
      section, root: new THREE.Group(), graphics: GRAPHICS[quality], textures: { load: () => new Promise(() => {}) },
      lamps: { glints: { add: () => {} } }, atmosphere: { map: { uniforms: {} } },
    } as unknown as WorldContext;
    const road = new Road(ctx, { style: { uniforms: {} } } as unknown as Terrain);
    const look = (wet: number, puddles: number, frames = 90) => {
      setWet({ wet, puddles, raining: 0 }, 0);
      for (let k = 0; k < frames; k++) road.update({ x: path.at(3000).x, y: 30, z: path.at(3000).z, dt: 1 / 60, time: 0 } as ViewInfo);
      const shown = road.group.children.filter((o) => o.visible);
      return { road: shown.filter((o) => /^road \d+$/.test(o.name)).length, coats: shown.filter((o) => /mirrored$/.test(o.name)).length };
    };
    return { road, look };
  };

  it('is there while water is on the road, until the last puddle has drained, and only close by', async () => {
    const { road, look } = await make('high');
    const dry = look(0, 0);
    expect(dry.road).toBeGreaterThan(8);
    expect(dry.coats).toBe(0);
    expect(look(0.15, 0).coats).toBe(0); // damp from fog
    const rain = look(1, 0.75);
    expect(rain.coats).toBeGreaterThan(2);
    expect(rain.coats).toBeLessThanOrEqual(6);
    expect(look(0, 0.1).coats).toBe(rain.coats); // puddles are left when the road has dried
    expect(look(0, 0).coats).toBe(0);
    road.dispose();
    setWet({ wet: 0, puddles: 0, raining: 0 }, 0);
  });

  it('comes and goes in the very frame in which the road leaves the mirroring to it, or the road would be black for a moment', async () => {
    const { road, look } = await make('high');
    look(0, 0);
    for (let frames = 1; frames < 7; frames++) {
      expect(look(1, 0.75, 1).coats, `after ${frames} dry frames`).toBeGreaterThan(2);
      expect(look(0, 0, 1).coats).toBe(0);
      look(0, 0, frames);
    }
    road.dispose();
  });

  it('is not there on Low', async () => {
    const { road, look } = await make('low');
    expect(look(1, 0.75).coats).toBe(0);
    road.dispose();
    setWet({ wet: 0, puddles: 0, raining: 0 }, 0);
  });
});

describe('tracks in the water', () => {
  const DT = 1 / 60;
  const world = (weather: 'clear' | 'rain') => ({
    scene: new THREE.Scene(), origin: new FloatingOrigin(), graphics: GRAPHICS.high, conditions: new Conditions(weather, 13),
  }) as unknown as WorldContext;
  /** Those of a car in the order in which it lists them: front left and right, then rear left and right. */
  const wheels = (speed: number): TyreContact[] => [1.4, -1.4].flatMap((along) => [-1, 1].map((side) => (
    { touching: true, x: side * WHEEL_PATHS.wheel, y: 5, z: along, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: 0.215, load: 4000, speed, slide: 0 } as TyreContact)));
  const drive = (tracks: WaterTracks, tyres: TyreContact[], seconds: number) => {
    for (let k = 0; k < seconds / DT; k++) {
      for (const t of tyres) t.z += t.speed * DT;
      tracks.update(tyres, DT);
    }
  };

  it('are only left on a wet road, by wheels that roll on hard ground', () => {
    const dry = new WaterTracks(world('clear'));
    drive(dry, wheels(20), 2);
    expect(dry.ring.made).toBe(0);
    expect(dry.fresh).toBe(false); // costs nothing
    const wet = new WaterTracks(world('rain'));
    drive(wet, wheels(0), 1);
    expect(wet.ring.made).toBe(0);
    drive(wet, wheels(20).map((t) => ({ ...t, surface: 'gravel' as const })), 1);
    expect(wet.ring.made).toBe(0);
    drive(wet, wheels(20), 1);
    expect(wet.ring.made).toBeGreaterThan(10);
    expect(wet.fresh).toBe(true);
  });

  it('are two chains without gaps as wide as the tyres, one behind each side of a car', () => {
    const tracks = new WaterTracks(world('rain'));
    drive(tracks, wheels(20), 3);
    const { ring } = tracks;
    const pieces = Array.from({ length: ring.count }, (_, k) => [...ring.data.slice(ring.at(k), ring.at(k) + 16)]);
    for (const side of [-1, 1]) {
      const chain = pieces.filter((p) => Math.sign(p[0]!) === side && Math.hypot(p[4]! - p[0]!, p[6]! - p[2]!) > 0.02).sort((a, b) => a[2]! - b[2]!);
      expect(chain.length).toBeGreaterThan(30);
      chain.forEach((p, k) => {
        if (k) for (let n = 0; n < 3; n++) expect(p[n]!).toBeCloseTo(chain[k - 1]![4 + n]!, 4);
        expect(2 * Math.hypot(p[12]!, p[14]!)).toBeCloseTo(0.215, 3);
        expect(p[7]!).toBeGreaterThan(p[3]!); // each end knows when the tyre was there
      });
      expect(chain[0]![11]).toBe(0); // it begins from nothing
    }
  });

  it('never join two places, follow the origin when that moves, and are gone after a while', () => {
    const ctx = world('rain');
    const tracks = new WaterTracks(ctx);
    const tyres = wheels(20);
    drive(tracks, tyres, 1);
    for (const t of tyres) t.x += 500;
    tracks.lift();
    drive(tracks, tyres, 1);
    const { ring } = tracks;
    for (let k = 0; k < ring.count; k++) {
      const p = ring.data.slice(ring.at(k), ring.at(k) + 8);
      expect(Math.hypot(p[4]! - p[0]!, p[6]! - p[2]!)).toBeLessThan(2.5);
    }
    const x = ring.data[ring.at(ring.made - 1)]!;
    ctx.origin.focus(5000, 0);
    expect(ring.data[ring.at(ring.made - 1)]! + ctx.origin.x).toBeCloseTo(x, 2);
    for (const t of tyres) t.touching = false;
    drive(tracks, tyres, 20);
    expect(tracks.fresh).toBe(false);
    tracks.dispose();
    expect(ctx.scene.children.length).toBe(0);
  });
});
