/** Turn signals and hazard lights: how fast they flash, and what switches them off. */
import { beforeAll, describe, expect, it } from 'vitest';
import { CANCELS, FLASHES } from '../../src/config/signals';
import { PHYSICS } from '../../src/config/physics';
import { Autopilot } from '../../src/vehicles/Autopilot';
import type { Sedan } from '../../src/vehicles/Sedan';
import type { Truck } from '../../src/vehicles/Truck';
import { TurnSignals, type SignalKey } from '../../src/vehicles/TurnSignals';
import { allDark, allOff, type Outside, type Vehicle } from '../../src/vehicles/Vehicle';
import { KEYS, TestTrack } from '../../tools/car/TestTrack';
import { hasMap, loadRoad } from './helpers';

const DEGREES = 180 / Math.PI;

/** Somebody at the wheel of a car or a truck, whose steering wheel is where the test puts it. */
class Driver {
  readonly signals = new TurnSignals();
  readonly outside: Outside = allOff();
  /** Degrees to the right. */
  wheel = 0;
  /** What has been switched off by itself so far. */
  over = 0;

  constructor(private readonly truck = false) {}

  press(key: SignalKey): string { return this.signals.press(key); }
  frame(dt: number): string {
    const dash = (this.truck ? { truck: {} } : {}) as Vehicle['dash'];
    if (this.signals.update(dt, { outside: this.outside, steeringWheel: this.wheel / DEGREES, dash })) this.over++;
    return this.now;
  }
  get now(): string { return `${this.outside.signal} ${this.outside.flash ? 'lit' : 'dark'}`; }
  /** Turns the steering wheel to one place after the other, a degree per frame. */
  steer(...places: number[]): Outside['signal'] {
    for (const place of places) while (this.wheel !== place) { this.wheel += Math.sign(place - this.wheel); this.frame(1 / 60); }
    return this.outside.signal;
  }
}

describe('the flashes', () => {
  it.each([15, 60, 144])('come 85 times a minute and are lit half of the time, at %i frames a second', (fps) => {
    const d = new Driver();
    d.press('signalLeft');
    const lit = Array.from({ length: 60 * fps }, () => d.frame(1 / fps).endsWith('lit'));
    const flashes = lit.filter((on, k) => on && !lit[k - 1]).length;
    expect(Math.abs(flashes - FLASHES.perMinute)).toBeLessThanOrEqual(1);
    expect(FLASHES.perMinute, 'the law').toBeGreaterThanOrEqual(60);
    expect(FLASHES.perMinute).toBeLessThanOrEqual(120);
    expect(lit.filter(Boolean).length / lit.length).toBeCloseTo(0.5, 1);
  });

  it('begin at once, also when the driver changes his mind in the dark half', () => {
    const d = new Driver();
    d.frame(0.5);
    d.press('signalLeft');
    expect(d.frame(1 / 60)).toBe('left lit');
    expect(d.frame(0.4)).toBe('left dark');
    d.press('signalRight');
    expect(d.frame(1 / 60)).toBe('right lit');
    d.frame(0.4);
    d.press('hazards');
    expect(d.frame(1 / 60)).toBe('both lit');
  });

  it('stand still in the pause, lit or dark', () => {
    const d = new Driver();
    d.press('hazards');
    const paused = () => new Set(Array.from({ length: 300 }, () => d.frame(0)));
    d.frame(1 / 60);
    expect([...paused()]).toEqual(['both lit']);
    d.frame(0.4);
    expect([...paused()]).toEqual(['both dark']);
  });
});

