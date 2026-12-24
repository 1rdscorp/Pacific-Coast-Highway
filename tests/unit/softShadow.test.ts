import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { SoftShadow } from '../../src/vehicles/SoftShadow';
import { LANE, Rig, SETUP_MS, TestSection } from './physicsRig';

let rig: Rig;
beforeAll(async () => { rig = await Rig.create((await TestSection.read()).loadAll()); }, SETUP_MS);

describe('the soft shadow under a car', () => {
  it('lies on the ground everywhere, also half on the shoulder and on crests', () => {
    const scene = new THREE.Scene();
    const shadow = new SoftShadow(scene, rig.origin, rig.ctx.ground, rig.car.bodies[0]!, 0.8);
    const mesh = scene.getObjectByName('soft shadow') as THREE.Mesh;
    const corner = new THREE.Vector3();
    let [sunk, floating, checked] = [0, 0, 0];
    for (let s = 200; s < 24000; s += 173) {
      for (const d of [LANE, 3.6, 5]) {
        rig.put(s, d, 0, 0);
        rig.origin.focus(rig.x, rig.z, true);
        rig.car.present(1, 0);
        shadow.update();
        if (!mesh.visible) continue;
        const at = mesh.geometry.getAttribute('position');
        for (let k = 0; k < at.count; k++) {
          corner.fromBufferAttribute(at, k).applyMatrix4(mesh.matrix);
          const over = corner.y - rig.ctx.ground.height(rig.origin.toMapX(corner.x), rig.origin.toMapZ(corner.z), corner.y + 0.5);
          checked++;
          if (over < 0.01) sunk++;
          if (over > 0.05) floating++;
        }
      }
    }
    expect(checked).toBeGreaterThan(10000);
    expect(sunk / checked).toBeLessThan(0.01);
    expect(floating / checked).toBeLessThan(0.01);
  });
});
