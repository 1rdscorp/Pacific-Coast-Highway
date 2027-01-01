/** When the game offers by itself to put the player back on the trail, and where he goes then. */
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LastGood, standsWell } from '../../src/game/LastGood';
import { Stuck } from '../../src/game/Stuck';
import { Trailside } from '../../src/game/Trailside';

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

  it('stands on all wheels and no steeper than the trail', () => {
    const lean = (degrees: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (degrees * Math.PI) / 180);
    expect([standsWell(lean(5), 4, 4), standsWell(lean(24), 4, 4), standsWell(lean(5), 3, 4), standsWell(lean(35), 4, 4)]).toEqual([true, true, false, false]);
  });
});

describe('what the player is told on a trail', () => {
  const trail = { level: 'difficult', nearest: () => ({ s: 50, distance: 0 }) } as never;
  const origin = { toMapX: (x: number) => x, toMapZ: (z: number) => z } as never;
  /** A 4x4 that stands there with its wheels spinning. `reaches`: its winch would find a tree. */
  const stands = ({ reaches = false, hooked = false, turns = null as 'in' | null, upset = false, offroad = true, water = 0 } = {}) => ({
    object: { position: new Vector3(), quaternion: new Quaternion() }, upset, speed: 0, wheelsDown: 4, tyres: Array.from({ length: 4 }, () => ({ touching: true, slide: 3, surface: 'rock', water })),
    dash: offroad ? { offroad: { winch: { hooked, turns } } } : {}, winchReaches: () => reaches,
  });
  const hint = (v: ReturnType<typeof stands>, seconds = 8, byway = trail): string | null => {
    const side = new Trailside();
    for (let t = 0; t < seconds; t += 0.1) side.look(0.1, v as never, origin, { byway, s: 50, beyond: -1, way: 1 }, 0.6, false);
    return side.hint;
  };

  it('is how to get back, and that the winch helps if there is one that reaches something', () => {
    expect(hint(stands())).toBe('Stuck? Press {reset} to get back on the trail');
    expect(hint(stands({ reaches: true }))).toBe('Stuck? Press {winch} for the winch, or {reset} to get back on the trail');
    expect(hint(stands({ reaches: true, hooked: true }))).toBe('Stuck? Hold {cableIn} to pull, or press {reset} to get back on the trail');
    expect(hint(stands({ reaches: true, upset: true }))).toBe('Press {winch} for the winch, or {reset} to get back on the trail');
    expect(hint(stands({ offroad: false }))).toBe('Stuck? Press {reset} to get back on the trail');
  });

  it('is nothing while the winch pulls, after a short while, or on any other road', () => {
    expect(hint(stands({ hooked: true, turns: 'in' }))).toBeNull();
    expect(hint(stands(), 3)).toBeNull();
    expect(hint(stands(), 8, null as never)).toBeNull();
  });

  it('nobody is put back into the middle of a river', () => {
    const back = (water: number) => {
      const side = new Trailside();
      side.look(0.1, stands({ water }) as never, origin, { byway: trail, s: 50, beyond: -1, way: 1 }, 0, false);
      return side.back(0, 0)!;
    };
    expect(back(5).pose).toBeDefined();
    expect(back(300), 'but to the middle of the trail before it').toMatchObject({ s: 44, way: 1 });
    expect(back(300).pose).toBeUndefined();
  });
});
