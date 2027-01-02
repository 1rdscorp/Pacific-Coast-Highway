/** The car on an endless flat track, with the size of the one that came with the game: does it do what real cars and textbooks say? */
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { braking, sineWithDwell, skidpad } from '../../tools/car/measure';
import { fill, SHEETS } from '../../tools/car/report';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';
import { MPH, report } from './physicsRig';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

const CAR = PHYSICS.sedan;
const G = PHYSICS.world.gravity;
const WEIGHT = CAR.mass * G;

describe('the test sheet', () => {
  for (const sheet of SHEETS) {
    it(`${sheet.title}: like a real mid-size sedan`, async () => {
      for (const { what, unit, value, real: [low, high] } of await fill(sheet)) {
        expect(value, `${what}, ${unit}`).toBeGreaterThanOrEqual(low);
        expect(value, `${what}, ${unit}`).toBeLessThanOrEqual(high);
      }
    });
  }
});

describe('weight', () => {
  it('rests on the wheels as the settings say, and nothing moves or drifts', async () => {
    const t = await TestTrack.create();
    t.run(10);
    const loads = t.car.chassis.wheels.map((w) => w.load);
    expect(loads.reduce((a, b) => a + b)).toBeCloseTo(WEIGHT, -1);
    expect((loads[0]! + loads[1]!) / WEIGHT).toBeCloseTo(CAR.weightOnFront, 3);
    expect(t.y).toBeCloseTo(CAR.centerOfMassHeight, 3);
    expect(Math.hypot(t.x, t.z)).toBeLessThan(0.001);
    expect(t.body.isSleeping()).toBe(true);
  });

  it('moves to the front under braking by as much as physics demands', async () => {
    const t = await TestTrack.create();
    t.put(30);
    Object.assign(t.input, { ...REAL, brake: 0.35 });
    t.run(1.5);
    const { chassis } = t.car;
    const [fl, fr] = chassis.wheels;
    const tyres = -chassis.accelerating - (CAR.airDrag * chassis.forward ** 2) / CAR.mass; // air slows it too, but not from below
    const share = CAR.weightOnFront + (tyres / G) * (CAR.centerOfMassHeight / CAR.wheelbase);
    expect((fl!.load + fr!.load) / WEIGHT).toBeCloseTo(share, 2);
    expect(-chassis.accelerating / G).toBeGreaterThan(0.4);
    expect(t.dive).toBeGreaterThan(0.005);
  });

  it('moves to the outer wheels in a bend, and the body leans that way', async () => {
    const track = (CAR.track.front + CAR.track.rear) / 2;
    const { front, rear } = CAR.suspension;
    const arm = CAR.centerOfMassHeight - front.rollCenter * CAR.weightOnFront - rear.rollCenter * (1 - CAR.weightOnFront);
    for (const speed of [12, 16, 19]) {
      const t = await TestTrack.create();
      t.put(speed);
      Object.assign(t.input, REAL);
      const drive = () => { // to the right, on a circle of 200 ft
        t.input.steer = t.car.handling.steerFor(1 / 61, speed ** 2 / 61);
        t.input.throttle = Math.max(0, Math.min(1, (speed - t.car.speed) * 0.6 + 0.15));
      };
      t.run(8, drive);
      const mean = { outer: 0, pull: 0, lean: 0 };
      t.run(4, () => {
        drive();
        const { wheels, forward, leftward, yawRate } = t.car.chassis;
        const load = wheels.map((w) => w.load);
        mean.outer += (load[0]! + load[2]!) / (load[0]! + load[1]! + load[2]! + load[3]!) / 480;
        mean.pull += Math.abs(Math.hypot(forward, leftward) * yawRate) / G / 480;
        mean.lean += Math.abs(t.roll) / 480;
      });
      // the centre of mass itself swings outwards a little as the body leans about its roll centre
      const theory = 0.5 + (mean.pull * CAR.centerOfMassHeight + Math.sin(mean.lean) * arm) / track;
      expect(Math.abs(mean.outer - theory), `${mean.pull.toFixed(2)} g`).toBeLessThan(0.005);
      expect(mean.lean).toBeGreaterThan(0.01);
    }
  });

  it('stays put on any slope a road can have', async () => {
    for (const [grade, bank] of [[0.12, 0], [-0.3, 0], [0, 0.12], [0.08, -0.08]] as const) {
      const t = await TestTrack.create({ grade, bank });
      t.run(2);
      const [x, z] = [t.x, t.z];
      t.run(30);
      expect(Math.hypot(t.x - x, t.z - z), `${grade}, ${bank}`).toBeLessThan(0.002);
    }
  });
});

