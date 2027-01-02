/** The lamps of the vehicles: where they are, which of them is lit when, and whether their light goes with the vehicle. */
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import type { WeatherName } from '../../src/config/conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { BodyLamps, candelaOf } from '../../src/vehicles/BodyLamps';
import { allOff, type Outside, type Vehicle, type VehicleBody } from '../../src/vehicles/Vehicle';
import type { Atmosphere } from '../../src/world/atmosphere/Atmosphere';
import type { ViewInfo } from '../../src/world/context';
import { towards } from '../../src/world/light/beam';
import { HEADLIGHT } from '../../src/world/light/LampList';
import { Lamps } from '../../src/world/light/Lamps';
import { LampShadows } from '../../src/world/light/LampShadows';
import { counts, eye, lampValues, PAIRS, ROWS } from '../../src/world/light/lampShader';
import { readModel } from './cabinModel';

type Place = [x: number, y: number, z: number];
/** A box of this material on a model. A long one is cut into pieces. */
const lens = (name: string, at: Place, size: Place = [0.2, 0.1, 0.01]) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size, Math.ceil(size[0] / 0.2)), new THREE.MeshStandardMaterial({ name, emissive: 0xffffff, emissiveIntensity: 0 }));
  mesh.position.set(...at);
  return mesh;
};
/** A body whose centre of mass is half a metre above the ground on which its model stands. */
function body(...parts: THREE.Mesh[]): VehicleBody {
  const [object, model] = [new THREE.Group(), new THREE.Group().add(...parts)];
  model.position.y = -0.5;
  object.add(model);
  return { object, lamps: new BodyLamps(model) } as unknown as VehicleBody;
}
const pair = (name: string, [x, y, z]: Place, size?: Place) => [lens(name, [x, y, z], size), lens(name, [-x, y, z], size)];
const car = () => body(lens('paint', [0, 0.8, 0], [1.8, 0.8, 4.8]), ...pair('headlight', [0.65, 0.72, 2.1]), ...pair('headlight', [0.7, 0.4, 2.3], [0.05, 0.05, 0.01]),
  ...pair('brakelight', [0.7, 0.86, -2.3]), lens('brakelight', [0, 1.4, -1.1], [0.3, 0.02, 0.01]), lens('taillight', [0, 0.92, -2.3], [1.7, 0.04, 0.01]),
  ...pair('reverselight', [0.5, 0.86, -2.3], [0.06, 0.06, 0.01]),
  lens('plate', [0, 0.8, -2.4], [0.3, 0.15, 0.01]), lens('plate', [0, 0.45, 2.4], [0.3, 0.15, 0.01]));
/** Turn signals in front, at the back and in the middle of both sides, all of which look more to the side than ahead or back. */
const signals = (length: number): THREE.Mesh[] => ([['indicator_left', 1], ['indicator_right', -1]] as const).flatMap(([name, side]) => ([[length / 2, 0.06], [0, 0.03], [-length / 2, 0.08]] as const).map(([z, high]) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, high), new THREE.MeshStandardMaterial({ name, emissive: 0xffffff, emissiveIntensity: 0 }));
  mesh.position.set(side * 0.9, 0.8, z);
  mesh.rotation.y = side * 1.3;
  return mesh;
}));

