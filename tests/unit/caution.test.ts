/** How fast auto-drive goes on wet roads, in fog and in the dark, and how it slows down when that changes. */
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { Conditions } from '../../src/conditions/Conditions';
import { Caution } from '../../src/vehicles/Caution';
import type { Manner } from '../../src/vehicles/Autopilot';

const MPH = 0.44704;
const CAR: Manner = PHYSICS.autopilot;
const TRUCK: Manner = { ...PHYSICS.autopilot, ...PHYSICS.truck.autopilot };
const NOON = 13;
const NIGHT = 23;
const FAST = 55 * MPH;
/** On the coast, and above the fog. */
const [LOW, HIGH] = [30, 160];

/** The speed that it settles for where it would go at `planned` on a dry, clear day, mph. */
function settled(manner: Manner, conditions: Conditions, headlights: 'off' | 'low' | 'high' = 'off', height = LOW, planned = FAST): number {
  const caution = new Caution(manner);
  for (let t = 0; t < 60; t += 0.1) caution.look(0.1, conditions, height, 0, headlights);
  return caution.most(planned) / MPH;
}
/** Feet it takes from a speed until it stands: the time to react, and then the brakes. */
const stops = (mph: number, { sight }: Manner, wet: boolean): number => {
  const v = mph * MPH;
  return (v * sight.reacts + (v * v) / (2 * (wet ? sight.brakes.wet : sight.brakes.dry))) / 0.3048;
};