describe('grip', () => {
  it('is shared: braking hard in a bend leaves less for turning, and both together stay within the limit', async () => {
    const t = await TestTrack.create();
    t.put(50 * MPH);
    t.input.steer = 1;
    t.run(1.2);
    const before = Math.abs(t.car.chassis.cornering) / G;
    t.input.brake = 1;
    t.run(0.9);
    const { cornering, accelerating } = t.car.chassis;
    expect(before).toBeGreaterThan(0.65);
    expect(Math.abs(cornering) / G).toBeLessThan(before);
    expect(-accelerating / G).toBeGreaterThan(0.6);
    expect(Math.hypot(cornering, accelerating) / G).toBeLessThan(1.12);
  });

  it('is less on loose ground, and stopping takes longer', async () => {
    const [asphalt, gravel, grass] = [await braking(40), await braking(40, { surface: 'gravel' }), await braking(40, { surface: 'grass' })];
    report(`40 to 0 mph: asphalt ${asphalt.feet.toFixed(0)} ft, gravel ${gravel.feet.toFixed(0)} ft, grass ${grass.feet.toFixed(0)} ft`);
    expect(gravel.feet).toBeGreaterThan(asphalt.feet * 1.4);
    expect(grass.feet).toBeGreaterThan(gravel.feet);
  });

  it('anti-lock brakes keep the wheels turning; the parking brake locks the rear ones', async () => {
    const t = await TestTrack.create();
    t.put(50 * MPH);
    Object.assign(t.input, { ...REAL, brake: 1 });
    let slowest = 1;
    t.until(() => t.mph < 12, 5, () => { if (t.time > 0.1) for (const w of t.car.chassis.wheels) slowest = Math.min(slowest, 1 + w.spinSlip); });
    expect(slowest).toBeGreaterThan(0.6);
    t.put(40 * MPH);
    t.input.handbrake = true;
    t.run(1);
    const [, , rl, rr] = t.car.chassis.wheels;
    expect(rl!.spin).toBe(0);
    expect(rr!.spin).toBe(0);
    expect(t.car.tyres[2]!.slide).toBeGreaterThan(10);
    expect(t.car.tyres[0]!.slide).toBeLessThan(0.1);
  });

  it('does not depend on how finely the steps are cut', async () => {
    const world = PHYSICS.world as { substeps: number };
    const { substeps } = world;
    const [coarse, a] = [await braking(60), (await skidpad()).g];
    world.substeps = 12;
    const [fine, b] = [await braking(60), (await skidpad()).g];
    world.substeps = substeps;
    expect(Math.abs(coarse.feet - fine.feet)).toBeLessThan(2);
    expect(Math.abs(a - b)).toBeLessThan(0.01);
  });
});