describe('auto-drive works the lever', () => {
  it('for as long as it needs the signal, whatever the steering wheel does, and puts it back itself', () => {
    const d = new Driver();
    const drive = (side: 'left' | 'off', wheel: number) => { d.signals.hold(side); return d.steer(wheel); };
    d.signals.hold('left');
    expect(d.frame(1 / 60)).toBe('left lit');
    for (const wheel of [-200, 0, 90, 0]) while (d.wheel !== wheel) { d.signals.hold('left'); d.wheel += Math.sign(wheel - d.wheel); expect(d.frame(1 / 60)).toMatch(/^left/); }
    expect(d.over).toBe(0);
    expect(drive('off', 0)).toBe('left'); // the lamps follow in the next frame
    expect(d.frame(1 / 60)).toBe('off dark');
  });

  it('and leaves alone what the player has switched on', () => {
    const d = new Driver();
    d.press('signalRight');
    d.signals.hold('off');
    expect(d.frame(1 / 60)).toMatch(/^right/);
    d.press('hazards');
    d.signals.hold('left');
    d.frame(1 / 60);
    d.signals.hold('off');
    expect(d.frame(1 / 60)).toMatch(/^both/);
    d.press('hazards');
    expect(d.frame(1 / 60)).toBe('off dark');
  });
});

describe('the lever', () => {
  it('goes back with the same key, and over to the other side with the other one', () => {
    const d = new Driver();
    expect(['signalLeft', 'signalLeft', 'signalLeft', 'signalRight', 'signalRight'].map((key) => [d.press(key as SignalKey), d.frame(1 / 60)])).toEqual([
      ['Left turn signal on', 'left lit'], ['Turn signal off', 'off dark'], ['Left turn signal on', 'left lit'], ['Right turn signal on', 'right lit'], ['Turn signal off', 'off dark'],
    ]);
  });

  it('waits under the hazard lights and comes back after them', () => {
    const d = new Driver();
    d.press('signalRight');
    expect([d.press('hazards'), d.frame(1 / 60)]).toEqual(['Hazard lights on', 'both lit']);
    expect([d.press('hazards'), d.frame(1 / 60)]).toEqual(['Hazard lights off', 'right lit']);
    d.press('hazards');
    d.press('signalLeft');
    expect(d.frame(1 / 60)).toBe('both lit');
    d.press('hazards');
    expect(d.frame(1 / 60), 'it can be moved meanwhile').toBe('left lit');
    d.press('hazards');
    d.steer(-300, 0);
    expect([d.outside.signal, d.over], 'and goes back after a turn, without a word').toEqual(['both', 0]);
    d.press('hazards');
    expect(d.frame(1 / 60)).toBe('off dark');
  });

  it('is off, and so are the hazard lights, when a new drive begins', () => {
    const d = new Driver();
    d.press('signalLeft');
    d.press('hazards');
    d.wheel = -90;
    d.frame(1 / 60);
    d.signals.begin();
    expect(d.frame(1 / 60)).toBe('off dark');
    d.press('signalLeft');
    d.wheel = 0;
    expect(d.frame(1 / 60), 'nor is anything left of the turn before').toBe('left lit');
  });

  it.each([['car', false], ['truck', true]] as const)('goes back by itself after a turn to its side, and only then: %s', (kind, truck) => {
    const { arms, cancels } = CANCELS[kind];
    const after = (key: SignalKey, ...places: number[]) => {
      const d = new Driver(truck);
      d.press(key);
      return [d.steer(...places), d.over];
    };
    expect(after('signalRight', arms + 5), 'in the middle of the turn').toEqual(['right', 0]);
    expect(after('signalRight', arms + 5, cancels + 5)).toEqual(['right', 0]);
    expect(after('signalRight', arms + 5, cancels - 2)).toEqual(['off', 1]);
    expect(after('signalLeft', -arms - 200, 30)).toEqual(['off', 1]);
    expect(after('signalRight', arms - 5, 0, arms - 5, 0), 'gentle bends').toEqual(['right', 0]);
    expect(after('signalRight', -arms - 100, 0), 'swinging out to the other side first').toEqual(['right', 0]);
    expect(after('signalRight', -arms - 100, arms + 100, 0)).toEqual(['off', 1]);
  });

  it('has a way of its own in each vehicle: the truck\'s steering wheel has to be turned much further', () => {
    const { car, truck } = CANCELS;
    expect(car.arms).toBeGreaterThanOrEqual(45);
    expect(car.arms).toBeLessThanOrEqual(90);
    expect(truck.arms / car.arms).toBeGreaterThan(2);
    for (const { arms, cancels } of [car, truck]) expect(cancels).toBeLessThan(arms / 2);
  });
});

