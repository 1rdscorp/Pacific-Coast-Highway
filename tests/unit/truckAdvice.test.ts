import { describe, expect, it } from 'vitest';
import { TruckAdvice, type TruckState } from '../../src/vehicles/TruckAdvice';

const DT = 1 / 120;
const CALM: TruckState = {
  trailer: 'full', byHand: true, speed: 20, slope: 0, pedal: 0, drum: 200, fades: 500, engineBrake: 0, steps: 3, pull: 0, upset: false,
};

/** A driver who writes down what the truck says. */
function driver() {
  const said: string[] = [];
  const advice = new TruckAdvice((message) => said.push(message));
  return { advice, said, drive: (seconds: number, now: Partial<TruckState> = {}) => { for (let t = 0; t < seconds; t += DT) advice.tick(DT, { ...CALM, ...now }); } };
}

describe('what the truck tells its driver', () => {
  it('says nothing on an ordinary drive', () => {
    const { said, drive } = driver();
    drive(60, { pedal: 0.3, pull: 0.2 });
    drive(4, { pedal: 0.5, slope: -0.06 });
    expect(said).toEqual([]);
  });

  it('warns of bends, once a minute, before the trailer tips over: the full one sooner than the empty one', () => {
    const { advice, said, drive } = driver();
    drive(1, { pull: 0.33 });
    expect(said).toEqual(['Too fast for this bend. A full trailer tips over well below the speed limit.']);
    drive(20);
    drive(1, { pull: 0.33 });
    expect(said).toHaveLength(1);
    drive(61);
    drive(1, { pull: 0.33, trailer: 'empty' });
    expect(said).toHaveLength(1);
    drive(1, { pull: 0.5, trailer: 'empty' });
    expect(said.slice(1)).toEqual(['Too fast for this bend.']);
    expect(advice.tipped).toBe(false);
  });

  it('says nothing about bends to auto-drive or without a trailer, and does not mind a short jolt', () => {
    const { said, drive } = driver();
    drive(3, { pull: 0.35, byHand: false });
    drive(3, { pull: 0.6, trailer: null });
    drive(0.03, { pull: 0.8 });
    drive(3, { pull: 0.35, speed: 7 }); // turning round in a wide place
    expect(said).toEqual([]);
  });

  it('knows whether the truck lies on its side because of a bend', () => {
    const fast = driver();
    fast.drive(2, { pull: 0.45 });
    fast.drive(3, { upset: true });
    expect(fast.advice.tipped).toBe(true);
    fast.advice.placed(false);
    fast.drive(1);
    expect(fast.advice.tipped).toBe(false);
    const pushed = driver(); // rolled down a slope beside the road
    pushed.drive(2, { pull: 0.1 });
    pushed.drive(3, { upset: true, pull: 1 });
    expect(pushed.advice.tipped).toBe(false);
  });

  it('points out the engine brake on a long hill, unless the driver has found it', () => {
    const hill = { pedal: 0.4, slope: -0.05 };
    const { said, drive } = driver();
    drive(6, hill);
    drive(60, hill);
    expect(said).toEqual(['Long downhill: {engineBrake} switches on the engine brake and saves your brakes.']);
    const knows = driver();
    knows.advice.knowsEngineBrake();
    knows.drive(60, hill);
    for (const other of [{ trailer: 'empty' as const }, { trailer: null }, { byHand: false }]) knows.drive(60, { ...hill, ...other });
    expect(knows.said).toEqual([]);
  });

  it('says one thing after the other: a bend comes first, and nothing that it has wiped off the screen is lost', () => {
    const [bend, hill] = [/^Too fast for this bend/, /^Long downhill/];
    const braking = { pedal: 0.4, slope: -0.05 };
    const both = driver();
    both.drive(4.5, braking);
    both.drive(1, { ...braking, pull: 0.35 }); // the hill has been long enough just now, too
    both.drive(5, braking);
    expect(both.said).toEqual([expect.stringMatching(bend)]);
    both.drive(60, braking);
    expect(both.said).toEqual([expect.stringMatching(bend), expect.stringMatching(hill)]);
    const wiped = driver();
    wiped.drive(5.5, braking);
    wiped.drive(1, { ...braking, pull: 0.35 }); // a moment after the word about the hill
    wiped.drive(20, braking);
    expect(wiped.said).toEqual([expect.stringMatching(hill), expect.stringMatching(bend), expect.stringMatching(hill)]);
    const understood = driver();
    understood.drive(5.5, braking);
    understood.advice.knowsEngineBrake();
    understood.drive(1, { ...braking, pull: 0.35 });
    understood.drive(60, braking);
    expect(understood.said).toEqual([expect.stringMatching(hill), expect.stringMatching(bend)]);
    const hot = driver();
    hot.drive(1, { pull: 0.35 });
    hot.drive(1, { drum: 520 });
    expect(hot.said).toHaveLength(1);
    hot.drive(6, { drum: 520 });
    hot.drive(60, { drum: 520 });
    expect(hot.said).toEqual([expect.stringMatching(bend), expect.stringMatching(/^The brakes are hot/)]);
  });

  it('says what helps against hot brakes, and never to press V when that would switch the engine brake off', () => {
    const says = (now: Partial<TruckState>) => {
      const { said, drive } = driver();
      drive(1, { drum: 520, ...now });
      expect(said).toHaveLength(1);
      return said[0]!;
    };
    expect(says({})).toBe('The brakes are hot and hold less. Slow down and use the engine brake: {engineBrake}.');
    expect(says({ engineBrake: 2 })).toBe('The brakes are hot and hold less. Slow down. {engineBrake} makes the engine brake stronger.');
    for (const now of [{ engineBrake: 3 }, { byHand: false }]) expect(says(now)).toBe('The brakes are hot and hold less. Slow down, or stop and let them cool.');
  });

  it('warns of hot brakes again only after they have cooled', () => {
    const { advice, said, drive } = driver();
    drive(1, { drum: 520 });
    drive(1, { drum: 450 });
    drive(1, { drum: 520 });
    expect(said).toHaveLength(1);
    advice.placed(false); // put back on the road with the same hot brakes
    drive(1, { drum: 520 });
    expect(said).toHaveLength(1);
    drive(1, { drum: 390 });
    drive(1, { drum: 520 });
    expect(said).toHaveLength(2);
    advice.placed(true);
    drive(1, { drum: 520 });
    expect(said).toHaveLength(3);
  });
});
