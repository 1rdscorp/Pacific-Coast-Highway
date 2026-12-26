/** Houses beside the road and the Point Sur light station. */
import * as THREE from 'three';
import { random } from '../../core/math';
import type { BuildingInfo } from '../../map/types';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { HOME, HouseLights } from './HouseLights';
import { HOUSE_MODELS, houseWings, MOST_WINGS, type HouseModel } from './RoadsideHouses';
import { RoadsidePools, type Placement, type RoadsideInstances } from './RoadsideInstances';
import { inLightStation, LightStation } from './RoadsideLightStation';
import { SiteQueue } from './RoadsideSites';

/** Weathered redwood, cedar, driftwood, sage, cream, charcoal: colours that disappear into the hillside. */
const SIDINGS = [0x8a6b54, 0xa39c90, 0x6b5646, 0xb3a896, 0x858b78, 0xd2cab8, 0x6a6a6b].map((c) => new THREE.Color(c));
/** Neighbours within a square of this size share a few colours, as they do in real life. Metres. */
const NEIGHBOURHOOD = 500;

type Pool = HouseModel | 'house-base';

export class Buildings implements WorldPart {
  private readonly pools: RoadsidePools;
  private readonly station: LightStation;
  private readonly lights: HouseLights;
  private readonly models = new Map<Pool, RoadsideInstances>();
  private readonly queue: SiteQueue<BuildingInfo>;
  private ready = false;

  constructor(private readonly ctx: WorldContext) {
    this.pools = new RoadsidePools(ctx);
    this.station = new LightStation(ctx);
    const { buildings } = ctx.section.features;
    this.lights = new HouseLights(ctx.root, ctx.conditions, ctx.lamps, buildings);
    const houses = buildings.filter((b) => !inLightStation(buildings, b));
    this.queue = new SiteQueue(ctx.section, houses.map((item) => ({ item, x: item.x, z: item.z, reach: ctx.graphics.propDistance + 100, ground: corners(item) })));
    const capacity = houses.length * MOST_WINGS;
    const names: Pool[] = [...(Object.keys(HOUSE_MODELS) as HouseModel[]), 'house-base'];
    void Promise.all(names.map(async (model) => {
      const pool = await this.pools.add(model, [{ model, upTo: ctx.graphics.propDistance, shadows: true, tinted: 'siding', marked: HOME }], [], capacity);
      if (!pool) return;
      this.models.set(model, pool);
      const panes = pool.made('glass');
      if (panes) this.lights.dress(panes);
    })).then(() => (this.ready = true));
  }

  update(view: ViewInfo): void {
    const b = this.ready ? this.queue.next(view) : null;
    if (b) this.build(b);
    this.pools.update(view);
    this.station.update(view);
    this.lights.update(view);
  }

  private build(b: BuildingInfo): void {
    const { ground } = this.ctx;
    const near = random(Math.floor(b.x / NEIGHBOURHOOD) * 31 + Math.floor(b.z / NEIGHBOURHOOD));
    const palette = [near(), near(), near()].map((r) => SIDINGS[Math.floor(r * SIDINGS.length)]!);
    const own = random(Math.round(b.x * 3 + b.z));
    const colour = palette[Math.floor(own() * palette.length)]!.clone().multiplyScalar(0.9 + 0.2 * own());
    const home = this.lights.home(b);
    houseWings(b, (x, z) => ground.terrain(x, z)?.height ?? b.foot).forEach((w, k) => {
      const [nominalW, nominalL] = HOUSE_MODELS[w.model];
      const wing: Placement = { ...stretched(w.x, w.floor, w.z, w.turn, w.w / nominalW, 1, w.l / nominalL, colour), mark: home };
      this.models.get(w.model)?.add([wing]);
      if (!k) this.lights.add(home, w, wing.turn.clone().setPosition(w.x, w.floor, w.z));
      this.models.get('house-base')?.add([stretched(w.x, w.floor, w.z, w.turn, w.w * 0.985, w.floor - w.foot, w.l * 0.985)]);
    });
  }

  dispose(): void {
    this.pools.dispose();
    this.station.dispose();
  }
}

/** The middle and four points round the footprint, as x, z, x, z... */
function corners(b: BuildingInfo): number[] {
  const r = Math.max(b.w, b.l) / 2 + 5;
  return [b.x, b.z, b.x - r, b.z - r, b.x + r, b.z - r, b.x - r, b.z + r, b.x + r, b.z + r];
}

function stretched(x: number, y: number, z: number, turn: number, sx: number, sy: number, sz: number, tint?: THREE.Color): Placement {
  return { x, y, z, turn: new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(sx, sy, sz)), tint };
}
