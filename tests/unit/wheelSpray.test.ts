/** Spray behind the tyres on a wet road: how much of it there is, and where it hangs. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { PHYSICS } from '../../src/config/physics';
import { MPS_TO_MPH } from '../../src/core/math';
import { FloatingOrigin } from '../../src/core/origin';
import { Sheets } from '../../src/effects/Sheets';
import { Spray } from '../../src/effects/Spray';
import { makeSplashes, PIECES } from '../../src/effects/splashTexture';
import { mist, sheets, thrown } from '../../src/effects/sprayRules';
import type { TyreContact, Vehicle } from '../../src/vehicles/Vehicle';
import type { WorldContext } from '../../src/world/context';

const DT = 1 / 60;
/** A tyre of the car on asphalt at so many mph. */
const tyre = (mph: number, part: Partial<TyreContact> = {}): TyreContact => ({
  touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: 0.215, load: 4000, speed: mph / MPS_TO_MPH, slide: 0, wet: 1, water: 0, lifted: 0, ...part,
});
const pair = (mph: number, part: Partial<TyreContact> = {}): TyreContact => tyre(mph, { dual: 0.34, width: 0.28, ...part });

describe('how much water a tyre throws up', () => {
  it('is its width times the depth of the water times its speed, in litres per second', () => {
    expect(thrown(tyre(35))).toBeCloseTo(0.84, 1);
    expect(thrown(tyre(55))).toBeCloseTo(1.32, 1);
    expect(thrown(tyre(35, { water: 3 }))).toBeCloseTo(11, 0);
    expect(thrown(tyre(55, { water: 3 }))).toBeCloseTo(17, 0);
    expect(thrown(pair(55))).toBeCloseTo((2 * 0.28 * thrown(tyre(55))) / 0.215, 3);
  });

  it('goes by the layer of water in the settings, the one that also slows the wheels down', () => {
    const { water } = PHYSICS;
    const [layer, usual] = [water.layer, thrown(tyre(55))];
    try {
      water.layer = 2 * layer;
      expect(thrown(tyre(55))).toBeCloseTo(2 * usual, 5);
    } finally { water.layer = layer; }
  });

  it('is nothing on a dry road, on gravel, in the air and at rest', () => {
    for (const t of [tyre(60, { wet: 0 }), tyre(60, { surface: 'gravel' }), tyre(60, { touching: false }), tyre(0)]) {
      expect(thrown(t)).toBe(0);
      expect(mist(t) + sheets(t)).toBe(0);
    }
  });

  it('becomes mist from 20 mph on, sooner behind a truck, and more with speed and water', () => {
    expect(mist(tyre(18))).toBe(0);
    expect(mist(pair(20))).toBeGreaterThan(0);
    expect(mist(tyre(35))).toBeGreaterThan(0.2);
    expect(mist(tyre(55))).toBeCloseTo(1, 0.8);
    expect(mist(pair(55))).toBeGreaterThan(1.5 * mist(tyre(55)));
    expect(mist(tyre(55, { water: 2 }))).toBeGreaterThan(1.5 * mist(tyre(55)));
    expect(mist(tyre(55, { wet: 0.3 }))).toBeLessThan(0.6 * mist(tyre(55)));
    const all = Array.from({ length: 90 }, (_, v) => mist(tyre(v)));
    for (let v = 1; v < 90; v++) expect(all[v]! >= all[v - 1]!, `${v} mph`).toBe(true);
  });

  it('flies aside in sheets only out of puddles', () => {
    expect(sheets(tyre(60))).toBe(0);
    expect(sheets(tyre(5, { water: 5 }))).toBe(0);
    expect(sheets(tyre(40, { water: 4 }))).toBeGreaterThan(0.9);
  });
});

const world = (quality: 'low' | 'high' = 'high') => ({
  scene: new THREE.Scene(), origin: new FloatingOrigin(), graphics: GRAPHICS[quality], conditions: { now: { wind: [2, -3] } },
  atmosphere: { sunDirection: new THREE.Vector3(0, 1, 0), sunlight: new THREE.Color(), skylight: new THREE.Color(1, 1, 1) },
}) as unknown as WorldContext;
/** Lets tyres roll towards +z for some seconds. */
const drive = (what: Spray | Sheets, tyres: TyreContact[], seconds: number, each: () => void = () => {}, dt = DT) => {
  const vehicle = { object: new THREE.Group(), tyres, bodies: [] } as unknown as Vehicle;
  for (let k = 0; k < Math.round(seconds / dt); k++) {
    for (const t of tyres) t.z += t.speed * dt;
    vehicle.object.position.z = tyres[0]!.z;
    what.update(vehicle, dt);
    each();
  }
};
const car = (mph: number, part: Partial<TyreContact> = {}) => [[0.8, 1.4], [-0.8, 1.4], [0.8, -1.4], [-0.8, -1.4]].map(([x, z]) => tyre(mph, { x: x!, z: z!, ...part }));

