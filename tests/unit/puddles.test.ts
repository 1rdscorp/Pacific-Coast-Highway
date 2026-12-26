/** Where water stands on the real road when it rains. */
import { beforeAll, describe, expect, it } from 'vitest';
import { WEATHERS } from '../../src/config/conditions';
import { PHYSICS } from '../../src/config/physics';
import { Conditions } from '../../src/conditions/Conditions';
import { lerp } from '../../src/core/math';
import { cloudyNoise, NOISE_SIZE } from '../../src/core/noise';
import { PUDDLE_GLSL, Puddles, WHEEL_PATHS } from '../../src/map/puddles';
import { RoadPath } from '../../src/map/RoadPath';
import { loadRoad } from './helpers';
import { report } from './physicsRig';
import { functionsOf } from './runShader';

/** How full the hollows are in the game's rain. */
const RAIN = new Conditions('rain').puddles;
/** Metres from the middle of the road to the four tracks that wheels run in. */
const TRACKS = [-1, 1].flatMap((side) => [-1, 1].map((wheel) => side * (WHEEL_PATHS.lane + wheel * WHEEL_PATHS.wheel)));

let road: RoadPath;
let puddles: Puddles;
beforeAll(async () => {
  road = await loadRoad();
  puddles = Puddles.on(road);
});

/** Depths every half a metre along the wheel tracks, wherever `where` says so. */
function tracks(full: number, where: (s: number) => boolean = () => true): number[] {
  const depths: number[] = [];
  for (let s = 0; s < road.length; s += 0.5) if (where(s)) for (const d of TRACKS) depths.push(puddles.depth(s, d, full));
  return depths;
}
const share = (depths: number[], above: number): number => depths.filter((mm) => mm > above).length / depths.length;
const most = (depths: number[]): number => depths.reduce((a, b) => Math.max(a, b), 0);

