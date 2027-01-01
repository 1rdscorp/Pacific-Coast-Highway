import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, suits, type Action } from '../../src/config/controls';
import { Departure } from '../../src/ui/Departure';
import { allControls, firstControls, groupsOfActions, ONLY_4X4 } from '../../src/ui/keyList';
import { tooFast } from '../../src/ui/speeding';
import { Afterglow, latch, steady } from '../../src/ui/steady';
import { repeat } from './helpers';

/** What is on display after each of the readings. */
function run<T>(readings: number[], start: T, next: (reading: number, shown: T) => T): T[] {
  let shown = start;
  return readings.map((r) => (shown = next(r, shown)));
}
const changes = (list: unknown[]) => list.filter((v, i) => i > 0 && v !== list[i - 1]).length;

describe('readings on the display', () => {
  it('shows the nearest whole number and does not flicker between two of them', () => {
    for (const mph of [0, 0.3, 7.2, 44.38, 44.62, 99.7, 130]) expect(steady(mph, 20)).toBe(Math.round(mph));
    const trembling = Array.from({ length: 200 }, (_, k) => 44.5 + 0.09 * Math.sin(k * 1.7));
    expect(changes(trembling.map(Math.round))).toBeGreaterThan(50); // this is what it is for
    expect(changes(run(trembling, 44, steady))).toBe(0);
    const pullingAway = Array.from({ length: 600 }, (_, k) => k / 10);
    expect(new Set(run(pullingAway, 0, steady)).size).toBe(61); // every number from 0 to 60 has its turn
    expect(run(pullingAway.reverse(), 60, steady).at(-1)).toBe(0);
  });

  it('switches a light on and off at two different levels', () => {
    const level = { on: 0.9, off: 0.86 };
    const light = run([0.5, 0.89, 0.9, 0.88, 0.91, 0.87, 0.85, 0.89], false, (v, lit) => latch(v, lit, level));
    expect(light).toEqual([false, false, true, true, true, true, false, false]);
  });

  it('keeps a lamp lit long enough to be seen, however short its cause and however slow the frames', () => {
    for (const fps of [15, 60, 144]) {
      const lamp = new Afterglow(0.72);
      expect(lamp.update(false, 1 / fps)).toBe(false);
      expect(lamp.update(true, 1 / fps)).toBe(true);
      const frames = repeat(() => {}, () => !lamp.update(false, 1 / fps));
      expect(Math.abs(frames / fps - 0.72)).toBeLessThan(1.01 / fps);
    }
    const atOnce = new Afterglow(0);
    expect([true, false, true, false].map((on) => atOnce.update(on, 1 / 60))).toEqual([true, false, true, false]);
  });

  it('turns yellow for whoever is clearly too fast, and does not come and go at a steady speed', () => {
    const at = (limit: number, ...speeds: number[]) => run(speeds, false, (mph, before) => tooFast(mph, limit, before));
    expect(at(55, 50, 55, 58, 59, 62, 58, 57, 58)).toEqual([false, false, false, true, true, true, false, false]);
    expect(at(25, 25, 28, 29)).toEqual([false, false, true]);
    expect([at(55, 48), at(45, 48), at(35, 48)], 'where a lower limit begins').toEqual([[false], [false], [true]]);
    const cruising = Array.from({ length: 600 }, (_, k) => 58.5 + 0.4 * Math.sin(k / 9));
    expect(changes(at(55, ...cruising))).toBeLessThanOrEqual(1);
  });
});

