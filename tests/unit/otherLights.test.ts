/** Lights that are not on a vehicle: the lighthouse, houses, reflectors on the guardrails; and the glare around all of them. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { GRAPHICS } from '../../src/config/graphics';
import type { RoadPath } from '../../src/map/RoadPath';
import { Glare, scattered } from '../../src/render/Glare';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { LampList, type SeenLamp } from '../../src/world/light/LampList';
import type { Glow, Lamps } from '../../src/world/light/Lamps';
import { Painter } from '../../src/world/ocean/Painter';
import { HouseLights, numbered } from '../../src/world/structures/HouseLights';
import { LightStation } from '../../src/world/structures/RoadsideLightStation';
import { railLine, railSpans, reflectorSpots } from '../../src/world/structures/RoadsideRail';
import { features, loadRoad } from './helpers';

/** Takes down what is lit in a frame. */
function notes() {
  const [seen, glows]: [SeenLamp[], Glow[]] = [[], []];
  const lamps = { unit: 0.17, see: (lamp: SeenLamp) => { seen.push(lamp); }, addGlow: (glow: Glow) => { glows.push(glow); } } as unknown as Lamps;
  const clear = () => { seen.length = glows.length = 0; };
  return { lamps, seen, glows, clear };
}
const known = features();

describe('the lighthouse of Point Sur', () => {
  /** The times at which it flashes for somebody on the road, in two minutes, and how bright it is then. */
  const flashes = async (clock: number) => {
    const { lamps, seen, clear } = notes();
    const model = () => {
      const group = new THREE.Group();
      const focus = new THREE.Object3D();
      focus.name = 'focus';
      focus.position.y = 14;
      return group.add(focus);
    };
    const gl = { info: { programs: [] }, extensions: { has: () => true }, getRenderTarget: () => null, setRenderTarget() {}, compile: (things: THREE.Object3D) => things.traverse(() => {}) };
    const ctx = {
      gl, root: new THREE.Group(), section: { features: known }, models: { get: async () => model() }, lamps, conditions: new Conditions('clear', clock),
    } as unknown as WorldContext;
    const station = new LightStation(ctx);
    const tower = known.buildings.find((b) => b.kind === 'lighthouse')!;
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(tower.x + 1200, 60, tower.z - 900);
    const view = { camera, x: camera.position.x, z: camera.position.z, y: 60, time: 0 } as unknown as ViewInfo;
    station.update(view);
    await new Promise((done) => { setTimeout(done, 20); });
    const light: number[] = [];
    for (let k = 0; k < 120 * 20; k++) {
      clear();
      view.time = k / 20;
      station.update(view);
      light.push(seen[0]?.candela ?? 0);
    }
    const peaks = light.flatMap((v, k) => (v > 1000 && v >= (light[k - 1] ?? 0) && v > (light[k + 1] ?? 0) ? [k / 20] : []));
    return { peaks, most: Math.max(...light), least: Math.min(...light) };
  };

  it('flashes every 15 seconds at night, as the Light List says, and never by day', async () => {
    const { peaks, most, least } = await flashes(23);
    expect(peaks.length).toBe(8);
    for (let k = 1; k < peaks.length; k++) expect(peaks[k]! - peaks[k - 1]!).toBeCloseTo(15, 0);
    expect(most).toBeGreaterThan(8000);
    expect(least, 'a faint light all the time').toBeGreaterThan(5);
    expect((await flashes(13)).most).toBe(0);
  });
});

describe('light in the houses', () => {
  const houses = new HouseLights(new THREE.Group(), new Conditions('clear', 22), notes().lamps, known.buildings);

  it('is nowhere in the old naval station, which has stood empty since 1984', () => {
    const naval = known.buildings.filter((b) => known.buildings.filter((o) => Math.hypot(o.x - b.x, o.z - b.z) < 150).length > 14);
    expect(naval.length).toBeGreaterThan(14);
    for (const b of naval) expect(houses.home(b)).toBe(0);
    const homes = known.buildings.filter((b) => !naval.includes(b)).map((b) => houses.home(b));
    expect(homes.length).toBeGreaterThan(20);
    for (const home of homes) expect(home > 0 && home <= 1).toBe(true);
    expect(new Set(homes).size, 'and every other house has a number of its own').toBeGreaterThan(0.95 * homes.length);
  });

  it('goes by single panes of glass', () => {
    const two = new THREE.BufferGeometry();
    two.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(8 * 3), 3));
    two.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const [a, b] = [numbered(two).slice(0, 4), numbered(two).slice(4)];
    expect([new Set(a).size, new Set(b).size]).toEqual([1, 1]);
    expect(a[0]).not.toBe(b[0]);
  });

  it('burns beside some of the doors in the evening, shines down from there, and is out before morning', () => {
    const list = notes();
    const conditions = new Conditions('clear', 22);
    const lights = new HouseLights(new THREE.Group(), conditions, list.lamps, known.buildings);
    const wing = { model: 'cabin' } as Parameters<HouseLights['add']>[1];
    for (const home of [0, 0.1, 0.5, 0.9]) lights.add(home, wing, new THREE.Matrix4().makeTranslation(home * 100, 0, 0));
    const lit = (clock: number) => {
      conditions.setTime(clock);
      list.clear();
      lights.update({ camera: new THREE.PerspectiveCamera() } as unknown as ViewInfo);
      return list.seen.length;
    };
    expect([lit(16), lit(21.8), lit(4)]).toEqual([0, 2, 0]);
    lit(21.8);
    expect(list.glows.length).toBe(2);
    for (const { facing, narrow } of list.glows) expect([facing.y, narrow > 0]).toEqual([-1, true]);
  });
});

