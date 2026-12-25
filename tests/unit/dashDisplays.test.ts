/** What the screens on a dashboard say, and how often they have to be drawn for that. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { MapSection } from '../../src/map/MapSection';
import { CarDisplay } from '../../src/vehicles/cockpit/CarDisplay';
import { FlatPiece } from '../../src/vehicles/cockpit/FlatPiece';
import { MapScreen, type Here } from '../../src/vehicles/cockpit/MapScreen';
import { Telltales } from '../../src/vehicles/cockpit/Telltales';
import { TruckDisplay } from '../../src/vehicles/cockpit/TruckDisplay';
import { warning } from '../../src/vehicles/cockpit/warnings';
import type { Dash, Lamp, TruckDash } from '../../src/vehicles/Vehicle';
import { hasMap, loadRoad, manifest } from './helpers';

const DARK: Record<Lamp, boolean> = { parkingBrake: false, abs: false, stability: false, stabilityOff: false, antiLockOff: false, lowAir: false, hotBrakes: false };
const car = (more: Partial<Dash> = {}): Dash => ({
  selector: 'D', gear: 8, rpm: 1500, redline: 6600, maxRpm: 8000, lamps: { ...DARK }, fuel: 0.8, coolant: 192, odometer: 11204.02, ...more,
});
const TRUCK: TruckDash = {
  air: { front: 120, rear: 118, applied: 0 }, lowAir: 60, mostAir: 150, drum: 160, fades: 480, half: 700,
  engineBrake: 0, engineBrakeSteps: 3, retarding: false, trailer: 'on', oil: 40, boost: 5,
};
const truck = (more: Partial<TruckDash> = {}, dash: Partial<Dash> = {}): Dash => car({ gear: 9, ...dash, truck: { ...TRUCK, ...more } });

/** How often a display would be drawn anew, if `at` tells what happens at every moment. */
function drawings(display: CarDisplay | TruckDisplay, seconds: number, at: (t: number) => [mph: number, dash: Dash], fps = 60): number {
  let [shown, count] = ['', 0];
  for (let k = 0; k < seconds * fps; k++) {
    display.update(1 / fps, ...at(k / fps));
    const looks = display.looks();
    if (looks !== shown) count++;
    shown = looks;
  }
  return count;
}

describe('warnings in words', () => {
  it('come when something is wrong, the most important one first', () => {
    expect(warning(50, car())).toBeNull();
    expect(warning(50, truck())).toBeNull();
    const brake = { lamps: { ...DARK, parkingBrake: true } };
    expect(warning(20, car(brake))?.words).toBe('PARKING BRAKE');
    expect(warning(0, car(brake))).toBeNull(); // that is what it is for
    expect(warning(8, car({ ...brake, selector: 'P' }))).toBeNull();
    expect(warning(50, car({ fuel: 0.06 }))).toEqual({ words: 'FUEL LOW', urgent: false });
    expect(warning(50, truck({ drum: 500 }))).toEqual({ words: 'BRAKES HOT', urgent: false });
    expect(warning(50, truck({ drum: 750 }, { fuel: 0.06 }))).toEqual({ words: 'BRAKES TOO HOT', urgent: true });
    expect(warning(50, truck({ drum: 750 }, { lamps: { ...DARK, lowAir: true, parkingBrake: true } }))?.words).toBe('LOW AIR');
  });

  it('tell the driver of either vehicle before the fuel stops falling', () => {
    for (const { vitals } of [PHYSICS.sedan, PHYSICS.truck]) expect(warning(50, car({ fuel: vitals.reserve }))?.words).toBe('FUEL LOW');
  });
});

describe('lamps on a display', () => {
  const lit = (...names: Lamp[]) => ({ ...DARK, ...Object.fromEntries(names.map((name) => [name, true])) });

  it('keep their place while others come and go', () => {
    const lamps = new Telltales();
    lamps.update(1 / 60, lit('stabilityOff'));
    expect(lamps.few).toBe(true);
    lamps.update(1 / 60, lit('stabilityOff', 'parkingBrake'));
    expect(lamps.looks()).toMatch(/^stabilityOff,parkingBrake,/);
    expect(lamps.few).toBe(false);
    lamps.update(1 / 60, lit('parkingBrake'));
    expect(lamps.looks()).toMatch(/^,parkingBrake,/);
    expect(lamps.few).toBe(false); // it still stands where the miles would be
    lamps.update(1 / 60, lit('parkingBrake', 'lowAir'));
    expect(lamps.looks()).toMatch(/^lowAir,parkingBrake,/);
  });

  it('stay on long enough to be seen; the one for stability control blinks', () => {
    const lamps = new Telltales();
    const seen: string[] = [];
    lamps.update(1 / 60, lit('abs'));
    let frames = 1;
    for (; lamps.looks().includes('abs'); frames++) lamps.update(1 / 60, DARK);
    expect(frames / 60).toBeGreaterThan(0.7);
    expect(frames / 60).toBeLessThan(0.8);
    for (let k = 0; k < 108; k++) { // five flashes
      lamps.update(1 / 60, lit('stability'));
      seen.push(lamps.looks().includes('stability') ? 'on' : 'off');
    }
    const changes = seen.filter((v, k) => k > 0 && v !== seen[k - 1]).length;
    expect(changes).toBeGreaterThanOrEqual(9);
    expect(changes).toBeLessThanOrEqual(11);
  });
});

