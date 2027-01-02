/** What a gamepad feels of the road, and the screen that must not go dark meanwhile. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DIALS } from '../../src/config/controls';
import { PHYSICS } from '../../src/config/physics';
import type { Surface } from '../../src/map/types';
import { Controls } from '../../src/input/Controls';
import { Devices } from '../../src/input/Devices';
import { StayAwake, type Locks } from '../../src/input/StayAwake';
import { shakeOnce, Vibration } from '../../src/input/Vibration';
import { Truck } from '../../src/vehicles/Truck';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import { REAL, TestTrack } from '../../tools/car/TestTrack';
import { Bench } from '../../tools/offroad/Bench';
import { ledge, rocks, type Height } from '../../tools/offroad/shapes';
import { idle, LANE, LONG_MS, MPH, Rig, SETUP_MS, TestSection } from './physicsRig';
import { CHROME, FakePad } from './pretendedPads';

type Track = TestTrack | Awaited<ReturnType<typeof TestTrack.truck>> | Bench;

function hold(pad = new FakePad(), luck = 0.5) {
  const controls = new Controls(null);
  controls.turn('vibration', 1);
  const pads = [pad];
  const devices = new Devices(controls, () => pads.map((p) => (p.plugged ? p.pad : null)), CHROME);
  devices.poll();
  let last = 0;
  const vibration = new Vibration(controls, devices, () => luck);
  /** Drives on for a while and tells what was felt: the strongest of each motor, and how often it was told to shake. */
  const feel = (t: Track, seconds: number, each: () => void = () => {}) => {
    const from = pad.shaken.length;
    for (let s = 0; s < seconds; s += 1 / 60) {
      each();
      t.tick();
      t.tick();
      devices.poll();
      vibration.update(1 / 60, t.car, devices.list[0] ?? null);
    }
    const felt = pad.shaken.slice(from).filter((q) => q !== null) as Record<string, number>[];
    last = felt.length;
    const most = (key: string) => Math.max(0, ...felt.map((q) => q[key] ?? 0));
    return { heavy: most('strongMagnitude'), light: most('weakMagnitude'), trigger: most('leftTrigger'), told: last };
  };
  return { pad, pads, controls, devices, vibration, feel };
}

/** The car or the truck rolling along at a speed on some ground. */
async function rolling(surface: Surface, mph: number, what: 'car' | 'full' = 'car'): Promise<Track> {
  const t = what === 'car' ? await TestTrack.create({ surface }) : await TestTrack.truck(what, { surface });
  t.put(mph * MPH);
  Object.assign(t.input, REAL, { throttle: 0.15 });
  t.run(0.5);
  return t;
}

describe('a gamepad keeps still', () => {
  it.each([['car', 65], ['full', 45]] as const)('on smooth asphalt, straight, in bends and while braking as usual: %s', async (what, mph) => {
    const { pad, feel } = hold();
    const t = await rolling('asphalt', mph, what);
    feel(t, 3);
    t.input.steer = what === 'car' ? 0.06 : 0.03;
    feel(t, 3);
    Object.assign(t.input, { steer: 0, throttle: 0, brake: what === 'car' ? 0.2 : 0.6 });
    feel(t, 14);
    expect(Math.abs(t.car.speed)).toBeLessThan(0.1);
    expect(pad.shaken).toEqual([]);
  });

  it('while auto-drive takes the car along the real road, over its bridges too', async () => {
    const { pad, devices, vibration } = hold();
    const section = (await TestSection.read()).loadAll();
    const rig = await Rig.create(section);
    rig.put(13000, LANE);
    const drive = idle();
    for (let k = 0; k < 60 * 90; k++) { rig.autodrive(1 / 60, drive); vibration.update(1 / 60, rig.car, devices.list[0]!); }
    expect(pad.shaken).toEqual([]);
  }, SETUP_MS + LONG_MS);
});

