import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeShore } from '../../src/map/decode';
import { decodeSurf, type SurfMap } from '../../src/map/surf';
import { PERIOD, ROUND, SETS, SWELL } from '../../src/world/ocean/seaSettings';
import { findSprayPlaces, PLACE_NUMBERS } from '../../src/world/ocean/sprayPlaces';
import { CRESTS, crestsBy, TOWARDS } from '../../src/world/ocean/swellClock';
import { followSwell, floorDepth, halfFloat, packCoast, SWELL_BENDS, waveSpeed, type Coast } from '../../src/world/ocean/swellPaths';
import { manifest, readBytes, SECTION_DIR } from './helpers';

const DEEP = waveSpeed(1e4, PERIOD);

describe('swell over the sea floor', () => {
  it('runs as fast as real waves do: by its length over deep water, by the depth over shallow', () => {
    expect(DEEP).toBeCloseTo(SWELL.length / PERIOD, 1);
    expect(DEEP).toBeGreaterThan(16);
    for (const depth of [0.5, 1, 2]) expect(waveSpeed(depth, PERIOD) / Math.sqrt(9.81 * depth)).toBeGreaterThan(0.97);
    // the exact speed solves w^2 = g k tanh(k d)
    for (const depth of [4, 10, 25, 60]) {
      const w = (2 * Math.PI) / PERIOD;
      const k = w / waveSpeed(depth, PERIOD);
      expect(Math.sqrt(9.81 * k * Math.tanh(k * depth)) / w).toBeCloseTo(1, 1);
    }
  });

  it('turns towards a straight beach by the law of Snell, and lines up with it at the end', () => {
    // a beach that runs north to south, with the sea in the west, and swell from the west-north-west
    const [w, h, step] = [160, 260, 8];
    const line = 140;
    const shore = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) {
      const away = (line - (k % w)) * step;
      shore[k] = Math.max(0, Math.min(255, Math.round(90 + 5 * Math.sign(away) * Math.sqrt(Math.abs(away)))));
    }
    const nothing: SurfMap = { x0: 1e6, z0: 1e6, step: 4, w: 1, h: 1, bytes: new Uint8Array(4) };
    const { distance, delay } = followSwell({ shore, shoreFrame: { file: '', x0: 0, z0: 0, step, w, h }, surf: nothing, towards: [TOWARDS[0], TOWARDS[1]], period: PERIOD });
    const at = (c: number, r: number) => delay[r * w + c]!;
    const r = 200; // far enough from the northern rim, where the swell comes in
    for (let c = 1; c < line; c++) expect(at(c, r)).toBeGreaterThanOrEqual(at(c - 1, r) - 0.004); // the closer to the beach the later
    for (const c of [70, 100, 120, 134]) {
      // crests per metre to the east and to the south, which are at a right angle to the crests
      const east = CRESTS[0] + (at(c + 1, r) - at(c - 1, r)) / (2 * step);
      const south = CRESTS[1] + (at(c, r + 4) - at(c, r - 4)) / (8 * step);
      const speed = waveSpeed(floorDepth(distance[r * w + c]!), PERIOD);
      expect(1 / Math.hypot(east, south) / PERIOD / speed, `speed at column ${c}`).toBeCloseTo(1, 1);
      expect(south / Math.hypot(east, south) / speed, `angle at column ${c}`).toBeCloseTo(TOWARDS[1] / DEEP, 2);
    }
    expect(at(line - 1, r)).toBeGreaterThan(1);
  });

  it('counts its crests without a jump, over the hours and when the origin of the scene moves', () => {
    expect(Number.isInteger(ROUND)).toBe(true);
    expect(ROUND / SETS).toBeCloseTo(Math.round(ROUND / SETS), 9);
    const apart = (a: number, b: number) => Math.abs(((a - b + 1.5 * ROUND) % ROUND) - 0.5 * ROUND);
    for (let hour = 0; hour < 12; hour += 0.37) {
      const now = crestsBy(hour * 3600, 0, 0);
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThan(ROUND);
      expect(apart(crestsBy(hour * 3600 + 1 / 60, 0, 0), now)).toBeCloseTo(1 / 60 / PERIOD, 6);
      // a place 300 m east of the origin, seen from an origin a step further on
      const here = now - 300 * CRESTS[0];
      const moved = crestsBy(hour * 3600, 1024, -2048) - (300 - 1024) * CRESTS[0] - 2048 * CRESTS[1];
      expect(apart(moved, here)).toBeLessThan(1e-6);
    }
  });

  it('is stored in half floats without loss that one could see', () => {
    const view = new DataView(new ArrayBuffer(2));
    for (const v of [0, 1, -1, 0.333, 7.77, -45.2, 1089, 3e-5, 65504]) {
      view.setUint16(0, halfFloat(v));
      const back = view.getFloat16 ? view.getFloat16(0) : fromHalf(halfFloat(v));
      expect(Math.abs(back - v)).toBeLessThanOrEqual(Math.abs(v) * 0.0005 + 3e-8);
    }
  });
});

