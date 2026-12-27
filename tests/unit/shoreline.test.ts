/** Where the sea is heard from, and how loud: on shores that are made up, and along the real road. */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { surf } from '../../src/sound/hearing';
import { listenToShore, type Coast } from '../../src/sound/voices/shoreline';
import { decodeShore, shoreMetres } from '../../src/map/decode';
import { loadRoad, manifest, readBytes, SECTION_DIR } from './helpers';

const heard = (map: Parameters<typeof listenToShore>[0], x: number, y: number, z: number): Coast => listenToShore(map, x, y, z, { level: 0, east: 0, south: 0, nearest: 0 });
/** The sea lies in the west, and the shore runs from north to south at x = 0. */
const straight = { shoreDistance: (x: number) => -x };

/** The shore of the game, as MapSection reads it. */
async function bigSur(): Promise<{ shoreDistance(x: number, z: number): number }> {
  const { shore } = manifest();
  const bytes = await decodeShore(readBytes(resolve(SECTION_DIR, shore.file)), shore);
  const cell = (v: number, from: number, most: number) => Math.min(Math.max(Math.round((v - from) / shore.step), 0), most - 1);
  return { shoreDistance: (x, z) => shoreMetres(bytes[cell(z, shore.z0, shore.h) * shore.w + cell(x, shore.x0, shore.w)]!) };
}

describe('the sea', () => {
  it('is as loud beside a straight shore as the measurements say, and falls by 3 dB for twice the way', () => {
    for (const metres of [40, 80, 160, 320]) {
      const here = heard(straight, metres, 0, 0);
      expect(here.level).toBeGreaterThan(surf(metres, 1) - 2.5); // the swell comes a little from the side, and the ends of the shore are far away
      expect(here.level).toBeLessThan(surf(metres, 1) + 1);
      expect(here.nearest).toBeGreaterThanOrEqual(metres - 1);
      expect(here.nearest).toBeLessThan(metres + 10); // a step of the map
    }
  });

  it('comes from where the shore is, on land and out at sea', () => {
    expect(heard(straight, 100, 0, 0).east).toBeLessThan(-0.5);
    expect(Math.abs(heard(straight, 100, 0, 0).south)).toBeLessThan(0.05);
    expect(heard(straight, -100, 0, 0).east).toBeGreaterThan(0.5);
  });

  it('is quieter from high up, and next to nothing where there is no shore', () => {
    expect(heard(straight, 50, 200, 0).level).toBeLessThan(heard(straight, 50, 10, 0).level - 3);
    expect(heard({ shoreDistance: () => -300 }, 0, 0, 0).level).toBeLessThan(0);
  });

  it('is quieter on a shore that turns its back on the swell', () => {
    const away = { shoreDistance: (x: number) => x };
    expect(heard(away, -80, 0, 0).level).toBeLessThan(heard(straight, 80, 0, 0).level - 4);
  });

  it('is to be heard all along the road, on the right side of it', async () => {
    const [map, road] = [await bigSur(), await loadRoad()];
    const levels: number[] = [];
    let right = 0;
    for (let s = 50; s < road.length; s += 100) {
      const p = road.at(s);
      const here = heard(map, p.x, p.y + 1.2, p.z);
      levels.push(here.level);
      if (here.east * -p.tz + here.south * p.tx > 0) right++;
    }
    levels.sort((a, b) => a - b);
    const at = (share: number) => levels[Math.floor(share * (levels.length - 1))]!;
    expect(at(0.5)).toBeGreaterThan(54);
    expect(at(1)).toBeLessThan(68);
    expect(right / levels.length).toBeGreaterThan(0.9);
  });
});