describe('odd moments', () => {
  it('braking hard with one side on loose ground does not swing it round, even on grass', async () => {
    for (const loose of ['gravel', 'grass', 'dirt'] as const) {
      for (const side of [1, -1]) {
        const { turned, aside } = await braking(50, { surface: (x) => (x * side > 0 ? loose : 'asphalt') });
        expect(Math.abs(turned), loose).toBeLessThan(12);
        expect(Math.abs(aside), loose).toBeLessThan(3.2);
      }
    }
  });

  it('falls like anything else: no faster, no slower, and without turning or drifting', async () => {
    const t = await TestTrack.create();
    const tipped = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, 0.8));
    t.body.setTranslation({ x: 0, y: 200, z: 0 }, true);
    t.body.setRotation(tipped, true);
    t.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    t.run(1);
    const [v, spin] = [t.body.linvel(), t.body.angvel()];
    expect(Math.abs(-v.y / (G * t.time) - 1)).toBeLessThan(0.01);
    expect(Math.hypot(v.x, v.z)).toBeLessThan(0.05);
    expect(Math.hypot(spin.x, spin.y, spin.z)).toBeLessThan(0.01);
  });

  it('parks when Space is pressed, however long it has been standing', async () => {
    const t = await TestTrack.create();
    t.put(10);
    t.input.brake = 1;
    t.run(4);
    t.input.brake = 0;
    t.run(3);
    expect(t.car.dash.selector).toBe('D');
    t.input.handbrake = true;
    t.run(0.2);
    expect(t.car.dash.selector).toBe('P');
    expect(t.car.dash.lamps.parkingBrake).toBe(true);
  });

  it('survives a road without any grip, and drives again after it has been put back', async () => {
    const { asphalt } = PHYSICS.surfaces;
    const before = { ...asphalt };
    try {
      Object.assign(asphalt, { grip: 0, stiffness: 0 });
      const t = await TestTrack.create();
      t.put(15);
      Object.assign(t.input, { throttle: 1, steer: 1 });
      t.run(3);
      expect(Number.isFinite(t.x + t.car.dash.rpm + t.car.chassis.wheels[0]!.angle)).toBe(true);
      expect(t.body.isEnabled()).toBe(true);
    } finally { Object.assign(asphalt, before); }
  });
});

