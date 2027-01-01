/** When the game offers by itself to put the player back on the trail, and where he goes then. */
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LastGood, standsWell } from '../../src/game/LastGood';
import { Stuck } from '../../src/game/Stuck';

const DT = 1 / 60;
const CALM = { x: 0, z: 0, throttle: 0, spins: 0, speed: 0, upset: false, held: false, offTrail: false };
/** For so many seconds; `at` may move it. */
const go = (stuck: Stuck, seconds: number, now: Partial<typeof CALM>, at = (_t: number) => ({ x: 0, z: 0 })): void => { for (let t = 0; t < seconds; t += DT) stuck.update(DT, { ...CALM, ...now, ...at(t) }); };

describe('stuck', () => {
  it('is whoever tries for some seconds and gets nowhere, and nobody who waits or crawls', () => {
    const waits = new Stuck(); go(waits, 60, {});
    const crawls = new Stuck(); go(crawls, 30, { throttle: 0.5, speed: 0.4 }, (t) => ({ x: 0.4 * t, z: 0 })); // less than a mile an hour
    const winches = new Stuck(); go(winches, 30, { spins: 3, held: true });
    expect([waits.why, crawls.why, winches.why]).toEqual([null, null, null]);
    const sits = new Stuck(); go(sits, 5, { throttle: 0.7 });
    expect(sits.why).toBeNull();
    go(sits, 2, { throttle: 0.7 });
    expect(sits.why).toBe('stuck');
    const spins = new Stuck(); go(spins, 7, { spins: 4 }, (t) => ({ x: 0.2 * Math.sin(5 * t), z: 0 })); // rocks back and forth
    expect(spins.why).toBe('stuck');
  });

  it('stays until it has got away, and not only until the next jolt', () => {
    const stuck = new Stuck(); go(stuck, 7, { throttle: 1 });
    go(stuck, 0.1, {}, () => ({ x: 2, z: 0 }));
    expect(stuck.why).toBe('stuck');
    go(stuck, 0.1, {}, () => ({ x: 3.5, z: 0 }));
    expect(stuck.why).toBeNull();
  });

  it('on its side or roof, and beside the trail', () => {
    const lies = new Stuck(); go(lies, 2, { upset: true });
    const beside = new Stuck(); go(beside, 3, { offTrail: true });
    expect([lies.why, beside.why]).toEqual(['upset', null]);
    go(beside, 2, { offTrail: true });
    expect(beside.why).toBe('beside');
    lies.begin();
    expect(lies.why).toBeNull();
  });
});

describe('the last good place', () => {
  const level = new Quaternion();
  const along = (good: LastGood, from: number, to: number) => { for (let s = from; s <= to; s += 0.4) good.note(s, 0, 0, level, s, 1); };

  it('is some metres before what has stopped him, and further back every time that he asks again', () => {
    const good = new LastGood();
    along(good, 0, 50);
    const first = good.take(50)!.s;
    expect(50 - first).toBeGreaterThanOrEqual(6);
    expect(50 - first).toBeLessThan(9);
    along(good, first, 49);
    const second = good.take(49)!.s;
    expect(50 - second).toBeGreaterThanOrEqual(16);
    expect(50 - second).toBeLessThan(19);
    along(good, second, 90);
    expect(90 - good.take(90)!.s, 'after he has got further it begins anew').toBeLessThan(9);
  });

  it('is the oldest one there is rather than none, and none after a new drive', () => {
    const good = new LastGood();
    expect(good.take(10)).toBeNull();
    along(good, 9, 10);
    expect(good.take(10)!.s).toBe(9);
    good.forget();
    expect(good.take(10)).toBeNull();
  });

  it('stands on all wheels and nearly level', () => {
    const lean = (degrees: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (degrees * Math.PI) / 180);
    expect([standsWell(lean(5), 4, 4), standsWell(lean(5), 3, 4), standsWell(lean(25), 4, 4)]).toEqual([true, false, false]);
  });
});
