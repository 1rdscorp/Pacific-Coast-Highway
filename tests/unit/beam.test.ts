/** The beam of the headlights against the American rule for headlamps, how much light it puts on the road, and what signs and rough ground throw back. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { beam, beamPicture, towards } from '../../src/world/light/beam';
import { LAMP_GLSL } from '../../src/world/light/lampShader';
import { beads, roughGround, sheeting, THROW_BACK_GLSL, throughWater } from '../../src/world/light/throwBack';
import { functionsOf, type Value } from './runShader';

const DEGREES = 180 / Math.PI;
/**
 * Heights and half the distance of the lamps of the two vehicles, and where their drivers' eyes are: metres from the middle of the road, above it, and behind
 * the lamps.
 */
const CAR = { height: 0.72, half: 0.65, eye: { left: 0.37, height: 1.18, behind: 2.1 } };
const TRUCK = { height: 0.97, half: 0.92, eye: { left: 0.6, height: 2.45, behind: 2.2 } };

/**
 * 49 CFR 571.108, one lamp: degrees to the right and up, least and most candela. 0 means that there is no limit. Table XIX (LB2V, with the stricter limits of
 * LB4V), then XVIII (UB2).
 */
const LOW = [
  [-8, 4, 64, 0], [8, 4, 64, 0], [-4, 2, 135, 0], [1, 1.5, 200, 1400], [2, 1.5, 200, 1400], [3, 1.5, 200, 1400], [6, 1.5, 0, 1400], [-1.5, 1, 0, 700], [-4, 1, 0, 700],
  [-1.5, 0.5, 0, 1000], [-4, 0.5, 0, 1000], [1, 0.5, 500, 2700], [2, 0.5, 500, 2700], [3, 0.5, 500, 2700], [0, 0, 0, 5000], [-4, 0, 135, 0], [-8, 0, 64, 0], [1.3, -0.6, 10_000, 0],
  [0, -0.86, 4500, 0], [-3.5, -0.86, 1800, 12_000], [2, -1.5, 15_000, 0], [-9, -2, 1250, 0], [9, -2, 1250, 0], [-15, -2, 1000, 0], [15, -2, 1000, 0], [0, -4, 0, 10_000],
  [4, -4, 0, 12_500], [-20, -4, 300, 0], [20, -4, 300, 0], [0, 10, 0, 125], [20, 10, 0, 125],
] as const;
const HIGH = [
  [0, 2, 1500, 0], [-3, 1, 5000, 0], [3, 1, 5000, 0], [0, 0, 40_000, 75_000], [-3, 0, 15_000, 0], [3, 0, 15_000, 0], [-6, 0, 5000, 0], [6, 0, 5000, 0], [-9, 0, 3000, 0], [9, 0, 3000, 0],
  [-12, 0, 1500, 0], [12, 0, 1500, 0], [0, -1.5, 5000, 0], [-9, -1.5, 2000, 0], [9, -1.5, 2000, 0], [0, -2.5, 2500, 0], [-12, -2.5, 1000, 0], [12, -2.5, 1000, 0], [0, -4, 0, 12_000],
] as const;

/** Lux on a plate that faces both lamps, so many metres to the right of the middle of the vehicle, above the road, and ahead. */
const lux = ({ height, half }: typeof CAR, right: number, above: number, ahead: number, high: number) => [-half, half].reduce((sum, side) => (
  sum + towards(right - side, above - height, ahead, high) / ((right - side) ** 2 + (above - height) ** 2 + ahead ** 2)), 0);