describe('with keys', () => {
  it('sudden full steering, either way and at any speed, never spins or tips it with stability control on', async () => {
    for (const mph of [25, 45, 65, 100]) {
      const t = await TestTrack.create();
      t.put(mph * MPH);
      const start = t.heading;
      t.run(5, () => {
        t.input.steer = t.time < 1 ? 1 : t.time < 2.2 ? -1 : 0;
        const { forward, leftward } = t.car.chassis;
        expect(Math.abs(Math.atan2(leftward, forward)), `${mph} mph`).toBeLessThan(0.2);
        expect(Math.abs(t.roll), `${mph} mph`).toBeLessThan(0.1);
      });
      expect(Math.abs(t.heading - start), `${mph} mph`).toBeLessThan(0.5);
    }
  });

  it('the front wheels never turn far past the angle at which they grip best, however long the key is held', async () => {
    const t = await TestTrack.create();
    t.put(60 * MPH);
    Object.assign(t.input, { steer: 1, brake: 1 }); // braking hard at the same time slows the car and would let them turn further
    t.run(2.5, () => {
      const [w] = t.car.chassis.wheels;
      if (w!.vx > 10) expect(Math.abs(Math.atan2(w!.vy, w!.vx)), `${t.mph.toFixed(0)} mph`).toBeLessThan(1.15 * CAR.tires.peakAngle);
    });
  });

  it('backing up as fast as it goes with a steering key held turns the car, but never swings it round', async () => {
    for (const before of [0, 1, 3]) {
      const t = await TestTrack.create();
      t.run(0.2);
      t.input.brake = 1;
      t.run(before);
      t.input.steer = 1;
      const start = t.heading;
      t.run(5, () => {
        const { cornering, wheels: [, , rear] } = t.car.chassis;
        expect(Math.abs(cornering / G), `S for ${before} s first`).toBeLessThan(0.6);
        if (rear!.vx < -3) expect(Math.abs(rear!.vy / rear!.vx), `S for ${before} s first`).toBeLessThan(0.1); // the rear tyres hold
      });
      expect(Math.abs(t.heading - start)).toBeGreaterThan(0.8);
      expect(t.car.speed).toBeLessThan(-5);
    }
  });

  it('a brake key that is still held down when the car is put somewhere else holds it, and does not send it backwards', async () => {
    const t = await TestTrack.create();
    t.put(20);
    t.input.brake = 1;
    t.run(0.5);
    t.put(0); // lets go of everything
    t.input.brake = 1;
    t.run(2);
    expect(Math.abs(t.car.speed)).toBeLessThan(0.01);
    t.input.brake = 0;
    t.run(0.1);
    t.input.brake = 1;
    t.run(1.5);
    expect(t.car.speed).toBeLessThan(-0.5);
  });

  it('a second press of the brake selects reverse whenever it comes: also while the car still rocks from stopping, and never at once', async () => {
    for (const from of [6, 12, 25]) {
      for (const [early, pause] of [[0, 0.1], [0, 0.25], [0.1, 0.15], [0.2, 0.2], [0.3, 0.35]] as const) {
        const t = await TestTrack.create();
        t.put(from * MPH);
        t.input.brake = 1;
        t.until(() => t.car.speed < 0.05, 10);
        t.run(early);
        t.input.brake = 0;
        t.run(pause);
        t.input.brake = 1;
        t.run(0.25, () => expect(t.car.dash.selector).toBe('D'));
        t.run(1.6);
        expect(t.car.dash.selector, `from ${from} mph, let go ${early} s after the stop, pressed again ${pause} s later`).toBe('R');
        expect(t.car.speed).toBeLessThan(-0.5);
      }
    }
  });

  it('holding the brake while creeping up to a mark only stops the car', async () => {
    for (const [press, roll] of [[0.4, 0], [0.4, 0.3], [0.6, 0.5], [0.5, 2]] as const) {
      const t = await TestTrack.create();
      t.input.throttle = 1;
      t.run(press);
      t.input.throttle = 0;
      t.run(roll);
      expect(t.car.speed).toBeGreaterThan(0.1);
      t.input.brake = 1;
      t.run(3);
      expect(t.car.dash.selector, `W for ${press} s, S ${roll} s later`).toBe('D');
      expect(Math.abs(t.car.speed)).toBeLessThan(0.02);
    }
  });

  it('a pedal brakes as hard in first gear as in top gear', async () => {
    for (const [mph, gear] of [[9, 1], [20, 2], [30, 3], [60, 8]] as const) {
      const t = await TestTrack.create();
      t.put(mph * MPH);
      Object.assign(t.input, REAL);
      t.car.gearbox.byHand(true);
      t.car.gearbox.gear = gear;
      t.run(0.6);
      t.input.brake = 0.2;
      t.run(0.4);
      const speed = t.car.speed;
      t.run(0.2);
      const g = (speed - t.car.speed) / 0.2 / 9.81;
      expect(g / (0.2 * CAR.brakes.strength), `${mph} mph in gear ${gear}`).toBeGreaterThan(0.85);
      expect(g / (0.2 * CAR.brakes.strength), `${mph} mph in gear ${gear}`).toBeLessThan(1.25);
    }
  });

  it('says without a gap that its limiter is at work, for as long as the pedal is down, and at no other time', async () => {
    const t = await TestTrack.create();
    const { gearbox, engineNote } = t.car;
    gearbox.byHand(true);
    gearbox.gear = 1;
    Object.assign(t.input, REAL, { throttle: 1 });
    t.run(0.5);
    t.until(() => t.car.engine.rpm > CAR.engine.limitRpm, 20, () => expect(engineNote.cut).toBe(false));
    t.tick();
    let pulls = 0;
    t.run(2, () => {
      expect(engineNote.cut).toBe(true);
      expect(engineNote.load).toBeGreaterThan(0.95);
      if (t.car.engine.torque > 0) pulls++;
    });
    expect(pulls, 'the engine itself gets fuel only now and then').toBeGreaterThan(5);
    expect(pulls).toBeLessThan(120);
    t.input.throttle = 0;
    t.run(0.25);
    expect(engineNote.load).toBeLessThan(0.2);
    t.run(0.5);
    t.run(1, () => expect(engineNote.cut).toBe(false));
  });

  it('a touch of the brake at a standstill does not select reverse, holding it does', async () => {
    const t = await TestTrack.create();
    t.put(10);
    t.input.brake = 1;
    t.run(3);
    t.input.brake = 0;
    t.run(0.5);
    t.input.brake = 1;
    t.run(0.15);
    t.input.brake = 0;
    t.run(0.5, () => expect(t.car.dash.selector).not.toBe('R'));
    t.input.brake = 1;
    t.run(0.6);
    expect(t.car.dash.selector).toBe('R');
  });

  it('better tyres corner harder', async () => {
    const { grip } = CAR.tires;
    const before = grip.across;
    const pull = async (across: number) => {
      grip.across = across;
      const t = await TestTrack.create();
      t.put(50 * MPH);
      t.input.steer = 1;
      let most = 0;
      t.run(2.5, () => { if (t.time > 1.2) most = Math.max(most, Math.abs(t.car.chassis.cornering) / G); });
      return most;
    };
    try {
      const [worn, normal, sport] = [await pull(0.8), await pull(before), await pull(1.3)];
      expect(worn).toBeLessThan(normal * 0.85);
      expect(sport).toBeGreaterThan(normal * 1.12);
    } finally { grip.across = before; }
  });

  it('a tap on the brake is gentle, and holding the key is an emergency stop', async () => {
    const pressed = async (seconds: number) => {
      const t = await TestTrack.create();
      t.put(20);
      t.input.brake = 1;
      let hardest = 0;
      const watch = () => { hardest = Math.max(hardest, -t.car.chassis.accelerating / G); };
      t.run(seconds, watch);
      t.input.brake = 0;
      t.run(0.5, watch);
      return hardest;
    };
    const [tap, press, hold] = [await pressed(0.12), await pressed(0.4), await pressed(1)];
    expect(tap).toBeGreaterThan(0.1);
    expect(tap).toBeLessThan(0.3);
    expect(press).toBeLessThan(0.6);
    expect(hold).toBeGreaterThan(0.95);
  });
});

