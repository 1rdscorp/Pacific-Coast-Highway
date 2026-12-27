/**
 * Guardrails and the railings of bridges hold the vehicles of the traffic that have been knocked loose: tall ones and low ones, whichever way they are turned, on their
 * wheels and lying on their side.
 */
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { DRY } from '../../src/conditions/Wetness';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import { allRails, railDistance, type Rail } from '../../src/physics/solidGround';
import { SolidVehicle } from '../../src/physics/SolidVehicle';
import { poseOnRoad } from '../../src/traffic/poseOnRoad';
import { MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

const TALL = ['camper', 'rv-c', 'rv-a', 'box-truck', 'dump-truck', 'bus'] as const;
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const turnedBy = (axis: Vector3, degrees: number): Quaternion => new Quaternion().setFromAxisAngle(axis, radians(degrees));

let rig: Rig;
let rails: Rail[];
beforeAll(async () => {
  rig = await Rig.create((await TestSection.read()).loadAll());
  rails = allRails(rig.road, rig.section.features);
}, SETUP_MS);

/** Guardrails on one side of the road, spread along the route. On the left side there are only short ones. */
const some = (side: 1 | -1, count: number): Rail[] => {
  const long = rails.filter((r) => r.side === side && r.height < 1 && r.s1 - r.s0 > (side > 0 ? 70 : 40));
  return Array.from({ length: count }, (_, k) => long[Math.floor(((k + 0.5) * long.length) / count)]!);
};
/** Both railings of the two high bridges. */
const railings = (): Rail[] => rig.section.features.bridges.filter(({ name }) => /Bixby|Rocky/.test(name))
  .flatMap(({ s0, s1 }) => rails.filter((r) => r.height > 1 && r.s0 < s0 && r.s1 > s1));

/** A vehicle, with its trailer if it has one, that is let go in some pose beside a rail, and what happens to it. */
class Loose {
  /** How far the middle of any part of it got past the face of the rail, metres. Below 0 it stayed on the side of the road. */
  past = -Infinity;
  /** How far it leaned over, degrees. */
  lean = 0;
  private readonly solid: SolidVehicle;
  /** Where the origins of its parts are, metres ahead of that of the first one. */
  private readonly places: number[];

  constructor(id: TrafficModelId, private readonly rail: Rail) {
    const { tows = null, hitch } = TRAFFIC_MODELS[id];
    this.solid = new SolidVehicle(rig.physics, rig.ctx.ground, DRY, id, tows);
    this.places = tows ? [0, hitch!.z - TRAFFIC_MODELS[tows].hitch!.z] : [0];
  }

  /** How far it has to be lifted so that no corner of it is in the ground, metres. */
  sunk(at: Vector3, turn: Quaternion): number {
    let most = 0;
    this.solid.bodies.forEach(({ shape: { shells } }, k) => {
      for (const shell of shells) {
        for (let c = 0; c < shell.length; c += 3) {
          const { x, y, z } = new Vector3(shell[c]!, shell[c + 1]!, shell[c + 2]! + this.places[k]!).applyQuaternion(turn).add(at);
          most = Math.max(most, rig.ctx.ground.height(x, z, y + 4) + 0.02 - y);
        }
      }
    });
    return most;
  }

  go(at: Vector3, turn: Quaternion, velocity: Vector3, seconds: number): this {
    const { solid, places } = this;
    solid.bodies.forEach((_, k) => solid.place(k, new Vector3(0, 0, places[k]!).applyQuaternion(turn).add(at), turn));
    this.tick();
    for (const body of solid.bodies) {
      body.comeLoose();
      body.rigid.setLinvel(velocity, true);
      body.velocity.copy(velocity);
    }
    for (let t = 0; t < seconds; t += rig.physics.dt) this.tick();
    solid.dispose();
    return this;
  }

  private tick(): void {
    const { solid, rail } = this;
    const { physics, road } = rig;
    solid.tick(physics.dt);
    physics.step();
    solid.afterStep(physics.dt);
    for (const { at, turn } of solid.bodies) {
      const p = road.locate(at.x, at.z, 60);
      if (p && p.s > rail.s0 + 2 && p.s < rail.s1 - 2) this.past = Math.max(this.past, p.d * rail.side - railDistance(rail, p.s));
      this.lean = Math.max(this.lean, UP.angleTo(UP.clone().applyQuaternion(turn)) / radians(1));
    }
  }
}

interface Throw {
  mph: number;
  /** Between its way and the rail. */
  degrees: number;
  /** How far its nose is turned away from its way, to the left, and how far it is rolled over toward the rail: 90 is on its side with the roof first. */
  turned?: number;
  rolled?: number;
  /** How high above the road it is thrown, metres. */
  lifted?: number;
}

/** Throws a vehicle at a rail from close by. */
function hurl(id: TrafficModelId, rail: Rail, { mph, degrees, turned = 0, rolled = 0, lifted = 0 }: Throw): Loose {
  const { road } = rig;
  const { side } = rail;
  const { width, height, length } = TRAFFIC_MODELS[id];
  const nose = radians(degrees - turned * side);
  // its corner is half a metre away from the rail
  const reach = (rolled ? height : width / 2) * Math.abs(Math.cos(nose)) + length * 0.6 * Math.abs(Math.sin(nose));
  const s = rail.s0 + Math.min(16, (rail.s1 - rail.s0) / 3);
  rig.put(s - 12, -3 * side);
  const [at, turn, way] = [new Vector3(), new Quaternion(), new Vector3()];
  poseOnRoad(road, id, s, side * (railDistance(rail, s) - reach - 0.5), 1, at, turn);
  way.set(0, 0, mph * MPH).applyQuaternion(turn).applyQuaternion(turnedBy(UP, -degrees * side));
  turn.premultiply(turnedBy(UP, turned - degrees * side)).multiply(turnedBy(AHEAD, rolled * side));
  const loose = new Loose(id, rail);
  at.y += loose.sunk(at, turn) + lifted;
  return loose.go(at, turn, way, 1.3);
}

/** Throws all of them at all rails in all ways, and tells who got past. */
function hurlAll(who: readonly TrafficModelId[], at: readonly Rail[], ways: readonly Throw[]): string[] {
  const all = who.flatMap((id) => at.flatMap((rail) => ways.map((way) => (
    { past: hurl(id, rail, way).past, what: `${id} at ${rail.s0.toFixed(0)}, ${rail.side > 0 ? 'right' : 'left'}, ${JSON.stringify(way)}` }))));
  report(`${all.length} throws, the worst one ended with its middle ${-Math.max(...all.map(({ past }) => past)).toFixed(2)} m before the rail`);
  return all.filter(({ past }) => past > 0).map(({ past, what }) => `${what}: ${past.toFixed(1)} m past`);
}

describe('a vehicle of the traffic that has been knocked loose', () => {
  it('is held by guardrails on both sides of the road, tall or low', () => {
    const ways = [{ mph: 30, degrees: 10 }, { mph: 30, degrees: 25 }, { mph: 60, degrees: 10 }];
    expect(hurlAll([...TALL, 'hatch', 'motorcycle', 'semi', 'pickup'], [...some(1, 3), ...some(-1, 1)], ways)).toEqual([]);
  });

  it('is held when it comes across a bump, whichever way it is turned, and when it lies on its side', () => {
    const ways = [{ lifted: 0.5 }, { turned: 180 }, { turned: 90 }, { turned: -90 }, { rolled: 90 }, { rolled: -90 }].map((how) => ({ mph: 30, degrees: 25, ...how }));
    expect(hurlAll(['camper', 'box-truck', 'suv', 'hatch', 'motorcycle'], some(1, 2), ways)).toEqual([]);
  });

  it('does not fall off a high bridge', () => {
    const at = railings();
    expect(at).toHaveLength(4);
    expect(hurlAll([...TALL, 'suv'], at, [{ mph: 45, degrees: 25 }, { mph: 60, degrees: 25 }])).toEqual([]);
  });

  it('is carried by the edge of a railing when it leans far over it', () => {
    const { road } = rig;
    for (const id of ['dump-truck', 'bus'] as const) {
      for (const rail of railings()) {
        const { side, s0, height } = rail;
        const s = s0 + 60;
        rig.put(s - 30, -3 * side);
        const [at, turn] = [new Vector3(), new Quaternion()];
        poseOnRoad(road, id, s, 0, 1, at, turn);
        turn.multiply(turnedBy(AHEAD, 70 * side));
        // a point of its side, 1.8 m above its underside, lies on the edge
        const { x, y, z } = road.offset(s, side * (railDistance(rail, s) - 0.02));
        at.set(x, y + height + 0.02, z).sub(new Vector3((-side * TRAFFIC_MODELS[id].width) / 2, 1.8, 0).applyQuaternion(turn));
        const { past, lean } = new Loose(id, rail).go(at, turn, new Vector3(), 2);
        expect(past, `${id} at ${s}`).toBeLessThan(-0.4);
        expect(lean, `${id} at ${s}: rolls on`).toBeLessThan(80);
      }
    }
  });
});

it('feels nothing of a rail as long as its driver leads it, also when the origin jumps', () => {
  const { road, physics, origin, ctx: { ground } } = rig;
  const [rail] = some(1, 1) as [Rail];
  const s = rail.s0 + 30;
  rig.put(s - 20, -3);
  const solid = new SolidVehicle(physics, ground, DRY, 'box-truck', null);
  const [at, turn] = [new Vector3(), new Quaternion()];
  poseOnRoad(road, 'box-truck', s, railDistance(rail, s), 1, at, turn);
  solid.place(0, at, turn);
  for (const way of [0, 1024, -1024]) {
    origin.x += way;
    for (let k = 0; k < 10; k++) {
      solid.bodies[0]!.guide(at, turn);
      solid.tick(physics.dt);
      physics.step();
      solid.afterStep(physics.dt);
      expect(solid.bodies[0]!.blow).toBeNull();
      expect(solid.bodies[0]!.state).toBe('guided');
    }
  }
  solid.dispose();
});
