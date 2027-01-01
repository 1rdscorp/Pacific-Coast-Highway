/** What the player's vehicle does by itself among others: high beams that go down for them, and auto-drive that waits in a queue. */
import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { TRAFFIC_MODELS } from '../../src/config/trafficModels';
import { FloatingOrigin } from '../../src/core/origin';
import { Dazzled } from '../../src/game/Dazzled';
import { Standstill } from '../../src/game/Standstill';
import { Around } from '../../src/game/surroundings';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Ahead, TrafficVehicle } from '../../src/traffic/types';
import { TALL, unseen } from '../../src/traffic/unseen';

/** Land with one hill across the road, so high and from so many metres to so many ahead. */
function land(high = 0, from = 0, to = 0): Ground {
  const [cells, spacing] = [512, 4];
  const [w, half] = [cells + 3, (cells * spacing) / 2];
  const heights = Float32Array.from({ length: w * w }, (_, k) => {
    const z = (Math.floor(k / w) - 1) * spacing - half;
    return z >= from && z <= to ? high : 0;
  });
  const tile = { level: 0, x0: -half, z0: -half, size: 2 * half, spacing, heights };
  return new Ground({ creeks: [], manifest: { terrain: { cells } }, finestTile: (x: number, z: number) => (Math.max(Math.abs(x), Math.abs(z)) < half ? tile : undefined) } as unknown as MapSection);
}
const FLAT = land();
const HILL = land(3, 60, 80);
/** Somebody `ahead` metres in front of the player, `aside` to his left, who drives this fast in the player's direction. */
const other = (ahead: number, speed: number, aside = 0, pulledBy: TrafficVehicle | null = null): TrafficVehicle =>
  ({ position: new Vector3(aside, 0, ahead), velocity: new Vector3(0, 0, speed), pulledBy, lights: 'low' }) as TrafficVehicle;
/** Whether nobody is there, after looking for so many seconds. */
const looks = (dazzled: Dazzled, traffic: TrafficVehicle[], seconds = 0.1, ground = FLAT): boolean => {
  let alone = true;
  for (let t = 0; t < seconds; t += 0.1) alone = dazzled.alone(0.1, traffic, 0, 0.6, 0, 0, 1, ground);
  return alone;
};

describe('the automatic high beams', () => {
  it('stay on while nobody would be dazzled', () => {
    const dazzled = new Dazzled();
    expect(looks(dazzled, [])).toBe(true);
    expect(looks(dazzled, [other(300, -20, 3.6), other(-40, 20), other(30, 0, 60)])).toBe(true);
    expect(looks(dazzled, [other(120, 20)])).toBe(true);
  });

  it('go down for somebody who comes within 500 feet, or drives ahead within 300, and at once', () => {
    expect(looks(new Dazzled(), [other(150, -20, 3.6)])).toBe(false);
    expect(looks(new Dazzled(), [other(88, 20)])).toBe(false);
    expect(looks(new Dazzled(), [other(88, 20, 0, other(100, 20))])).toBe(true); // the trailer behind him counts for nothing by itself
  });

  it('do not mind a dark car that is parked beside the road', () => {
    expect(looks(new Dazzled(), [{ ...other(60, 0, -5), lights: 'off' }])).toBe(true);
    expect(looks(new Dazzled(), [other(60, 0, -5)])).toBe(false);
  });

  it('do not know of anybody behind a hill', () => {
    expect(looks(new Dazzled(), [other(120, -20, 3.6)], 0.1, HILL)).toBe(true);
  });

  it('come up again a moment after the last one has gone by, and do not flicker for one who keeps his distance', () => {
    const dazzled = new Dazzled();
    looks(dazzled, [other(88, 20)]);
    expect(looks(dazzled, [other(95, 20)], 5)).toBe(false);
    expect(looks(dazzled, [], 0.5)).toBe(false);
    expect(looks(dazzled, [], 2)).toBe(true);
  });
});

describe('what the drivers of the traffic are told', () => {
  it('says for two frames that the hour or the weather has jumped, and not when it only gets later', () => {
    const [around, conditions] = [new Around(), new Conditions('clear', 13)];
    const road = { nearest: () => ({ s: 0, d: 0 }), at: () => ({ tx: 0, tz: 1 }) } as unknown as RoadPath;
    const vehicle = { object: new Object3D(), speed: 0, outside: { headlights: 'off' } } as never;
    const frame = () => {
      conditions.update(1 / 60);
      const { fresh, lamps } = around.look(road, new FloatingOrigin(), conditions, vehicle, new Object3D());
      return [fresh, lamps];
    };
    for (let k = 0; k < 5; k++) frame();
    expect(frame()).toEqual([false, false]);
    conditions.setTime(22.75);
    expect([frame(), frame(), frame()]).toEqual([[true, true], [true, true], [false, true]]);
    conditions.setWeather('rain', true);
    expect([frame()[0], frame()[0], frame()[0]]).toEqual([true, true, false]);
  });
});