describe('stability control', () => {
  it('catches a swerve that spins the car without it, which is what X switches off', async () => {
    const [caught, spun] = [await sineWithDwell(true), await sineWithDwell(false)];
    const drift = (r: typeof caught) => Math.max(...r.map((q) => q.drift)); // degrees
    expect(drift(caught)).toBeLessThan(7);
    expect(drift(spun)).toBeGreaterThan(2 * drift(caught));
    const t = await TestTrack.create();
    expect(t.car.command('stability')).toMatch(/off/);
    expect(t.car.stability.off).toBe(true);
    expect(t.car.command('stability')).toMatch(/on/);
    expect(t.car.stability.off).toBe(false);
    expect(t.car.command('antiLock')).toBe('Only the truck has that');
    for (const what of ['engineBrake', 'trailer'] as const) expect(t.car.command(what), `${what}: the 4x4s have something on the same key`).toBe('This car does not have that');
  });

  it('brakes the inner rear wheel, and no other, when the nose runs wide', async () => {
    const t = await TestTrack.create();
    t.put(50 * MPH);
    Object.assign(t.input, { ...REAL, steer: 0.6 }); // a real steering wheel, turned to the right far too much
    const most = [0, 0, 0, 0];
    t.run(2, () => t.car.stability.help.add.forEach((torque, k) => { most[k] = Math.max(most[k]!, t.time > 0.8 ? torque : 0); }));
    const [leftFront, rightFront, leftRear, rightRear] = most;
    expect(rightRear).toBeGreaterThan(100);
    expect([leftFront, rightFront, leftRear]).toEqual([0, 0, 0]);
  });
});

describe('auto-drive', () => {
  it('hands over the steering without a jerk in the middle of a bend', async () => {
    const t = await TestTrack.create();
    t.put(45 * MPH);
    Object.assign(t.input, REAL);
    t.run(3, () => { t.input.steer = t.car.handling.steerFor(1 / 130, (45 * MPH) ** 2 / 130); t.input.throttle = 0.2; });
    const before = t.car.steering.angle;
    Object.assign(t.input, { ...KEYS, steer: 1 }); // the player presses the key for the same bend
    t.run(0.1);
    expect(Math.abs(before)).toBeGreaterThan(0.02);
    expect(Math.abs(t.car.steering.angle / before)).toBeGreaterThan(0.95);
    t.input.steer = 0;
    t.run(0.05);
    expect(Math.abs(t.car.steering.angle / before)).toBeGreaterThan(0.6);
  });
});

