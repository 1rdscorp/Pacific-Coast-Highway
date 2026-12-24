import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { FloatingOrigin } from '../../src/core/origin';
import { Dust } from '../../src/effects/Dust';
import { RecordRing } from '../../src/effects/RecordRing';
import { SkidMarks } from '../../src/effects/SkidMarks';
import { TyreEffects } from '../../src/effects/TyreEffects';
import { dustAmount, markStrength, smokeAmount } from '../../src/effects/tyreRules';
import type { Surface } from '../../src/map/types';
import type { TyreContact, Vehicle } from '../../src/vehicles/Vehicle';
import type { WorldContext } from '../../src/world/context';

const DT = 1 / 60;
const SURFACES: Surface[] = ['asphalt', 'concrete', 'gravel', 'grass', 'dirt', 'sand', 'rock', 'water'];

const world = (quality: 'low' | 'high' = 'high'): WorldContext => ({
  scene: new THREE.Scene(), origin: new FloatingOrigin(), graphics: GRAPHICS[quality],
  atmosphere: { sunDirection: new THREE.Vector3(0, 1, 0), sunlight: new THREE.Color(4, 4, 4), skylight: new THREE.Color(0.5, 0.5, 0.5) },
}) as unknown as WorldContext;

const tyre = (part: Partial<TyreContact> = {}): TyreContact =>
  ({ touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: 0.215, load: 4000, speed: 20, slide: 0, ...part });

const vehicle = (tyres: TyreContact[]): Vehicle => ({ object: new THREE.Group(), tyres, bodies: [] }) as unknown as Vehicle;

/** Rolls tyres along z for some seconds at their own speed. `each` may change them and is called before every frame. */
function roll(tyres: TyreContact[], seconds: number, show: () => void, each: (time: number) => void = () => {}): void {
  for (let k = 0; k < Math.round(seconds / DT); k++) {
    each(k * DT);
    for (const t of tyres) t.z += t.speed * DT;
    show();
  }
}

/** Everything that is drawn, as numbers in local coordinates. */
interface Piece { from: number[]; to: number[]; length: number; start: number; end: number }
function pieces(marks: SkidMarks): Piece[] {
  const { ring } = marks;
  return Array.from({ length: ring.count }, (_, k) => {
    const o = ring.at(ring.made - ring.count + k);
    const [from, to] = [[...ring.data.slice(o, o + 3)], [...ring.data.slice(o + 4, o + 7)]];
    const length = Math.hypot(to[0]! - from[0]!, to[1]! - from[1]!, to[2]! - from[2]!);
    return { from, to, length, start: ring.data[o + 3]!, end: ring.data[o + 7]! };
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

  it('raises dust from loose ground only, more with speed and with sliding', () => {
    for (const surface of ['asphalt', 'concrete', 'rock', 'water'] as const) expect(dustAmount(tyre({ surface, slide: 20 }))).toBe(0);
    const gravel = (speed: number, slide = 0) => dustAmount(tyre({ surface: 'gravel', speed, slide }));
    expect(gravel(20)).toBeCloseTo(1, 1);
    expect(gravel(10)).toBeLessThan(0.5 * gravel(20));
    expect(gravel(10, 10)).toBeGreaterThan(2 * gravel(10));
    expect(dustAmount(tyre({ surface: 'grass' }))).toBeLessThan(0.3 * gravel(20));
    expect(dustAmount(tyre({ surface: 'gravel', touching: false }))).toBe(0);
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
