/** The full truck against guardrails and bridge railings. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { allRails, railDistance } from '../../src/physics/solidGround';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LONG_MS, MPH, report, Rig, TestSection } from './physicsRig';

const { truck: TRUCK } = PHYSICS;
/** Every so many rails, or else this takes minutes. */
const EVERY = 3;

it('stop 80,000 lb: neither tractor nor trailer gets through, at 30 to 60 mph', async () => {
  const rig = await Rig.create((await TestSection.read()).loadAll(), (physics, ctx) => new Truck(physics, ctx, 'full', { tractor: new THREE.Group(), trailer: new THREE.Group() }));
  const { road, section } = rig;
  const truck = rig.car as Truck;
  const point = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  let [crashes, touched, rolled, deepest] = [0, 0, 0, -Infinity];
  allRails(road, section.features).filter((rail) => rail.s1 - rail.s0 > 30).forEach((rail, k) => {
    if (k % EVERY) return;
    const [mph, degrees, way] = ([[30, 12, 1], [45, 8, -1], [60, 5, 1], [45, 20, 1]] as const)[(k / EVERY) % 4]!;
    const angle = (degrees * Math.PI) / 180;
    const face = (s: number) => railDistance(rail, s);
    const start = (way > 0 ? rail.s0 : rail.s1) + way * Math.min((rail.s1 - rail.s0) * 0.35, 22);
    if (way > 0 ? start < 45 : start > road.length - 45) return;
    const d = Math.max(0, face(start) - (1.22 * Math.cos(angle) + 3.6 * Math.sin(angle) + 0.3));
    rig.put(start, rail.side * d, (way > 0 ? 0 : Math.PI) + angle * rail.side * way, mph * MPH);
    crashes++;
    let hit = false;
    for (let q = 0; q < 150 && !truck.upset; q++) {
      rig.frame(1 / 60, idle());
      // nose, middle and tail of both
      truck.bodies.forEach(({ rigid }, i) => {
        for (const z of i ? [5, 0, -5] : [2.5, 0, -2.5]) {
          point.set(0, 0, z).applyQuaternion(turn.copy(rigid.rotation())).add(rigid.translation());
          const at = road.locate(rig.physics.toMapX(point.x), rig.physics.toMapZ(point.z), 60);
          if (!at || at.s < rail.s0 + 3 || at.s > rail.s1 - 3) continue;
          const beyond = at.d * rail.side - face(at.s);
          deepest = Math.max(deepest, beyond);
          hit ||= beyond > -1.45;
          expect(beyond, `rail ${rail.s0.toFixed(0)}-${rail.s1.toFixed(0)} at ${mph} mph, ${degrees} degrees: ${i ? 'trailer' : 'tractor'} went through`).toBeLessThan(-0.6);
        }
      });
    }
    if (hit) touched++;
    if (truck.upset) rolled++;
    expect(truck.bodies.every((b) => b.rigid.isEnabled())).toBe(true);
  });
  report(`${crashes} crashes, ${touched} of them hit the rail, ${rolled} rolled over; its middle came as near as ${(-deepest).toFixed(2)} m to a rail, half its width is ${(TRUCK.size.width / 2).toFixed(2)} m`);
  expect(touched).toBeGreaterThan(crashes * 0.7);
}, LONG_MS);