describe('puddles', () => {
  it('cover a few percent of the wheel tracks in the game\'s rain, 3 mm deep on average', () => {
    const depths = tracks(RAIN);
    const wet = depths.filter((mm) => mm > 0.3);
    report(`rain of ${WEATHERS.rain.rain} mm/h: ${(100 * share(depths, 0.3)).toFixed(1)}% of the wheel tracks under water, ${(100 * share(depths, 3)).toFixed(2)}% deeper than 3 mm, `
      + `${(wet.reduce((a, b) => a + b, 0) / wet.length).toFixed(1)} mm on average`);
    expect(share(depths, 0.3)).toBeGreaterThan(0.03);
    expect(share(depths, 0.3)).toBeLessThan(0.05);
    expect(share(depths, 3)).toBeGreaterThan(0.01);
    expect(most(depths)).toBeLessThanOrEqual(PHYSICS.water.puddles.deepest);
    expect(most(depths)).toBeGreaterThan(5);
  });

  it('are always in the same place, also on a map that is loaded a second time', () => {
    const again = Puddles.on(new RoadPath(road.ch, road.spacing, road.verge));
    expect(again).not.toBe(puddles);
    let found = 0;
    for (let s = 3; s < road.length; s += 7.7) {
      const mm = puddles.depth(s, TRACKS[3]!, RAIN);
      expect(again.depth(s, TRACKS[3]!, RAIN)).toBe(mm);
      expect(puddles.depth(s, TRACKS[3]!, RAIN)).toBe(mm);
      if (mm > 0) found++;
    }
    expect(found).toBeGreaterThan(30);
  });

  it('are a few meters long, and some are longer than a truck', () => {
    const lengths: number[] = [];
    for (const d of TRACKS) {
      let length = 0;
      for (let s = 0; s < road.length; s += 0.5) {
        if (puddles.depth(s, d, RAIN) > 0.3) length += 0.5;
        else {
          if (length > 1) lengths.push(length);
          length = 0;
        }
      }
    }
    lengths.sort((a, b) => a - b);
    const at = (share: number) => lengths[Math.floor(lengths.length * share)]!;
    report(`${lengths.length} puddles in the four wheel tracks: half of them longer than ${at(0.5)} m, a tenth longer than ${at(0.9)} m, the longest ${lengths.at(-1)} m`);
    expect(at(0.5)).toBeGreaterThan(3);
    expect(at(0.9)).toBeGreaterThan(12);
    expect(lengths.at(-1)).toBeLessThan(60);
  });

  it('are not there on a dry road, and only grow while it goes on raining', () => {
    expect(most(tracks(0))).toBe(0);
    let before = 0;
    for (const full of [0.1, 0.3, 0.5, 0.75, 1]) {
      const now = share(tracks(full), 0.3);
      expect(now, `${full}`).toBeGreaterThan(before);
      before = now;
    }
    expect(before).toBeLessThan(0.08);
    for (let s = 1000; s < 1300; s += 0.7) for (const d of TRACKS) expect(puddles.depth(s, d, 0.8)).toBeGreaterThanOrEqual(puddles.depth(s, d, 0.6));
  });

  it('are gone when the settings want none, and there are more when they want more', () => {
    const { puddles: settings } = PHYSICS.water;
    const again = () => {
      const road2 = Puddles.on(new RoadPath(road.ch, road.spacing, road.verge));
      const depths: number[] = [];
      for (let s = 0; s < road.length; s += 3) for (const d of [...TRACKS, -4, 4, 5]) depths.push(road2.depth(s, d, 1));
      return depths;
    };
    const before = share(again(), 0.3);
    try {
      settings.many = 0;
      expect(most(again())).toBe(0);
      settings.many = 1.5;
      expect(share(again(), 0.3)).toBeGreaterThan(before * 1.5);
    } finally { settings.many = 1; }
  });

  it('are as deep on gravel, and the film on bridges as thick, as the settings say', () => {
    const { puddles: settings } = PHYSICS.water;
    const { onGravel, onBridge } = settings;
    const deepest = () => {
      let [gravel, bridge] = [0, 0];
      for (let s = 10; s < road.length - 10; s += 2) {
        if (road.isBridge(s)) bridge = Math.max(bridge, puddles.depth(s, TRACKS[3]!, 1));
        else for (const d of [-1, 1]) gravel = Math.max(gravel, puddles.depth(s, d * (road.value(d < 0 ? 'paved_l' : 'paved_r', s) + 0.8), 1));
      }
      return { gravel, bridge };
    };
    const before = deepest();
    expect(before.gravel).toBeGreaterThan(settings.deepest);
    expect(before.bridge).toBeCloseTo(onBridge, 2);
    try {
      Object.assign(settings, { onGravel: 1, onBridge: 2 * onBridge });
      const { gravel, bridge } = deepest();
      expect(gravel).toBeLessThanOrEqual(settings.deepest);
      expect(bridge).toBeCloseTo(2 * before.bridge, 5);
    } finally { Object.assign(settings, { onGravel, onBridge }); }
  });

  it('have soft edges: no tyre meets a step of water', () => {
    let [along, at, across] = [0, 0, 0];
    for (let s = 20; s < road.length - 20; s += 0.25) {
      for (const d of TRACKS) {
        const step = Math.abs(puddles.depth(s + 0.25, d, 1) - puddles.depth(s, d, 1));
        if (step > along) [along, at] = [step, s];
      }
    }
    for (let s = 20; s < road.length - 20; s += 3) {
      for (let d = -3.4; d < 3.4; d += 0.1) across = Math.max(across, Math.abs(puddles.depth(s, d + 0.1, 1) - puddles.depth(s, d, 1)));
    }
    report(`the depth changes by at most ${along.toFixed(2)} mm in 25 cm along the road, at s ${at}, and ${across.toFixed(2)} mm in 10 cm across it`);
    expect(along).toBeLessThan(1.8); // 25 cm is what a car does in a hundredth of a second at 55 mph
    expect(across).toBeLessThan(5); // on average it is less than 1
  });

  it('do not lie on bridges, only a film does', () => {
    const film = tracks(1, (s) => road.isBridge(s));
    expect(film.length).toBeGreaterThan(1000);
    expect(most(film)).toBeLessThan(0.4);
    expect(film.reduce((a, b) => Math.min(a, b))).toBeGreaterThan(0.1);
  });

  it('gather where the road is level and at low points, and are seldom and shallow where a bend is taken fast', () => {
    const flat = (s: number) => Math.max(Math.abs(road.value('slope_l', s)), Math.abs(road.value('slope_r', s))) < 0.008 && !road.isBridge(s);
    const banked = (s: number) => Math.min(Math.abs(road.value('slope_l', s)), Math.abs(road.value('slope_r', s))) > 0.03;
    expect(share(tracks(RAIN, flat), 0.3)).toBeGreaterThan(4 * share(tracks(RAIN, banked), 0.3));
    // the pull that a car at the posted speed feels, or 0.3 g where that would be more
    const fast = (s: number) => {
      const bend = Math.abs(road.at(s).curvature);
      const speed = Math.min(road.value('limit', s) * 0.44704, Math.sqrt(2.9 / Math.max(bend, 1e-5)));
      return speed > 18 && speed * speed * bend > 0.2 * PHYSICS.world.gravity;
    };
    const there = tracks(RAIN, fast);
    report(`bends that are taken fast: ${(100 * share(there, 0.3)).toFixed(1)}% of the wheel tracks under water, at most ${most(there).toFixed(1)} mm`);
    expect(there.length).toBeGreaterThan(5000);
    expect(share(there, 0.3)).toBeLessThan(0.02);
    expect(share(there, 3)).toBeLessThan(0.003);
    // the edge at a low point: more water than on average along all edges
    const edge = (from: number, to: number) => { const mm: number[] = []; for (let s = from; s < to; s += 0.5) for (const d of [-4, 4]) mm.push(puddles.depth(s, d, RAIN)); return share(mm, 1); };
    expect(edge(604, 644)).toBeGreaterThan(2 * edge(0, road.length));
  });

  it('also lie on the gravel of pullouts, and never beyond it', () => {
    let on = 0;
    let deepest = 0;
    for (let s = 10; s < road.length - 10; s += 1) {
      if (road.isBridge(s)) continue;
      for (const side of [-1, 1]) {
        const [paved, gravel] = [road.value(side < 0 ? 'paved_l' : 'paved_r', s), road.value(side < 0 ? 'gravel_l' : 'gravel_r', s)];
        for (let out = paved + 0.8; out < gravel; out += 0.5) {
          const mm = puddles.depth(s, side * out, RAIN);
          if (mm > 1) on++;
          deepest = Math.max(deepest, mm);
        }
        expect(puddles.depth(s, side * (Math.max(gravel, paved + 0.6) + 0.1), 1)).toBe(0);
      }
    }
    expect(on).toBeGreaterThan(100);
    expect(deepest).toBeGreaterThan(PHYSICS.water.puddles.deepest);
  });

  it('are drawn by the same formula: the shader and the tyres find the same depth', () => {
    const { puddleLevel } = functionsOf(PUDDLE_GLSL, { texture: (_, at) => noiseAt(at as [number, number]) });
    let compared = 0;
    for (let k = 0; k < 6000; k++) {
      const s = 5 + ((k * 7919.13) % (road.length - 10));
      const d = ((k * 0.61803) % 1) * 16 - 8;
      const [paved, gravel] = [road.value(d < 0 ? 'paved_l' : 'paved_r', s), road.value(d < 0 ? 'gravel_l' : 'gravel_r', s)];
      const [a, b, c, e, f, g] = puddles.at(s);
      const level = puddleLevel!(0, d, s, paved, gravel, [a, b, c, e], [f, g], road.isBridge(s) ? 1 : 0, RAIN) as number;
      const mm = puddles.depth(s, d, RAIN);
      if (mm > 0) compared++;
      if (mm < PHYSICS.water.puddles.deepest) expect(Math.max(0, level), `s ${s}, d ${d}`).toBeCloseTo(mm, 6);
    }
    expect(compared).toBeGreaterThan(200);
  });
});

/** A place on the texture, read as a graphics card does it: smooth between the middles of the texels, over and over again. */
function noiseAt([x, y]: [number, number]): number[] {
  const data = cloudyNoise();
  const [u, v] = [x * NOISE_SIZE - 0.5, y * NOISE_SIZE - 0.5];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const wrap = (n: number) => ((n % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE;
  const at = (column: number, row: number, n: number) => data[(wrap(row) * NOISE_SIZE + wrap(column)) * 4 + n]! / 255;
  return [0, 1, 2, 3].map((n) => lerp(lerp(at(i, j, n), at(i + 1, j, n), u - i), lerp(at(i, j + 1, n), at(i + 1, j + 1, n), u - i), v - j));
}
