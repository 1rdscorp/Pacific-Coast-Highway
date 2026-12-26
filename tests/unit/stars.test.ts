/** Whether every star is where it belongs at a given hour, and when it comes out. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { moonAt, seen, starsTurn, sunAt, type Direction } from '../../src/conditions/sunPath';
import { DATE } from '../../src/config/conditions';
import { TO_GALAXY } from '../../src/world/atmosphere/milkyWay';
import { SkyMap } from '../../src/world/atmosphere/SkyMap';
import { Stars } from '../../src/world/atmosphere/Stars';
import { readBytes, SPOT } from './helpers';

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;
type Three = [number, number, number];
const place = (ascension: number, declination: number): Three => {
  const [a, d] = [rad(ascension), rad(declination)];
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
};
const turned = (rows: readonly (readonly number[])[], [x, y, z]: Three): Three => rows.map((r) => r[0]! * x + r[1]! * y + r[2]! * z) as Three;
/** Height and compass direction, degrees. */
const look = ([x, y, z]: Three) => ({ height: deg(Math.asin(y)), heading: (deg(Math.atan2(x, -z)) + 360) % 360 });
const at = (hours: number, ascension: number, declination: number) => look(turned(starsTurn(SPOT, hours), place(ascension, declination)));

describe('the sky full of stars', () => {
  it('turns round Polaris, which stands in the north as high as the place lies north of the equator', () => {
    for (let hours = 0; hours < 24; hours += 3) {
      const { height, heading } = at(hours, 45.4, 89.36); // right ascension and declination in 2024
      expect(Math.abs(height - SPOT.latitude)).toBeLessThan(0.7);
      expect(Math.min(heading, 360 - heading)).toBeLessThan(1);
    }
  });

  it('is that of June 4 over California', () => {
    // the middle of the galaxy stands highest, 25 degrees up in the south, at 1:56 in the night to June 5
    const middle = at(1 + 56 / 60, 266.4, -28.94);
    expect(middle.height).toBeCloseTo(24.7, 0);
    expect(Math.abs(middle.heading - 180)).toBeLessThan(0.5);
    // Arcturus crosses the south at 22:28, Vega rises in the north-east at nightfall, Orion has gone with the sun, and Antares stands low in the south-east
    const arcturus = at(22.47, 214.2, 19.06);
    expect(Math.abs(arcturus.heading - 180)).toBeLessThan(6);
    expect(arcturus.height).toBeCloseTo(90 - SPOT.latitude + 19.06, 0);
    const vega = at(21.5, 279.4, 38.8);
    expect(vega.height).toBeGreaterThan(15);
    expect(vega.heading).toBeGreaterThan(45);
    expect(vega.heading).toBeLessThan(75);
    expect(at(21.5, 88.8, 7.4).height, 'Betelgeuse').toBeLessThan(0);
    const antares = at(21.5, 247.7, -26.5);
    expect(antares.height).toBeGreaterThan(5);
    expect(antares.heading).toBeGreaterThan(120);
    expect(antares.heading).toBeLessThan(170);
  });

  it('goes the same way as the sun, which has its own place among the stars', () => {
    for (const hours of [12, 13, 19]) { // on June 4 the sun is at 4 h 53 min, 22.5 degrees north
      const [sun, star] = [sunAt(SPOT, hours), turned(starsTurn(SPOT, hours), place(73.35, 22.5))];
      expect(deg(Math.acos(sun.x * star[0] + sun.y * star[1] + sun.z * star[2]))).toBeLessThan(0.6);
    }
  });

  it('has a galaxy whose three directions stand square on one another', () => {
    const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    TO_GALAXY.forEach((a, i) => TO_GALAXY.forEach((b, j) => expect(dot(a, b)).toBeCloseTo(i === j ? 1 : 0, 3)));
    // Deneb lies in the Milky Way, a quarter of the way round from its middle; the pole star does not
    const deneb = turned(TO_GALAXY, place(310.4, 45.3));
    expect(deg(Math.asin(deneb[2]))).toBeCloseTo(2, 0);
    expect(deg(Math.atan2(deneb[1], deneb[0]))).toBeCloseTo(84, 0);
    expect(deg(Math.asin(turned(TO_GALAXY, place(45.4, 89.36))[2]))).toBeGreaterThan(25);
  });
});

it('moon and stars cross midnight without a step', () => {
  const angle = (a: Direction, b: Direction) => deg(Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));
  const star = (hours: number): Direction => {
    const [x, y, z] = turned(starsTurn(SPOT, hours), place(200, 10));
    return { x, y, z };
  };
  for (const body of [star, (hours: number) => moonAt(SPOT, hours, DATE.moon)]) expect(angle(body(23.9999), body(0.0001))).toBeLessThan(0.01);
});

describe('the list of stars', () => {
  const file = resolve(__dirname, '../../public/sky/stars.bin');
  it.skipIf(!existsSync(file))('has all that eyes can see, the brightest first', () => {
    const sky = { uniforms: {} } as unknown as SkyMap;
    const list = (faintest: number) => {
      const stars = new Stars(sky, faintest);
      stars.fill(readBytes(file));
      const { position, star } = stars.points.geometry.attributes as Record<string, THREE.BufferAttribute>;
      return { position: position!, star: star! };
    };
    const all = list(6);
    expect(all.star.count).toBeGreaterThan(4500);
    expect(list(5).star.count).toBeGreaterThan(1300);
    expect(list(5).star.count).toBeLessThan(1700);
    for (let k = 1; k < all.star.count; k++) expect(all.star.getX(k)).toBeGreaterThanOrEqual(all.star.getX(k - 1) - 1e-6);
    const find = (ascension: number, declination: number) => {
      const p = new THREE.Vector3(...place(ascension, declination));
      const q = new THREE.Vector3();
      let best = { away: Infinity, magnitude: 0 };
      for (let k = 0; k < all.position.count; k++) {
        const away = deg(q.fromBufferAttribute(all.position, k).angleTo(p));
        if (away < best.away) best = { away, magnitude: all.star.getX(k) };
      }
      return best;
    };
    // places in 2024: Sirius, Vega, Arcturus, Antares, Polaris
    for (const [name, ascension, declination, magnitude] of [['Sirius', 101.55, -16.75, -1.46], ['Vega', 279.44, 38.8, 0.03], ['Arcturus', 214.18, 19.06, -0.05], ['Antares', 247.72, -26.48, 1.06], ['Polaris', 45.9, 89.36, 1.98]] as const) {
      const found = find(ascension, declination);
      expect(found.away, name).toBeLessThan(0.15);
      expect(Math.abs(found.magnitude - magnitude), name).toBeLessThan(0.4);
    }
  });
});

describe('light near the horizon', () => {
  it('is lifted by the air: the sun is still in sight when it stands half a degree below', () => {
    const shown = (height: number) => deg(Math.asin(seen({ x: Math.cos(rad(height)), y: Math.sin(rad(height)), z: 0 }).y));
    expect(shown(0)).toBeCloseTo(0.48, 1);
    expect(shown(-0.83)).toBeCloseTo(-0.21, 1); // its upper edge touches the horizon
    expect(shown(10)).toBeCloseTo(10.09, 1);
    expect(shown(90)).toBeCloseTo(90, 2);
    expect(shown(-10)).toBeCloseTo(-10, 2);
    let before = shown(-90);
    for (let height = -89.9; height < 90; height += 0.1) {
      const now = shown(height);
      expect(now, `${height}`).toBeGreaterThan(before);
      expect(now - before, `${height}`).toBeLessThan(0.2);
      before = now;
    }
  });
});