describe('the beam of a headlight', () => {
  it('keeps every limit of the law', () => {
    for (const [table, share] of [[LOW, 0], [HIGH, 1]] as const) {
      for (const [h, v, least, most] of table) {
        const { low, more } = beam(h, v);
        const candela = low + share * more;
        expect(candela, `${share ? 'high' : 'low'} beam at ${h}, ${v}`).toBeGreaterThanOrEqual(least);
        if (most) expect(candela, `${share ? 'high' : 'low'} beam at ${h}, ${v}`).toBeLessThanOrEqual(most);
      }
    }
  });

  it('puts so much light on the road ahead, less with distance, and more on the right than on the left', () => {
    // both lamps of the car, lane middle: 10, 25, 50 and 100 m ahead
    for (const [ahead, low, high] of [[10, 102, 138], [25, 61, 151], [50, 21, 58], [100, 4.2, 15]] as const) {
      expect(lux(CAR, 0, 0, ahead, 0) / low, `low beam at ${ahead} m`).toBeCloseTo(1, 1);
      expect(lux(CAR, 0, 0, ahead, 1) / high, `high beam at ${ahead} m`).toBeCloseTo(1, 1);
      expect(lux(CAR, 1.75, 0, ahead, 0)).toBeGreaterThan(lux(CAR, -1.75, 0, ahead, 0));
    }
    // how far one sees something dark at the right edge of the road, as the insurers measure it: 5 lux, 25 cm above the ground
    const reach = (high: number) => Array.from({ length: 400 }, (_, k) => k + 1).filter((d) => lux(CAR, 1.65, 0.25, d, high) >= 5).at(-1)!;
    expect(reach(0)).toBeGreaterThan(95);
    expect(reach(0)).toBeLessThan(110);
    expect(reach(1)).toBeGreaterThan(150);
  });

  it('does not dazzle those who come towards it, unless it is the high beam', () => {
    for (const [ahead, most] of [[30, 1.8], [80, 0.6], [150, 0.3]] as const) {
      expect(lux(CAR, -3, 1.1, ahead, 0)).toBeLessThan(most);
      expect(lux(CAR, -3, 1.1, ahead, 1)).toBeGreaterThan(5 * most);
    }
  });

  it('is for the shaders as it is in the formula', () => {
    const { data, width } = beamPicture().image as { data: Uint16Array; width: number };
    const read = (i: number, j: number) => [0, 1].map((k) => THREE.DataUtils.fromHalfFloat(data[2 * (j * width + i) + k]!));
    /** As a graphics card does it: a mixture of the four pixels round a place, which is given from 0 to 1. */
    const textureLod = (_: Value, at: Value) => {
      const [x, y] = (at as number[]).map((v) => v * width - 0.5) as [number, number];
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const mixed = (a: number[], b: number[], t: number) => a.map((v, k) => v + (b[k]! - v) * t);
      return mixed(mixed(read(i, j), read(i + 1, j), x - i), mixed(read(i, j + 1), read(i + 1, j + 1), x - i), y - j);
    };
    const { headlight } = functionsOf(LAMP_GLSL, { lampPattern: [0], textureLod });
    let [off, all] = [0, 0];
    for (let up = -0.2; up < 0.1; up += 0.003) {
      for (let right = -0.6; right < 0.6; right += 0.01) {
        const [low, high] = [0, 1].map((share) => headlight!([right, up], share) as number) as [number, number];
        const exact = towards(right, up, 1, 0);
        off += Math.abs(low - exact);
        all += exact;
        expect(high - low).toBeCloseTo(towards(right, up, 1, 1) - exact, -3);
      }
    }
    expect(off / all).toBeLessThan(0.01);
    expect([headlight!([2, 0], 1), headlight!([0, 0.4], 1)], 'far to the side and high up there is nothing').toEqual([0, 0]);
  });
});

