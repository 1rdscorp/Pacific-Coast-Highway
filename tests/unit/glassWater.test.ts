/** Rain on a windshield: how much of it there is, where the drops go, and what the wipers leave. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MPS_TO_MPH, random } from '../../src/core/math';
import { DROP, flow, GlassWater, hits, spread, WIPED, type Pull } from '../../src/vehicles/glassWater';
import { Pane } from '../../src/vehicles/panes';

/** A flat windshield, 1.4 m wide and 0.8 m high, that leans back so many degrees from upright. */
function screen(leans: number): Pane {
  const [c, s] = [Math.cos((leans * Math.PI) / 180), Math.sin((leans * Math.PI) / 180)];
  const at = (x: number, up: number) => new THREE.Vector3(x, up * c, -up * s);
  const [a, b, d, e] = [at(-0.7, -0.4), at(0.7, -0.4), at(0.7, 0.4), at(-0.7, 0.4)];
  return new Pane('front', [a, b, d, a, d, e]);
}
/** The glass of the car lies at 27 degrees from level, that of the truck at 62. */
const [CAR, TRUCK] = [screen(63), screen(28)];
const mph = (v: number, part: Partial<Pull> = {}): Pull => ({ speed: v / MPS_TO_MPH, ahead: 0, left: 0, ...part });
const LIMITS = { drops: 100, runners: 60 };

describe('drops that hit the glass', () => {
  it('are as many as the size of drops, their fall and the speed of the vehicle make them', () => {
    // [pane, rain in mm per hour, mph, drops of more than 1 mm per square metre and second]
    const table = [[CAR, 6, 0, 750], [CAR, 6, 30, 1900], [CAR, 6, 55, 2900], [TRUCK, 6, 0, 370], [TRUCK, 6, 30, 2500], [TRUCK, 6, 55, 4300], [CAR, 25, 0, 2200], [CAR, 1, 0, 140]] as const;
    for (const [pane, rain, speed, wanted] of table) expect(hits(pane, rain, speed / MPS_TO_MPH) / wanted, `${rain} mm at ${speed} mph`).toBeCloseTo(1, 0.4);
    expect(hits(CAR, 0, 25)).toBe(0);
  });

  it('are larger in harder rain, and never as large as a coin', () => {
    const middle = (rain: number) => spread(rain, 0.5);
    expect(middle(25)).toBeGreaterThan(middle(2));
    expect(spread(50, 1)).toBeLessThan(0.006);
    expect(spread(1, 0)).toBeGreaterThan(0.0005);
  });
});

describe('a drop on the glass', () => {
  const up = (pane: Pane, speed: number, share = 0.5) => flow(pane, 0.003, share, 0, mph(speed))[1];

  it('runs down while the vehicle stands, and faster on the upright glass of the truck', () => {
    expect(up(CAR, 0)).toBeLessThan(-0.02);
    expect(up(TRUCK, 0)).toBeLessThan(2 * up(CAR, 0));
  });

  it('hardly moves at 20 mph, begins to climb near the roof at 25 to 35, and is driven up at 45 and more', () => {
    expect(Math.abs(up(CAR, 18))).toBeLessThan(0.02);
    expect(up(CAR, 28, 1)).toBeGreaterThan(0.1);
    expect(up(CAR, 28, 0)).toBeLessThan(0.02);
    expect(up(CAR, 45)).toBeGreaterThan(0.35);
    expect(up(CAR, 65)).toBeGreaterThan(up(CAR, 45));
    expect(up(CAR, 120)).toBeLessThan(2);
  });

  it('stays where it is if it is small, and runs if it is large', () => {
    expect(flow(CAR, 0.001, 0.5, 0, mph(0))).toEqual([0, 0]);
    expect(flow(CAR, 0.004, 0.5, 0, mph(0))[1]).toBeLessThan(0);
  });

  it('is blown to the pillars at the sides, and thrown outwards in a bend', () => {
    expect(flow(CAR, 0.003, 0.5, 0.9, mph(55))[0]).toBeGreaterThan(0.1); // to the left on the left
    expect(flow(CAR, 0.003, 0.5, -0.9, mph(55))[0]).toBeLessThan(-0.1);
    expect(flow(CAR, 0.003, 0.5, 0, mph(0, { left: 0.6 }))[0]).toBeLessThan(0); // the car is pulled to the left, and the drop stays behind
  });

  it('slides forward and down when the vehicle brakes, and up when it pulls away', () => {
    const still = up(CAR, 0);
    expect(flow(CAR, 0.003, 0.5, 0, mph(0, { ahead: -0.8 }))[1]).toBeLessThan(still);
    expect(flow(CAR, 0.003, 0.5, 0, mph(0, { ahead: 0.9 }))[1]).toBeGreaterThan(0);
  });
});

