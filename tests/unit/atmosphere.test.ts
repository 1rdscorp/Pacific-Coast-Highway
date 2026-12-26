/** The colours of the sky from noon to night, the haze that far hills fade into, and the shadow pictures of the sun. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { random } from '../../src/core/math';
import { FloatingOrigin } from '../../src/core/origin';
import { sharedNumbers } from '../../src/render/sharedNumbers';
import { Atmosphere } from '../../src/world/atmosphere/Atmosphere';
import { BodySky } from '../../src/world/atmosphere/BodySky';
import { HAZE_DIRECTIONS, HAZE_GLSL, setHaze } from '../../src/world/atmosphere/haze';
import { Air, hazePhase, HORIZON_ROW, SKY_BLOCKS, SkyTable, sunOnRoad, type HazeAmount, type Rgb } from '../../src/world/atmosphere/skyModel';
import { SLICES, SunShadows } from '../../src/world/atmosphere/SunShadows';
import { LUX } from '../../src/world/atmosphere/units';
import { functionsOf } from './runShader';

const CLEAR: HazeAmount = { density: 5.5e-5, height: 1200 };
const HAZY: HazeAmount = { density: 3e-4, height: 1500 };
const clear = new Air(CLEAR).finish();
/** Sunlight above the air in lux, for red, green and blue: that of Atmosphere.ts. */
const SUNLIGHT = [5.2, 5.2, 5.25].map((v) => v * LUX);
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const sine = (degrees: number) => Math.sin(rad(degrees));
const sky = (degrees: number, air = clear): SkyTable => {
  const t = new SkyTable();
  t.build(sine(degrees), air);
  return t;
};
const brightness = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
const lux = (share: readonly number[]) => brightness(share.map((v, k) => v * SUNLIGHT[k]!));