describe('the pedals under the keys', () => {
  const { pedals } = CAR;
  /** How far down the throttle is, every quarter of a second after the key went down at 45 mph. */
  const pressed = async (seconds: number) => {
    const t = await TestTrack.create();
    t.put(45 * MPH);
    t.input.throttle = 1;
    const out: number[] = [];
    while (t.time < seconds) {
      t.run(0.25);
      out.push(t.car.feet.throttle);
    }
    return out;
  };

  it('follow the list in the settings: they rest where it rests, and stay where it ends', async () => {
    const before = pedals.cruise;
    try {
      pedals.cruise = [[0, 0], [0.5, 0.5], [2, 0.5], [2.5, 1]];
      const rests = await pressed(3);
      expect(rests[0]).toBeCloseTo(0.25, 1);
      for (const k of [2, 4, 6]) expect(rests[k], `after ${(k + 1) / 4} s`).toBeCloseTo(0.5, 2);
      expect(rests.at(-1)).toBe(1);
      pedals.cruise = [[0, 0], [0.5, 0.5]];
      expect((await pressed(3)).at(-1)).toBeCloseTo(0.5, 2);
    } finally { pedals.cruise = before; }
  });

  it('do not break the car when the calm throttle is asked for from standing still', async () => {
    const before = pedals.cruising;
    try {
      pedals.cruising = 0;
      const t = await TestTrack.create();
      t.input.throttle = 1;
      t.run(5);
      expect(t.mph).toBeGreaterThan(20);
    } finally { pedals.cruising = before; }
  });
});

describe('the warning lamps', () => {
  it('stay dark in everyday turns', async () => {
    for (const mph of [8, 12, 15, 20, 30, 45]) {
      for (const way of [(s: number) => (s % 1 < 0.3 ? 1 : 0), (s: number) => (s % 1.4 < 0.7 ? 1 : -1)]) {
        const t = await TestTrack.create();
        t.put(mph * MPH);
        t.run(4, () => {
          t.input.steer = way(t.time);
          t.input.throttle = t.mph < mph ? 1 : 0;
          expect(t.car.dash.lamps.stability, `${mph} mph`).toBe(false);
        });
      }
    }
  });

  it('stay dark when the brake is tapped to a soft stop', async () => {
    for (const mph of [18, 33, 45]) {
      for (const [on, off] of [[0.15, 0.2], [0.15, 0.3], [0.2, 0.3], [0.3, 0.3]] as const) {
        const t = await TestTrack.create();
        t.put(mph * MPH);
        for (let standing = 0; standing < 1; standing += t.car.speed < 0.05 ? on + off : 0) {
          for (const [pressed, seconds] of [[1, on], [0, off]] as const) {
            t.input.brake = pressed;
            t.run(seconds, () => expect(t.car.dash.lamps.stability, `${mph} mph, ${on} s on, ${off} s off`).toBe(false));
          }
          expect(t.time).toBeLessThan(60);
        }
      }
    }
  });

  it('tell the parking brake, the anti-lock brakes and stability control apart', async () => {
    const t = await TestTrack.create();
    const seen = (seconds: number) => {
      const lit = new Set<string>();
      t.run(seconds, () => { for (const [name, on] of Object.entries(t.car.dash.lamps)) if (on) lit.add(name); });
      return [...lit].sort();
    };
    t.put(50 * MPH);
    t.input.throttle = 0.2;
    expect(seen(1)).toEqual([]);
    Object.assign(t.input, { throttle: 0, handbrake: true, steer: 1 }); // a handbrake turn
    expect(seen(1.5)).toEqual(['parkingBrake', 'stability']);
    t.put(50 * MPH);
    Object.assign(t.input, { handbrake: false, steer: 0, brake: 1 });
    expect(seen(1.5)).toEqual(['abs']);
  });
});