describe('reflectors on the guardrails', () => {
  let road: RoadPath;
  beforeAll(async () => { road = await loadRoad(); });

  it('are 15 m apart in bends and twice as far on straights', () => {
    let [close, wide] = [0, 0];
    for (const span of railSpans(known)) {
      const line = railLine(road, span);
      const spots = reflectorSpots(road, line).map((k) => line[k]!);
      for (let k = 1; k < spots.length; k++) {
        const [a, b] = [spots[k - 1]!, spots[k]!];
        const gap = Math.hypot(b.x - a.x, b.z - a.z);
        const bends = Math.abs(road.at(b.s).curvature) > 1 / 700;
        expect(gap, `${span.side} ${b.s.toFixed(0)}`).toBeGreaterThan(14);
        expect(gap).toBeLessThan(32);
        if (bends && gap < 17) close++;
        if (!bends && gap > 28) wide++;
      }
    }
    expect(close).toBeGreaterThan(50);
    expect(wide).toBeGreaterThan(5);
  });
});

describe('glare', () => {
  it('is what the eye scatters by each angle after the formula of the CIE', () => {
    const rad = Math.PI / 180;
    for (const degrees of [0.5, 1, 2, 4, 8, 16]) {
      // light that goes astray between half this angle and all of it: 10 / angle^3 + 5 / angle^2 for each steradian
      const steps = 2000;
      let sum = 0;
      for (let k = 0; k < steps; k++) {
        const angle = degrees * (0.5 + (k + 0.5) / (2 * steps));
        sum += (10 / angle ** 3 + 5 / angle ** 2) * 2 * Math.PI * Math.sin(angle * rad) * rad * (degrees / (2 * steps));
      }
      expect(scattered(degrees) / sum, `${degrees} degrees`).toBeGreaterThan(0.9);
      expect(scattered(degrees) / sum, `${degrees} degrees`).toBeLessThan(1.15);
    }
  });

  it('comes with the night and goes with it bit by bit, in every setting', () => {
    let shares: number[] = [];
    const painter = vi.spyOn(Painter.prototype, 'paint').mockImplementation(function (this: Painter) {
      if (this.material.name === 'GlareUp') shares.push(this.material.blendAlpha);
    });
    const gl = { autoClear: true, getRenderTarget: () => null, setRenderTarget() {}, render() {} } as unknown as THREE.WebGLRenderer;
    const picture = { width: 1280, height: 720 } as THREE.WebGLRenderTarget;
    const evening = [...Array(4).fill(0), 1e-6, ...Array.from({ length: 100 }, (_, k) => (k + 1) / 100)];
    for (const preset of Object.values(GRAPHICS)) {
      const glare = new Glare({});
      glare.setPreset(preset);
      /** What is left of the picture's own light, and how much of it goes into each of the smaller pictures, for every frame of an evening and a morning. */
      const frames = [...evening, ...evening.slice(4).reverse(), 0].map((dark) => {
        shares = [];
        glare.paint(gl, picture, new THREE.PerspectiveCamera(60), new LampList(), dark);
        return { dark, shown: glare.kept < 1, light: [glare.kept, ...(glare.kept < 1 ? shares : Array(preset.glare.levels - 1).fill(0) as number[])] };
      });
      expect([frames[3]!, frames.at(-1)!].map(({ shown }) => shown), preset.name).toEqual([preset.glare.byDay, preset.glare.byDay]);
      const [day, night] = [frames.at(-1)!.light, frames[evening.length - 1]!.light];
      expect(night[0], preset.name).toBeLessThan(0.985);
      frames.slice(4).forEach(({ dark, light }, k) => light.forEach((v, i) => {
        const before = frames[k + 3]!;
        expect(Math.abs(v - before.light[i]!), `${preset.name}, picture ${i}, from ${before.dark} to ${dark}`).toBeLessThan(1e-6 + 1.01 * Math.abs((night[i]! - day[i]!) * (dark - before.dark)));
      }));
    }
    painter.mockRestore();
  });
});
