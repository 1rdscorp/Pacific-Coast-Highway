/** Fuel, water, oil, boost and miles: what the gauges show of an engine. */
import { describe, expect, it } from 'vitest';
import { GAUGES } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';
import { oilPressure, Vitals, type Burner } from '../../src/vehicles/parts/Vitals';
import { SUPERCAR } from '../../src/vehicles/Supercar';
import { REAL, TestTrack } from '../../tools/car/TestTrack';

const MPH = 0.44704;
const CAR = PHYSICS.sedan;
const TRUCK = PHYSICS.truck;
const RED = { car: 245, truck: 225 }; // where the red zone begins on the faces in the models, degrees Fahrenheit

/** An engine that always turns and pulls the same. */
const engine = (rpm: number, torque: number, drag = CAR.engine.drag): Burner => ({ rpm, spin: (rpm * Math.PI) / 30, torque, n: { drag } });
const run = (vitals: Vitals, seconds: number, burner: Burner, speed = 0, each?: () => void) => {
  for (let k = 0; k < seconds * 120; k++) {
    vitals.tick(1 / 120, burner, speed);
    each?.();
  }
};

/** Miles per gallon at a steady speed on a level road. */
async function economy(track: TestTrack<TestTrack['car']>, mph: number): Promise<number> {
  const goal = mph * MPH;
  const { vitals } = track.car;
  track.put(goal);
  Object.assign(track.input, REAL);
  let sum = 0;
  const hold = () => {
    const slow = goal - track.car.speed;
    sum += slow * track.physics.dt;
    track.input.throttle = Math.max(0, Math.min(1, slow * 0.6 + sum * 0.25 + 0.15));
  };
  track.run(30, hold);
  const [miles, gallons] = [vitals.odometer, vitals.burnt];
  track.run(30, hold);
  expect(track.car.speed / MPH).toBeCloseTo(mph, 0);
  return (vitals.odometer - miles) / (vitals.burnt - gallons);
}

describe('fuel', () => {
  it('goes as far as in real cars and trucks', async () => {
    const car = await economy(await TestTrack.create(), 60);
    expect(car).toBeGreaterThan(32);
    expect(car).toBeLessThan(45);
    const [full, empty] = [await TestTrack.truck('full'), await TestTrack.truck('empty')].map((t) => t as unknown as TestTrack<TestTrack['car']>);
    const loaded = await economy(full!, 60);
    expect(loaded).toBeGreaterThan(5);
    expect(loaded).toBeLessThan(7);
    expect(await economy(empty!, 60)).toBeGreaterThan(loaded + 1);
  });

  it('burns a little while the engine idles, and nothing while the wheels turn it', async () => {
    const perHour = async (track: TestTrack<TestTrack['car']>) => {
      track.run(5);
      const { burnt } = track.car.vitals;
      track.run(30);
      return (track.car.vitals.burnt - burnt) * 120;
    };
    const car = await perHour(await TestTrack.create()); // gallons
    expect(car).toBeGreaterThan(0.12);
    expect(car).toBeLessThan(0.35);
    const truck = await perHour(await TestTrack.truck('full') as unknown as TestTrack<TestTrack['car']>);
    expect(truck).toBeGreaterThan(0.5);
    expect(truck).toBeLessThan(1.2);

    const downhill = new Vitals(CAR.vitals);
    run(downhill, 60, engine(3000, -29), 20);
    expect(downhill.burnt).toBe(0);
    expect(downhill.fuel).toBe(CAR.vitals.fuel);
  });

  it('never runs out, because there is no gas station', () => {
    const vitals = new Vitals({ ...CAR.vitals, tank: 0.05 });
    run(vitals, 600, engine(5000, 200), 40);
    expect(vitals.burnt).toBeGreaterThan(0.5);
    expect(vitals.fuel).toBe(CAR.vitals.reserve);
  });
});

describe('water', () => {
  it('rests where a real needle rests, is a little hotter on a long climb, and never gets near the red zone', () => {
    const [cruise, climb, stuck] = ([[engine(1500, 65), 25], [engine(3200, 130), 25], [engine(6000, 233), 0]] as const).map(([burner, speed]) => {
      const vitals = new Vitals(CAR.vitals);
      run(vitals, 900, burner, speed);
      return vitals.coolant;
    });
    expect(cruise).toBeGreaterThan(188);
    expect(cruise).toBeLessThan(196);
    expect(climb! - cruise!).toBeGreaterThan(4);
    expect(climb! - cruise!).toBeLessThan(15);
    expect(stuck).toBeLessThan(RED.car - 10);
  });

  it('warms up while the car stands, until the fan comes on, and cools down again', () => {
    const vitals = new Vitals(CAR.vitals);
    const { on, off } = CAR.vitals.cooling.fan;
    const seen = { hottest: 0, coldestAfter: Infinity, first: 0 };
    let seconds = 0;
    run(vitals, 3600, engine(640, 8), 0, () => {
      seconds += 1 / 120;
      seen.hottest = Math.max(seen.hottest, vitals.coolant);
      if (vitals.coolant > on) seen.first ||= seconds;
      if (seen.first) seen.coldestAfter = Math.min(seen.coldestAfter, vitals.coolant);
    });
    expect(seen.first).toBeGreaterThan(120);
    expect(seen.hottest).toBeLessThan(on + 1);
    expect(seen.coldestAfter).toBeGreaterThan(off - 1);
    expect(seen.coldestAfter).toBeLessThan(off + 0.1);
  });

  it('of the truck climbs for minutes on a long hill, and then the fan keeps it down', () => {
    const vitals = new Vitals(TRUCK.vitals);
    const pulling = engine(1500, 2150, TRUCK.engine.drag);
    let seconds = 0;
    while (vitals.coolant < TRUCK.vitals.cooling.fan.on && seconds < 900) {
      vitals.tick(1 / 120, pulling, 13);
      seconds += 1 / 120;
    }
    expect(seconds).toBeGreaterThan(60);
    expect(seconds).toBeLessThan(600);
    let hottest = 0;
    run(vitals, 900, pulling, 13, () => { hottest = Math.max(hottest, vitals.coolant); });
    expect(hottest).toBeLessThan(TRUCK.vitals.cooling.fan.on + 1);
    expect(hottest).toBeLessThan(RED.truck - 10);
  });
});