describe('what throws light back', () => {
  /** The square of the sine of the angle between lamp and eye, seen from a sign on the right shoulder this far ahead of the lamps, for each of the two. */
  const angles = ({ height, half, eye }: typeof CAR, ahead: number) => [half, -half].map((left) => {
    const sign = new THREE.Vector3(-3.7, 2.1, ahead);
    const [toLamp, toEye] = [new THREE.Vector3(left, height, 0), new THREE.Vector3(eye.left, eye.height, -eye.behind)].map((p) => p.sub(sign).normalize()) as [THREE.Vector3, THREE.Vector3];
    return { sine2: toLamp.cross(toEye).lengthSq(), candela: towards(3.7 + left, 2.1 - height, ahead, 0) };
  });
  /** Candela per square metre of a white sign there, for the driver. */
  const sign = (vehicle: typeof CAR, ahead: number) => angles(vehicle, ahead).reduce((sum, { sine2, candela }) => sum + (candela / ahead ** 2) * sheeting(sine2), 0);

  it('sheeting is as bright as the makers of type XI say', () => {
    for (const [degrees, value] of [[0.2, 580], [0.5, 420], [1, 120]] as const) expect(sheeting(Math.sin(degrees / DEGREES) ** 2) / value, `${degrees} degrees`).toBeCloseTo(1, 1);
    expect(sheeting(Math.sin(1.5 / DEGREES) ** 2)).toBeLessThan(25);
    expect(sheeting(1), 'from the side it is a white board').toBeLessThan(6);
  });

  it('it does so for eyes beside the lamp, and not for those on the other side of the thing: the plate of a car shines for whoever follows it, and not for its own driver', () => {
    const { sine2 } = functionsOf(THROW_BACK_GLSL) as { sine2: (a: number[], b: number[]) => number };
    const way = (x: number, y: number, z: number): number[] => new THREE.Vector3(x, y, z).normalize().toArray();
    const [lamp, beside, opposite] = [way(0.05, 0.02, -1), way(0.05, 0.07, -1), way(0, 0.1, 1)];
    expect(sine2(lamp, beside)).toBeCloseTo(0.0025, 4);
    expect(sine2(lamp, opposite)).toBe(1);
  });

  it('a sign shines from far ahead, and goes out when one gets close: in the truck much sooner', () => {
    for (const far of [80, 100, 150, 200]) expect(sign(CAR, far), `car at ${far} m`).toBeGreaterThan(35);
    expect(sign(CAR, 25)).toBeLessThan(0.3 * sign(CAR, 100));
    expect(sign(TRUCK, 200)).toBeGreaterThan(35);
    expect(sign(TRUCK, 50)).toBeLessThan(0.1 * sign(CAR, 50));
  });

  it('rough ground is some twenty times brighter in the light of one\'s own lamps than smooth matt ground', () => {
    const ahead = 30;
    const [lamp, eye] = [new THREE.Vector3(0, 0.65, -ahead).normalize(), new THREE.Vector3(0, 1.2, -ahead - 2).normalize()];
    const back = (grain: number) => roughGround(lamp.y, eye.y, lamp.dot(eye), grain) / Math.PI;
    expect(0.14 * back(0) * 1000).toBeCloseTo(1, 0); // mcd per lux and square metre
    expect(0.14 * back(1) * 1000).toBeGreaterThan(15);
    // with the light from the side it is hardly any different, and never below nothing
    expect(roughGround(0.7, 0.7, 0.5, 1) / roughGround(0.7, 0.7, 0.5, 0)).toBeCloseTo(0.8, 0);
    for (let lv = -0.5; lv <= 1; lv += 0.1) expect(roughGround(0.5, 0.5, lv, 1)).toBeGreaterThan(0); // both 60 degrees from the normal
  });

  it('what lies under a puddle gets dark a few yards ahead of the lamps, and near the car one still sees the ground in it', () => {
    /** Share of the light that still comes back to the driver, because it gets into the water and out again. */
    const left = ({ height, eye }: typeof CAR, ahead: number) => throughWater(height / Math.hypot(height, ahead)) * throughWater(eye.height / Math.hypot(eye.height, ahead + eye.behind));
    expect(left(CAR, 4)).toBeGreaterThan(0.25);
    for (const ahead of [15, 25, 40, 60]) expect(left(CAR, ahead), `car, ${ahead} m ahead`).toBeLessThan(0.13);
    for (const ahead of [25, 40, 60]) expect(left(TRUCK, ahead), `truck, ${ahead} m ahead`).toBeLessThan(0.12);
    expect(throughWater(1), 'from straight above water is clear').toBeCloseTo(0.98, 5);
    const shader = functionsOf(THROW_BACK_GLSL);
    for (const facing of [-0.1, 0, 0.03, 0.3, 1, 1.01]) expect(shader.throughWater!(facing)).toBeCloseTo(throughWater(facing), 6);
  });

  it('a dim light in the midst of a lit road is as good as black, a bright one stays, and by day nothing changes', () => {
    const { lampOutshines } = functionsOf(LAMP_GLSL) as { lampOutshines: (dim: Value, lit: Value) => number };
    const grey = (v: number) => [v, v, v];
    expect(lampOutshines(grey(0.01), grey(0.02)), 'the sky of a rainy night').toBeLessThan(0.1);
    expect(lampOutshines(grey(0.8), grey(0.02)), 'a brake lamp').toBeGreaterThan(0.85);
    expect(lampOutshines(grey(0.3), grey(1e-5)), 'the sky of a rainy day').toBeGreaterThan(0.999);
    expect(lampOutshines(grey(0), grey(0))).toBe(0);
  });

  it('beads in paint shine less for a driver who sits high above his lamps', () => {
    const at = ({ height, eye }: typeof CAR) => beads(Math.sin((eye.height - height) / 30) ** 2);
    expect(at(TRUCK) / at(CAR)).toBeCloseTo(0.6, 1);
  });
});