describe('it shakes', () => {
  it('on loose ground, more on dirt than on gravel, and more the faster one drives, but not standing', async () => {
    const felt = async (surface: Surface, mph: number) => hold().feel(await rolling(surface, mph), 1).heavy;
    const [gravel, dirt, slow] = [await felt('gravel', 30), await felt('dirt', 30), await felt('gravel', 6)];
    expect(dirt).toBeGreaterThan(gravel);
    expect(slow).toBeLessThan(gravel * 0.7);
    const still = await rolling('gravel', 0);
    Object.assign(still.input, { throttle: 0 });
    expect(hold().feel(still, 2).told).toBe(0);
  });

  /** Two wheels on the gravel beside the road. */
  const shoulder = async (): Promise<Track> => {
    const t = await TestTrack.create({ surface: (x) => (x < 0 ? 'gravel' : 'asphalt') });
    t.put(30 * MPH);
    Object.assign(t.input, REAL, { throttle: 0.2 });
    t.run(0.3);
    return t;
  };

  it('with two wheels on the shoulder less than with all four', async () => {
    const [half, all] = [hold().feel(await shoulder(), 0.5).heavy, hold().feel(await rolling('gravel', 30), 0.5).heavy];
    expect(half / all).toBeGreaterThan(0.5);
    expect(half / all).toBeLessThan(0.85);
  });

  it('so that it is felt clearly as the slider stands at first, and as the slider shows it', async () => {
    const usual = async (t: Track, luck: number) => {
      const h = hold(new FakePad(), luck);
      h.controls.turn('vibration', DIALS.vibration.start);
      return h.feel(t, 0.5).heavy;
    };
    const { pad, controls } = hold();
    controls.turn('vibration', DIALS.vibration.start);
    shakeOnce(pad.pad, controls.dial('vibration'));
    const shown = pad.shaken[0]!.strongMagnitude as number;
    const [least, most] = [await usual(await rolling('gravel', 30), 1), await usual(await rolling('gravel', 30), 0)];
    expect(least, 'the motors hardly turn below 0.15').toBeGreaterThan(0.22);
    expect(await usual(await shoulder(), 1), 'two wheels').toBeGreaterThan(0.16);
    expect(await usual(await rolling('gravel', 10), 0.5), 'onto a pullout').toBeGreaterThan(0.16);
    expect(shown).toBeGreaterThan(least);
    expect(shown).toBeLessThan(most);
  });

  it('when the tires slide, and when the anti-lock brakes work: those knock', async () => {
    const h = hold();
    const t = await rolling('asphalt', 50);
    Object.assign(t.input, { throttle: 0, brake: 1 });
    const from = h.pad.shaken.length;
    const braking = h.feel(t, 1);
    expect(braking.heavy).toBeGreaterThan(0.3);
    const beats = h.pad.shaken.slice(from).filter((q) => q).map((q) => (q!.strongMagnitude as number) > 0.3);
    expect(beats.filter((b, k) => k && b !== beats[k - 1]).length).toBeGreaterThan(6);
    const drift = await rolling('asphalt', 45);
    (drift as TestTrack).car.stability.off = true;
    Object.assign(drift.input, { throttle: 0, steer: 0.5, handbrake: true });
    expect(hold().feel(drift, 1.5).light).toBeGreaterThan(0.25);
  });

  it('softly while the tires float on water, and not at all on a wet road without', async () => {
    const wet = async (water: number) => {
      const t = await TestTrack.create({ wet: 1, water });
      t.put(58 * MPH);
      Object.assign(t.input, REAL, { throttle: 0.2 });
      t.run(0.3);
      return hold().feel(t, 0.6);
    };
    const floating = await wet(5);
    expect(floating.light).toBeGreaterThan(0.2);
    expect(floating.light).toBeLessThan(0.45);
    expect(floating.heavy).toBe(0);
    expect((await wet(0)).told).toBe(0);
  });

  it('once and hard when something is hit', async () => {
    const h = hold();
    const t = await rolling('asphalt', 40);
    h.feel(t, 0.5);
    expect(h.pad.shaken).toEqual([]);
    const { x, y, z } = t.body.linvel();
    t.body.setLinvel({ x: x + 4, y, z: z * 0.8 }, true); // what a guardrail does
    const { heavy, told } = h.feel(t, 0.15);
    expect(heavy).toBeGreaterThan(0.6);
    expect(told).toBeGreaterThan(0);
    h.feel(t, 1);
    expect(h.pad.shaken.at(-1), 'and is quiet again').toBe(null);
  });

  it('in its trigger too, if it has a motor there', async () => {
    const pad = new FakePad();
    pad.effects.push('trigger-rumble');
    const h = hold(pad);
    const t = await rolling('asphalt', 50);
    Object.assign(t.input, { throttle: 0, brake: 1 });
    expect(h.feel(t, 1).trigger).toBeGreaterThan(0.5);
    expect(pad.shaken.find((q) => q)).toMatchObject({ type: 'trigger-rumble', rightTrigger: 0 });
  });
});

