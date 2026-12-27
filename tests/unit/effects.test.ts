import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { FloatingOrigin } from '../../src/core/origin';
import { Dust } from '../../src/effects/Dust';
import { makeDustMaterial, showBodies } from '../../src/effects/dustShader';
import { RecordRing } from '../../src/effects/RecordRing';
import { SkidMarks } from '../../src/effects/SkidMarks';
import { TrafficWheels } from '../../src/effects/TrafficWheels';
import { TyreEffects } from '../../src/effects/TyreEffects';
import type { TrafficVehicle } from '../../src/traffic/types';
import { brakeSmoke, dustAmount, markStrength, smokeAmount } from '../../src/effects/tyreRules';
import type { Surface } from '../../src/map/types';
import { tractorParts, trailerParts } from '../../src/vehicles/truckShape';
import type { TyreContact, Vehicle } from '../../src/vehicles/Vehicle';
import type { WorldContext } from '../../src/world/context';

const DT = 1 / 60;
const SURFACES: Surface[] = ['asphalt', 'concrete', 'gravel', 'grass', 'dirt', 'sand', 'rock', 'water'];

const world = (quality: 'low' | 'high' = 'high'): WorldContext => ({
  scene: new THREE.Scene(), origin: new FloatingOrigin(), graphics: GRAPHICS[quality], conditions: new Conditions(),
  atmosphere: { sunDirection: new THREE.Vector3(0, 1, 0), sunlight: new THREE.Color(4, 4, 4), skylight: new THREE.Color(0.5, 0.5, 0.5) },
}) as unknown as WorldContext;

const tyre = (part: Partial<TyreContact> = {}): TyreContact =>
  ({ touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: 0.215, load: 4000, speed: 20, slide: 0, ...part });

/** Two truck tyres side by side that roll or slide along z, carrying what a full trailer puts on them. */
const pair = (part: Partial<TyreContact> = {}): TyreContact =>
  tyre({ dual: 0.34, left: { x: 1, y: 0, z: 0 }, width: 0.28, load: 38000, heat: 200, ...part });

const vehicle = (tyres: TyreContact[]): Vehicle => ({ object: new THREE.Group(), tyres, rolling: tyres, bodies: [] }) as unknown as Vehicle;

/** Rolls tyres along z for some seconds at their own speed. `each` may change them and is called before every frame. */
function roll(tyres: TyreContact[], seconds: number, show: () => void, each: (time: number) => void = () => {}): void {
  for (let k = 0; k < Math.round(seconds / DT); k++) {
    each(k * DT);
    for (const t of tyres) t.z += t.speed * DT;
    show();
  }
}

/** Everything that is drawn, as numbers in local coordinates. */
interface Piece { from: number[]; to: number[]; length: number; start: number; end: number; width: number }
function pieces(marks: SkidMarks): Piece[] {
  const { ring } = marks;
  return Array.from({ length: ring.count }, (_, k) => {
    const o = ring.at(ring.made - ring.count + k);
    const [from, to] = [[...ring.data.slice(o, o + 3)], [...ring.data.slice(o + 4, o + 7)]];
    const length = Math.hypot(to[0]! - from[0]!, to[1]! - from[1]!, to[2]! - from[2]!);
    return { from, to, length, start: ring.data[o + 3]!, end: ring.data[o + 7]!, width: 2 * Math.hypot(...ring.data.slice(o + 12, o + 15)) };
  });
}