describe('oil and boost of the diesel', () => {
  const { oil } = TRUCK.vitals;

  it('oil pressure follows the engine speed, and cold oil has more of it', () => {
    expect(oilPressure(oil, TRUCK.engine.idleRpm, oil.at)).toBeGreaterThan(14);
    expect(oilPressure(oil, TRUCK.engine.idleRpm, oil.at)).toBeLessThan(25);
    expect(oilPressure(oil, 1400, oil.at)).toBeGreaterThan(35);
    expect(oilPressure(oil, 1400, oil.at)).toBeLessThan(50);
    expect(oilPressure(oil, 1400, 120)).toBeGreaterThan(1.2 * oilPressure(oil, 1400, oil.at));
    expect(oilPressure(oil, 2100, 40)).toBe(oil.most);
    expect(oil.most).toBeLessThan(GAUGES.truck.needle_oil!.to);
  });

  it('boost builds up a moment after the pedal, is gone while a gear is changed, and with the foot off', async () => {
    const t = await TestTrack.truck('full');
    Object.assign(t.input, REAL);
    const { truck } = t.car.dash;
    t.run(2);
    expect(truck.boost).toBe(0);
    t.input.throttle = 1;
    let most = 0;
    let changing = Infinity;
    let atOnce = Infinity;
    t.run(0.3);
    atOnce = truck.boost;
    t.run(40, () => {
      most = Math.max(most, truck.boost);
      if (most > 20 && t.car.gearbox.shifting) changing = Math.min(changing, truck.boost);
    });
    expect(atOnce).toBeLessThan(5);
    expect(most).toBeGreaterThan(25);
    expect(most).toBeLessThan(GAUGES.truck.needle_boost!.to);
    expect(changing).toBe(0);
    t.input.throttle = 0;
    t.run(4);
    expect(truck.boost).toBe(0);
  });
});

describe('miles', () => {
  it('are counted in both directions, and not while the vehicle stands', () => {
    const vitals = new Vitals(CAR.vitals);
    run(vitals, 60, engine(1500, 60), 26.8224); // a mile a minute
    expect(vitals.odometer - CAR.vitals.odometer).toBeCloseTo(1, 3);
    run(vitals, 60, engine(1500, 60), -2.68224);
    expect(vitals.odometer - CAR.vitals.odometer).toBeCloseTo(1.1, 3);
    run(vitals, 60, engine(620, 0));
    expect(vitals.odometer - CAR.vitals.odometer).toBeCloseTo(1.1, 3);
  });
});

it('a car with a dial for it has oil pressure as well: more when it is revved, and within its scale', async () => {
  const fast = await TestTrack.create({ kind: SUPERCAR });
  fast.run(0.5);
  const idles = fast.car.dash.oil!;
  Object.assign(fast.input, { ...REAL, throttle: 1 });
  fast.run(3);
  expect(idles).toBeGreaterThan(15);
  expect(fast.car.dash.oil!).toBeGreaterThan(2 * idles);
  expect(fast.car.dash.oil!).toBeLessThan(GAUGES.supercar.needle_oil!.to);
  const plain = await TestTrack.create();
  plain.run(0.1);
  expect(plain.car.dash.oil, 'the sedan has none').toBeUndefined();
});

it('none of it changes how a vehicle drives', async () => {
  const drive = async (vitals: typeof CAR.vitals) => {
    const own = CAR.vitals;
    CAR.vitals = vitals;
    try {
      const t = await TestTrack.create({ grade: 0.04 });
      Object.assign(t.input, { ...REAL, throttle: 0.7, steer: -0.02 });
      t.run(12);
      return { x: t.x, z: t.z, rpm: t.car.dash.rpm, fuel: t.car.dash.fuel };
    } finally {
      CAR.vitals = own;
    }
  };
  const usual = await drive(CAR.vitals);
  const thirsty = await drive({ ...CAR.vitals, tank: 0.02, efficiency: 0.01, cooling: { ...CAR.vitals.cooling, start: 400 } });
  expect(thirsty.fuel).toBe(CAR.vitals.reserve);
  expect({ ...thirsty, fuel: 0 }).toEqual({ ...usual, fuel: 0 });
});