describe('the coast of Big Sur', () => {
  const m = manifest();
  const { shore: frame } = m;
  let coast: Coast;
  let surf: SurfMap;
  let places: Float32Array;
  beforeAll(async () => {
    const [shore, map] = await Promise.all([decodeShore(readBytes(resolve(SECTION_DIR, frame.file)), frame), decodeSurf(readBytes(resolve(SECTION_DIR, m.surf!.file)), m.surf!)]);
    surf = map;
    coast = followSwell({ shore, shoreFrame: frame, surf, towards: [TOWARDS[0], TOWARDS[1]], period: PERIOD });
    places = findSprayPlaces(surf, TOWARDS);
  });
  const cell = (x: number, z: number) => Math.round((z - frame.z0) / frame.step) * frame.w + Math.round((x - frame.x0) / frame.step);
  /** Seconds at which a crest gets there. */
  const when = (x: number, z: number) => (coast.delay[cell(x, z)]! + x * CRESTS[0] + z * CRESTS[1]) * PERIOD;

  it('is reached by every wave, and nowhere faster than waves can run', () => {
    let steepest = 0;
    let checked = 0;
    for (let r = 2; r < frame.h - 2; r += 3) {
      for (let c = 2; c < frame.w - 2; c += 3) {
        const k = r * frame.w + c;
        const away = coast.distance[k]!;
        if (away < 60 || away > SWELL_BENDS - 20) continue;
        const [x, z] = [frame.x0 + c * frame.step, frame.z0 + r * frame.step];
        const rise = Math.hypot(when(x + frame.step, z) - when(x - frame.step, z), when(x, z + frame.step) - when(x, z - frame.step)) / (2 * frame.step);
        steepest = Math.max(steepest, rise);
        checked++;
        expect(rise * DEEP, `${x} ${z}`).toBeLessThan(12); // nowhere stuck
      }
    }
    expect(checked).toBeGreaterThan(20_000);
    expect(steepest).toBeGreaterThan(1 / DEEP);
  });

  it('has crests that bend round a rock and get behind it later than beside it', () => {
    // the pair of rocks before Bixby Bridge: 60 m up the swell, 60 m down, and the same way down with 90 m to the side
    const [x, z] = [17, 146];
    const [dx, dz] = TOWARDS;
    expect(when(x + 70 * dx, z + 70 * dz)).toBeGreaterThan(when(x - 70 * dx, z - 70 * dz) + 140 / DEEP);
    expect(when(x + 70 * dx, z + 70 * dz)).toBeGreaterThan(when(x + 70 * dx - 90 * dz, z + 70 * dz + 90 * dx) - 90 / DEEP);
  });

  it('throws up water at rocks that face the swell, at places that keep their distance', () => {
    const count = places.length / PLACE_NUMBERS;
    expect(count).toBeGreaterThan(400);
    expect(count).toBeLessThan(5000);
    const all = Array.from({ length: count }, (_, k) => places.subarray(k * PLACE_NUMBERS, (k + 1) * PLACE_NUMBERS));
    for (const [k, [x, z, ox, oz, force]] of all.entries()) {
      expect(Math.hypot(ox!, oz!)).toBeCloseTo(1, 3);
      expect(ox! * TOWARDS[0] + oz! * TOWARDS[1]).toBeLessThan(0);
      expect(force).toBeGreaterThan(0);
      expect(force).toBeLessThanOrEqual(1);
      const at = (Math.round((z! + 5 * oz! - surf.z0) / surf.step) * surf.w + Math.round((x! + 5 * ox! - surf.x0) / surf.step)) * 4;
      expect(surf.bytes[at]!, `${x} ${z} has water in front`).toBeGreaterThan(128);
      for (let q = Math.max(0, k - 200); q < k; q++) expect(Math.hypot(all[q]![0]! - x!, all[q]![1]! - z!)).toBeGreaterThan(12.9);
    }
    // the rocks that one sees from the road have some
    for (const [x, z] of [[-1780, -7430], [-1460, -6772], [194, -1327], [32, 155]] as const) {
      expect(all.some((p) => Math.hypot(p[0]! - x, p[1]! - z) < 90), `rock at ${x} ${z}`).toBe(true);
    }
  });

  it('takes a quarter of the memory on Low', () => {
    const half = packCoast(coast, frame.w, frame.h, 2);
    expect(half.length).toBe((frame.w * frame.h * 2) / 4);
    const k = 200 * (frame.w / 2) + 300;
    expect(half[2 * k]).toBe(halfFloat(coast.distance[400 * frame.w + 600]!));
  });
});

function fromHalf(h: number): number {
  const [sign, exponent, rest] = [h >> 15 ? -1 : 1, (h >> 10) & 31, h & 1023];
  return sign * (exponent ? 2 ** (exponent - 15) * (1 + rest / 1024) : 2 ** -14 * (rest / 1024));
}