describe('ring of records', () => {
  it('replaces the oldest once it is full', () => {
    const ring = new RecordRing(8, 4);
    for (let k = 0; k < 20; k++) ring.data[ring.at(ring.add())] = k;
    expect(ring.count).toBe(8);
    expect([11, 12, 19, 20].map((r) => ring.has(r))).toEqual([false, true, true, false]);
    expect([...ring.data].filter((_, k) => k % 4 === 0).sort((a, b) => a - b)).toEqual([12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it('sends only what has changed, in two parts if that goes past the end', () => {
    const ring = new RecordRing(8, 4);
    const { data: buffer } = ring.attribute(0);
    const sent = (...records: number[]) => {
      for (const r of records) ring.changed(r);
      ring.send();
      return buffer.updateRanges.map((r) => [r.start, r.count]);
    };
    for (let k = 0; k < 10; k++) ring.add();
    expect(sent(6, 9)).toEqual([[24, 8], [0, 8]]);
    expect(sent(5)).toEqual([[20, 12], [0, 8]]); // not uploaded yet, so the earlier changes are still waiting
    buffer.onUploadCallback();
    expect(sent(3)).toEqual([[12, 4]]);
    buffer.onUploadCallback();
    expect(sent(2, 9)).toEqual([]); // no ranges at all: everything
  });
});

describe('how much a tyre does to the ground', () => {
  it('is nothing at all while it rolls or takes an ordinary bend', () => {
    for (const surface of SURFACES) {
      for (const speed of [2, 15, 40]) {
        for (const slide of [0, 0.1, 0.5]) {
          for (const load of [1000, 4000, 25000]) {
            const t = tyre({ surface, speed, slide, load });
            expect(markStrength(t)).toBeLessThan(0.001);
            expect(smokeAmount(t)).toBe(0);
          }
        }
      }
    }
  });

  it('marks asphalt faintly with ABS and near the limit in bends, clearly with a locked wheel', () => {
    for (const speed of [14, 20, 28]) {
      const abs = [0.05, 0.08, 0.12, 0.19].map((share) => markStrength(tyre({ speed, slide: share * speed, load: 5500 })));
      expect(Math.max(...abs)).toBeLessThan(0.5);
      expect(Math.max(...abs)).toBeGreaterThan(0.25);
      expect(abs[0]).toBeLessThan(0.1);
      const bend = markStrength(tyre({ speed, slide: 0.1 * speed, load: 6000 }));
      expect(bend).toBeGreaterThan(0.08);
      expect(bend).toBeLessThan(0.35);
      expect(markStrength(tyre({ speed, slide: speed, load: 3200 }))).toBeGreaterThan(0.75);
    }
  });

  it('marks darker with more load and more sliding, and nothing in the air or on water', () => {
    const locked = (load: number, slide = 10) => markStrength(tyre({ speed: 10, slide, load }));
    expect(locked(4000)).toBeGreaterThan(locked(2000));
    expect(locked(4000)).toBeGreaterThan(locked(4000, 4));
    expect(markStrength(tyre({ touching: false, slide: 20 }))).toBe(0);
    expect(markStrength(tyre({ surface: 'water', slide: 20 }))).toBe(0);
  });

  it('leaves neither rubber nor smoke nor dust on wet ground, and on damp ground less of them; but it digs ruts into mud', () => {
    const locked = { speed: 25, slide: 25 };
    for (const what of [markStrength, smokeAmount]) {
      expect(what(tyre({ ...locked, wet: 0 }))).toBe(what(tyre(locked)));
      expect(what(tyre({ ...locked, wet: 0.5 }))).toBeCloseTo(what(tyre(locked)) / 2, 6);
      expect(what(tyre({ ...locked, wet: 1 }))).toBe(0);
    }
    expect(dustAmount(tyre({ surface: 'gravel', wet: 1 }))).toBe(0);
    expect(dustAmount(tyre({ surface: 'gravel', wet: 0.5 }))).toBeLessThan(0.6 * dustAmount(tyre({ surface: 'gravel' })));
    expect(markStrength(tyre({ ...locked, surface: 'dirt', wet: 1 }))).toBe(markStrength(tyre({ ...locked, surface: 'dirt' })));
    expect(brakeSmoke(pair({ heat: 800, wet: 1 }))).toBe(brakeSmoke(pair({ heat: 800 })));
  });

  it('raises dust from loose ground only, more with speed and with sliding', () => {
    for (const surface of ['asphalt', 'concrete', 'rock', 'water'] as const) expect(dustAmount(tyre({ surface, slide: 20 }))).toBe(0);
    const gravel = (speed: number, slide = 0) => dustAmount(tyre({ surface: 'gravel', speed, slide }));
    expect(gravel(20)).toBeCloseTo(1, 1);
    expect(gravel(10)).toBeLessThan(0.5 * gravel(20));
    expect(gravel(10, 10)).toBeGreaterThan(2 * gravel(10));
    expect(dustAmount(tyre({ surface: 'grass' }))).toBeLessThan(0.3 * gravel(20));
    expect(dustAmount(tyre({ surface: 'gravel', touching: false }))).toBe(0);
  });

  it('marks the road no darker with a heavy truck on it than with a car, and shares the load of a pair', () => {
    const locked = (t: TyreContact) => markStrength({ ...t, slide: t.speed });
    expect(locked(pair())).toBeGreaterThan(0.9);
    const abs = markStrength(pair({ slide: 0.12 * 20 })); // as ABS lets it slide
    expect(abs).toBeGreaterThan(0.2);
    expect(abs).toBeLessThan(0.55);
    expect(markStrength(pair({ slide: 2, load: 9000 }))).toBeCloseTo(markStrength(tyre({ slide: 2, load: 4500, width: 0.28 })), 5);
  });

  it('has a brake that smokes a little from 600 degrees on and much more beyond 750', () => {
    const at = (heat?: number) => brakeSmoke(pair(heat === undefined ? {} : { heat }));
    expect([at(100), at(450), at(600)]).toEqual([0, 0, 0]);
    expect(at(650)).toBeGreaterThan(0.1); // enough for a wisp
    expect(at(700)).toBeLessThan(0.4);
    expect(at(850)).toBeGreaterThan(2 * at(700));
    expect(at(1200)).toBe(1);
    expect(brakeSmoke(tyre())).toBe(0); // a car says nothing about its brakes
    expect(brakeSmoke(pair({ heat: 900, touching: false }))).toBe(0);
  });

  it('smokes only when it slides hard on hard ground', () => {
    expect(smokeAmount(tyre({ slide: 4 }))).toBe(0);
    expect(smokeAmount(tyre({ slide: 20 }))).toBeGreaterThan(0.8);
    expect(smokeAmount(tyre({ slide: 20, surface: 'gravel' }))).toBe(0);
  });
});

describe('tyre marks', () => {
  it('draw nothing while the car rolls cleanly', () => {
    const marks = new SkidMarks(world());
    const tyres = [tyre(), tyre({ x: 1.6 })];
    roll(tyres, 20, () => marks.update(tyres), (time) => { for (const t of tyres) t.slide = 0.25 + 0.25 * Math.sin(9 * time); });
    expect(marks.ring.made).toBe(0);
    const anywhere = new THREE.Frustum();
    for (let k = 0; k < 3; k++) marks.mesh.intersectsFrustum(anywhere);
    expect(marks.mesh.intersectsFrustum(anywhere)).toBe(false);
  });

  it('get the graphics card ready with a piece of no size, before the first real one', () => {
    const marks = new SkidMarks(world());
    marks.lift(); // the game does so when it puts the car on the road
    const seen = Array.from({ length: 6 }, () => marks.mesh.intersectsFrustum(new THREE.Frustum()));
    expect(seen).toEqual([true, true, true, false, false, false]);
    expect(marks.mesh.geometry.instanceCount).toBe(1);
    expect(marks.ring.data.slice(0, marks.ring.stride).every((v) => v === 0)).toBe(true);
  });

  it('are chains without gaps that swell from nothing and fade to nothing', () => {
    const marks = new SkidMarks(world());
    const t = tyre();
    roll([t], 2, () => marks.update([t]), (time) => { t.slide = time > 0.2 && time < 1.2 ? 20 : 0; });
    const all = pieces(marks);
    expect(all.length).toBeGreaterThan(30);
    expect(all[0]!.start).toBe(0);
    expect(all.at(-1)!.end).toBeCloseTo(0, 5);
    expect(Math.max(...all.map((p) => p.end))).toBeGreaterThan(0.85);
    for (let k = 1; k < all.length; k++) {
      expect(all[k]!.from).toEqual(all[k - 1]!.to);
      expect(all[k]!.start).toBe(all[k - 1]!.end);
      expect(Math.abs(all[k]!.end - all[k]!.start)).toBeLessThan(0.01 + 3 * all[k]!.length); // softly
    }
    const metres = all.at(-1)!.to[2]! - all[0]!.from[2]!;
    expect(metres).toBeGreaterThan(19);
    expect(metres).toBeLessThan(23);
  });

  it('never join two places: after a jump, a flight, or a move nobody announced', () => {
    const marks = new SkidMarks(world());
    const t = tyre({ slide: 20 });
    const skid = () => roll([t], 0.5, () => marks.update([t]));
    skid();
    t.x += 300; // told
    marks.lift();
    skid();
    t.touching = false; // over a crest
    roll([t], 0.3, () => marks.update([t]));
    t.touching = true;
    skid();
    t.x += 12; // not told
    skid();
    const all = pieces(marks);
    expect(Math.max(...all.map((p) => p.length))).toBeLessThan(0.7); // one frame at 20 m/s, and a little
    expect(all.filter((p) => p.start === 0 && p.length > 0.01).length).toBe(4);
    expect(all.filter((p) => p.end === 0).length).toBeGreaterThanOrEqual(3); // the last one is still being drawn
  });

  it('change from rubber to ruts where the ground changes', () => {
    const marks = new SkidMarks(world());
    const t = tyre({ slide: 20 });
    roll([t], 1, () => marks.update([t]), () => { t.surface = t.z > 10 ? 'gravel' : 'asphalt'; });
    for (const p of pieces(marks)) {
      if (p.to[2]! < 9.5) expect(p.end).toBeGreaterThanOrEqual(0);
      if (p.from[2]! > 11) expect(p.end).toBeLessThan(0);
      expect(p.start * p.end).toBeGreaterThanOrEqual(0); // no piece is both
    }
  });

  it('are interrupted and faint when ABS lets the wheels go again and again', () => {
    const marks = new SkidMarks(world());
    const t = tyre({ load: 5500, speed: 22 });
    // short bursts, as measured on the sedan: 0.9 m/s on average, 4 at most
    roll([t], 2, () => marks.update([t]), (time) => { t.slide = 4 * Math.max(0, Math.sin(2 * Math.PI * 6.5 * time)) ** 3; });
    const strengths = pieces(marks).map((p) => p.end);
    expect(Math.max(...strengths)).toBeLessThan(0.4);
    expect(Math.max(...strengths)).toBeGreaterThan(0.12);
    expect(strengths.filter((v) => v < 0.02).length).toBeGreaterThan(8); // the gaps
  });

  it('take no more memory on a long drive and keep the newest', () => {
    const marks = new SkidMarks(world(), 160);
    const tyres = Array.from({ length: 18 }, (_, k) => tyre({ x: k, slide: 20 }));
    const { data } = marks.ring;
    roll(tyres, 60, () => marks.update(tyres));
    expect(marks.ring.data).toBe(data);
    expect(marks.ring.count).toBe(160);
    expect(marks.ring.made).toBeGreaterThan(10000);
    const all = pieces(marks);
    expect(Math.min(...all.map((p) => p.from[2]!))).toBeGreaterThan(tyres[0]!.z - 8);
    expect(Math.max(...all.map((p) => p.length))).toBeLessThan(0.7);
  });

  it('stay where they are on the map when the origin jumps, even in the middle of one', () => {
    const ctx = world();
    const marks = new SkidMarks(ctx);
    const t = tyre({ slide: 20, z: 1090 });
    roll([t], 2, () => marks.update([t]), () => ctx.origin.focus(t.x, t.z));
    expect(ctx.origin.z).toBe(1024);
    const all = pieces(marks);
    expect(ctx.origin.toMapZ(all[0]!.from[2]!)).toBeCloseTo(1090 + 20 * DT, 2);
    expect(ctx.origin.toMapZ(all.at(-1)!.to[2]!)).toBeCloseTo(t.z, 2);
    expect(Math.max(...all.map((p) => p.length))).toBeLessThan(0.7);
  });

  it('are only drawn when one of them is in view', () => {
    const ctx = world();
    const marks = new SkidMarks(ctx);
    const t = tyre({ slide: 20, z: -30 });
    roll([t], 1, () => marks.update([t]));
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
    const sees = (x: number, y: number, z: number) => {
      camera.position.set(0, 2, 0);
      camera.lookAt(x, y, z);
      camera.updateMatrixWorld();
      return marks.mesh.intersectsFrustum(new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)));
    };
    for (let k = 0; k < 3; k++) sees(0, 0, 20); // the frames in which the graphics card gets ready
    expect(sees(0, 0, -20)).toBe(true);
    expect(sees(0, 0, 20)).toBe(false);
  });
});

describe('marks of a truck', () => {
  const strongest = (all: Piece[]) => Math.max(...all.map((p) => p.end));

  it('are two parallel lines behind a pair of tyres, with the road showing between them', () => {
    const marks = new SkidMarks(world());
    const t = pair({ x: 1, slide: 20 });
    roll([t], 1.5, () => marks.update([t]));
    const all = pieces(marks).filter((p) => p.length > 0.1);
    const lines = [0.83, 1.17].map((x) => all.filter((p) => Math.abs(p.from[0]! - x) < 1e-4));
    expect(lines[0]!.length).toBeGreaterThan(40);
    expect(lines[0]!.length + lines[1]!.length).toBe(all.length);
    for (const line of lines) expect(strongest(line)).toBeGreaterThan(0.9);
    for (const p of all) expect(p.width).toBeLessThan(0.3);
  });

  it('stay side by side as seen from the axle when the wheels slide away sideways, and end at the same time', () => {
    const marks = new SkidMarks(world());
    // the wheel points 60 degrees away from where it goes, as in a jackknife
    const left = { x: Math.cos(Math.PI / 3), y: 0, z: Math.sin(Math.PI / 3) };
    const t = pair({ slide: 20, left });
    roll([t], 1, () => marks.update([t]));
    const all = pieces(marks).filter((p) => p.length > 0.1);
    const apart = 0.34 * Math.cos(Math.PI / 3); // across the way they go
    for (const p of all) expect(Math.abs(Math.abs(p.from[0]!) - apart / 2)).toBeLessThan(1e-4);
    t.slide = 0;
    roll([t], 1, () => marks.update([t]));
    const made = marks.ring.made;
    roll([t], 1, () => marks.update([t]));
    expect(marks.ring.made).toBe(made);
  });

  it('get no darker when a third wheel slides over them, but a wheel leaves its own where the ones in front rolled', () => {
    const marks = new SkidMarks(world());
    const line = [0, 1.3, 2.6, 12, 13.3].map((back) => pair({ z: -back, slide: 0 }));
    roll(line, 4, () => marks.update(line), (time) => { for (const t of line) t.slide = time > 0.2 ? 20 : 0; });
    /** How much light is left where so many marks lie on top of each other, `z` metres along. */
    const left = (z: number) => pieces(marks).filter((p) => p.from[0]! > 0 && p.from[2]! <= z && p.to[2]! > z).reduce((light, p) => light * (1 - 0.6 * p.end), 1);
    for (const z of [30, 40, 50, 60]) {
      expect(left(z), `dark at ${z} m`).toBeLessThan(0.25);
      expect(left(z), `not black at ${z} m`).toBeGreaterThan(0.12);
    }
    // the last wheels began to slide at -9 m; those ahead of them were already past the first few metres
    expect(left(-6)).toBeLessThan(0.5);
  });

  it('of two emergency stops on 18 locked wheels fit into the ring', () => {
    const marks = new SkidMarks(world());
    const at = [6, 0.7, -0.7, -10.9, -12.2];
    const wheels = at.flatMap((z, k) => [1, -1].map((x) => (k ? pair({ x, z }) : tyre({ x, z, width: 0.28, load: 25000 }))));
    for (let stop = 0; stop < 2; stop++) {
      // from 55 mph with 0.5 g
      roll(wheels, 5, () => marks.update(wheels), (time) => { for (const t of wheels) t.speed = t.slide = Math.max(0, 24.6 - 4.9 * time); });
      for (const t of wheels) [t.z, t.slide] = [t.z + 200, 0];
      marks.lift();
    }
    expect(marks.ring.made).toBeGreaterThan(3000);
    expect(marks.ring.made).toBeLessThan((marks.ring.capacity * 14) / 16); // the two oldest stretches of the ring fade
  });
});

describe('dust', () => {
  /** When each puff that is still remembered was born, and how long it lasts. */
  const puffs = (dust: Dust) => Array.from({ length: dust.ring.count }, (_, k) => {
    const record = dust.ring.made - dust.ring.count + k;
    const o = dust.ring.at(record);
    return { record, born: dust.ring.data[o + 3]!, dies: dust.ring.data[o + 3]! + dust.ring.data[o + 7]!, opacity: dust.ring.data[o + 10]! };
  });

  it('gets the graphics card ready with a puff that is over already, before the first real one', () => {
    const dust = new Dust(world());
    expect(dust.mesh.visible).toBe(true);
    expect(dust.mesh.geometry.instanceCount).toBe(1);
    const [born, lasts] = [dust.ring.data[3]!, dust.ring.data[7]!];
    expect(born + lasts).toBeLessThan(0);
    const tyres = [tyre()];
    roll(tyres, 0.1, () => dust.update(vehicle(tyres), DT));
    expect(dust.mesh.visible).toBe(false);
  });

  it('is seen by every camera, those in the mirrors too', () => {
    expect(new Dust(world()).mesh.layers.test(new THREE.Layers())).toBe(true);
  });

  it('does not rise from asphalt, however long the drive', () => {
    const dust = new Dust(world());
    const v = vehicle([tyre(), tyre({ slide: 4 }), tyre({ surface: 'concrete', speed: 40 })]);
    roll(v.tyres as TyreContact[], 20, () => dust.update(v, DT));
    expect(dust.ring.made).toBe(0);
    expect(dust.mesh.visible).toBe(false);
  });

  it('comes up behind wheels on gravel, and only there', () => {
    const dust = new Dust(world());
    const v = vehicle([tyre({ x: -0.8 }), tyre({ x: 0.8, surface: 'gravel' })]);
    roll(v.tyres as TyreContact[], 1, () => dust.update(v, DT));
    expect(dust.ring.made).toBeGreaterThan(20);
    for (let k = 0; k < dust.ring.count; k++) {
      const [x, , z] = dust.ring.data.slice(k * 20, k * 20 + 3);
      expect(x).toBeCloseTo(0.8, 0);
      expect(z).toBeLessThan(v.tyres[1]!.z);
    }
  });

  it('never replaces a puff that is still in the air, not even with 18 tyres on Low', () => {
    const dust = new Dust(world('low'));
    const v = vehicle(Array.from({ length: 18 }, (_, k) => tyre({ x: k, surface: 'gravel', speed: 30, slide: 12, load: 25000 })));
    let time = 0;
    let before = new Map<number, number>();
    roll(v.tyres as TyreContact[], 12, () => {
      dust.update(v, DT);
      const now = puffs(dust);
      time = Math.max(time, ...now.map((p) => p.born));
      const kept = new Set(now.map((p) => p.record));
      for (const [record, dies] of before) if (!kept.has(record)) expect(dies).toBeLessThanOrEqual(time + 1e-4);
      before = new Map(now.map((p) => [p.record, p.dies]));
    });
    expect(dust.ring.count).toBe(GRAPHICS.low.dust);
    expect(Math.max(...puffs(dust).map((p) => p.opacity))).toBeLessThan(0.51);
  });

  it('clears away within a few seconds, and old puffs do not come back with the next cloud', () => {
    const dust = new Dust(world());
    const t = tyre({ surface: 'gravel' });
    const v = vehicle([t]);
    const time = () => dust.mesh.material.uniforms.time!.value as number;
    const drive = (seconds: number) => roll([t], seconds, () => dust.update(v, DT));
    for (let round = 0; round < 3; round++) {
      t.surface = 'gravel';
      drive(2);
      expect(dust.mesh.visible).toBe(true);
      for (const p of puffs(dust)) expect(p.born).toBeLessThanOrEqual(time() + 1e-3);
      t.surface = 'asphalt';
      drive(4);
      expect(dust.mesh.visible).toBe(false);
      expect(dust.ring.count).toBe(0);
    }
  });

  it('comes up behind both tyres of a pair, and is pushed away from the trailer, not from the tractor', () => {
    const dust = new Dust(world());
    // the trailer stands across the road and slides along x: its axle points along z, and its wheels are far to one side of the tractor
    const left = { x: 0, y: 0, z: 1 };
    const wheels = [pair({ x: 10, z: 1, left }), pair({ x: 10, z: -1, left })].map((t) => ({ ...t, surface: 'gravel' as const, speed: 10, slide: 10 }));
    const v = vehicle(wheels);
    for (let k = 0; k < 120; k++) {
      for (const t of wheels) t.x += t.speed * DT;
      dust.update(v, DT);
    }
    expect(dust.ring.count).toBeGreaterThan(40);
    const outwards = [0, 0];
    const behind = [0, 0];
    for (let k = 0; k < dust.ring.count; k++) {
      const [z, push] = [dust.ring.data[k * 20 + 2]!, dust.ring.data[k * 20 + 6]!];
      outwards[z > 0 ? 0 : 1]! += push * Math.sign(z);
      behind[Math.abs(z) > 1 ? 1 : 0]!++;
    }
    expect(Math.min(...outwards), 'on both sides').toBeGreaterThan(5);
    expect(Math.min(...behind), 'the inner and the outer tyre').toBeGreaterThan(10);
  });

  it('is thrown higher and rises faster behind a truck, whose tall back sucks it up', () => {
    const climbs = (t: TyreContact) => {
      const dust = new Dust(world());
      roll([t], 3, () => dust.update(vehicle([t]), DT));
      const mean = (part: number) => Array.from({ length: dust.ring.count }, (_, k) => dust.ring.data[k * 20 + part]!).reduce((sum, v) => sum + v, 0) / dust.ring.count;
      return { thrown: mean(5), rising: mean(19) };
    };
    const [car, truck] = [climbs(tyre({ surface: 'gravel' })), climbs(pair({ surface: 'gravel' }))];
    expect(truck.thrown).toBeGreaterThan(1.4 * car.thrown);
    expect(truck.rising).toBeGreaterThan(1.4 * car.rising);
  });

  it('is smoke of hot brakes at the wheels, standing or driving, and nothing from warm ones', () => {
    const run = (heat: number, speed: number, quality: 'low' | 'high' = 'high') => {
      const dust = new Dust(world(quality));
      const wheels = [1, -1].map((x) => pair({ x, heat, speed }));
      roll(wheels, 2, () => dust.update(vehicle(wheels), DT));
      return { dust, wheels };
    };
    expect(run(450, 0).dust.ring.made).toBe(0);
    expect(run(450, 20).dust.ring.made).toBe(0);
    const thin = run(660, 0).dust;
    const thick = run(950, 0).dust;
    expect(thin.ring.made).toBeGreaterThan(3);
    expect(thick.ring.made).toBeGreaterThan(2 * thin.ring.made);
    const most = (d: Dust) => Math.max(...puffs(d).map((p) => p.opacity));
    expect(most(thin)).toBeLessThan(0.5 * most(thick));
    expect(most(thick), 'subtle').toBeLessThan(0.25);
    // it comes out at the middle of the wheel, on the outside, and trails behind a truck on the move
    const { dust, wheels } = run(950, 20);
    expect(dust.ring.made).toBeGreaterThan(thick.ring.made);
    for (let k = 0; k < dust.ring.count; k++) {
      const [x, y, z, , , , ahead] = dust.ring.data.slice(k * 20, k * 20 + 7);
      expect(Math.abs(x!)).toBeGreaterThan(1.2);
      expect(y).toBeGreaterThan(0.45);
      expect(y).toBeLessThan(0.7);
      expect(z).toBeLessThan(wheels[0]!.z);
      expect(ahead).toBeGreaterThan(1); // taken along by the wind of the truck
      expect(ahead).toBeLessThan(20);
    }
  });

  it('on gravel with smoking brakes stays within its room on Low', () => {
    const dust = new Dust(world('low'));
    const wheels = Array.from({ length: 10 }, (_, k) => pair({ x: k % 2 ? -1 : 1, z: -k, surface: 'gravel', speed: 20, heat: 1000 }));
    roll(wheels, 8, () => dust.update(vehicle(wheels), DT));
    const all = puffs(dust);
    expect(all.length).toBe(GRAPHICS.low.dust);
    const now = Math.max(...all.map((p) => p.born));
    expect(all.filter((p) => p.dies > now).length, 'in the air').toBeGreaterThan(0.5 * GRAPHICS.low.dust);
    expect(Math.max(...all.map((p) => p.opacity))).toBeLessThan(0.51);
  });

  it('knows the outline of a car from above, and of a truck box by box', () => {
    const { uniforms } = makeDustMaterial(world());
    const body = (parts?: ReturnType<typeof tractorParts>) => ({ object: new THREE.Object3D(), width: 2, height: 3, length: 8, middle: new THREE.Vector3(0, 1, 0.5), ...(parts && { parts }) });
    const show = (...bodies: ReturnType<typeof body>[]) => {
      showBodies({ uniforms } as unknown as THREE.ShaderMaterial, bodies as unknown as Vehicle['bodies']);
      const { boxes, middles, halves } = uniforms as { boxes: { value: number }; middles: { value: THREE.Vector4[] }; halves: { value: THREE.Vector3[] } };
      return Array.from({ length: boxes.value }, (_, k) => ({ middle: middles.value[k]!, half: halves.value[k]! }));
    };
    const [car, ...more] = show(body());
    expect(more).toEqual([]);
    expect(car!.half.y).toBeGreaterThan(20); // from the ground up: no dust under a car
    expect([car!.half.x, car!.half.z, car!.middle.z]).toEqual([1, 4, 0.5]);
    const [tractor, trailer] = [tractorParts(), trailerParts('full')];
    const truck = show(body(tractor), body(trailer));
    expect(truck.length, 'all of them fit').toBe(tractor.length + trailer.length);
    expect(truck.map((b) => b.middle.w)).toEqual([...tractor.map(() => 0), ...trailer.map(() => 1)]);
  });

  it('is tyre smoke on asphalt, but only after sliding hard for a moment', () => {
    const dust = new Dust(world());
    const t = tyre({ slide: 20 });
    const v = vehicle([t]);
    roll([t], 0.1, () => dust.update(v, DT)); // a wheel that locks for a moment
    t.slide = 3;
    roll([t], 5, () => dust.update(v, DT)); // ABS
    expect(dust.ring.made).toBe(0);
    t.slide = 20;
    roll([t], 1.5, () => dust.update(v, DT));
    expect(dust.ring.made).toBeGreaterThan(10);
  });
});

describe('tyre effects', () => {
  it('stand still while the game is paused', () => {
    const effects = new TyreEffects(world());
    const v = vehicle([tyre({ surface: 'gravel', slide: 20 }), tyre({ slide: 20, x: 2 })]);
    roll(v.tyres as TyreContact[], 1, () => effects.update(v, DT));
    const made = [effects.marks.ring.made, effects.dust.ring.made];
    for (let k = 0; k < 300; k++) effects.update(v, 0);
    expect([effects.marks.ring.made, effects.dust.ring.made]).toEqual(made);
  });

  it('start afresh with another vehicle', () => {
    const effects = new TyreEffects(world());
    const [a, b] = [vehicle([tyre({ slide: 20 })]), vehicle([tyre({ slide: 20, x: 1.5 })])];
    roll(a.tyres as TyreContact[], 0.5, () => effects.update(a, DT));
    b.tyres[0]!.z = a.tyres[0]!.z;
    roll(b.tyres as TyreContact[], 0.5, () => effects.update(b, DT));
    for (const p of pieces(effects.marks)) expect(p.from[0]).toBeCloseTo(p.to[0]!, 5);
  });
});

describe('the wheels of other vehicles', () => {
  const other = (far: number, more: Partial<TrafficVehicle> = {}) => ({
    model: 'box-truck', position: new THREE.Vector3(0, 0, far), quaternion: new THREE.Quaternion(), speed: 20, presence: 1, ...more,
  }) as unknown as TrafficVehicle;

  it('raise spray near by on a wet road, the nearest ones only, behind their last axle on both sides', () => {
    const wheels = new TrafficWheels(2);
    const all = [other(60), other(20), other(200), other(-30), other(40)];
    expect(wheels.near(all, 0, 0, 0), 'not on a dry road').toHaveLength(0);
    const near = wheels.near(all, 0, 0, 1);
    expect(near.map(({ z }) => Math.round(z)).sort((a, b) => a - b)).toEqual([-32, -32, 18, 18]);
    expect(near.map(({ x, side }) => Math.sign(x) * side)).toEqual([1, 1, 1, 1]); // the left is +x
    expect(near[0]!.dual).toBeGreaterThan(0.2);
    expect(wheels.near([other(10, { quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.5) })], 0, 0, 1)[0]!.touching, 'not one that lies on its side').toBe(false);
  });

  it('go on where they were while others come and go', () => {
    const wheels = new TrafficWheels(2);
    const [a, b, c] = [other(20), other(40), other(60)];
    wheels.near([a, b, c], 0, 0, 1);
    const of = (v: TrafficVehicle) => wheels.near([a, b, c], 0, 0, 1).find(({ z }) => Math.abs(z - v.position.z) < 5)!;
    const wheel = of(b).wheel;
    wheel.owed = 0.77;
    a.position.z = 500; // it is gone, and the third one takes its place
    expect(of(b).wheel).toBe(wheel);
    expect(of(c).wheel).not.toBe(wheel);
    expect(of(c).wheel.touched, 'its water does not begin where that of the other one ended').toBe(false);
  });
});