describe('the lamps of a body', () => {
  it('are where their lenses are: the large ones light the road, not the small ones in the bumper', () => {
    const { lamps } = car();
    for (const [side, at] of [[1, lamps!.front[0]], [-1, lamps!.front[1]]] as const) expect(at.toArray()).toEqual([side * 0.65, 0.22, 2.1].map((v) => expect.closeTo(v, 2)));
    expect(lamps!.back.brakelight!.map((at) => at.x)).toEqual([0.7, -0.7].map((v) => expect.closeTo(v, 2)));
    expect(lamps!.plate!.toArray(), 'the upper edge of the plate at the back').toEqual([0, 0.375, -2.4].map((v) => expect.closeTo(v, 1)));
    const bar = lamps!.lenses.filter(({ kind }) => kind === 'taillight');
    expect(bar.length, 'a long lamp is a row of several').toBeGreaterThan(3);
    expect(bar.reduce((sum, { share }) => sum + share, 0), 'which give together what two lamps give').toBeCloseTo(2, 5);
  });

  it('are alike at both ends of a long one', () => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 0.01, 34), new THREE.MeshStandardMaterial({ name: 'taillight' }));
    const pieces = body(bar).lamps!.lenses.map(({ at, half, share }) => [at.x, half, share] as const).sort((a, b) => a[0] - b[0]);
    expect(pieces.length).toBe(5);
    pieces.forEach(([x, half, share], k) => {
      const other = pieces.at(-1 - k)!;
      expect([-x, half, share], `piece ${k}`).toEqual(other.map((v) => expect.closeTo(v, 2)));
    });
  });

  it('count one by one: many a trailer has a single reverse lamp', () => {
    const { lamps } = body(lens('paint', [0, 2.5, 0], [2.6, 2.7, 16]), ...pair('taillight', [1.1, 1.2, -8]), lens('reverselight', [0.8, 1.2, -8]));
    expect([lamps!.single('reverselight'), lamps!.single('taillight')]).toEqual([true, false]);
    expect(lamps!.back.reverselight!.map((at) => at.x)).toEqual([0.8, 0.8].map((v) => expect.closeTo(v, 2)));
    const sum = (kind: string) => lamps!.lenses.filter((l) => l.kind === kind).reduce((all, { share }) => all + share, 0);
    expect([sum('reverselight'), sum('taillight')]).toEqual([1, 2].map((v) => expect.closeTo(v, 5)));
  });

  it('may be modelled as finely as one likes: twice the triangles take twice as long to put together, and not four times', () => {
    const looks = vi.spyOn(THREE.Vector3.prototype, 'distanceToSquared');
    const [coarse, fine] = [[50, 20], [100, 40]].map(([across, up]) => {
      looks.mockClear();
      const { lamps } = body(...[1, -1].map((side) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.15, across, up), new THREE.MeshStandardMaterial({ name: 'headlight' }));
        mesh.position.set(side * 0.75, 0.7, 2.2);
        return mesh;
      }));
      expect(lamps!.lenses.length, 'each of the two is a row of two').toBe(4);
      expect(lamps!.lenses.reduce((sum, { area }) => sum + area, 0)).toBeCloseTo(2 * 0.5 * 0.15, 5);
      return looks.mock.calls.length;
    });
    looks.mockRestore();
    expect(fine! / coarse!, 'four times the triangles').toBeLessThan(6);
  });

  it('light the road from the usual places if the model has no lenses for them', () => {
    const { front, back, plate } = body(lens('paint', [0, 0.8, 0], [1.8, 0.8, 4.8])).lamps!;
    expect(front.map(({ x }) => x)).toEqual([0.65, -0.65].map((v) => expect.closeTo(v, 1)));
    expect(front[0].z).toBeCloseTo(2.1, 1);
    expect([back.brakelight, plate]).toEqual([undefined, null]);
  });

  it('are lit when they should be', () => {
    const { lamps } = car();
    const lit = (set: Partial<BodyLamps>, lights: Outside['headlights'], daytime = false) => {
      Object.assign(lamps!, { brake: false, reverse: false, left: false, right: false, current: true }, set);
      lamps!.shine(1, lights, daytime, 1);
      return Object.entries(lamps!.lit).filter(([, v]) => v > 0).map(([name]) => name).join();
    };
    expect(lit({}, 'off')).toBe('');
    expect(lit({}, 'off', true), 'by day').toBe('headlight');
    expect(lamps!.lit.headlight).toBeLessThan(1);
    expect(lit({}, 'low')).toBe('headlight,taillight,markerlight');
    expect(lit({ brake: true }, 'off')).toBe('brakelight');
    expect(lit({ reverse: true }, 'high')).toBe('headlight,taillight,markerlight,reverselight');
    expect(lit({ brake: true, reverse: true, left: true, right: true, current: false }, 'high'), 'a trailer that stands alone').toBe('');
    expect([lit({ left: true }, 'off'), lit({ right: true }, 'off'), lit({ left: true, right: true }, 'off')])
      .toEqual(['indicator_left', 'indicator_right', 'indicator_left,indicator_right']);
  });

  it('for signaling a turn shine straight ahead, straight back and to the side, whichever way their glass looks', () => {
    const { lamps } = body(lens('paint', [0, 0.8, 0], [1.8, 0.8, 4.8]), ...pair('headlight', [0.65, 0.72, 2.3]), ...pair('taillight', [0.7, 0.86, -2.3]), ...signals(4.2));
    for (const [kind, side] of [['indicator_left', 1], ['indicator_right', -1]] as const) {
      const own = lamps!.lenses.filter((l) => l.kind === kind).sort((a, b) => b.at.z - a.at.z);
      expect(own.map(({ way }) => way)).toEqual(['ahead', 'aside', 'back']);
      expect(own.map(({ at }) => Math.sign(at.x))).toEqual([side, side, side]);
      expect([own[0]!.facing.z, own[2]!.facing.z]).toEqual([1, -1]);
      expect(own[1]!.facing.x * side).toBeGreaterThan(0.9);
      const [ahead, aside, back] = own.map(({ share }) => share * candelaOf(kind));
      expect(back, 'the law wants 130 to 750 candela there').toBeGreaterThan(130);
      expect(back).toBeLessThan(750);
      expect(ahead, 'and at least 500 beside a headlight').toBeGreaterThan(500);
      expect(aside).toBeLessThan(0.1 * back!);
      expect([lamps!.signals.ahead[kind]!.z, lamps!.signals.back[kind]!.z]).toEqual([2.1, -2.1].map((v) => expect.closeTo(v, 1)));
    }
  });

  it('shine straight ahead and straight back, though their glass goes round the corner of the body: most of it looks to the side here', () => {
    const glass = (name: string, [x, z]: [number, number], wide: number, turn: number) =>
      new THREE.Mesh(new THREE.PlaneGeometry(wide, 0.1).rotateY(turn).translate(x, 0.9, z), new THREE.MeshStandardMaterial({ name }));
    const around = (name: string, way: 1 | -1) => [1, -1].flatMap((side) => [glass(name, [side * 0.8, way * 2.2], 0.1, way > 0 ? 0 : Math.PI), glass(name, [side * 0.85, way * 2.05], 0.3, (side * Math.PI) / 2)]);
    const { lamps } = body(...around('headlight', 1), ...(['taillight', 'brakelight', 'reverselight', 'markerlight'] as const).flatMap((name) => around(name, -1)));
    for (const [kind, way] of [['headlight', 1], ['taillight', -1], ['brakelight', -1], ['reverselight', -1]] as const) {
      const own = lamps!.lenses.filter((l) => l.kind === kind);
      expect(own.map(({ facing }) => facing.toArray()), kind).toEqual([[0, 0, way], [0, 0, way]]);
      expect(own.map(({ share, at: { z } }) => [share, z]), `${kind}: they are where their glass looks that way`).toEqual([1, 1].map((v) => [v, way * 2.2].map((n) => expect.closeTo(n, 5))));
    }
    for (const { facing } of lamps!.lenses.filter(({ kind }) => kind === 'markerlight')) expect(Math.abs(facing.x), 'a marker lamp is for whoever is beside the vehicle').toBeGreaterThan(0.9);
  });

  it('are none where a thin line of light runs across the nose: it glows, and dazzles nobody', () => {
    const line = lens('headlight', [0, 1, 2.2], [1.7, 0.015, 0.01]);
    const at = (...parts: THREE.Mesh[]) => body(...parts).lamps!.lenses.map(({ at: { x } }) => x);
    for (const x of at(line, ...pair('headlight', [0.6, 0.8, 2.2]))) expect(Math.abs(x)).toBeGreaterThan(0.45);
    const { lamps } = body(line, ...pair('headlight', [0.6, 0.8, 2.2]));
    lamps!.shine(1, 'low', false, 1);
    expect((line.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(1);
    expect(at(lens('headlight', [0, 0.9, 1])), 'but the only one is a lamp, as on a motorcycle').toEqual([expect.closeTo(0, 5)]);
  });

  it.each(['sedan', 'supercar', 'suv', 'open4x4'] as const)('of the %s are as bright for whoever follows it as the law wants them', async (id) => {
    const lamps = new BodyLamps(await readModel(id));
    /** Candela straight back of every lamp of a kind that is so far from the middle, metres. */
    const seen = (kind: 'brakelight' | 'taillight' | 'reverselight', from: number, to: number) => lamps.lenses.filter((l) => l.kind === kind && l.facing.z < -0.99 && Math.abs(l.at.x) >= from && Math.abs(l.at.x) < to)
      .map(({ share }) => share * candelaOf(kind));
    const [left, right, ...more] = seen('brakelight', 0.35, 2);
    expect(more).toEqual([]);
    for (const one of [left!, right!]) expect(one).toBeGreaterThan(80);
    for (const high of seen('brakelight', 0, 0.35)) { // the one at the rear window tells the same once more
      expect(high).toBeGreaterThan(25);
      expect(high).toBeLessThan(0.75 * left!);
    }
    expect(seen('reverselight', 0, 2)).toEqual([120, 120].map((v) => expect.closeTo(v, 0)));
    expect(lamps.lenses.filter(({ kind, at }) => kind === 'headlight' && Math.abs(at.x) < 0.45)).toEqual([]);
  });

  it('for signaling a turn are bright enough to be seen in the sun, and do not lose their color at night', () => {
    const [left] = signals(4);
    const { lamps } = body(left!);
    lamps!.left = true;
    const bright = (unit: number) => { lamps!.shine(1, 'off', false, unit); return (left!.material as THREE.MeshStandardMaterial).emissiveIntensity; };
    for (const unit of [2.5e-5, 1e-3, 1.4]) expect([bright(unit) >= 1, bright(unit) <= 2], `${unit}`).toEqual([true, true]);
    lamps!.left = false;
    expect(bright(2.5e-5)).toBe(0);
  });
});