describe('sun and sky', () => {
  it('have the light that a slow calculation gives, which follows single rays of light through the air of a round earth', () => {
    // height of the sun; lux of the sun on a surface that faces it, lux of the sky on level ground, candela per square metre overhead
    for (const [height, sun, ground, overhead] of [
      [60, 102_700, 13_100, 3280], [38, 94_000, 11_500, 1820], [20, 73_800, 8900, 1190], [10, 44_800, 6030, 820], [5, 18_900, 3660, 530], [2, 3400, 1900, 300], [0, 17, 860, 148],
      [-3, 0, 120, 22],
    ] as const) {
      const t = sky(height);
      const near = (found: number, table: number, what: string, least = 0) => expect(Math.abs(found - table), `sun ${height}, ${what}: ${found}`).toBeLessThanOrEqual(Math.max(0.05 * table, least));
      near(lux(sunOnRoad(CLEAR, sine(height))), sun, 'sun', 0.005 * ground); // on the horizon next to nothing is left of it
      near(lux(t.sky), ground, 'sky');
      near(lux(t.radiance(Math.PI / 2, 0)), overhead, 'overhead');
    }
  });

  it('are as dark at dusk as was measured at sea level on clear evenings', () => {
    // US Naval Research Laboratory, 1951: height of the sun, candela per square metre overhead, and 30 degrees up on the side of the sun and across from it
    for (const [height, overhead, sunward, away] of [[0, 161, 800, 377], [-3, 21.5, 102, 43], [-6, 0.65, 3.2, 0.75], [-9, 0.016, 0.078, 0.027]] as const) {
      const t = sky(height);
      for (const [found, measured] of [[t.radiance(Math.PI / 2, 0), overhead], [t.radiance(rad(30), 0), sunward], [t.radiance(rad(30), Math.PI), away]] as const) {
        expect(lux(found) / measured, `sun ${height}: ${lux(found)} against ${measured}`).toBeGreaterThan(0.55);
        expect(lux(found) / measured, `sun ${height}: ${lux(found)} against ${measured}`).toBeLessThan(1.8);
      }
    }
  });

  it('makes the sun weaker and redder as it sinks, and dark when the earth is in the way', () => {
    const [noon, afternoon, evening, sunset] = [75, 38, 10, 2].map((d) => sunOnRoad(CLEAR, sine(d))) as [Rgb, Rgb, Rgb, Rgb];
    expect(brightness(noon)).toBeGreaterThan(brightness(afternoon));
    expect(brightness(afternoon)).toBeGreaterThan(brightness(evening));
    expect(brightness(evening)).toBeGreaterThan(brightness(sunset));
    expect(afternoon[2] / afternoon[0]).toBeGreaterThan(0.6); // warm white
    expect(evening[2] / evening[0]).toBeLessThan(0.5); // golden
    expect(sunset[2] / sunset[0]).toBeLessThan(0.1); // orange
    expect(sunOnRoad(CLEAR, sine(-1))).toEqual([0, 0, 0]);
    // high up it shines a little longer, and red: that is the glow on clouds after sunset
    const high = clear.sun(8500, sine(-1.5));
    expect(brightness(high)).toBeGreaterThan(0.01);
    expect(high[0] / high[2]).toBeGreaterThan(20);
    expect(clear.sun(8500, sine(-4))).toEqual([0, 0, 0]);
  });

  it('is deep blue overhead and brighter and paler at the horizon', () => {
    const t = sky(38);
    const top = t.radiance(Math.PI / 2, Math.PI);
    const low = t.radiance(0.03, Math.PI);
    expect(top[2] / top[0]).toBeGreaterThan(2.3);
    expect(low[2] / low[0]).toBeLessThan(2);
    expect(brightness(low) / brightness(top)).toBeGreaterThan(2);
  });

  it('has a blue and not a violet blue hour, with the shadow of the earth in the east and a pink band above it', () => {
    for (const height of [-4, -6, -8]) {
      const overhead = sky(height).radiance(Math.PI / 2, 0);
      expect(overhead[0] / overhead[1], `red to green, sun ${height}`).toBeLessThan(0.85);
      expect(overhead[2] / overhead[1], `blue to green, sun ${height}`).toBeGreaterThan(1.6);
    }
    const t = sky(-2);
    const [shadow, band] = [t.radiance(rad(4), Math.PI), t.radiance(rad(12), Math.PI)];
    expect(brightness(band)).toBeGreaterThan(1.3 * brightness(shadow));
    expect(band[0] / band[2]).toBeGreaterThan(1.3 * (shadow[0] / shadow[2]));
  });

  it('never gets lighter while the sun goes down, and never by more than it should', () => {
    let before = lux(sky(8).sky);
    for (let height = 7.75; height >= -12; height -= 0.25) {
      const now = lux(sky(height).sky);
      expect(now, `sun ${height}`).toBeLessThan(before);
      expect(now, `sun ${height}`).toBeGreaterThan(before * 0.72); // at dusk light falls to a tenth in two degrees
      before = now;
    }
  });

  it('whitens with more haze', () => {
    const ratio = (air: Air) => {
      const c = sky(38, air).radiance(0.2, 2);
      return c[2] / c[0];
    };
    expect(ratio(new Air({ density: 2e-4, height: 1200 }).finish())).toBeLessThan(ratio(clear) * 0.85);
  });

  it('stays finite from noon to midnight, in the clearest air and in rain', () => {
    for (const air of [new Air({ density: 1e-6, height: 1000 }).finish(), clear, new Air(HAZY).finish()]) {
      for (const degrees of [90, 45, 5, 0, -1, -8, -12, -20, -60, -90]) {
        const t = sky(degrees, air);
        expect(t.data.every((v) => Number.isFinite(v) && v >= 0), `sun ${degrees}, haze ${air.haze.density}`).toBe(true);
        expect([...t.sky, ...sunOnRoad(air.haze, sine(degrees))].every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
      }
    }
  });

  it('is worked out in small steps, with the same result', () => {
    const air = new Air(HAZY);
    let steps = 0;
    for (const _ of air.work()) steps++;
    expect(steps).toBeGreaterThan(500);
    const whole = new Air(HAZY).finish();
    expect(sky(3, air).data).toEqual(sky(3, whole).data);
  });

  it('belong together: the sunbeam that reaches the road has lost as much as the tables say, from which the sky is made', () => {
    for (const haze of [CLEAR, HAZY]) {
      const air = new Air(haze).finish();
      for (let height = 3; height <= 90; height += 0.7) {
        const [beam, table] = [sunOnRoad(haze, sine(height)), air.sun(100, sine(height))].map(brightness) as [number, number];
        expect(Math.abs(beam - table), `sun ${height.toFixed(1)}, haze ${haze.density}: ${beam} against ${table}`).toBeLessThan(0.005 * brightness(air.sun(100, 1)));
      }
    }
  });
});

describe('a sky that follows the clock', () => {
  it('slides from table to table without a step, at every pace of the clock', () => {
    // one degree of the sun in four minutes, times the pace
    for (const [pace, frames] of [[60, 700], [600, 200]] as const) {
      const body = new BodySky();
      const turn = (rad(1) / 240) * pace;
      let [height, before] = [rad(3), 0];
      body.jump(Math.sin(height), clear);
      const steps: number[] = [];
      for (let k = 0; k < frames; k++) {
        height -= turn / 60;
        body.follow(Math.sin(height), clear, turn, 1 / 60);
        while (body.row());
        const now = Math.log(lux(body.sky));
        if (k > 60) steps.push(before - now);
        before = now;
      }
      expect(Math.min(...steps), `pace ${pace}`).toBeGreaterThanOrEqual(0);
      const average = steps.reduce((sum, v) => sum + v, 0) / steps.length;
      expect(Math.max(...steps) / average, `pace ${pace}: the largest step against the average one`).toBeLessThan(3);
    }
  });

  it('rests while nothing changes, and gets where it has to be', () => {
    const body = new BodySky();
    body.jump(sine(10), clear);
    body.follow(sine(10), clear, 0, 1 / 60);
    expect(body.row()).toBe(false);
    for (let k = 0; k < 200; k++) {
      body.follow(sine(8), clear, rad(1), 1 / 60);
      body.row();
    }
    for (let k = 0; k < 3; k++) expect(body.sky[k]! / sky(8).sky[k]!).toBeCloseTo(1, 5);
  });

  it('catches up within two seconds after a jump that nobody saw, also while the clock stands still', () => {
    const body = new BodySky();
    body.jump(sine(50), clear);
    const before = [...body.sky];
    body.later();
    expect(body.sky, 'no work at once').toEqual(before);
    let most = 0;
    for (let k = 0; k < 120; k++) {
      body.follow(sine(8), clear, 0, 1 / 60);
      let rows = 0;
      while (body.row()) rows++;
      most = Math.max(most, rows);
    }
    expect(most, 'in small steps').toBeLessThanOrEqual(2);
    for (let k = 0; k < 3; k++) expect(body.sky[k]! / sky(8).sky[k]!).toBeCloseTo(1, 5);
  });
});

describe('haze', () => {
  /** What the shader makes of the numbers that setHaze() has given it, for a line of sight along the horizon. */
  const shader = () => {
    const { hazeValues: value } = sharedNumbers;
    const { hazeColour } = functionsOf(HAZE_GLSL, { hazeValues: Array.from({ length: value.length / 4 }, (_, k) => [...value.subarray(4 * k, 4 * k + 4)]) });
    return (azimuth: number) => hazeColour!([Math.cos(azimuth), 0, Math.sin(azimuth)]) as number[];
  };

  it('has the colour of the sky just above the horizon, all round the compass, so ridges fade into it', () => {
    for (const [height, most] of [[70, 0.02], [38, 0.02], [8, 0.02], [2, 0.02], [-2, 0.02], [-4, 0.02], [-6, 0.04], [-8, 0.06]] as const) {
      const t = sky(height);
      const from = 5.2; // the sun is in the north-west
      const at = new THREE.Vector3(Math.cos(rad(height)) * Math.cos(from), sine(height), Math.cos(rad(height)) * Math.sin(from));
      const glow = t.read(SKY_BLOCKS.haze, HORIZON_ROW, 0, [0, 0, 0]);
      const behind = (azimuth: number) => {
        const away = Math.abs(Math.atan2(Math.sin(azimuth - from), Math.cos(azimuth - from)));
        const haze = t.read(SKY_BLOCKS.haze, HORIZON_ROW, away, [0, 0, 0]);
        const phase = hazePhase(Math.cos(azimuth) * at.x + Math.sin(azimuth) * at.z);
        return { all: t.read(SKY_BLOCKS.air, HORIZON_ROW, away, [0, 0, 0]).map((v, k) => v + haze[k]! * phase), phase };
      };
      const ring = Array.from({ length: HAZE_DIRECTIONS }, (_, i) => {
        const { all, phase } = behind((i * 2 * Math.PI) / HAZE_DIRECTIONS);
        return all.map((v, k) => v - glow[k]! * phase);
      }).flat();
      setHaze(CLEAR, at, ring, glow);
      const colour = shader();
      for (let azimuth = 0; azimuth < 6.28; azimuth += 0.13) {
        const want = behind(azimuth).all;
        colour(azimuth).forEach((v, k) => expect(Math.abs(v / want[k]! - 1), `sun ${height}, azimuth ${azimuth.toFixed(2)}, colour ${k}`).toBeLessThan(most));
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

  it('have edges that stand still while one drives, and that do not crawl while the sun moves on', () => {
    const { mapSize, distance } = GRAPHICS.high.shadows!;
    const shadows = new SunShadows(mapSize, distance);
    /** Where a place on the road falls between the pixels of each picture, 0 to 1 across and up. */
    const place = new THREE.Vector3();
    const between0And1 = (x: number, z: number) => Array.from({ length: SLICES }, (_, i) => {
      place.set(x, 2, z).applyMatrix4(shadows.getMatrix(i));
      return [place.x * SLICES * mapSize, place.y * mapSize];
    }).flat();
    /** By how much of a pixel that has changed. */
    const moved = (a: number[], b: number[]) => Math.max(...a.map((v, k) => Math.abs(v - b[k]! - Math.round(v - b[k]!))));
    // a kilometre from the origin, as far as it gets
    const light = sun(-0.62, 0.62, 0.48);
    shadows.updateMatrices(light, camera(60, 16 / 9, 700, 3, 700, 0.3, 0));
    const parked = between0And1(705, 690);
    for (let ahead = 0; ahead < 400; ahead += 1.7) {
      shadows.updateMatrices(light, camera(60, 16 / 9, 700, 3 + 0.01 * ahead, 700 - ahead, 0.3 + 0.002 * ahead, 0));
      expect(moved(between0And1(705, 690), parked), `${ahead} m further on`).toBeLessThan(0.01);
    }
    // in a second the sun goes on by 73 millionths of a radian
    const view = camera(60, 16 / 9, 700, 3, 300, 1.1, 0);
    const angle = Math.atan2(0.62, -0.62);
    shadows.updateMatrices(sun(Math.cos(angle), 0.8, Math.sin(angle)), view);
    const before = between0And1(705, 290);
    shadows.updateMatrices(sun(Math.cos(angle + 7.3e-5), 0.8, Math.sin(angle + 7.3e-5)), view);
    expect(moved(between0And1(705, 290), before)).toBeLessThan(0.2);
  });

  it('have edges that stand still when the origin moves', () => {
    const origin = new FloatingOrigin();
    const { shadows } = new Atmosphere(new THREE.Scene(), GRAPHICS.medium, new Conditions('clear', 17), origin);
    const { mapSize } = GRAPHICS.medium.shadows!;
    /** Where a place on the map falls between the pixels of each picture, seen from another place on it. */
    const seen = () => {
      shadows!.updateMatrices(sun(-0.62, 0.62, 0.48), camera(60, 16 / 9, origin.toLocalX(1090), 3, origin.toLocalZ(-1300), 0.3, 0));
      return Array.from({ length: SLICES }, (_, i) => {
        const place = new THREE.Vector3(origin.toLocalX(1095), 2, origin.toLocalZ(-1310)).applyMatrix4(shadows!.getMatrix(i));
        return [place.x * SLICES * mapSize, place.y * mapSize];
      }).flat();
    };
    const before = seen();
    expect(origin.focus(1090, -1300)).toBe(true);
    for (const [k, v] of seen().entries()) expect(Math.abs(v - before[k]! - Math.round(v - before[k]!)), `${k}`).toBeLessThan(0.01);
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