describe('auto-drive', () => {
  it('changes nothing on a clear dry day, not by a hair', () => {
    const caution = new Caution(CAR);
    for (const planned of [0, 3.7, 12.345, FAST]) expect(caution.most(planned)).toBe(planned);
    for (let t = 0; t < 5; t += 0.1) caution.look(0.1, new Conditions('clear', 17), LOW, FAST, 'off');
    for (const planned of [0, 3.7, 12.345, FAST]) expect(caution.most(planned)).toBe(planned);
  });

  it('goes 5 to 10 mph slower in the rain, and the truck about a quarter, but less so in slow bends', () => {
    const rain = new Conditions('rain', NOON);
    expect(55 - settled(CAR, rain, 'low')).toBeGreaterThan(5);
    expect(55 - settled(CAR, rain, 'low')).toBeLessThan(10);
    const truck = settled(TRUCK, rain, 'low') / 55;
    expect(truck).toBeGreaterThan(0.68);
    expect(truck).toBeLessThan(0.78);
    for (const manner of [CAR, TRUCK]) expect(settled(manner, rain, 'low', LOW, 18 * MPH)).toBeGreaterThan(16);
  });

  it('gets used to a wet road in as many seconds as the settings say', () => {
    const rain = new Conditions('rain', NOON);
    for (const notices of [CAR.wet.notices, 3]) {
      const caution = new Caution({ ...CAR, wet: { ...CAR.wet, notices } });
      const after = (seconds: number) => {
        for (let k = 0; k < 100; k++) caution.look(seconds / 100, rain, LOW, 0, 'low');
        return caution.most(FAST) / FAST;
      };
      expect(after(notices / 2)).toBeCloseTo((1 + CAR.wet.fast) / 2, 2);
      expect(after(notices / 2)).toBeCloseTo(CAR.wet.fast, 2);
    }
  });

  it('sees at once how wet the road is when it takes the wheel, but slows down for that from the speed that it finds', () => {
    /** The share of its dry speed that it allows itself in the first moment. */
    const first = (speed: number, manner = TRUCK) => {
      const caution = new Caution(manner);
      caution.begin();
      caution.look(1 / 60, new Conditions('rain', NOON), LOW, speed * FAST, 'low');
      return caution.most(FAST) / FAST;
    };
    for (const slower of [0, 0.3, TRUCK.wet.fast]) expect(first(slower), `${slower}`).toBeCloseTo(TRUCK.wet.fast, 5);
    for (const faster of [0.8, 0.9, 1]) expect(first(faster), `${faster}`).toBeCloseTo(faster, 5);
    expect(first(1.3)).toBe(1);
    expect(first(0.9, { ...TRUCK, wet: { ...TRUCK.wet, slow: 1, fast: 1 } }), 'somebody wants it bold').toBe(1);
  });

  it('never goes faster than it can see and stop: at night within the light of its lamps', () => {
    const night = new Conditions('clear', NIGHT);
    for (const [manner, wet, conditions] of [[CAR, false, night], [TRUCK, false, night], [CAR, true, new Conditions('rain', NIGHT)], [TRUCK, true, new Conditions('rain', NIGHT)]] as const) {
      const [low, high] = [settled(manner, conditions, 'low'), settled(manner, conditions, 'high')];
      const share = wet ? manner.sight.murky : 1;
      expect(stops(low, manner, wet)).toBeLessThan(250 * share + 1);
      expect(stops(high, manner, wet)).toBeLessThan(430 * share + 1);
      expect(high).toBeGreaterThan(low + 5);
      expect(low).toBeGreaterThan(25);
    }
    expect(settled(CAR, night, 'low')).toBeCloseTo(41, 0);
    // high beams in fog only blind the driver
    const fog = new Conditions('fog', NIGHT);
    expect(settled(CAR, fog, 'high')).toBeCloseTo(settled(CAR, fog, 'low'), 5);
    expect(settled(CAR, fog, 'high', HIGH)).toBeGreaterThan(settled(CAR, fog, 'low', HIGH) + 5); // but not above it
  });

  it('creeps along when somebody switches off its lamps at night, and does not care by day', () => {
    expect(settled(CAR, new Conditions('clear', NIGHT))).toBeLessThan(32);
    expect(settled(CAR, new Conditions('clear', NIGHT))).toBeGreaterThan(10);
    for (const hour of [7, 13, 20.3]) expect(settled(CAR, new Conditions('clear', hour)), `${hour}`).toBeCloseTo(55, 5);
  });

  it('is held up by ordinary fog in daylight only as much as by its damp road, but by thick fog, and above it no more than that', () => {
    const fog = new Conditions('fog', NOON);
    const damp = settled(CAR, fog, 'low');
    expect(damp).toBeGreaterThan(52);
    fog.now.fog = 0.06; // one sees 160 ft
    expect(settled(CAR, fog, 'low')).toBeLessThan(35);
    expect(settled(CAR, fog, 'low')).toBeGreaterThan(20);
    expect(stops(settled(CAR, fog, 'low'), CAR, false) * 0.3048).toBeLessThan(fog.sight(LOW));
    expect(settled(CAR, fog, 'low', HIGH)).toBeCloseTo(damp, 5);
  });

  it('gets slower bit by bit as night falls, without a jump', () => {
    const conditions = new Conditions('clear', 20.5);
    let before = settled(CAR, conditions, 'low');
    expect(before).toBeCloseTo(55, 5);
    for (let hour = 20.5; hour < 22; hour += 1 / 60) {
      conditions.setTime(hour);
      const now = settled(CAR, conditions, 'low');
      expect(now).toBeLessThan(before + 1e-6);
      expect(before - now, `${hour}`).toBeLessThan(3);
      before = now;
    }
    expect(before).toBeCloseTo(41, 0);
  });

  it('slows down gently, however suddenly the weather changes', () => {
    for (const [manner, change] of [CAR, TRUCK].flatMap((m) => [
      [m, (c: Conditions) => c.setWeather('rain', true)], [m, (c: Conditions) => c.setTime(NIGHT)], [m, (c: Conditions) => { c.now.fog = 0.08; }],
    ] as const)) {
      const caution = new Caution(manner);
      const conditions = new Conditions('clear', NOON);
      const dt = 1 / 60;
      for (let t = 0; t < 3; t += dt) caution.look(dt, conditions, LOW, FAST, 'low');
      change(conditions);
      let speed = caution.most(FAST);
      const target = settled(manner, conditions, 'low') * MPH;
      let seconds = 0;
      for (; seconds < 60 && speed > target + 0.05; seconds += dt) {
        caution.look(dt, conditions, LOW, speed, 'low');
        const now = Math.min(speed, caution.most(FAST)); // a vehicle that follows at once
        expect((speed - now) / dt).toBeLessThan(manner.braking * 1.35);
        speed = now;
      }
      expect(seconds).toBeLessThan(40);
      expect(speed).toBeLessThan(target + 0.06);
    }
  });

  it('may go faster again at once when the fog lifts', () => {
    const caution = new Caution(CAR);
    const conditions = new Conditions('fog', NOON);
    conditions.now.fog = 0.08;
    for (let t = 0; t < 30; t += 0.1) caution.look(0.1, conditions, LOW, 10, 'low');
    expect(caution.most(FAST)).toBeLessThan(FAST - 5);
    conditions.setWeather('clear', true);
    caution.look(0.1, conditions, LOW, 10, 'low');
    expect(caution.most(FAST)).toBeGreaterThan(0.95 * FAST); // the road dries more slowly
  });
});
