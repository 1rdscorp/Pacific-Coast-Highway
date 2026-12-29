/** Traffic cones that mark a place to stop, for deliveries and in the driving school. Whoever touches one knocks it over. */
import * as THREE from 'three';
import type { Breakable } from '../../physics/Breakable';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { RoadsideBreakable } from './RoadsideBreakable';
import { RoadsidePools, type Placement } from './RoadsideInstances';

/** Size, metres. `thick` is that of its middle: the base is flat, and a bumper goes over it. */
const CONE = { height: 0.71, thick: 0.2 };
/** They are drawn up to this far away, metres. */
const VISIBLE = 420;

export interface Cone { x: number; y: number; z: number }

export class Cones implements WorldPart {
  private pools: RoadsidePools | null = null;
  private mine: Breakable[] = [];
  /** So many have been knocked over since the last question. */
  private fallen = 0;

  constructor(private readonly ctx: WorldContext, private readonly breakables: Breakable[]) {}

  /** These stand there from now on, instead of those before. */
  show(cones: readonly Cone[]): void {
    this.clear();
    if (!cones.length) return;
    const pools = (this.pools = new RoadsidePools(this.ctx));
    const placements = cones.map(({ x, y, z }, k): Placement => ({ x, y, z, turn: new THREE.Matrix4().makeRotationY(k * 2.4) }));
    const shape = { kind: 'cone', posts: [{ x: 0, z: 0, top: CONE.height, thick: CONE.thick }], plates: [], visible: VISIBLE } as const;
    void pools.add('traffic cones', [{ model: 'road-cone', upTo: VISIBLE, shadows: true }], placements).then((drawn) => {
      if (!drawn || this.pools !== pools) return;
      this.mine = placements.map((p) => Object.assign(new RoadsideBreakable(p, drawn, shape), { struck: () => { this.fallen++; } }));
      this.breakables.push(...this.mine);
    });
  }

  /** How many have been knocked over since this was asked last. */
  count(): number {
    const { fallen } = this;
    this.fallen = 0;
    return fallen;
  }

  private clear(): void {
    this.pools?.dispose();
    this.pools = null;
    const mine = new Set(this.mine);
    const rest = this.breakables.filter((thing) => !mine.has(thing));
    this.breakables.splice(0, Infinity, ...rest);
    this.mine = [];
    this.fallen = 0;
  }

  update(view: ViewInfo): void {
    this.pools?.update(view);
  }

  dispose(): void {
    this.clear();
  }
}
