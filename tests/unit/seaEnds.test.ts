/** The sea where its maps end: what the shader makes of them there, from the ends of the route to the horizon. */
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { RoadPath } from '../../src/map/RoadPath';
import { decodeShore, shoreMetres } from '../../src/map/decode';
import { decodeSurf, type SurfMap } from '../../src/map/surf';
import { Hills } from '../../src/world/atmosphere/Hills';
import { endsOf, endsOfShore } from '../../src/world/ocean/mapEnds';
import { SURF_GLSL } from '../../src/world/ocean/surf.glsl';
import { coarsestTerrain, loadRoad, manifest, readBytes, SECTION_DIR } from './helpers';
import { functionsOf, type Value } from './runShader';

interface Shore { away: number; delay: number; line: number; breaks: number; milk: number; open: number }

/** Reads a texture as a graphics card does, which beyond the rim gives back the last value that there is. Between two pixels it takes the nearer one. */
const texture = (w: number, h: number, pixel: (k: number) => number[]) => ([u, v]: number[]): number[] => {
  const near = (at: number, size: number) => Math.min(size - 1, Math.max(0, Math.floor(at * size)));
  return pixel(near(v!, h) * w + near(u!, w));
};

describe('the sea beyond its maps', () => {
  const { shore: frame, surf: surfFrame } = manifest();
  let shore: Uint8Array;
  let surf: SurfMap;
  let hills: Hills;
  let road: RoadPath;
  let shoreAt: (x: number, z: number) => Shore;
  beforeAll(async () => {
    [shore, surf, hills, road] = await Promise.all([
      decodeShore(readBytes(resolve(SECTION_DIR, frame.file)), frame), decodeSurf(readBytes(resolve(SECTION_DIR, surfFrame!.file)), surfFrame!),
      coarsestTerrain().then((section) => Hills.of(section)), loadRoad(),
    ]);
    const place = (f: { x0: number; z0: number; step: number; w: number; h: number }) => [f.step / 2 - f.x0, f.step / 2 - f.z0, 1 / (f.w * f.step), 1 / (f.h * f.step)];
    const [coastMap, surfMap] = [texture(frame.w, frame.h, (k) => [shoreMetres(shore[k]!), 0]), texture(surf.w, surf.h, (k) => [0, 1, 2, 3].map((b) => surf.bytes[k * 4 + b]! / 255))];
    const inShader = functionsOf(SURF_GLSL, {
      coastMap: 0, coastFrame: place(frame), coastEnds: endsOfShore(shore, frame), surfMap: 1, surfFrame: place(surf), surfEnds: endsOf(surf),
      textureLod: (map: Value, at: Value) => (map ? surfMap : coastMap)(at as number[]),
    }).shoreAt!;
    shoreAt = (x, z) => inShader([x, z], 0) as unknown as Shore;
  });

  it('is open water without foam all the way to the horizon, as one sees it from both ends of the route', () => {
    let seen = 0;
    for (const s of [0, 1300, 15_300, 23_400]) {
      const { x, z } = road.at(s);
      for (let turn = 0; turn < 360; turn += 2) {
        const [east, south] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
        for (let far = 500; far < 45_000; far *= 1.04) {
          const [px, pz] = [x + east * far, z + south * far];
          const at = shoreAt(px, pz);
          const inSurf = px > surf.x0 && pz > surf.z0 && px < surf.x0 + surf.w * surf.step && pz < surf.z0 + surf.h * surf.step;
          if (inSurf || at.away < 40) continue; // near a shore there may be surf, and further inland nothing is painted
          seen++;
          expect([at.line, at.breaks, at.milk, at.open], `${Math.round(far)} m from ${s} m along the route, at ${Math.round(px)} ${Math.round(pz)}`).toEqual([31.5, 0, 0, 1]);
        }
      }
    }
    expect(seen).toBeGreaterThan(20_000);
  });

  it('is there wherever no land hides it, and not inland, where the land goes on beyond the map', () => {
    for (let x = -30_000; x < 30_000; x += 700) {
      for (let z = -40_000; z < 40_000; z += 700) {
        const onMap = x > frame.x0 && z > frame.z0 && x < frame.x0 + frame.w * frame.step && z < frame.z0 + frame.h * frame.step;
        const inland = x > frame.x0 + frame.w * frame.step && z > frame.z0 && z < frame.z0 + 0.9 * frame.h * frame.step;
        if (inland) expect(shoreAt(x, z).away, `inland at ${x} ${z}`).toBeLessThan(-45);
        else if (!onMap && hills.height(x, z) === 0) expect(shoreAt(x, z).away, `at sea at ${x} ${z}`).toBeGreaterThan(45);
      }
    }
  });

  it('has surf along a shore that leaves the map of the surf: what that loses on its last metres, the narrow belt of far shores makes up for', () => {
    let seen = 0;
    for (const [inside, least] of [[25, 0.3], [1, 0.65], [-60, 0.69]] as const) {
      for (let z = surf.z0; z < surf.z0 + 400; z += 2) {
        const at = shoreAt(surf.x0 + inside, z);
        if (at.away < 0 || at.away > 13) continue;
        seen++;
        expect(at.breaks, `${inside} m from the end, ${z}`).toBeGreaterThan(least);
      }
    }
    expect(seen).toBeGreaterThan(10);
  });
});