describe('lists of controls', () => {
  const actions = (rows: { actions?: Action[] }[]) => rows.flatMap((row) => row.actions ?? []);

  it('names every key in the help panel', () => {
    const groups = allControls();
    const listed = groups.flatMap((group) => actions(group.rows));
    expect(listed.slice().sort()).toEqual(Object.keys(DEFAULT_KEYS).sort()); // and none twice
  });

  it('has the same groups on the controls screen', () => {
    expect(groupsOfActions()).toEqual(allControls().map(({ title, rows }) => ({ title, actions: actions(rows) })));
  });

  it('says under "Only in the truck" what is only for the truck, and what is only for the 4x4s in a list of its own', () => {
    for (const { title, rows } of allControls()) {
      for (const action of actions(rows)) expect((['car', '4x4', 'truck'] as const).filter((v) => suits(action, v)), `${title}: ${action}`).toEqual(
        title === 'Only in the truck' ? ['truck'] : title === ONLY_4X4 ? ['4x4'] : action === 'stability' ? ['car', '4x4'] : ['car', '4x4', 'truck']);
    }
  });

  it('shows on the start screen what matters for the chosen vehicle', () => {
    const [car, empty, full] = (['car', 'truck-empty', 'truck-full'] as const).map((vehicle) => actions(firstControls(vehicle)));
    const onlyTruck: Action[] = ['engineBrake', 'trailer', 'mirrors'];
    expect(car).toContain('stability');
    expect(car!.filter((a) => onlyTruck.includes(a))).toEqual([]);
    expect(full).toEqual(expect.arrayContaining(onlyTruck));
    expect(full).not.toContain('stability');
    expect(empty).toEqual(full);
    const switches: Action[] = ['driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch'];
    for (const vehicle of ['suv', 'open4x4'] as const) {
      const four = actions(firstControls(vehicle));
      expect(four).toEqual(expect.arrayContaining([...car!, ...switches]));
      expect(four.filter((a) => onlyTruck.includes(a))).toEqual([]);
    }
    expect([...car!, ...full!].filter((a) => switches.includes(a))).toEqual([]);
    for (const both of ['throttle', 'brake', 'left', 'right', 'handbrake', 'shiftUp', 'camera', 'reset'] as const) {
      expect(car, both).toContain(both);
      expect(full, both).toContain(both);
    }
  });

  it('begins on the start screen with what a beginner needs, because a low window shows only the first rows', () => {
    const order = (vehicle: 'car' | 'suv' | 'truck-full', onTrail = false) => actions(firstControls(vehicle, onTrail)).join(' ');
    expect(order('suv')).toMatch(/^throttle brake left right driveMode camera reset autodrive signalLeft signalRight horn /);
    expect(order('suv', true), 'on a trail').toMatch(/^throttle brake left right driveMode lockers hillDescent tirePressure winch reset camera signalLeft /);
    expect(order('suv', true).split(' ').sort()).toEqual(order('suv').replace('autodrive ', '').split(' ').sort());
    expect(order('car')).toMatch(/^throttle brake left right camera reset autodrive signalLeft signalRight horn /);
    expect(order('truck-full')).toMatch(/^throttle brake left right engineBrake camera reset autodrive signalLeft signalRight horn /);
    for (const vehicle of ['car', 'truck-full'] as const) expect(firstControls(vehicle).findIndex(({ does }) => does === 'Reverse')).toBe(3);
  });

  it('leaves out there what has a button of its own: the map, help and the menu', () => {
    for (const action of actions(firstControls('truck-full'))) expect(['map', 'help', 'pause']).not.toContain(action);
  });
});

describe('driving off after choosing a vehicle', () => {
  /** A vehicle that arrives when the test says so. */
  const order = (name: string) => {
    let arrive = () => {};
    const coming = new Promise<string>((done) => { arrive = () => done(name); });
    return { coming, arrive: async () => { arrive(); await coming; await Promise.resolve(); } };
  };
  const setUp = () => {
    const log: string[] = [];
    const departure = new Departure<string>();
    const expect = (vehicle: { coming: Promise<string> }, good = true) => departure.expect(vehicle.coming, (name) => { log.push(name); return good; });
    return { log, departure, expect, drive: (to = 'drive') => departure.go(() => log.push(to)) };
  };

  it('goes at once when nothing is on its way', () => {
    const { log, drive } = setUp();
    expect(drive()).toBe(true);
    expect(log).toEqual(['drive']);
  });

  it('waits for the vehicle and then goes by itself, once', async () => {
    const { log, drive, expect: wait } = setUp();
    const truck = order('truck');
    wait(truck);
    expect([drive('here'), drive('there')]).toEqual([false, false]); // the last press counts
    expect(log).toEqual([]);
    await truck.arrive();
    expect(log).toEqual(['truck', 'there']);
    expect(drive()).toBe(true);
  });

  it('waits for the last vehicle that was chosen, whichever arrives first', async () => {
    const { log, drive, expect: wait } = setUp();
    const [empty, full] = [order('empty'), order('full')];
    wait(empty);
    drive();
    wait(full);
    await empty.arrive();
    expect(log).toEqual([]);
    await full.arrive();
    expect(log).toEqual(['full', 'drive']);
  });

  it('stays when the player has turned to something else, or when the vehicle did not come', async () => {
    const { log, departure, drive, expect: wait } = setUp();
    const [first, second] = [order('first'), order('second')];
    wait(first);
    drive();
    departure.stay();
    await first.arrive();
    wait(second, false);
    drive();
    await second.arrive();
    expect(log).toEqual(['first', 'second']);
    expect(drive()).toBe(true);
  });
});