describe('a player who stands still', () => {
  const one = (gap: number, speed = 0): Ahead => ({ gap, speed, acceleration: 0 });
  const stands = one(4);
  const stand = (seconds: number, ahead: Ahead | null, { auto = true, speed = 0, still = new Standstill() } = {}): Standstill => {
    for (let t = 0; t < seconds; t += 0.1) still.update(0.1, speed, ahead, auto);
    return still;
  };

  it('with auto-drive: it gives up when nobody is ahead, but not in a queue', () => {
    expect(stand(3, null).givesUp).toBe(false);
    expect(stand(5, null).givesUp).toBe(true);
    expect(stand(5, null, { speed: 4 }).givesUp).toBe(false);
    expect(stand(300, stands).givesUp).toBe(false);
    expect(stand(300, null, { auto: false }).givesUp).toBe(false);
  });

  it.each([['nobody', null], ['somebody', one(200, 20)]])('with auto-drive: it gives up as soon as the vehicle has lain on its side or roof for a second, also with %s ahead', (_, ahead) => {
    const still = new Standstill();
    const lies = (seconds: number, upset = true) => { for (let t = 0; t < seconds - 0.05; t += 0.1) still.update(0.1, 9, ahead, true, upset); };
    lies(0.8);
    lies(0.1, false); // it has only bounced
    lies(0.8);
    expect(still.givesUp).toBe(false);
    lies(0.4);
    expect(still.givesUp).toBe(true);
  });

  it('is told also when others drive around him all the time and come back into the lane right ahead of him', () => {
    const still = new Standstill();
    for (let k = 0; k < 8; k++) {
      stand(10, stands, { auto: false, still });
      stand(1, one(2.5, 6), { auto: false, still });
    }
    expect(still.blocked).toBe(true);
  });

  it.each([true, false])('is told after a while that the road is blocked, and no more when it goes on (auto-drive: %s)', (auto) => {
    expect(stand(25, stands, { auto }).blocked).toBe(false);
    const still = stand(35, stands, { auto });
    expect(still.blocked).toBe(true);
    expect(stand(0.1, stands, { auto, still, speed: 2 }).blocked).toBe(false);
  });

  it('is not bothered in a queue that moves now and then, when nobody is right ahead, or when he only stands there', () => {
    const still = new Standstill();
    for (let k = 0; k < 10; k++) {
      const gap = 4 + 1.5 * k;
      stand(20, one(gap), { auto: false, still });
      expect(still.blocked).toBe(false);
      stand(1, one(gap + 0.7, 1.5), { auto: false, still });
    }
    expect(stand(300, one(60), { auto: false }).blocked).toBe(false);
    expect(stand(300, null, { auto: false }).blocked).toBe(false);
  });
});

describe('something that goes away', () => {
  const eye = { x: 0, y: 1.5, z: 0 };
  const goes = (z: number, ground: Ground | null = FLAT, dark = false) => unseen({ x: 0, y: 0, z }, { eye, dark }, ground);
  const RIDGE = land(9, 200, 220);

  it('is far away, or behind a hill that is high enough for the highest vehicle; at night much further away; and in the mirrors one sees it as well', () => {
    expect(goes(120, RIDGE)).toBe(false);
    expect(goes(400, RIDGE)).toBe(true);
    expect(goes(400, land(2.5, 200, 220))).toBe(false);
    expect(goes(400)).toBe(false);
    expect(goes(400, null)).toBe(false);
    expect(goes(1000)).toBe(true);
    expect(goes(1000, FLAT, true)).toBe(false);
    expect(goes(-500)).toBe(false);
    expect(goes(-1000)).toBe(true);
    for (const { height } of Object.values(TRAFFIC_MODELS)) expect(TALL).toBeGreaterThan(height);
  });

  it('does not count as hidden by land that has not been loaded', () => {
    expect(new Ground({ finestTile: () => undefined } as unknown as MapSection).sees(eye, { x: 0, y: 1, z: 900 })).toBe(true);
  });
});