describe('the driver\'s displays', () => {
  it('are drawn anew only when something in them changes', () => {
    // a minute at a steady speed that trembles a little: only the miles go on, a tenth every 6.5 seconds
    const steady = (t: number): [number, Dash] => [55 + 0.4 * Math.sin(t * 9), car({ odometer: 11204.02 + (55 * t) / 3600, rpm: 1500 + 20 * Math.sin(t * 5) })];
    expect(drawings(new CarDisplay(), 60, steady)).toBeLessThanOrEqual(12);
    // the needles show the air and its pressure on the pedal, so a display beside them does not follow that
    const slowing = (t: number): [number, Dash] => [55, truck({ air: { front: 120 - t, rear: 118 - t, applied: 10 + 5 * Math.sin(t) } })];
    expect(drawings(new TruckDisplay({ air: true, braking: true }), 20, slowing)).toBe(1);
    expect(drawings(new TruckDisplay({ air: false, braking: true }), 20, slowing)).toBeGreaterThan(15);
  });

  it('tell when to change up by hand', () => {
    const display = new CarDisplay();
    const at = (rpm: number, selector: Dash['selector']) => {
      display.update(1 / 60, 50, car({ rpm, selector, gear: 2 }));
      return display.looks();
    };
    expect(at(6000, 'M')).not.toBe(at(5000, 'M'));
    expect(at(6000, 'D')).toBe(at(5000, 'D'));
  });

  it('of the truck does not flicker while a gear is changed, and shows a step when auto-drive uses the engine brake', () => {
    const display = new TruckDisplay({ air: true, braking: true });
    const changing = (t: number): [number, Dash] => [40, truck({ engineBrake: 2, retarding: t % 4 > 0.7 })];
    expect(drawings(display, 1, () => [40, truck({ engineBrake: 2, retarding: true })])).toBe(1);
    expect(drawings(display, 20, changing)).toBe(1);
    const auto = new TruckDisplay({ air: true, braking: true });
    auto.update(1 / 60, 40, truck());
    const off = auto.looks();
    auto.update(1 / 60, 40, truck({ retarding: true }));
    expect(auto.looks()).not.toBe(off);
  });
});

describe.skipIf(!hasMap)('the navigation screen', async () => {
  const road = await loadRoad();
  const section = { road, manifest: manifest(), shore: new Uint8Array(1) } as unknown as MapSection;

  function screen(): { map: MapScreen; uniforms: Record<string, { value: unknown }> } {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.133).rotateY(Math.PI), new THREE.MeshStandardMaterial({ name: 'screen' }));
    const map = new MapScreen(FlatPiece.find(new THREE.Group().add(mesh), 'screen')!);
    return { map, uniforms: (mesh.material as unknown as THREE.ShaderMaterial).uniforms };
  }
  /** On the centreline at `s`, facing along the route or back. */
  function at(s: number, direction: 1 | -1, more: Partial<Here> = {}): Here {
    const p = road.at(s);
    const next = { name: 'Bixby Creek Bridge', miles: 0.3 };
    return { x: p.x, z: p.z, heading: p.heading + (direction > 0 ? 0 : Math.PI), s, direction, place: 'Near here', postmile: 57.24, next, ...more };
  }

  it('turns so that ahead is up, whichever way the road runs', () => {
    const { map, uniforms } = screen();
    for (const s of [2000, 9100, 13300, 18000]) {
      for (const direction of [1, -1] as const) {
        map.guide(section, at(s, direction));
        const points = uniforms.road!.value as THREE.Vector2[];
        const here = points.reduce((best, p, k) => (p.length() < points[best]!.length() ? k : best), 0);
        expect(points[here]!.length()).toBeLessThan(0.01);
        // 28 m on, the road has not turned far; it is above, and what lies behind is below
        expect(points[here + 1]!.y, `${s}`).toBeGreaterThan(24);
        expect(Math.abs(points[here + 1]!.x)).toBeLessThan(10);
        expect(points[here - 1]!.y).toBeLessThan(-24);
        // the next landmark lies on that line, 0.3 miles ahead
        const stop = uniforms.stop!.value as THREE.Vector2;
        const nearest = Math.min(...points.map((p) => p.distanceTo(stop)));
        expect(nearest).toBeLessThan(14.1);
      }
    }
  });

  it('keeps right on the right', () => {
    const { map, uniforms } = screen();
    // 100 m to the right of the road, looking along it: the road is on the left
    const p = road.at(9000);
    map.guide(section, { ...at(9000, 1), x: p.x - p.tz * 100, z: p.z + p.tx * 100 });
    const points = uniforms.road!.value as THREE.Vector2[];
    const here = points.reduce((best, q) => (q.length() < best.length() ? q : best));
    expect(here.x).toBeCloseTo(-100, 0);
    expect(here.y).toBeCloseTo(0, 0);
  });

  it('is drawn anew only for new words, and does not waver between two points of the compass', () => {
    const { map } = screen();
    const said = new Set<string>();
    const looks = (heading: number, more: Partial<Here> = {}) => {
      map.guide(section, { ...at(9000, 1, more), heading });
      said.add(map.looks());
      return map.looks();
    };
    expect(looks(Math.PI)).toBe('Bixby Creek Bridge|0.3 mi|PM 57.2|4');
    said.clear();
    for (let k = 0; k < 200; k++) looks(Math.PI + Math.PI / 8 + 0.06 * Math.sin(k)); // half way between south and south-west
    expect(said.size).toBe(1);
    expect(looks(Math.PI * 1.25)).toMatch(/5$/);
    expect(looks(0.05)).toMatch(/0$/);
    expect(looks(-0.05)).toMatch(/0$/);
    expect(looks(0, { next: null })).toBe('Near here||PM 57.2|0');
  });
});