describe('the mist', () => {
  const born = (spray: Spray) => Array.from({ length: spray.ring.count }, (_, k) => [...spray.ring.data.subarray(k * 16, k * 16 + 16)]);

  it('draws nothing on a dry road, after its shader has been made ready', () => {
    const spray = new Spray(world());
    drive(spray, car(60, { wet: 0 }), 1);
    expect(spray.ring.made).toBe(0);
    expect(spray.mesh.visible).toBe(false);
  });

  it('comes up behind the tyres and is dragged along, slower than the car', () => {
    const spray = new Spray(world());
    drive(spray, car(55), 1);
    expect(spray.ring.made).toBeGreaterThan(40);
    for (const [x, y, , , , , push, seconds] of born(spray)) {
      expect(Math.abs(Math.abs(x!) - 0.8)).toBeLessThan(0.2);
      expect(y).toBeGreaterThan(0.05);
      expect(push).toBeGreaterThan(4);
      expect(push).toBeLessThan(55 / MPS_TO_MPH);
      expect(seconds).toBeLessThan(2);
    }
  });

  it.each(['low', 'high'] as const)('never replaces a puff that is still in the air, not even behind a truck in a puddle (%s)', (quality) => {
    const spray = new Spray(world(quality));
    const tyres = Array.from({ length: 10 }, (_, i) => pair(60, { x: i % 2 ? -1 : 1, z: -1.3 * Math.floor(i / 2), water: 3 }));
    let last = born(spray);
    drive(spray, tyres, 6, () => {
      const now = born(spray);
      const { time } = spray as unknown as { time: number };
      now.forEach((puff, k) => { if (last[k] && puff[3] !== last[k][3]) expect(last[k][3]! + last[k][7]!).toBeLessThanOrEqual(time + 1e-3); });
      last = now;
    });
    expect(spray.ring.count).toBeLessThanOrEqual(GRAPHICS[quality].wheelSpray);
  });

  it('is gone a few seconds after the car has stopped', () => {
    const spray = new Spray(world());
    const tyres = car(55);
    drive(spray, tyres, 1);
    expect(spray.mesh.visible).toBe(true);
    for (const t of tyres) t.speed = 0;
    drive(spray, tyres, 4);
    expect(spray.mesh.visible).toBe(false);
  });

  it('is gone at once when the player picks dry weather, and not on a road that dries by itself', () => {
    const [picked, dries] = [world(), world()].map((ctx) => {
      const [spray, tyres] = [new Spray(ctx), car(55)];
      drive(spray, tyres, 2);
      expect(spray.mesh.visible).toBe(true);
      for (const t of tyres) Object.assign(t, { wet: 0, water: 0 });
      return { ctx, spray, tyres };
    });
    picked!.ctx.conditions.jumps = 1;
    for (const { spray, tyres } of [picked!, dries!]) drive(spray, tyres, 2 * DT);
    expect(picked!.spray.mesh.visible).toBe(false);
    expect(dries!.spray.mesh.visible).toBe(true);
  });

  it('stays where it is on the map when the origin jumps', () => {
    const ctx = world();
    const spray = new Spray(ctx);
    drive(spray, car(55), 0.5);
    const before = born(spray).map((p) => ctx.origin.toMapZ(p[2]!));
    ctx.origin.focus(0, 5000, true);
    born(spray).forEach((p, k) => expect(ctx.origin.toMapZ(p[2]!)).toBeCloseTo(before[k]!, 1));
  });
});

