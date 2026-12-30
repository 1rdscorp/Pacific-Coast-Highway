/** The bank of fog: its shape over the real map, how far one sees in it and how it changes on the way up out of it. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { WEATHERS } from '../../src/config/conditions';
import { PHYSICS } from '../../src/config/physics';
import { random } from '../../src/core/math';
import type { RoadPath } from '../../src/map/RoadPath';
import { Caution } from '../../src/vehicles/Caution';
import { FogBank, profile, profileSum, PROFILE_GLSL, SOFT } from '../../src/world/atmosphere/FogBank';
import { FogHides } from '../../src/world/atmosphere/FogHides';
import { fogNoise, FOG_NOISE_SIZE, lookUp } from '../../src/world/atmosphere/fogNoise';
import { Hills } from '../../src/world/atmosphere/Hills';
import { smoothLook } from '../../src/world/atmosphere/smoothLook';
import { coarsestTerrain, hasMap, loadRoad } from './helpers';

const SEA = new Hills(-20_000, -20_000, 64, 640, 640, new Float32Array(640 * 640));
const inFog = (hills = SEA, hour = 0, fog = WEATHERS.fog.fog): FogBank => {
  const bank = new FogBank(hills);
  bank.jump(WEATHERS.fog.wind, hour);
  bank.follow({ ...WEATHERS.fog, fog }, 0);
  return bank;
};

describe('the noise that tears the fog', () => {
  it('fits together with itself on all sides, and is one half on average', () => {
    const data = fogNoise();
    for (let channel = 0; channel < 4; channel++) {
      let [sum, inside, across] = [0, 0, 0];
      for (let k = 0; k < FOG_NOISE_SIZE; k++) {
        for (let j = 0; j < FOG_NOISE_SIZE; j++) sum += data[(k * FOG_NOISE_SIZE + j) * 4 + channel]!;
        const at = (x: number) => data[(k * FOG_NOISE_SIZE + ((x + FOG_NOISE_SIZE) % FOG_NOISE_SIZE)) * 4 + channel]!;
        inside = Math.max(inside, Math.abs(at(100) - at(101)));
        across = Math.max(across, Math.abs(at(0) - at(-1)));
      }
      expect(sum / FOG_NOISE_SIZE ** 2).toBeCloseTo(0.5, 1);
      expect(across).toBeLessThan(2 * inside);
    }
    expect(lookUp(1, 0.3, 0.7)).toBeCloseTo(lookUp(1, 5.3, -2.3), 9);
  });
});

describe('a grid that is read smoothly', () => {
  it('has no creases along its lines, and stays between its numbers', () => {
    const rnd = random(3);
    const grid = Float32Array.from({ length: 30 * 20 }, () => 100 * rnd());
    const at = (u: number, v: number) => smoothLook(grid, 30, 20, u, v);
    const E = 1e-3;
    for (let k = 0; k < 200; k++) {
      const [c, v] = [2 + Math.floor(26 * rnd()), 19 * rnd()];
      const [before, after] = [(at(c, v) - at(c - E, v)) / E, (at(c + E, v) - at(c, v)) / E];
      expect(Math.abs(after - before)).toBeLessThan(0.5); // between four numbers that would be up to 100
      expect(at(29 * rnd(), v)).toBeGreaterThanOrEqual(0);
      expect(at(29 * rnd(), v)).toBeLessThanOrEqual(100);
    }
    expect(smoothLook(new Float32Array(600).fill(7), 30, 20, -5, 33.3)).toBeCloseTo(7, 5);
  });
});

describe('the bank of fog', () => {
  it('is added up exactly from the top down', () => {
    let sum = 0;
    const STEP = 1e-4;
    for (let u = 0; u < 12; u += STEP) {
      sum += profile(u + STEP / 2) * STEP;
      if (Math.abs(u * 4 - Math.round(u * 4)) < STEP) expect(profileSum(u + STEP), `down to ${u}`).toBeCloseTo(sum, 3);
    }
    expect(profileSum(-3)).toBe(0);
    expect(profile(0.5)).toBeGreaterThan(profile(0));
  });

  it('gets thicker on the way up, and then ends within a few metres', () => {
    const bank = inFog();
    const { top } = bank.at(500, 500);
    const losses = Array.from({ length: 80 }, (_, k) => bank.lossAt(500, top - 60 + k, 500));
    expect(Math.max(...losses)).toBeGreaterThan(1.6 * losses[0]!);
    expect(bank.lossAt(500, top + SOFT, 500)).toBe(0);
    for (let k = 1; k < losses.length; k++) expect(Math.abs(losses[k]! - losses[k - 1]!)).toBeLessThan(0.12 * Math.max(...losses));
  });

  it('comes in patches from the sea up, without a step, and goes the same way', () => {
    const bank = new FogBank(SEA);
    const covered: number[] = [];
    const rnd = random(5);
    const places = Array.from({ length: 400 }, () => [rnd() * 9000, rnd() * 9000] as const);
    let before = places.map(() => 0);
    for (let share = 0; share <= 1.0001; share += 0.01) {
      bank.follow({ ...WEATHERS.fog, fog: WEATHERS.fog.fog * Math.min(1, share) }, 0);
      const depths = places.map(([x, z]) => bank.above(x, 0, z));
      depths.forEach((d, k) => expect(Math.abs(d - before[k]!), `${share}`).toBeLessThan(0.16));
      covered.push(depths.filter((d) => d > 0.05).length / places.length);
      before = depths;
    }
    expect(covered[0]).toBe(0);
    expect(covered[45]!).toBeGreaterThan(0.15); // torn on its way
    expect(covered[45]!).toBeLessThan(0.95);
    expect(covered[100]).toBe(1);
    expect(bank.highest).toBeGreaterThan(Math.max(...places.map(([x, z]) => bank.at(x, z).top + SOFT / 2)));
    expect(bank.lowest).toBeLessThan(Math.min(...places.map(([x, z]) => bank.at(x, z).top - SOFT / 2)));
  });

  it('drifts with the wind, and does not jump when it begins again', () => {
    const bank = inFog();
    const [x, z] = [1234, -4321];
    const old = bank.at(x, z);
    bank.follow({ ...WEATHERS.fog, wind: [1000, 1500] }, 1);
    const [east, south] = bank.drift;
    const moved = bank.at(x + east, z + south);
    expect(moved.top).toBeCloseTo(old.top, 1);
    for (let k = 0; k < 40; k++) bank.follow({ ...WEATHERS.fog, wind: [1000, 0] }, 0.5); // once round the whole pattern and further
    expect(bank.at(x + bank.drift[0], z + south).top).toBeCloseTo(old.top, 1);
    expect(Math.abs(bank.drift[0])).toBeLessThan(20_000);
  });
});

describe.skipIf(!hasMap)('the bank over Big Sur', () => {
  /** The light that gets through, added up in steps of two metres. */
  const exactly = (bank: FogBank, eye: { x: number; y: number; z: number }, look: { x: number; y: number; z: number }, far: number): number => {
    const steps = Math.ceil(far / 2);
    let depth = 0;
    for (let k = 0; k < steps; k++) {
      const t = ((k + 0.5) / steps) * far;
      depth += (bank.lossAt(eye.x + look.x * t, eye.y + look.y * t, eye.z + look.z * t) * far) / steps;
      if (depth > 12) break;
    }
    return Math.exp(-depth);
  };

  let hills: Hills;
  let road: RoadPath;
  let kept: FogBank | null = null;
  beforeAll(async () => {
    hills = Hills.of(await coarsestTerrain());
    road = await loadRoad();
  });
  const HOURS = Array.from({ length: 12 }, (_, k) => 2 * k + 0.7);

  it('covers the low road, and at Hurricane Point one is out of it', () => {
    for (const hour of HOURS) {
      const bank = inFog(hills, hour);
      const eye = (s: number) => { const { x, y, z } = road.at(s); return { x, y: y + 1.5, z }; };
      const at = (s: number) => { const { x, y, z } = eye(s); return bank.lossAt(x, y, z); };
      expect(at(15_200), `Hurricane Point at ${hour}`).toBe(0);
      for (let s = 200; s < 13_000; s += 400) expect(at(s), `${s} m at ${hour}`).toBeGreaterThan(0.003);
      // the last of it on the way up is behind one between these heights
      let last = 0;
      for (let s = 13_500; s < 15_200; s += 10) if (at(s) > 0.001) last = s;
      expect(road.at(last).y).toBeGreaterThan(110);
      expect(road.at(last).y).toBeLessThan(165);
    }
  });

  it('leaves the rock of Point Sur with its lighthouse in the sun', () => {
    for (const hour of HOURS) expect(inFog(hills, hour).at(589, 7886).top, `at ${hour}`).toBeLessThan(95);
  });

  it('lets the driver see at least 60 m in the thickest patch, and has thin parts', () => {
    const sights: number[] = [];
    for (const hour of HOURS) {
      const bank = inFog(hills, hour);
      for (let s = 0; s < road.length; s += 50) {
        const { x, y, z } = road.at(s);
        const loss = bank.lossAt(x, y + 1.5, z);
        if (loss > 0) sights.push(3 / loss);
      }
    }
    sights.sort((a, b) => a - b);
    expect(sights[0]).toBeGreaterThan(60);
    expect(sights[Math.floor(0.5 * sights.length)]!).toBeGreaterThan(110);
    expect(sights[Math.floor(0.5 * sights.length)]!).toBeLessThan(260);
    expect(sights[Math.floor(0.95 * sights.length)]!).toBeGreaterThan(300);
  });

  it('adds up along a line of sight nearly as in thousands of steps, from inside, above and below', () => {
    const rnd = random(77);
    const [off, wrong]: [number[], string[]] = [[], []];
    for (let n = 0; n < 700; n++) {
      const bank = n % 50 ? kept! : (kept = inFog(hills, 24 * rnd()));
      const at = road.offset(600 + 21_000 * rnd(), 1200 * rnd() - 100);
      const eye = { x: at.x, y: [at.y + 1.5, 20 + 100 * rnd(), 120 + 60 * rnd(), 300 + 500 * rnd()][n % 4]!, z: at.z };
      const [turn, up] = [2 * Math.PI * rnd(), Math.asin(0.5 * (2 * rnd() - 1) ** 3)];
      const look = { x: Math.cos(turn) * Math.cos(up), y: Math.sin(up), z: Math.sin(turn) * Math.cos(up) };
      const far = Math.min(30 * 100 ** rnd(), look.y < 0 ? eye.y / -look.y : Infinity);
      const [found, truth] = [bank.open(eye, look, far), exactly(bank, eye, look, far)];
      off.push(Math.abs(found - truth));
      const where = `${eye.y.toFixed(0)} m high, ${((up * 180) / Math.PI).toFixed(1)} degrees up, ${far.toFixed(0)} m`;
      if (off[n]! > 0.3) wrong.push(`${where}: ${found.toFixed(2)}, not ${truth.toFixed(2)}`);
    }
    off.sort((a, b) => a - b);
    expect(off.reduce((a, b) => a + b, 0) / off.length, 'on average').toBeLessThan(0.02);
    expect(off[Math.floor(0.95 * off.length)], 'in 19 of 20').toBeLessThan(0.1);
    expect(wrong.length, wrong.join('\n')).toBeLessThan(6);
  });

  it('hides only what nobody could see, and most of what is far away and low', () => {
    const rnd = random(4);
    let [hidden, low, brightest] = [0, 0, 0];
    for (let n = 0; n < 24; n++) {
      const bank = inFog(hills, 24 * rnd());
      const { x, y, z } = road.at(500 + 22_500 * rnd());
      const eye = { x, y: n % 4 ? y + 1.5 : y + 20 + 300 * rnd(), z };
      const fog = new FogHides(bank);
      fog.follow(eye, true);
      for (let k = 0; k < 60; k++) {
        const [turn, far, size] = [2 * Math.PI * rnd(), 60 * 80 ** rnd(), 32 * 2 ** Math.floor(4 * rnd())];
        const [cx, cz] = [x + Math.cos(turn) * far, z + Math.sin(turn) * far];
        const ground = hills.height(cx, cz);
        const box = { min: { x: cx - size / 2, y: ground - 10, z: cz - size / 2 }, max: { x: cx + size / 2, y: ground + 5 + 40 * rnd(), z: cz + size / 2 } };
        const gone = fog.hides(box, eye);
        if (far > 900 && box.max.y < 90 && eye.y < 100) {
          low++;
          hidden += Number(gone);
        }
        if (!gone) continue;
        for (let p = 0; p < 6; p++) {
          const at = { x: cx + (rnd() - 0.5) * size, y: box.min.y + rnd() * (box.max.y - box.min.y), z: cz + (rnd() - 0.5) * size };
          const way = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
          brightest = Math.max(brightest, exactly(bank, eye, { x: (at.x - eye.x) / way, y: (at.y - eye.y) / way, z: (at.z - eye.z) / way }, way));
        }
      }
    }
    expect(brightest, 'light from something that is not drawn').toBeLessThan(0.004);
    expect(low).toBeGreaterThan(60);
    expect(hidden / low, 'share of low boxes further away than 900 m').toBeGreaterThan(0.75);
  });

  /** Boxes all round an eye, near and far, low and high: how many of them are hidden, and how much light at most gets through to one that is. */
  const ring = (fog: FogHides, bank: FogBank, eye: { x: number; y: number; z: number }): { hidden: number; all: number; most: number } => {
    const sum = { hidden: 0, all: 0, most: 0 };
    for (let a = 0; a < 36; a++) for (const away of [900, 2500, 7000]) for (const high of [10, 50, 110, 170]) {
      const [x, z] = [eye.x + Math.cos((a / 36) * 2 * Math.PI) * away, eye.z + Math.sin((a / 36) * 2 * Math.PI) * away];
      sum.all++;
      if (!fog.hides({ min: { x: x - 30, y: high - 20, z: z - 30 }, max: { x: x + 30, y: high, z: z + 30 } }, eye)) continue;
      sum.hidden++;
      const far = Math.hypot(away, high - eye.y);
      sum.most = Math.max(sum.most, bank.open(eye, { x: (x - eye.x) / far, y: (high - eye.y) / far, z: (z - eye.z) / far }, far, 24));
    }
    return sum;
  };

  it('hides no mountain behind the waves of the top, for an eye just above them', () => {
    const bank = inFog(hills);
    let most = 0;
    for (let s = 300; s < 26_000; s += 850) {
      const { x, z } = road.offset(s, 30);
      const fog = new FogHides(bank);
      fog.follow({ x, y: 136, z }, true);
      most = Math.max(most, ring(fog, bank, { x, y: 136, z }).most);
    }
    expect(most).toBeLessThan(0.01);
  });

  it('hides nothing that shows from a camera that climbs out of the fog, however fast, and as much as ever for a driver', () => {
    const bank = inFog(hills, 17);
    /** Metres that the camera climbs and goes ahead in each frame. */
    const flight = (from: number, up: number, ahead: number): { share: number; most: number } => {
      const { x, z } = road.offset(14_450, 30);
      const eye = { x, y: from, z };
      const fog = new FogHides(bank);
      fog.follow(eye, true);
      let [hidden, all, most] = [0, 0, 0];
      for (let k = 0; k < 60; k++) {
        eye.y += up;
        eye.z += ahead;
        fog.follow(eye, false);
        if (k % 5) continue;
        const seen = ring(fog, bank, eye);
        [hidden, all, most] = [hidden + seen.hidden, all + seen.all, Math.max(most, seen.most)];
      }
      return { share: hidden / all, most };
    };
    for (const [from, up] of [[128, 0.12], [115, 0.6], [100, 1.2], [90, 2.5]] as const) expect(flight(from, up, 0).most, `${up} m up in a frame`).toBeLessThan(0.01);
    const [parked, driving] = [flight(60, 0, 0), flight(60, 0.03, 0.55)];
    expect(driving.most).toBeLessThan(0.01);
    expect(parked.share).toBeGreaterThan(0.4);
    expect(driving.share).toBeGreaterThan(0.95 * parked.share);
  });

  it('lets auto-drive see and stop without a hard brake, also where the fog gets thicker', () => {
    const { sight: { reacts, brakes }, braking } = PHYSICS.autopilot;
    const [FAST, STEP] = [24.6, 0.1];
    let [tightest, slowest] = [Infinity, Infinity];
    for (const hour of [7, 11, 15]) {
      const conditions = new Conditions('fog', hour);
      const bank = (conditions.bank = inFog(hills, hour, 2 * WEATHERS.fog.fog));
      const caution = new Caution(PHYSICS.autopilot);
      let speed = 15;
      for (let s = 300, k = 0; s < 13_000; s += speed * STEP, k++) {
        const { x, y, z } = road.at(s);
        conditions.here = { x, z };
        caution.look(STEP, conditions, y, speed, 'low');
        speed = Math.min(speed + STEP, Math.max(caution.most(FAST), speed - braking * STEP));
        slowest = Math.min(slowest, speed);
        if (k % 20) continue;
        let [ahead, depth] = [0, 0];
        for (; depth < 3 && ahead < 1500; ahead += 10) {
          const p = road.at(s + ahead);
          depth += 10 * bank.lossAt(p.x, p.y + 1.2, p.z);
        }
        tightest = Math.min(tightest, ahead / (speed * reacts + speed ** 2 / (2 * brakes.wet)));
      }
    }
    expect(tightest, 'metres that one sees for each metre that it takes to stop, in fog twice as thick as usual').toBeGreaterThan(0.9);
    expect(slowest, 'm/s').toBeGreaterThan(8);
    expect(slowest, 'm/s').toBeLessThan(18);
  });

  it('is what light and sight go by', () => {
    const conditions = new Conditions('fog', 13);
    conditions.bank = inFog(hills, 13);
    const low = road.at(9300);
    const high = road.at(15_200);
    conditions.here = low;
    expect(conditions.sight(low.y)).toBeLessThan(600);
    expect(conditions.sight(high.y, high)).toBeGreaterThan(20_000);
    conditions.setTime(19);
    expect(conditions.lux(low.y)).toBeLessThan(0.8 * conditions.lux(high.y, high));
  });
});

it('is as thick for the shaders as for the script, although they work it out without a branch', () => {
  const script = PROFILE_GLSL.replace(/\/\/.*/g, '').replace(/const float ([^;]*);/, 'const $1;').replace(/float (\w+)\(float u\)/g, 'function $1(u)').replace(/float (\w+) =/g, 'let $1 =');
  expect(script).not.toMatch(/\bif\b|\?/);
  const shader = new Function('clamp', 'max', 'exp', `${script}\nreturn [bankProfile, bankSum];`)(
    (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), Math.max, Math.exp) as ((u: number) => number)[];
  for (let u = -3; u < 40; u += 0.03) {
    expect(shader[0]!(u)).toBeCloseTo(profile(u), 9);
    expect(shader[1]!(u)).toBeCloseTo(profileSum(u), 9);
  }
});
