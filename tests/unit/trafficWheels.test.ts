/** Vehicles of traffic stand on the ground with all their wheels, on the way into every side road, out of it, and through the gravel of pullouts. And nothing jumps or twists on the way. */
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TrafficModelId } from '../../src/config/trafficModels';
import { lerp, wrapAngle } from '../../src/core/math';
import { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driver } from '../../src/traffic/Driver';
import type { SideRoad } from '../../src/traffic/SideRoads';
import type { Setting } from '../../src/traffic/Setting';
import { startOut, waitInside } from '../../src/traffic/tasks/turnOff';
import { features, loadRoad } from './helpers';
import { CELLS, Land } from './land';
import { showAll, Watch } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
beforeAll(async () => {
  road = await loadRoad();
  // side roads reach further from the highway than the finest tiles do
  const land = await Land.open();
  for (const { points } of features().sideRoads!) for (let k = 1; k < points.length; k++) for (const t of [0, 0.5, 1]) for (const [a, b] of [[-60, -60], [60, -60], [-60, 60], [60, 60]] as const) {
    const [x, z] = [0, 1].map((n) => lerp(points[k - 1]![n]!, points[k]![n]!, t)) as [number, number];
    for (const l of [0, 1, 2]) {
      const [i, j] = [Math.floor((x + a) / (CELLS << l)), Math.floor((z + b) / (CELLS << l))];
      if (land.has(l, i, j)) await land.tile(l, i, j);
    }
  }
  ground = new Ground(await land.section());
  showAll();
});

/** So near to the middle of the highway is the edge of its own ground, metres. */
const MOUTH = 17;
const COUNT = features().sideRoads!.length;
const setting = ({ traffic }: Watch): Setting => (traffic as unknown as { setting: Setting }).setting;

/** The worst of what happens to somebody from one frame to the next: metres that a wheel is off the ground or in it, how far it turns, degrees, and how far it moves sideways, metres. */
class Worst {
  wheel = 0;
  turns = 0;
  aside = 0;
  private readonly was = new Vector3(NaN);
  private pointed = NaN;

  look({ position, quaternion, kind, twist }: Driver): void {
    const [left, ahead] = [new Vector3(1, 0, 0).applyQuaternion(quaternion), new Vector3(0, 0, 1).applyQuaternion(quaternion)];
    kind.axles.forEach((z, k) => {
      for (const side of [1, -1]) {
        const x = (side * kind.track[k ? 1 : 0]) / 2;
        const p = position.clone().addScaledVector(left, x).addScaledVector(ahead, z);
        this.wheel = Math.max(this.wheel, Math.abs(p.y + twist * x * z - ground.height(p.x, p.z, p.y + 1)));
      }
    });
    const points = Math.atan2(ahead.x, ahead.z);
    if (Number.isFinite(this.pointed)) {
      this.turns = Math.max(this.turns, Math.abs(wrapAngle(points - this.pointed)) * (180 / Math.PI));
      this.aside = Math.max(this.aside, Math.abs(this.was.sub(position).dot(left)));
    }
    this.pointed = points;
    this.was.copy(position);
  }
}

describe('side roads', () => {
  it('are level enough for a car from side to side, and not too steep, as far as traffic goes', () => {
    const { sideRoads } = setting(new Watch(road, 'none', 12000, { ground }));
    const [here, next] = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
    for (const [k, { tracks }] of sideRoads.all.entries()) for (const way of [1, -1] as const) for (const track of Object.values(tracks[way])) {
      for (let u = 0; u < track.length - 2; u++) {
        const x = track.leaves ? track.at + u : track.at - u;
        if (Math.abs(track.side(x)) < MOUTH) continue;
        track.point(x - 1.4, here);
        track.point(x + 1.4, next);
        const [dx, dz] = [(next.x - here.x) / 2.8, (next.z - here.z) / 2.8];
        const wheels = [here, next].map((p) => [0.8, -0.8].map((side) => ground.height(p.x - dz * side, p.z + dx * side)) as [number, number]) as [[number, number], [number, number]];
        const tilts = Math.abs(wheels[0][0] + wheels[1][0] - wheels[0][1] - wheels[1][1]) / 2 / 1.6;
        const climbs = Math.abs(wheels[1][0] + wheels[1][1] - wheels[0][0] - wheels[0][1]) / 2 / 2.8;
        expect(tilts, `side road ${k}, ${u} m from the lane`).toBeLessThan(0.2);
        expect(climbs, `side road ${k}, ${u} m from the lane`).toBeLessThan(0.25);
      }
    }
  });

  it.each(Array.from({ length: COUNT }, (_, k) => k))('number %i: whoever turns off or comes out has all wheels on the ground, and never jumps', (k) => {
    const { sideRoads, road: highway } = setting(new Watch(road, 'none', 12000, { ground }));
    for (const way of [1, -1] as const) for (const leaves of [true, false]) {
      const { at, radius } = sideRoads.all[k]!.tracks[way][leaves ? 'off' : 'on'];
      if (radius < 4.4) continue;
      const lane = highway.lane(way);
      const watch = new Watch(road, 'none', lane.s(at), { ground });
      const c = watch.traffic.place('suv-large' satisfies TrafficModelId, lane.s(at - 70), way);
      const sideRoad: SideRoad = setting(watch).sideRoads.all[k]!;
      if (leaves) {
        c.sideRoad = sideRoad;
        c.track = sideRoad.tracks[way].off;
        sideRoad.leaving.push(c);
        c.begin('turnOff');
      } else {
        waitInside(c, sideRoad);
        startOut(c);
      }
      c.rig.settle();
      const worst = new Worst();
      let most = 0;
      for (let f = 0; f < 60 * 130 && (leaves ? c.task !== 'stand' : c.task !== 'drive'); f++) {
        if (leaves) c.sideWave = 1.5 * way; // he sways as far as anybody does
        watch.frame();
        worst.look(c);
        most = Math.max(most, Math.abs(c.strays));
      }
      const who = `way ${way}, ${leaves ? 'off' : 'on'}`;
      expect(c.task, who).toBe(leaves ? 'stand' : 'drive');
      if (leaves) expect(most, who).toBeGreaterThan(0.1);
      expect(worst.wheel, who).toBeLessThan(0.06);
      expect(worst.turns, who).toBeLessThan(1);
      expect(worst.aside, who).toBeLessThan(0.03);
    }
  });
});

describe('the gravel beside the road', () => {
  it('has all wheels of those on it who pull over and who pull out again', () => {
    const watch = new Watch(road, 'none', 18400, { ground });
    const { pullouts, road: highway } = setting(watch);
    const lane = highway.lane(1);
    const all: Worst[] = [];
    // the camper pulls out over the edge of the asphalt where the reviewers have seen it hang in the air
    for (const place of pullouts.all[1].filter(({ from }) => from > lane.length - road.length + 17500 && from < 19600)) {
      const c = watch.traffic.place('camper', lane.s(place.from + 5), 1);
      c.y = c.tail = c.claims = 5.6;
      c.speed = 0;
      c.starts = true;
      c.begin('wait');
      c.rig.settle();
      const worst = new Worst();
      for (let f = 0; f < 60 * 25 && (c.task !== 'drive' || f < 60); f++) {
        watch.frame();
        worst.look(c);
      }
      expect(c.task, `${place.from} m`).toBe('drive');
      all.push(worst);
      watch.traffic.remove(c);
    }
    expect(all.length).toBeGreaterThan(2);
    expect(Math.max(...all.map(({ wheel }) => wheel))).toBeLessThan(0.05);
    expect(Math.max(...all.map(({ turns }) => turns))).toBeLessThan(1);
  });
});
