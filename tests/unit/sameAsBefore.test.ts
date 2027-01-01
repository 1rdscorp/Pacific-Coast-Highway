/**
 * Sedan, supercar and truck drive exactly as they always have, to the last bit: the parts that they share with the 4x4s may learn new things, but not change what they did. Every number of every tick
 * goes into a checksum: on asphalt, on a gravel slope and in the wet, with keys and with a steering wheel, pulling away, in a slalom, braking and with the parking brake.
 *
 * Whoever changes one of these three vehicles on purpose puts the new checksums in here, which the failing test prints. Nobody else may have to. They also change with a version of Node whose sine or
 * power of a number is rounded otherwise in the last place, or with another version of Rapier: then the places where the drives end, in meters, still are what they were, within a centimeter.
 */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { SEDAN } from '../../src/vehicles/Sedan';
import { SUPERCAR } from '../../src/vehicles/Supercar';
import { KEYS, REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';

const MAKE: Record<string, (road: TrackOptions) => Promise<TestTrack>> = {
  sedan: (road) => TestTrack.create({ ...road, kind: SEDAN }),
  supercar: (road) => TestTrack.create({ ...road, kind: SUPERCAR }),
  'full truck': (road) => TestTrack.truck('full', road) as unknown as Promise<TestTrack>,
  'empty truck': (road) => TestTrack.truck('empty', road) as unknown as Promise<TestTrack>,
};
const ROADS: Record<string, TrackOptions> = { asphalt: {}, 'gravel, uphill and sloping': { grade: 0.08, bank: 0.05, surface: 'gravel' }, wet: { wet: 1, water: 2 } };
/** Checksum, and where the drive ends: ahead of the start and to the left of it, metres. */
const BEFORE: Record<string, readonly [sum: string, ahead: number, left: number]> = {
  'sedan, asphalt': ['a0cd507481aac1b79390080c', 359.366455, 10.842996], 'sedan, gravel, uphill and sloping': ['71fe790cba666b25613f2a91', 229.060471, -17.896267], 'sedan, wet': ['1a39c00b14be412980cfdc7c', 286.662384, -13.748708],
  'supercar, asphalt': ['3a850e98916263e8f342afcb', 701.692749, 39.929173], 'supercar, gravel, uphill and sloping': ['324876e85c4b0380eebc96e3', 344.570282, -8.179586], 'supercar, wet': ['7ddf56e0671e51924a0c456e', 273.80719, -3.007556],
  'full truck, asphalt': ['4a603fa6892f55c1ac862f2e', 173.429474, -8.414956], 'full truck, gravel, uphill and sloping': ['054219a2785af3698379adea', 186.514496, 0.23674], 'full truck, wet': ['d7e489401250b07aabc81905', 237.957123, 22.276564],
  'empty truck, asphalt': ['9f972361904f9adf2f764c97', 301.761597, -29.646332], 'empty truck, gravel, uphill and sloping': ['33704c3b9558d3bfb53b394c', 204.549744, 12.80524], 'empty truck, wet': ['6d00e0f498ddec5af428f2e5', 297.143646, 27.404659],
};

interface Turned { spin: number; lift: number; fx: number; fy: number; angle: number }

async function drive(make: (road: TrackOptions) => Promise<TestTrack>, road: TrackOptions): Promise<[sum: string, ahead: number, left: number]> {
  const hash = createHash('sha256');
  const t = await make(road);
  const numbers: number[] = [];
  for (const [speed, hands] of [[0, KEYS], [20, REAL]] as const) {
    t.put(speed);
    Object.assign(t.input, hands);
    t.run(24, () => {
      const s = t.time;
      Object.assign(t.input, {
        throttle: s < 9 ? 1 : s < 14 ? 0.3 : 0, brake: s > 15 && s < 20 ? 0.8 : s > 21 ? 1 : 0, steer: s > 5 && s < 14 ? Math.sin(s * 1.7) * 0.6 : 0, handbrake: s > 20.5 && s < 21,
      });
      const [p, q, v, w] = [t.body.translation(), t.body.rotation(), t.body.linvel(), t.body.angvel()];
      numbers.length = 0;
      numbers.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, w.x, w.y, w.z, t.car.dash.rpm, t.car.dash.gear);
      for (const k of t.car.tyres) numbers.push(k.load, k.slide, k.x, k.y, k.z);
      const { chassis } = t.car as { chassis?: { wheels: readonly Turned[] } }; // the truck has two and keeps them to itself
      for (const k of chassis?.wheels ?? []) numbers.push(k.spin, k.lift, k.fx, k.fy, k.angle);
      hash.update(new Uint8Array(Float64Array.from(numbers).buffer));
    });
  }
  return [hash.digest('hex').slice(0, 24), t.z, t.x];
}

it.each(Object.keys(MAKE))('the %s', async (name) => {
  for (const [where, road] of Object.entries(ROADS)) {
    const now = await drive(MAKE[name]!, road);
    const what = `${name}, ${where}`;
    const [sum, ahead, left] = BEFORE[what]!;
    expect(now[1], what).toBeCloseTo(ahead, 2);
    expect(now[2], what).toBeCloseTo(left, 2);
    expect(now[0], what).toBe(sum);
  }
});
