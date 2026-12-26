/** The light of a whole day as the world gets to see it: whatever changes does so bit by bit, also where the moon takes over from the sun. */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { PACES, type WeatherName } from '../../src/config/conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { sharedNumbers } from '../../src/render/sharedNumbers';
import { Atmosphere } from '../../src/world/atmosphere/Atmosphere';
import { luminance } from '../../src/world/atmosphere/layers';

// The tables are made in small steps, as many in a frame as there is time for. Here each of them takes 0.2 ms by the clock, however busy this computer is.
beforeAll(() => {
  let clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 0.2));
});
afterAll(() => { vi.restoreAllMocks(); });

const camera = new THREE.PerspectiveCamera();
camera.position.set(0, 50, 0);
const world = (hours: number, weather: WeatherName = 'clear', quality: 'low' | 'medium' = 'medium', eye = camera) => {
  const conditions = new Conditions(weather, hours);
  const atmosphere = new Atmosphere(new THREE.Scene(), GRAPHICS[quality], conditions);
  atmosphere.update(eye, 0);
  return { conditions, atmosphere };
};
/** Light on level ground as eyes see it, and what the haze shines with towards the four points of the compass. */
const look = ({ atmosphere: a }: ReturnType<typeof world>) => {
  const up = Math.max(0, a.sunDirection.y);
  const ground = luminance(a.sunlight.toArray()) * up + luminance(a.skylight.toArray());
  const { hazeValues: v } = sharedNumbers;
  const haze = [0, 1, 2, 3].map((k) => {
    const angle = (k * Math.PI) / 2;
    let waves = v[9]!;
    for (let n = 1; n <= 3; n++) waves += v[(1 + 2 * n) * 4 + 1]! * Math.cos(n * angle) + v[(2 + 2 * n) * 4 + 1]! * Math.sin(n * angle);
    return Math.exp(waves);
  });
  return { ground, haze, direct: luminance(a.sunlight.toArray()) };
};

