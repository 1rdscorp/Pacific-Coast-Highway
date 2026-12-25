import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { random } from '../../src/core/math';
import { hazePhase, SkyTable, sunThroughAir, type HazeAmount, type Rgb } from '../../src/world/atmosphere/skyModel';
import { SLICES, SunShadows } from '../../src/world/atmosphere/SunShadows';

const CLEAR: HazeAmount = { density: 5.5e-5, height: 1200 };
const WHITE: Rgb = [1, 1, 1];
const sine = (degrees: number) => Math.sin((degrees * Math.PI) / 180);
const sky = (degrees: number, haze = CLEAR): SkyTable => {
  const t = new SkyTable();
  t.build(sine(degrees), haze, WHITE);
  return t;
};
const brightness = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('sun, sky and haze', () => {
  it('makes the sun weaker and redder as it sinks, and dark below the horizon', () => {
    const [noon, afternoon, evening, sunset] = [75, 38, 10, 2].map((d) => sunThroughAir(100, sine(d), CLEAR)) as [Rgb, Rgb, Rgb, Rgb];
    expect(brightness(noon)).toBeGreaterThan(brightness(afternoon));
    expect(brightness(afternoon)).toBeGreaterThan(brightness(evening));
    expect(brightness(evening)).toBeGreaterThan(brightness(sunset));
    expect(afternoon[2] / afternoon[0]).toBeGreaterThan(0.6); // warm white
    expect(evening[2] / evening[0]).toBeLessThan(0.5); // golden
    expect(sunset[2] / sunset[0]).toBeLessThan(0.1); // orange
    expect(brightness(sunThroughAir(100, sine(-6), CLEAR))).toBeLessThan(1e-6);
  });

  it('is deep blue overhead and brighter and paler at the horizon', () => {
    const t = sky(38);
    const top = t.radiance(Math.PI / 2, Math.PI, sine(38));
    const low = t.radiance(0.03, Math.PI, sine(38));
    expect(top[2] / top[0]).toBeGreaterThan(2.5);
    expect(low[2] / low[0]).toBeLessThan(2);
    expect(brightness(low) / brightness(top)).toBeGreaterThan(2);
  });

  it('splits daylight between sun and sky about as measured on clear days', () => {
    const t = sky(38);
    const direct = brightness(t.sun) * sine(38);
    const share = brightness(t.sky) / (direct + brightness(t.sky));
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.25);
  });

  it('gives distant haze the colour of the sky just above the horizon, so ridges fade into it', () => {
    for (const [degrees, tolerance] of [[70, 0.03], [38, 0.03], [8, 0.06], [2, 0.13]] as const) {
      const t = sky(degrees);
      for (const azimuth of [0, 0.4, 1.2, 2, Math.PI]) {
        const c = Math.cos(azimuth) * Math.cos((degrees * Math.PI) / 180);
        const behind = t.radiance(0.0065, azimuth, sine(degrees));
        for (let k = 0; k < 3; k++) {
          const haze = t.hazeLight.base[k]! + t.hazeLight.side[k]! * (1 + c * c) + t.hazeLight.glow[k]! * hazePhase(c);
          expect(Math.abs(haze / behind[k]! - 1), `sun ${degrees}, azimuth ${azimuth}, colour ${k}`).toBeLessThan(tolerance);
        }
      }
    }
  });

  it('whitens with more haze', () => {
    const ratio = (density: number) => {
      const c = sky(38, { density, height: 1200 }).radiance(0.2, 2, sine(38));
      return c[2] / c[0];
    };
    expect(ratio(2e-4)).toBeLessThan(ratio(5e-5) * 0.85);
  });

  it('stays finite from noon to midnight and in dense fog', () => {
    for (const degrees of [90, 45, 5, 0, -1, -8, -60]) {
      for (const haze of [CLEAR, { density: 0.02, height: 60 }]) {
        const t = sky(degrees, haze);
        expect(t.data.every((v) => Number.isFinite(v) && v >= 0), `sun ${degrees}, haze ${haze.density}`).toBe(true);
        const { base, side, glow } = t.hazeLight;
        expect([...base, ...side, ...glow, ...t.sun, ...t.sky].every(Number.isFinite)).toBe(true);
      }
    }
  });
});