describe('the water on the windshield', () => {
  const make = () => new GlassWater(CAR, LIMITS, random(5));
  const second = (water: GlassWater, rain: number, pull: Pull, each: () => void = () => {}) => {
    for (let k = 0; k < 60; k++) {
      water.begin();
      water.rain(1 / 60, rain, pull.speed);
      water.run(1 / 60, rain, pull);
      each();
    }
  };

  it('gets as many new drops as hit it, and never more in one frame than there is room for', () => {
    const water = make();
    let sum = 0;
    second(water, 6, mph(0), () => { sum += water.count; });
    expect(sum).toBeGreaterThan(0.8 * hits(CAR, 6, 0) * 1.12);
    second(water, 50, mph(70), () => expect(water.count).toBeLessThanOrEqual(water.drops.length / DROP));
    const dry = make();
    second(dry, 0, mph(30), () => expect(dry.count + dry.wipes).toBe(0));
  });

  it('keeps every drop on the glass', () => {
    const water = make();
    second(water, 12, mph(50), () => {
      for (let k = 0; k < water.count; k++) {
        expect(Math.abs(water.drops[k * DROP]!)).toBeLessThan(0.75);
        expect(Math.abs(water.drops[k * DROP + 1]!)).toBeLessThan(0.45);
      }
    });
  });

  it('is wiped off everywhere between where a blade was and where it is, also when it has gone far in one frame', () => {
    const at = (angle: number) => [-0.1 * Math.cos(angle), -0.4 + 0.1 * Math.sin(angle), -0.6 * Math.cos(angle), -0.4 + 0.6 * Math.sin(angle)] as [number, number, number, number];
    for (const moved of [0.02, 0.3, 0.8]) {
      const water = make();
      water.begin();
      water.sweep(at(0.4), at(0.4 + moved), 1);
      const dice = random(8);
      for (let k = 0; k < 200; k++) {
        const [angle, r] = [0.4 + moved * (0.02 + 0.96 * dice()), 0.12 + 0.45 * dice()];
        const [x, y] = [-r * Math.cos(angle), -0.4 + r * Math.sin(angle)];
        const covered = Array.from({ length: water.wipes }, (_, i) => [...water.wiped.subarray(i * WIPED, i * WIPED + 8)]).some(([ax, ay, bx, by, cx, cy, dx, dy]) => (
          inside(x, y, [ax!, ay!, bx!, by!, dx!, dy!]) || inside(x, y, [ax!, ay!, dx!, dy!, cx!, cy!])));
        expect(covered, `${moved}: ${angle.toFixed(2)}, ${r.toFixed(2)}`).toBe(true);
      }
    }
  });

  it('has a ridge ahead of a blade that moves, and none where it rests', () => {
    const water = make();
    water.begin();
    water.sweep([-0.1, -0.4, -0.6, -0.4], [-0.1, -0.4, -0.6, -0.4], 1);
    expect(water.count + water.wipes).toBe(0);
    water.sweep([-0.1, -0.4, -0.6, -0.4], [-0.1, -0.39, -0.6, -0.36], 1); // upwards
    expect(water.count).toBeGreaterThan(8);
    const [u, v] = [water.drops[0]!, water.drops[1]!];
    expect(v - (-0.39 + ((u + 0.1) / -0.5) * 0.03)).toBeGreaterThan(0.002);
  });
});

function inside(x: number, y: number, [ax, ay, bx, by, cx, cy]: [number, number, number, number, number, number]): boolean {
  const side = (px: number, py: number, qx: number, qy: number) => (qx - px) * (y - py) - (qy - py) * (x - px);
  const all = [side(ax, ay, bx, by), side(bx, by, cx, cy), side(cx, cy, ax, ay)];
  return all.every((s) => s >= -1e-7) || all.every((s) => s <= 1e-7);
}
