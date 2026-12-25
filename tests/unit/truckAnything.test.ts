/** Anything can happen: keys pressed at random, on and off the road, with the trailer let go and picked up. Nothing may break. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { random } from '../../src/core/math';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LANE, LONG_MS, report, Rig, TestSection } from './physicsRig';

/** Minutes of play for each load. */
const MINUTES = Number(process.env.MINUTES ?? 1.5);
const SEED = Number(process.env.SEED ?? 1);

it('survives wild driving: no part flies off, sinks into the ground or freezes', async () => {
  const section = (await TestSection.read()).loadAll();
  const apart = new THREE.Vector3();
  const lines: string[] = [];
  for (const load of ['empty', 'full'] as const) {
    const any = random(SEED * (load === 'full' ? 7 : 3));
    const rig = await Rig.create(section, (physics, ctx) => new Truck(physics, ctx, load, { tractor: new THREE.Group(), trailer: new THREE.Group() }));
    const truck = rig.car as Truck;
    const seen = { crashes: 0, overs: 0, uncoupled: 0, coupled: 0, sea: 0, gap: 0, deepest: 0, fastest: 0 };
    const input = idle();
    let lost = 0;
    let alone = 0;
    let was = 'on';
    const place = () => {
      const way = any() < 0.5 ? 1 : -1;
      rig.put(300 + any() * (rig.road.length - 600), LANE * way, way > 0 ? 0 : Math.PI, any() < 0.7 ? 5 + any() * 22 : 0); // up to 60 mph
      rig.autopilot.direction = way;
      lost = alone = 0;
    };
    place();
    const autopilot = idle();
    for (let t = 0; t < MINUTES * 60; t += 0.25) {
      const sensible = t % 40 < 16; // somebody drives it up to speed, then lets a child have the keys
      if (sensible && truck.hitch.closed) {
        for (let k = 0; k < 15; k++) {
          rig.autopilot.drive(rig.x, rig.z, rig.heading, truck.speed, autopilot);
          rig.frame(1 / 60, { ...autopilot, throttle: 1, brake: 0 });
        }
      } else {
        if (any() < 0.12) input.throttle = any() < 0.8 ? 1 : 0;
        if (any() < 0.1) input.brake = any() < 0.2 ? 1 : 0;
        if (any() < 0.3) input.steer = Math.floor(any() * 3) - 1;
        input.handbrake = any() < 0.01;
        if (any() < 0.02) truck.command('stability');
        if (any() < 0.03) truck.command('engineBrake');
        if (any() < 0.03) truck.command('shiftUp');
        if (any() < 0.03) truck.command('shiftDown');
        if (Math.abs(truck.speed) < 0.05 && any() < 0.1) truck.command('trailer');
        rig.run(0.25, input);
      }
      const state = truck.dash.truck.trailer;
      if (state === 'off' && was !== 'off') seen.uncoupled++;
      if (state === 'busy' && was === 'off') seen.coupled++;
      was = state;
      alone = state === 'off' ? alone + 0.25 : 0;
      for (const { rigid } of truck.bodies) {
        const at = rigid.translation();
        const v = rigid.linvel();
        expect(Number.isFinite(at.x + at.y + at.z + v.x + v.y + v.z), 'a number').toBe(true);
        expect(Math.hypot(v.x, v.y, v.z), `speed after ${t} s`).toBeLessThan(75);
        const [x, z] = [rig.physics.toMapX(at.x), rig.physics.toMapZ(at.z)];
        const ground = rig.ctx.ground.height(x, z, at.y + 2);
        if (rigid.isEnabled()) seen.deepest = Math.max(seen.deepest, ground - at.y);
        seen.fastest = Math.max(seen.fastest, Math.hypot(v.x, v.z));
      }
      expect(truck.bodies[0]!.rigid.isEnabled(), 'the tractor is alive').toBe(true);
      if (truck.hitch.closed && state === 'on') seen.gap = Math.max(seen.gap, truck.hitch.apart(apart).length());
      // stuck, on its side or in the sea: R, like a player
      const helpless = truck.upset || rig.y < 0 || (input.throttle > 0 && Math.abs(truck.speed) < 0.3);
      lost = helpless ? lost + 0.25 : 0;
      if (lost < 4 && alone < 15) continue;
      if (truck.upset) seen.overs++;
      else if (rig.y < 0) seen.sea++;
      else if (lost) seen.crashes++;
      place();
      was = 'on';
    }
    lines.push(`${load}: ${JSON.stringify(seen, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))}`);
    expect(seen.gap, 'kingpin out of its place, metres').toBeLessThan(0.15); // for a moment, in a crash
    expect(seen.deepest, 'middle of a body below the ground, metres').toBeLessThan(0.5);
  }
  report(lines.join('\n'));
}, LONG_MS);
