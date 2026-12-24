import { describe, expect, it } from 'vitest';
import { features, loadRoad } from './helpers';

describe('Big Sur road', () => {
  it('is one continuous road of about 23.6 km with evenly spaced stations', async () => {
    const r = await loadRoad();
    expect(r.length).toBeGreaterThan(23000);
    expect(r.length).toBeLessThan(24500);
    for (let i = 1; i < r.count; i++) {
      const step = Math.hypot(r.ch.x[i]! - r.ch.x[i - 1]!, r.ch.z[i]! - r.ch.z[i - 1]!);
      expect(Math.abs(step - r.spacing)).toBeLessThan(0.02);
    }
  });

  it('runs north to south with real-world grades, bends and heights', async () => {
    const r = await loadRoad();
    expect(r.ch.z[r.count - 1]! - r.ch.z[0]!).toBeGreaterThan(18000); // +z is south
    let steepest = 0;
    let tightest = Infinity;
    let high = 0;
    for (let s = 0; s <= r.length; s += 1) {
      const p = r.at(s);
      steepest = Math.max(steepest, Math.abs(p.grade));
      if (s > 20 && s < r.length - 20) tightest = Math.min(tightest, 1 / Math.max(Math.abs(p.curvature), 1e-9));
      high = Math.max(high, p.y);
      expect(p.y).toBeGreaterThan(8);
    }
    expect(steepest).toBeLessThan(0.1);
    expect(tightest).toBeGreaterThan(35);
    expect(tightest).toBeLessThan(80);
    expect(high).toBeGreaterThan(150); // Hurricane Point
    expect(high).toBeLessThan(185);
  });

  it('locate() is the inverse of offset()', async () => {
    const r = await loadRoad();
    for (let s = 40; s < r.length - 40; s += 173.3) {
      for (const d of [-7, -1.75, 0, 1.75, 7]) {
        const p = r.offset(s, d);
        const q = r.locate(p.x, p.z)!;
        expect(q).not.toBeNull();
        expect(Math.abs(q.s - s)).toBeLessThan(0.1);
        expect(Math.abs(q.d - d)).toBeLessThan(0.05);
      }
    }
    expect(r.locate(-9000, 9000)).toBeNull();
  });

  it('nearest() finds the closest point however far away the car is', async () => {
    const r = await loadRoad();
    for (let k = 0; k < 120; k++) {
      // up to 3 km either side of the road, for example out at the lighthouse
      const p = r.offset((k + 0.5) * (r.length / 120), ((k * 7919) % 6000) - 3000);
      let best = Infinity;
      for (let s = 0; s <= r.length; s += 0.5) {
        const q = r.at(s);
        best = Math.min(best, Math.hypot(q.x - p.x, q.z - p.z));
      }
      expect(r.nearest(p.x, p.z).distance, `point ${k}`).toBeLessThan(best + 0.05);
    }
  });

  it('has a smooth surface: no steps between neighbouring points', async () => {
    const r = await loadRoad();
    for (let s = 10; s < r.length - 10; s += 0.5) {
      for (const d of [-3.5, -1.7, 1.7, 3.5]) {
        expect(Math.abs(r.height(s + 0.5, d) - r.height(s, d))).toBeLessThan(0.09);
      }
    }
  });

  it('passes the landmarks in the right order, north to south', async () => {
    const order = features().landmarks.map((l) => l.id);
    expect(order).toEqual(['garrapata', 'garrapata-creek', 'rocky-creek', 'bixby', 'hurricane-point', 'little-sur', 'point-sur']);
  });

  it('has bridges close to their published lengths', () => {
    const len = Object.fromEntries(features().bridges.map((b) => [b.id, b.s1 - b.s0]));
    expect(Math.abs(len['bixby-creek']! - 218)).toBeLessThan(12); // 714 ft
    expect(Math.abs(len['rocky-creek']! - 151)).toBeLessThan(12); // 497 ft
    expect(Math.abs(len['garrapata-creek']! - 87)).toBeLessThan(12); // 285 ft
  });
});