describe('from noon to noon', () => {
  it('no light makes a step, with the clock at 600 times its pace', () => {
    const w = world(12);
    w.conditions.pace = 600;
    let before = look(w);
    let swaps = 0;
    let towards = w.atmosphere.sunDirection.clone();
    for (let k = 0; k < (24 * 3600 * 60) / 600; k++) {
      w.conditions.update(1 / 60); // ten seconds on the clock
      w.atmosphere.update(camera, 1 / 60);
      const now = look(w);
      const at = `${w.conditions.clock.toFixed(3)}`;
      // all light on the ground, for the eyes of that moment: the light itself changes by up to 3 % in ten seconds, and its tables come one by one
      expect(Math.abs(now.ground / before.ground - 1), `ground at ${at}`).toBeLessThan(0.06);
      now.haze.forEach((v, i) => expect(Math.abs(v / before.haze[i]! - 1), `haze ${i} at ${at}`).toBeLessThan(0.09));
      if (w.atmosphere.sunDirection.angleTo(towards) > 0.1) {
        swaps++;
        expect(Math.max(now.direct, before.direct) / now.ground, `sun and moon swap at ${at}`).toBeLessThan(0.02);
      }
      towards = w.atmosphere.sunDirection.clone();
      before = now;
    }
    expect(swaps).toBe(2);
  });

  it('in rain no frame changes the light by more than half a hundredth, with the clock as fast as a player can make it run', () => {
    for (const hours of [4.5, 19.7]) { // from the first light to sunrise, and from sunset to the night, two hours each: at all others it changes less
      const w = world(hours, 'rain');
      w.conditions.pace = PACES.fast;
      let before = look(w);
      for (let k = 0; k < (2 * 3600 * 30) / PACES.fast; k++) {
        w.conditions.update(1 / 30);
        w.atmosphere.update(camera, 1 / 30);
        const now = look(w);
        const at = w.conditions.clock.toFixed(3);
        expect(Math.abs(now.ground / before.ground - 1), `ground at ${at}`).toBeLessThan(0.005);
        now.haze.forEach((v, i) => expect(Math.abs(v / before.haze[i]! - 1), `haze ${i} at ${at}`).toBeLessThan(0.005));
        before = now;
      }
    }
  });

  it('the ground gets darker from noon to night, and never as dark as it is', () => {
    let before = Infinity;
    for (const hours of [13, 17, 19, 20, 20.4, 20.8, 21.2, 22.75, 3.5]) {
      const w = world(hours);
      const { ground } = look(w);
      expect(ground, `${hours}`).toBeLessThan(before * 1.1); // from noon to the first drive in the afternoon it stays the same
      before = ground;
      expect(ground, `${hours}`).toBeGreaterThan(0.004); // white paper would still have a colour on the screen
    }
  });

  it('at a quarter past eight the first drive has the sun low over the sea, and at a quarter to eleven the moon in the south', () => {
    const { atmosphere: evening } = world(20.1);
    expect(evening.shines).toBe(true);
    expect(evening.sunDirection.x).toBeLessThan(-0.7);
    expect(evening.sunlight.r / evening.sunlight.b).toBeGreaterThan(5);
    const { atmosphere: night } = world(22.75);
    expect(night.shines).toBe(true);
    expect(night.sunDirection.z).toBeGreaterThan(0.6);
    expect(night.shadows!.autoUpdate).toBe(true);
    // between them there is an hour without any shadows, and without pictures of them
    for (const hours of [20.45, 20.55, 20.7]) {
      const { atmosphere } = world(hours);
      const shadows = atmosphere.shadows!;
      expect([atmosphere.shines, shadows.autoUpdate, luminance(atmosphere.sunlight.toArray())], `${hours}`).toEqual([false, false, 0]);
      // but once after a jump, and then every two seconds: shaders for them have to be there when the moon comes out
      expect(shadows.needsUpdate, `${hours}`).toBe(true);
      const wanted = [0.1, 1.5, 1, 1].map((dt) => {
        Object.assign(atmosphere, { outdated: false }); // as if this had been painted
        shadows.needsUpdate = false;
        atmosphere.update(camera, dt);
        return shadows.needsUpdate;
      });
      expect(wanted, `${hours}`).toEqual([false, false, true, false]);
    }
  });

  it('in rain there are no shadows, and in fog they are gone while the sun is low', () => {
    expect(world(13, 'rain').atmosphere.shines).toBe(false);
    expect(world(13, 'clear').atmosphere.shines).toBe(true);
    const onTheBeach = camera.clone();
    onTheBeach.position.y = 3;
    expect(world(6.6, 'fog', 'medium', onTheBeach).atmosphere.shines).toBe(false);
    expect(world(13, 'fog', 'medium', onTheBeach).atmosphere.shines, 'at noon the sun gets through').toBe(true);
  });

  it('eyes take a second or two to get used to another light, and none after a jump', () => {
    const w = world(13);
    const { eye } = w.atmosphere;
    w.conditions.setWeather('rain');
    w.conditions.update(25);
    w.atmosphere.update(camera, 1 / 60);
    expect(w.atmosphere.eye / eye).toBeLessThan(1.1);
    for (let k = 0; k < 120; k++) w.atmosphere.update(camera, 1 / 60);
    const slowly = w.atmosphere.eye;
    expect(slowly / eye).toBeGreaterThan(2);
    const jumped = world(13);
    jumped.conditions.setWeather('rain', true);
    jumped.atmosphere.update(camera, 1 / 60);
    expect(jumped.atmosphere.eye / slowly).toBeCloseTo(1, 0);
    expect(jumped.atmosphere.eye / slowly).toBeGreaterThan(0.95);
  });

  it('a lamp of so many candela stays the same lamp by day and by night', () => {
    const [day, night] = [world(13), world(22.75)].map(({ atmosphere }) => atmosphere.units(1000) / atmosphere.eye);
    expect(day).toBeCloseTo(night!, 9);
  });
});