describe('the sheets of water', () => {
  /** Where the first tyre was, from now back in steps of a sixtieth of a second: z, and how strong its sheets were. */
  const track = ({ mesh }: Sheets) => {
    const { track: { value }, latest } = mesh.material.uniforms as { track: { value: THREE.DataTexture }; latest: { value: THREE.Vector2 } };
    const { data, width } = value.image as { data: Float32Array; width: number };
    return Array.from({ length: width }, (_, k) => {
      const o = ((latest.value.x - k + width) % width) * 4;
      return { z: data[o + 2]!, strength: data[o + 3]! };
    });
  };

  it('are only there in a puddle, and for as long as the water flies after it', () => {
    const wings = new Sheets(world());
    const tyres = car(45);
    drive(wings, tyres, 0.5);
    expect(wings.mesh.visible).toBe(false);
    for (const t of tyres) t.water = 3;
    drive(wings, tyres, 0.3);
    expect(wings.mesh.visible).toBe(true);
    for (const t of tyres) t.water = 0;
    drive(wings, tyres, 0.4);
    expect(wings.mesh.visible).toBe(true);
    drive(wings, tyres, 0.5);
    expect(wings.mesh.visible).toBe(false);
  });

  it.each([1 / 144, 1 / 60, 1 / 24])('follow the way of the tyre in even steps, whatever the frame rate (%f s)', (dt) => {
    const wings = new Sheets(world());
    const tyres = car(45, { water: 3 });
    drive(wings, tyres, 2, () => {}, dt);
    const places = track(wings);
    const step = tyres[0]!.speed / 60;
    expect(tyres[0]!.z - places[0]!.z).toBeLessThan(2.6 * step);
    for (let k = 1; k < places.length; k++) expect(places[k - 1]!.z - places[k]!.z, `step ${k}`).toBeCloseTo(step, 2);
  });

  it('number the places that water flies off from, on and on, so that no moment looks like one before', () => {
    const wings = new Sheets(world());
    const tyres = car(45, { water: 3 });
    const { latest: { value: latest } } = wings.mesh.material.uniforms as unknown as { latest: { value: THREE.Vector3 } };
    drive(wings, tyres, 0.5);
    let before = latest.clone();
    drive(wings, tyres, 3, () => {
      const steps = (latest.x - before.x + 40) % 40;
      expect(latest.z - before.z).toBe(steps); // one number for each new place in the row, also when the row begins again
      before = latest.clone();
    });
    expect(latest.z).toBeGreaterThan(200);
  });

  it('are as many as the settings say, and weaker at the wheels that run in the track of the front ones', () => {
    for (const quality of ['low', 'high'] as const) {
      const wings = new Sheets(world(quality));
      drive(wings, car(45, { water: 3 }), 1);
      // one fan for each tyre, and none on its inner side: that is one piece for each place, tyre and throw
      expect(wings.mesh.geometry.instanceCount).toBe(4 * 38 * GRAPHICS[quality].puddleSpray);
      const { track: { value: { image } } } = wings.mesh.material.uniforms as unknown as { track: { value: { image: { data: Float32Array; width: number } } } };
      const [front, , rear] = [0, 1, 2, 3].map((i) => image.data[(i * image.width + 5) * 4 + 3]!) as [number, number, number, number];
      expect(front).toBeGreaterThan(0.9);
      expect(rear).toBeGreaterThan(0.3);
      expect(rear).toBeLessThan(0.8 * front);
    }
  });

  it('begin and end where the puddle does', () => {
    const wings = new Sheets(world());
    const tyres = car(45);
    drive(wings, tyres, 0.4);
    for (const t of tyres) t.water = 3;
    drive(wings, tyres, 0.2);
    const [wet, dry] = [track(wings).slice(1, 10), track(wings).slice(14, 30)];
    expect(Math.min(...wet.map(({ strength }) => strength))).toBeGreaterThan(0.5);
    expect(Math.max(...dry.map(({ strength }) => strength))).toBe(0);
  });

  it('do not reach from one place to another when the vehicle is put down somewhere else, and stay put when the origin jumps', () => {
    const ctx = world();
    const wings = new Sheets(ctx);
    const tyres = car(45, { water: 3 });
    drive(wings, tyres, 1);
    const before = track(wings).map(({ z }) => ctx.origin.toMapZ(z));
    ctx.origin.focus(0, 4000, true);
    track(wings).forEach(({ z }, k) => expect(ctx.origin.toMapZ(z)).toBeCloseTo(before[k]!, 1));
    wings.jump();
    for (const t of tyres) t.z += 900;
    drive(wings, tyres, 0.05);
    const all = track(wings).map(({ z }) => z);
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(3);
  });
});

describe('the picture of torn water', () => {
  const { image: { data, width, height } } = makeSplashes();
  const wide = width / PIECES;
  /** One stage of one piece, row by row: 0 for the threads and 1 for the drops. */
  const stage = (piece: number, which: number) => Array.from({ length: height }, (_, y) => Array.from({ length: wide }, (_, x) => data![(y * width + piece * wide + x) * 2 + which]! / 255));
  const pieces = Array.from({ length: PIECES }, (_, k) => k);

  it.each(pieces)('piece %i has gaps between its threads and its drops, and nothing at its rim, where one would see a square', (piece) => {
    for (const [which, least, most] of [[0, 0.1, 0.5], [1, 0.01, 0.12]] as const) {
      const rows = stage(piece, which);
      const covered = rows.flat().filter((v) => v > 0.3).length / (wide * height);
      expect(covered).toBeGreaterThan(least);
      expect(covered).toBeLessThan(most);
      const rim = [...rows[0]!, ...rows.at(-1)!, ...rows.flatMap((row) => [row[0]!, row.at(-1)!])];
      expect(Math.max(...rim)).toBeLessThan(0.02);
    }
  });

  it('shows threads that are drawn out along the flight', () => {
    for (const piece of pieces) {
      const rows = stage(piece, 0);
      let [along, across] = [0, 0];
      for (let y = 1; y < height; y++) for (let x = 1; x < wide; x++) {
        along += Math.abs(rows[y]![x]! - rows[y - 1]![x]!);
        across += Math.abs(rows[y]![x]! - rows[y]![x - 1]!);
      }
      expect(across).toBeGreaterThan(2.5 * along);
    }
  });

  it('is another one for each piece', () => {
    for (const a of pieces) for (const b of pieces) {
      if (a >= b) continue;
      const [one, other] = [stage(a, 0).flat(), stage(b, 0).flat()];
      const [both, either] = [one.filter((v, k) => v > 0.3 && other[k]! > 0.3).length, one.filter((v, k) => v > 0.3 || other[k]! > 0.3).length];
      expect(both / either).toBeLessThan(0.45);
    }
  });
});