describe.skipIf(!hasMap)('on Highway 1', () => {
  let road: Awaited<ReturnType<typeof loadRoad>>;
  let tracks: Record<'car' | 'truck', TestTrack<Sedan> | TestTrack<Truck>>;
  beforeAll(async () => {
    road = await loadRoad();
    tracks = { car: await TestTrack.create(), truck: await TestTrack.truck('full') };
  });

  it.each(['car', 'truck'] as const)('no bend of the road switches a turn signal of the %s off, at the speed and with the steering of auto-drive', (kind) => {
    const { handling, steeringLock } = tracks[kind].car;
    const autopilot = new Autopilot(road, handling);
    let most = 0;
    for (const way of [1, -1] as const) {
      autopilot.direction = way;
      const drivers = (['signalLeft', 'signalRight'] as const).map((key) => {
        const d = new Driver(kind === 'truck');
        d.press(key);
        return d;
      });
      for (let k = 30; k < road.length - 30; k++) {
        const s = way > 0 ? k : road.length - k;
        const bend = road.at(s).curvature * way;
        const curvature = bend / (1 - bend * handling.manner.laneCenter);
        const banking = PHYSICS.world.gravity * road.value(way > 0 ? 'slope_r' : 'slope_l', s);
        const wheel = handling.steerFor(curvature, autopilot.speedAt(s) ** 2 * curvature + banking) * steeringLock * DEGREES;
        most = Math.max(most, Math.abs(wheel));
        for (const d of drivers) {
          d.wheel = wheel;
          d.frame(1 / 15);
        }
      }
      expect(drivers.map(({ outside }) => outside.signal), `way ${way}`).toEqual(['left', 'right']);
    }
    expect(most, 'though some of them are sharp').toBeGreaterThan(0.5 * CANCELS[kind].arms);
    expect(most, 'and hands on the keys turn it half as far again').toBeLessThan(0.67 * CANCELS[kind].arms);
  });

  it.each(['car', 'truck'] as const)('pulling out onto the road with the keys does: %s', (kind) => {
    const t = tracks[kind];
    const d = new Driver(kind === 'truck');
    t.put();
    d.press('signalLeft');
    let most = 0;
    const seen: [turned: number, signal: string][] = [];
    const watch = () => {
      d.wheel = t.car.steeringWheel * DEGREES;
      most = Math.max(most, -d.wheel);
      d.frame(t.physics.dt);
      seen.push([-d.wheel, d.outside.signal]);
    };
    Object.assign(t.input, KEYS, { throttle: 0.5, steer: 0 });
    t.run(2, watch);
    t.input.steer = -1;
    t.run(kind === 'car' ? 1 : 2.5, watch);
    expect(d.outside.signal, 'while it turns').toBe('left');
    t.input.steer = 0;
    t.run(3, watch);
    expect(most).toBeGreaterThan(CANCELS[kind].arms);
    expect(d.outside.signal).toBe('off');
    expect(seen.find(([, signal]) => signal === 'off')![0], 'nearly straight again').toBeLessThan(CANCELS[kind].cancels);
  });
});

describe('the arrows on the dashboard', () => {
  it('are lit in time with the lamps', async () => {
    const t = await TestTrack.create();
    const arrows = (signal: Outside['signal'], flash: boolean) => {
      Object.assign(t.car.outside, { signal, flash });
      t.run(0.02);
      const { leftArrow, rightArrow, ...others } = t.car.dash.lamps;
      expect(others).toMatchObject({ lowBeams: false, abs: false });
      return [leftArrow, rightArrow];
    };
    expect([arrows('off', false), arrows('left', true), arrows('left', false), arrows('right', true), arrows('both', true), arrows('both', false)])
      .toEqual([[false, false], [true, false], [false, false], [false, true], [true, true], [false, false]]);
    expect(Object.values(allDark())).not.toContain(true);
  });
});