describe('under a 4x4', () => {
  it('a rim and steel that come down on rock are felt as single blows, and steel that scrapes along it buzzes', async () => {
    const { feel } = hold();
    const t = await rolling('asphalt', 2); // the wheels themselves are quiet here
    const car = t.car as unknown as { noises: { what: string; strength: number }[]; steel?: { force: number; speed: number } };
    feel(t, 0.5);
    const quiet = feel(t, 1);
    /** The game empties the list in every frame. */
    const once = (what: string, strength: number) => { let k = 0; return feel(t, 1, () => { car.noises.length = 0; if (k++ === 5) car.noises.push({ what, strength }); }); };
    const [rim, soft, belly, sign] = [once('rimHit', 1), once('bellyHit', 0.1), once('bellyHit', 1), once('sign', 1)];
    expect(belly.heavy).toBeGreaterThan(rim.heavy);
    expect(rim.heavy).toBeGreaterThan(quiet.heavy + 0.2);
    expect(soft.heavy).toBeLessThan(rim.heavy);
    expect(sign.heavy).toBeCloseTo(quiet.heavy, 1);
    expect(belly.told, 'for a quarter of a second, and here it is told at every frame').toBeLessThan(18);
    Object.defineProperty(car, 'steel', { configurable: true, value: { force: 9000, speed: 0.6 } });
    const scrapes = feel(t, 1);
    expect(scrapes.light).toBeGreaterThan(quiet.light + 0.2);
    Object.defineProperty(car, 'steel', { configurable: true, value: { force: 9000, speed: 0 } });
    expect(feel(t, 1).light, 'it only lies on the rock').toBeCloseTo(quiet.light, 1);
  });
});

describe('a wheel of a 4x4 that comes down', () => {
  /** What the heavy motor is told in every frame of so many seconds at a walking pace. */
  const crawls = async (b: Bench, pace: number, seconds: number): Promise<number[]> => {
    const { pad, feel } = hold();
    b.run(0.5);
    b.car.gearbox.select('D');
    const heavy: number[] = [];
    for (let s = 0; s < seconds; s += 1 / 60) {
      feel(b, 1 / 60, () => b.creep(pace));
      heavy.push(Number(pad.shaken.at(-1)?.strongMagnitude ?? 0));
    }
    return heavy;
  };
  const blows = (heavy: readonly number[]) => heavy.filter((v, k) => v > 0.28 && (heavy[k - 1] ?? 0) <= 0.28).length;

  it.each([SUV, OPEN_4X4])('off a ledge is felt, the harder the higher it was ($id)', async (kind) => {
    const off = async (height: number, pace: number) => {
      let top: Height = () => 0;
      const b = await Bench.create(kind, { build: (p) => { top = ledge(p, { at: 0, height }); }, height: (x, z) => top(x, z) });
      return crawls(b.put(0, 4, { turn: Math.PI, tires: 'trail' }), pace, 8);
    };
    const [small, large, level] = [await off(0.12, 1), await off(0.3, 1.5), await off(0, 1)];
    expect(Math.max(...level)).toBeLessThan(0.2);
    for (const heavy of [small, large]) {
      expect(blows(heavy)).toBeGreaterThan(0);
      expect(blows(heavy)).toBeLessThan(7);
      expect(Math.max(...heavy)).toBeLessThanOrEqual(0.8);
    }
    expect(Math.max(...large)).toBeGreaterThan(Math.max(...small));
  });

  it('a field of rocks is felt again and again, but it does not rattle all the time', async () => {
    const b = await Bench.create(SUV, { build: (p) => rocks(p, { many: 110, length: 26, sizes: [0.1, 0.3], seed: 2 }) });
    const heavy = await crawls(b.put(0, 0, { tires: 'trail', lockers: 1 }), 1.3, 16);
    expect(blows(heavy)).toBeGreaterThan(5);
    expect(heavy.filter((v) => v > 0.28).length / heavy.length).toBeLessThan(0.35);
  });
});