describe('the light of lamps', () => {
  /** Eyes that see one candela per square metre as so many units. */
  const eyes = (clock: number, unit: number, shadows: LampShadows | null = null, weather: WeatherName = 'clear') => {
    const conditions = new Conditions(weather, clock);
    const scene = new THREE.Scene();
    const atmosphere = { units: (v: number) => v * unit, shadows, thrownBack: 0, usedTo: 0 };
    const lamps = new Lamps(scene, new THREE.Group(), atmosphere as unknown as Atmosphere, conditions, GRAPHICS.high);
    const view = { camera: new THREE.PerspectiveCamera(), time: 0 } as unknown as ViewInfo;
    const frame = (vehicle: Vehicle, more: () => void = () => {}) => {
      lamps.begin();
      lamps.carry(vehicle, 1);
      more();
      lamps.end(view);
    };
    return { lamps, view, frame, atmosphere };
  };
  const vehicle = (own: VehicleBody, headlights: Outside['headlights'] = 'low') => ({
    object: own.object, bodies: [own], outside: { ...allOff(), headlights }, dash: { selector: 'D' }, views: { driver: new THREE.Vector3(0.37, 0.68, 0) },
  }) as unknown as Vehicle;
  const row = (k: number) => Array.from(lampValues.subarray(4 * k, 4 * k + 4));
  /** Light of the headlights at a place in the scene, on a surface that faces them, worked out as in the shader and from the same numbers: how bright it is, and the way back to them. */
  const lightAt = (place: THREE.Vector3) => {
    const from = new THREE.Vector3();
    let light = 0;
    for (let k = 0; k < counts[0]; k++) {
      const [middle, aside, ahead] = [0, 1, 2].map((n) => new THREE.Vector3().fromArray(row(ROWS * k + n))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const [strength, half, high] = [0, 1, 2].map((n) => row(ROWS * k + n)[3]!) as [number, number, number];
      for (const side of [-half, half]) {
        const way = place.clone().sub(middle).addScaledVector(aside, -side);
        const one = (strength * towards(way.dot(aside), way.dot(aside.clone().cross(ahead)), way.dot(ahead), high)) / Math.max(way.lengthSq(), 0.1);
        light += one;
        from.addScaledVector(way, -one / way.length());
      }
    }
    return { light, from: from.normalize() };
  };
  beforeEach(() => lampValues.fill(0));

  it('goes with the vehicle: it turns, nods and leans', () => {
    const { frame } = eyes(23, 1.4);
    const own = car();
    own.object.position.set(100, 20, -50);
    own.object.quaternion.setFromEuler(new THREE.Euler(0.02, Math.PI / 2, 0, 'YXZ')); // facing +x, nose down by 1.1 degrees
    frame(vehicle(own));
    expect(counts[0]).toBe(1);
    const [middle, aside, ahead] = [row(0), row(1), row(2)];
    expect(middle.slice(0, 3)).toEqual([102.1, 20.18, -50].map((v) => expect.closeTo(v, 1)));
    expect(aside.slice(0, 3), 'to the right of whoever faces +x is +z').toEqual([0, 0, 1].map((v) => expect.closeTo(v, 5)));
    expect(aside[3]).toBeCloseTo(0.65, 2);
    expect(ahead[1]).toBeCloseTo(-0.02, 4);
    expect(Array.from(eye.slice(0, 3))[1], 'the eyes of the driver').toBeCloseTo(20.68, 1);
    // on the road 60 m ahead there is much less light than with the nose level
    const place = own.object.localToWorld(new THREE.Vector3(0, -0.5, 60));
    place.y = 19.5;
    const dipped = lightAt(place).light;
    own.object.rotation.set(0, Math.PI / 2, 0, 'YXZ');
    frame(vehicle(own));
    const { light, from } = lightAt(place);
    expect(light).toBeGreaterThan(5 * dipped);
    expect(from.x, 'it comes from the vehicle').toBeLessThan(-0.99);
  });

  it('is there at night, and by day nobody works it out', () => {
    const night = eyes(23, 1.4);
    night.frame(vehicle(car()));
    expect(counts[0]).toBe(1);
    expect(night.lamps.unit, 'a lit road may not burn out').toBeLessThan(0.2);
    expect(night.lamps.held).toBeCloseTo(1.4 / night.lamps.unit, 5);
    const day = eyes(13, 2.5e-5);
    day.frame(vehicle(car()));
    expect([counts[0], counts[1]]).toEqual([0, 0]);
    expect(day.lamps.held).toBe(1);
  });

  it('of the lamps at the back falls behind the vehicle, and there is a small one over the plate', () => {
    const { frame } = eyes(23, 1.4);
    const own = car();
    const light = (set: Partial<BodyLamps>) => {
      Object.assign(own.lamps!, set);
      frame(vehicle(own));
      return Array.from({ length: counts[1]! }, (_, k) => {
        const [from, , facing, colour] = [0, 1, 2, 3].map((r) => row(ROWS * (PAIRS + k) + r)) as [number[], number[], number[], number[]];
        return { z: from[2]!, back: facing[2]! < -0.9, red: colour[0]!, green: colour[1]! };
      });
    };
    const tail = light({}).filter((l) => l.back);
    expect(tail.map(({ z }) => z)).toEqual([expect.closeTo(-2.3, 1)]);
    const braking = light({ brake: true }).filter((l) => l.back);
    expect(braking[0]!.red).toBeGreaterThan(10 * tail[0]!.red);
    expect(braking[0]!.green).toBeLessThan(0.05 * braking[0]!.red);
    const reversing = light({ brake: false, reverse: true }).filter((l) => l.back && l.green > 0.5 * l.red);
    expect(reversing.length).toBe(1);
    expect(light({ reverse: false }).filter((l) => !l.back).length, 'the lamp over the plate').toBe(1);
  });

  it('of the turn signals is amber, ahead and behind, and takes no more than two of the few places for all lamps', () => {
    const { frame } = eyes(23, 1.4);
    const parts = () => [lens('paint', [0, 0.8, 0], [1.8, 0.8, 4.8]), ...signals(4.4)];
    const light = (bodies: VehicleBody[], signal: Outside['signal'], flash = true) => {
      const v = vehicle(bodies[0]!, 'off');
      Object.assign(v.outside, { signal, flash });
      Object.assign(v, { bodies });
      frame(v);
      return Array.from({ length: counts[1]! }, (_, k) => {
        const [from, to, facing, colour] = [0, 1, 2, 3].map((r) => row(ROWS * (PAIRS + k) + r)) as [number[], number[], number[], number[]];
        return { x: [from[0]!, to[0]!].map((x) => Math.sign(x)), z: from[2]!, facing: facing[2]!, red: colour[0]!, tint: colour[1]! / colour[0]!, blue: colour[2]! / colour[0]! };
      }).sort((a, b) => b.z - a.z);
    };
    const own = body(...parts());
    const [ahead, back, ...more] = light([own], 'left');
    expect(more).toEqual([]);
    expect([ahead!.z, ahead!.facing, back!.z, back!.facing]).toEqual([2.2, 1, -2.2, -1].map((v) => expect.closeTo(v, 1)));
    expect([ahead!.x, back!.x]).toEqual([[1, 1], [1, 1]]);
    expect(ahead!.red).toBeGreaterThan(2 * back!.red);
    for (const { tint, blue } of [ahead!, back!]) {
      expect(tint, 'neither red').toBeGreaterThan(0.12);
      expect(tint, 'nor yellow').toBeLessThan(0.35);
      expect(blue).toBeLessThan(0.05);
    }
    expect(light([own], 'right').map(({ x }) => x)).toEqual([[-1, -1], [-1, -1]]);
    const both = light([own], 'both');
    expect(both.map(({ x }) => x)).toEqual([[1, -1], [1, -1]]);
    expect(both[1]!.red).toBeCloseTo(2 * back!.red, 5);
    expect(light([own], 'both', false), 'in the dark half of a flash').toEqual([]);

    const trailer = body(...parts());
    trailer.object.position.z = -12;
    expect(light([own, trailer], 'left').map(({ z }) => z), 'the last lamps of the whole rig').toEqual([2.2, -14.2].map((v) => expect.closeTo(v, 1)));
    trailer.lamps!.current = false;
    expect(light([own, trailer], 'left').map(({ z }) => z), 'without a trailer those of the tractor').toEqual([2.2, -2.2].map((v) => expect.closeTo(v, 1)));
  });

  it('of a tractor under its trailer leaves the few places to others: only its headlights, its turn signals in front and its reverse lamps light anything', () => {
    const { frame } = eyes(23, 1.4);
    const parts = () => [...pair('taillight', [0.7, 0.86, -2.2]), ...pair('brakelight', [0.8, 0.86, -2.2]), ...pair('reverselight', [0.5, 0.86, -2.2]), lens('plate', [0, 0.8, -2.2], [0.3, 0.15, 0.01])];
    const [tractor, trailer] = [body(...pair('headlight', [0.65, 0.72, 2.2]), ...parts()), body(...parts())];
    trailer.object.position.z = -12;
    Object.assign(tractor.lamps!, { brake: true, reverse: true });
    trailer.lamps!.brake = true;
    const places = () => {
      frame(Object.assign(vehicle(tractor), { bodies: [tractor, trailer] }));
      return Array.from({ length: counts[1]! }, (_, k) => Math.round(row(ROWS * (PAIRS + k))[2]!)).sort((a, b) => b - a);
    };
    expect(places(), 'its reverse lamps, and the brake lamps and the plate of the trailer').toEqual([-2, -14, -14]);
    trailer.lamps!.current = false;
    expect(places(), 'and without the trailer brake lamps and plate of the tractor').toEqual([-2, -2, -2]);
  });

  it('hardly comes back from the lines on a wet road', () => {
    eyes(23, 1.4).frame(vehicle(car()));
    expect(counts[3]).toBe(1);
    eyes(23, 1.4, null, 'rain').frame(vehicle(car()));
    expect(counts[3]).toBeLessThan(0.4);
  });

  it('comes back from fog into the driver\'s eyes with high beams, less so from high above them, and then all of it counts for less', () => {
    const back = (headlights: Outside['headlights'], weather: WeatherName, height = 0.68) => {
      const { frame, atmosphere, lamps } = eyes(23, 1.4, null, weather);
      const own = vehicle(car(), headlights);
      own.views.driver.y = height;
      for (let k = 0; k < 2; k++) frame(own);
      const { thrownBack } = atmosphere;
      const { unit } = lamps;
      atmosphere.usedTo = thrownBack; // eyes take a second for that
      frame(own);
      return [thrownBack, lamps.unit / unit] as const;
    };
    const [wall, share] = back('high', 'fog');
    expect(wall, 'lux').toBeGreaterThan(0.2);
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.6);
    expect(back('high', 'fog', 1.7)[0], 'in a truck').toBeLessThan(0.5 * wall);
    expect(back('high', 'rain')[0]).toBeLessThan(0.1 * wall);
    expect([back('low', 'fog'), back('high', 'clear')[0] < 0.01 * wall]).toEqual([[0, 1], true]);
  });

  it('is that of the player first, and then of whoever is nearest', () => {
    const { lamps, frame } = eyes(23, 1.4);
    const others = Array.from({ length: 12 }, (_, k) => 400 - 30 * k);
    frame(vehicle(car()), () => {
      for (const z of others) {
        const [middle, aside, ahead] = [new THREE.Vector3(3, 0.7, z), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)];
        lamps.addPair({ middle, aside, ahead, half: 0.6, lit: 1, high: 0, colour: [1, 1, 1] });
      }
    });
    expect(counts[0]).toBe(PAIRS);
    expect(row(0)[2], 'the front of their glass').toBeCloseTo(2.105, 2);
    expect(Array.from({ length: PAIRS - 1 }, (_, k) => row(ROWS * (k + 1))[2])).toEqual(others.slice().reverse().slice(0, PAIRS - 1));
  });

  it('has its own shadow picture on High, which looks where the lamps shine, also on a night without any other light', () => {
    const shadows = new LampShadows(64, 100);
    const { frame } = eyes(23, 1.4, shadows);
    shadows.autoUpdate = false; // neither sun nor moon
    expect([shadows.autoUpdate, shadows.getViewportCount()]).toEqual([false, 3]);
    const own = car();
    frame(vehicle(own));
    expect([shadows.autoUpdate, shadows.getViewportCount()]).toEqual([true, 4]);
    expect(row(1)[3], 'tells the shader so').toBeLessThan(0);
    const sun = new THREE.DirectionalLight();
    sun.position.set(1, 1, 0);
    sun.updateMatrixWorld();
    const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 1000);
    camera.updateMatrixWorld();
    shadows.updateMatrices(sun, camera);
    const seen = (x: number, y: number, z: number) => shadows.getFrustum(3).containsPoint(new THREE.Vector3(x, y, z));
    expect([seen(0, 0, 20), seen(8, 0, 20), seen(0, 0, 200), seen(0, 0, -5), seen(0, 0, 2.4)]).toEqual([true, true, false, false, false]);
    const sunSeesUs = () => [0, 1, 2].some((k) => shadows.getFrustum(k).intersectsSphere(new THREE.Sphere(new THREE.Vector3(), 50)));
    expect(sunSeesUs(), 'nothing is drawn for a sun that does not shine').toBe(false);
    shadows.needsUpdate = true;
    expect(sunSeesUs(), 'unless the atmosphere asks for its pictures').toBe(true);
    shadows.needsUpdate = false;
    const part = own.object.children[0]!.children[0] as THREE.Mesh;
    part.castShadow = true;
    const next = car();
    next.object.traverse((o) => { o.castShadow = true; });
    frame(vehicle(next));
    next.object.updateMatrixWorld(true);
    const hood = next.object.children[0]!.children[0] as THREE.Mesh;
    expect(hood.intersectsFrustum(shadows.getFrustum(3)), 'the bodywork does not stand in its own light').toBe(false);
  });

  it('shows every lamp that is lit with its glare', () => {
    const { lamps, frame } = eyes(23, 1.4);
    const own = car();
    frame(vehicle(own, 'high'));
    const lenses = own.lamps!.lenses.filter(({ kind }) => kind === 'headlight' || kind === 'taillight').length;
    expect([lamps.seen.count, lamps.seen.spots]).toEqual([lenses, 0]);
    const facing = lamps.seen.geometry.getAttribute('aFacing');
    expect(facing.getW(0), 'a headlight shines by its beam, here the high one').toBe(HEADLIGHT - 1);
    const far = { at: new THREE.Vector3(0, 5, 900), facing: new THREE.Vector3(0, 1, 0), narrow: 0, candela: 40, colour: [1, 1, 1], half: 0.05 } as const;
    frame(vehicle(own, 'off'), () => lamps.see(far, true));
    expect(lamps.seen.spots, 'a lamp far away is a point').toBe(1);
    const signaled = body(lens('paint', [0, 0.8, 0], [1.8, 0.8, 4.8]), ...signals(4.4));
    const signaling = vehicle(signaled, 'off');
    Object.assign(signaling.outside, { signal: 'left', flash: true });
    frame(signaling);
    expect(lamps.seen.count, 'in front, at the back and on the side').toBe(3);
    const [light, place] = ['aLight', 'aPlace'].map((name) => lamps.seen.geometry.getAttribute(name));
    for (let k = 0; k < 3; k++) {
      expect(light!.getY(k) / light!.getX(k), 'amber').toBeCloseTo(0.24, 1);
      expect(light!.getW(k), 'spread out, or it would be a yellow point').toBeGreaterThan(1.5 * place!.getW(k));
    }
  });
});
