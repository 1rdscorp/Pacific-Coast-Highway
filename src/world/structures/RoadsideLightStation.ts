/**
 * A lighthouse with its keepers' buildings: in Big Sur the Point Sur light station, on its rock more than a kilometre
 * from the highway.
 *
 * It is a landmark, so it is drawn long before anything at graphics.propDistance would be. Only the lighthouse is in
 * the map's building list, with the first part of the names of its two models: "point-sur" stands for
 * point-sur-lighthouse and point-sur-station, all the other buildings in one model placed relative to the tower.
 */
import * as THREE from 'three';
import type { BuildingInfo } from '../../map/types';
import { shadersFor } from '../../render/stages';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { LateArrival } from '../LateArrival';
import { dressMaterial, freeMesh } from './RoadsideInstances';

/** Beyond this the tower is thinner than a pixel, metres. */
const REACH = 7000;
/**
 * The light: two beams that turn, half a turn apart, twice a minute. So a ship, and whoever drives on the highway, sees one flash every 15 seconds, as the
 * Light List of the Coast Guard says. It has 8,900 candela: that is what a range of 14 nautical miles takes. `glow` is what one sees of it between two
 * flashes. Half the width of a beam is in radians.
 */
const LIGHT = { turn: 30, candela: 8900, glow: 14, wide: 0.027, half: 0.5, colour: [1.12, 0.98, 0.78] as const, dark: 400 };
/** Everything this close to the lighthouse is part of the station model, metres. */
const GROUNDS = 400;

const findTower = (buildings: BuildingInfo[]) => buildings.find((b) => b.kind === 'lighthouse' && b.model);

/** True for the lighthouse and any other listed building that the station model already contains. */
export function inLightStation(buildings: BuildingInfo[], b: BuildingInfo): boolean {
  const tower = findTower(buildings);
  return !!tower && Math.hypot(b.x - tower.x, b.z - tower.z) < GROUNDS;
}

export class LightStation implements WorldPart {
  private readonly group = new THREE.Group();
  private readonly arrivals: LateArrival[];
  private closed = false;
  /** Where the light is on the map, once the tower is there, and its lens. */
  private focus: THREE.Vector3 | null = null;
  private lens: THREE.MeshStandardMaterial | undefined;

  constructor(private readonly ctx: WorldContext) {
    this.group.name = 'light station';
    ctx.root.add(this.group);
    const tower = findTower(ctx.section.features.buildings);
    if (tower) this.group.position.set(tower.x, 0, tower.z);
    // the footprint's local +z points inland, the model's front looks out to sea; `y` is the terrace cut into the rock
    this.arrivals = tower ? [
      new LateArrival('The lighthouse', () => this.place(`${tower.model}-lighthouse`, tower.y, tower.yaw + Math.PI)),
      new LateArrival('The light station', () => this.place(`${tower.model}-station`, 0, 0)),
    ] : [];
  }

  private async place(model: string, y: number, turn: number): Promise<void> {
    const o = await this.ctx.models.get(model);
    const meshes: THREE.Mesh[] = [];
    o.traverse((q) => { if (q instanceof THREE.Mesh) meshes.push(q); });
    for (const m of meshes) {
      await dressMaterial(this.ctx, m.material as THREE.MeshStandardMaterial);
      m.castShadow = m.receiveShadow = true;
    }
    await shadersFor(o, this.ctx);
    if (this.closed) return free(o);
    const focus = o.getObjectByName('focus');
    o.position.y = y;
    o.rotation.y = turn;
    this.group.add(o);
    if (focus) {
      this.group.updateWorldMatrix(true, true);
      this.lens = meshes.find((m) => (m.material as THREE.Material).name === 'lens')?.material as THREE.MeshStandardMaterial | undefined;
      this.focus = focus.getWorldPosition(new THREE.Vector3()).sub(this.ctx.root.position);
    }
  }

  /** Shines at night. */
  private shine({ camera, time }: ViewInfo): void {
    const { focus, lens, ctx: { lamps, conditions, root } } = this;
    const on = !!focus && conditions.lux() < LIGHT.dark;
    let pulse = 0;
    if (on) {
      const at = focus.clone().add(root.position);
      const towards = Math.atan2(camera.position.x - at.x, camera.position.z - at.z) - (2 * Math.PI * time) / LIGHT.turn;
      const off = Math.asin(Math.sin(towards)); // from the nearer of the two beams
      pulse = Math.exp(-0.5 * (off / LIGHT.wide) ** 2);
      lamps.see({ at, facing: UP, narrow: 0, candela: LIGHT.glow + LIGHT.candela * pulse, colour: LIGHT.colour, half: LIGHT.half }, true);
    }
    if (lens) lens.emissiveIntensity = on ? 2 + 12 * pulse : 1;
  }

  update(view: ViewInfo): void {
    const { x, z } = this.group.position;
    const away = Math.hypot(x - view.x, z - view.z);
    if (away < REACH + 1000) for (const a of this.arrivals) a.ask();
    this.group.visible = away < REACH;
    this.shine(view);
  }

  dispose(): void {
    this.closed = true;
    this.ctx.root.remove(this.group);
    free(this.group);
  }
}

const UP = new THREE.Vector3(0, 1, 0);

function free(o: THREE.Object3D): void {
  o.traverse((q) => { if (q instanceof THREE.Mesh) freeMesh(q); });
}