describe('it is still again at once', () => {
  it('when nobody drives, when the player wants none, and when another gamepad is taken', async () => {
    const other = new FakePad(1);
    const h = hold();
    h.pads.push(other);
    h.devices.poll();
    const t = await rolling('dirt', 30);
    const first = h.devices.list[0]!;
    h.feel(t, 0.3);
    expect(h.pad.shaken.at(-1)).toMatchObject({ type: 'dual-rumble', startDelay: 0 });
    expect(h.pad.shaken.at(-1)!.duration).toBeLessThanOrEqual(250); // so that it ends by itself if the page is left
    h.vibration.update(1 / 60, null, first);
    expect(h.pad.shaken.at(-1)).toBe(null);
    h.feel(t, 0.2);
    h.controls.turn('vibration', 0);
    h.vibration.update(1 / 60, t.car, first);
    expect(h.pad.shaken.at(-1)).toBe(null);
    h.controls.turn('vibration', 0.5);
    const { heavy } = h.feel(t, 0.3);
    expect(heavy).toBeLessThan(0.5);
    h.vibration.update(1, t.car, h.devices.list[1]!);
    expect(h.pad.shaken.at(-1)).toBe(null);
    expect(other.shaken.at(-1)).toMatchObject({ type: 'dual-rumble' });
    const quiet = other.shaken.length;
    h.vibration.stop();
    h.vibration.stop();
    expect(other.shaken.slice(quiet)).toEqual([null]);
  });

  it('shakes once to show how strong it is, if it can', () => {
    const { pad } = hold();
    shakeOnce(pad.pad, 0.5);
    shakeOnce(pad.pad, 1);
    const [half, full] = pad.shaken.map((s) => Number(s!.strongMagnitude));
    expect(half! / full!).toBeCloseTo(0.5);
    expect(full).toBeLessThanOrEqual(1);
    for (const vibrationActuator of [null, undefined, { playEffect() { throw new Error('gone'); } }]) shakeOnce({ vibrationActuator } as unknown as Gamepad, 1);
    shakeOnce(null, 1);
  });

  it('and one that cannot shake, or fails, is no trouble', async () => {
    const t = await rolling('dirt', 30);
    for (const actuator of [null, undefined, {}, { playEffect() { throw new Error('gone'); }, reset() { throw new Error('gone'); } }, { playEffect: () => Promise.reject(new Error('gone')), reset: () => Promise.reject(new Error('gone')) }]) {
      const h = hold();
      Object.defineProperty(h.devices, 'gamepad', { value: () => ({ vibrationActuator: actuator }) });
      for (let k = 0; k < 60; k++) { t.tick(); h.vibration.update(1 / 60, t.car, h.devices.list[0]!); }
      h.vibration.stop();
    }
  });

  it('a vehicle that is put down somewhere else has not hit anything', async () => {
    const truck = await TestTrack.truck('empty', {}, { tractor: new THREE.Group(), trailer: new THREE.Group() });
    expect(truck.car).toBeInstanceOf(Truck);
    const putDown = (told: boolean) => {
      const h = hold();
      truck.put(20);
      h.feel(truck, 0.3);
      if (told) h.vibration.jump(); // Game does this before it moves the vehicle
      truck.put(0);
      h.feel(truck, 0.5);
      return h.pad.shaken.filter((q) => q).length;
    };
    expect(putDown(true)).toBe(0);
    expect(putDown(false), 'nobody else could know').toBeGreaterThan(0);
    expect(PHYSICS.surfaces.asphalt.bumps).toBeLessThan(0.002);
  });
});

describe('the screen', () => {
  function locks(refuse = false) {
    const all: { released: boolean; gone: () => void }[] = [];
    const api: Locks = {
      request: async () => {
        if (refuse) throw new Error('low battery');
        const lock = { released: false, gone: () => {}, release: async () => { lock.released = true; lock.gone(); }, addEventListener: (_: string, done: () => void) => { lock.gone = done; } };
        all.push(lock);
        return lock;
      },
    };
    return { all, api };
  }
  const settle = () => new Promise((done) => { setTimeout(done, 0); });

  it('stays on while somebody drives, and may go dark in the menu', async () => {
    const { all, api } = locks();
    const awake = new StayAwake(api, () => true);
    awake.update(0.1, false);
    await settle();
    expect(all).toHaveLength(0);
    for (let k = 0; k < 10; k++) { awake.update(0.1, true); await settle(); }
    expect(all.map((l) => l.released)).toEqual([false]);
    awake.update(0.1, false);
    await settle();
    expect(all.map((l) => l.released)).toEqual([true]);
  });

  it('is asked for again when the page comes back, and not all the time when it is refused', async () => {
    const { all, api } = locks();
    let visible = true;
    const awake = new StayAwake(api, () => visible);
    awake.update(0.1, true);
    await settle();
    visible = false;
    all[0]!.gone(); // the browser has taken it away
    awake.update(0.1, true);
    await settle();
    expect(all).toHaveLength(1);
    visible = true;
    awake.update(0.1, true);
    await settle();
    expect(all).toHaveLength(2);
    let asked = 0;
    const refused = new StayAwake({ request: async () => { asked++; throw new Error('no'); } }, () => true);
    for (let k = 0; k < 100; k++) { refused.update(0.1, true); await settle(); }
    expect(asked).toBe(1);
    const never = new StayAwake(undefined, () => true);
    never.update(0.1, true);
    never.update(0.1, false);
  });

  it('is let go dark without a word where the page around the game does not allow anything else', async () => {
    const { all, api } = locks();
    let looked = 0;
    const awake = new StayAwake(api, () => true, async () => { looked++; return true; });
    for (let k = 0; k < 500; k++) { awake.update(0.1, k % 100 < 90); await settle(); }
    expect([all.length, looked]).toEqual([0, 1]);
  });

  it('a lock that comes too late is given back', async () => {
    const { all, api } = locks();
    const awake = new StayAwake(api, () => true);
    awake.update(0.1, true);
    awake.update(0.1, false); // the menu opens before the browser has answered
    await settle();
    await settle();
    expect(all.map((l) => l.released)).toEqual([true]);
  });
});
