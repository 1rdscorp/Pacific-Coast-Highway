/**
 * The picture of the sky on the outside of the vehicles.
 *
 * From Medium on, a blurred picture of sky, hills and ground lights everything there is. On Low daylight has only two colours, one from above and
 * one from below. That will do for rock and asphalt. But lacquer is a mirror for whoever looks along it, as the driver looks along his hood, and what
 * belongs in it is the pale sky just above the horizon. The average of the whole sky is blue, and with that in it red paint looks violet. So
 * on Low the vehicles, and nothing else, wear the same picture. It is painted once, not in every frame.
 */
import * as THREE from 'three';
import { isInside } from '../vehicles/cabinLight';
import type { Vehicle } from '../vehicles/Vehicle';

export class VehicleSky {
  private readonly materials = new Set<THREE.MeshStandardMaterial>();
  /** Of all other vehicles. */
  private others: readonly THREE.MeshStandardMaterial[] = [];

  /** The player has got this vehicle. */
  carry({ bodies }: Vehicle): void {
    this.materials.clear();
    for (const { object } of bodies) {
      object.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        for (const material of [part.material].flat() as THREE.Material[]) { // a cabin has a light of its own
          if (material instanceof THREE.MeshStandardMaterial && !isInside(material)) this.materials.add(material);
        }
      });
    }
  }

  /** This is what the traffic wears. */
  dress(materials: readonly THREE.MeshStandardMaterial[]): void {
    this.others = materials;
  }

  /** Call before anything is painted. `brightness` is what the light in the picture has to be multiplied by. */
  wear(sky: THREE.Texture | null, brightness: number): void {
    for (const material of this.materials) wear(material, sky, brightness);
    for (const material of this.others) wear(material, sky, brightness);
  }
}

function wear(material: THREE.MeshStandardMaterial, sky: THREE.Texture | null, brightness: number): void {
  material.envMap = sky;
  material.envMapIntensity = brightness;
}