describe('shadows of the sun', () => {
  const rnd = random(8);
  const between = (a: number, b: number) => a + (b - a) * rnd();
  const camera = (fov: number, aspect: number, x: number, y: number, z: number, yaw: number, pitch: number) => {
    const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 80000);
    c.position.set(x, y, z);
    c.rotation.set(pitch, yaw, 0, 'YXZ');
    c.updateMatrixWorld();
    return c;
  };
  const sun = (x: number, y: number, z: number) => {
    const light = new THREE.Object3D();
    light.position.set(x, y, z).normalize();
    light.updateMatrixWorld();
    return light as THREE.Light;
  };
  /** What the shader reads for a place in the picture of `view`, so many metres ahead: how many slices, and whether each has a shadow picture of it. */
  const lookUp = (shadows: SunShadows, view: THREE.PerspectiveCamera, x: number, y: number, ahead: number) => {
    const up = Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) * ahead;
    const place = new THREE.Vector3(x * up * view.aspect, y * up, -ahead).applyMatrix4(view.matrixWorld);
    let [read, wrong] = [0, 0];
    for (let i = 0; i < SLICES; i++) {
      const { x: start, y: end } = shadows._cascadeData[i]!;
      if (ahead < start || ahead >= end) continue;
      read++;
      const at = place.clone().applyMatrix4(shadows.getMatrix(i)); // the pictures lie side by side
      if (at.x < i / SLICES || at.x > (i + 1) / SLICES || at.y < 0 || at.y > 1 || at.z < 0 || at.z > 1) wrong++;
    }
    return { read, wrong };
  };

  it('are there for the main view, and for another camera wherever lend() says so', () => {
    for (const { shadows: settings } of [GRAPHICS.medium, GRAPHICS.high]) {
      const shadows = new SunShadows(settings!.mapSize, settings!.distance);
      let borrowed = 0;
      for (let k = 0; k < 300; k++) {
        const light = sun(between(-1, 1), between(0.2, 1), between(-1, 1));
        const yaw = between(0, 6.3);
        const main = camera(between(50, 65), between(1.2, 2.4), 0, 60, 0, yaw, between(-0.3, 0.1));
        shadows.updateMatrices(light, main);
        for (let n = 0; n < 40; n++) {
          const seen = lookUp(shadows, main, between(-1, 1), between(-1, 1), between(0.5, 0.99 * settings!.distance));
          expect(seen.read).toBeGreaterThan(0);
          expect(seen.wrong).toBe(0);
        }
        const mirror = camera(between(20, 60), between(0.4, 1), between(-20, 20), between(55, 65), between(-20, 20), yaw + Math.PI + between(-1, 1), between(-0.4, 0));
        shadows.lend(mirror);
        for (let n = 0; n < 40; n++) {
          const seen = lookUp(shadows, mirror, between(-1, 1), between(-1, 1), between(0.5, 200));
          expect(seen.wrong, 'a place read from the shadow picture of another one, or from beyond its end').toBe(0);
          borrowed += seen.read;
        }
      }
      expect(borrowed).toBeGreaterThan(1000);
    }
  });

  it("reach back along the trailer in the truck's mirrors", () => {
    for (const { shadows: settings } of [GRAPHICS.medium, GRAPHICS.high]) {
      const shadows = new SunShadows(settings!.mapSize, settings!.distance);
      const light = sun(-0.62, 0.62, 0.48);
      for (let yaw = 0; yaw < 6.3; yaw += 0.4) {
        const back = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        // from the hood, and from the chase camera 19 m behind the mirrors
        for (const behind of [0, 19]) {
          shadows.updateMatrices(light, camera(60, 16 / 9, back.x * behind, 3, back.z * behind, yaw, 0));
          shadows.lend(camera(35, 0.45, 1.4 * back.z, 2.5, -1.4 * back.x, yaw + Math.PI, -0.1));
          expect(Math.max(...shadows._cascadeData.map((slice) => (slice.y > slice.x ? slice.y : 0)))).toBeGreaterThan(25);
        }
      }
    }
  });
});
