/** The posts for a winch that stand beside the trails where neither a tree nor a boulder is near a hard place. trails.json says where. They stand fast: a vehicle that hits one stops. */
import * as THREE from 'three';
import type { Trunk } from '../../physics/TreeColliders';
import type { WinchAnchor } from '../../vehicles/Vehicle';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { RoadsidePools, type Placement, type RoadsideInstances } from '../structures/RoadsideInstances';

/** Size of the model, metres: its radius, how high it stands out of the ground, and where the strap lies. */
const POST = { radius: 0.15, high: 1.05, strap: 0.6 } as const;
/** They are drawn up to this far away, metres. */
const VISIBLE = 260;
/** Their place on the ground is asked for when the camera is this close and the finest land has arrived, metres. */
const SEATS = 150;

interface Post { placement: Placement; seated: boolean }

export class WinchPosts implements WorldPart {
  private readonly pools: RoadsidePools;
  private readonly posts: Post[];
  private drawn: RoadsideInstances | null = null;
  private waiting: number;

  constructor(private readonly ctx: WorldContext) {
    this.pools = new RoadsidePools(ctx);
    const { byways, trails } = ctx.section;
    this.posts = byways.flatMap((trail) => (trails[trail.id]?.posts ?? []).map(({ s, d }): Post => {
      const { x, y, z } = trail.offset(s, d);
      return { placement: { x, y, z, turn: new THREE.Matrix4().makeRotationY(-trail.at(s).heading) }, seated: false };
    }));
    this.waiting = this.posts.length;
    const placements = this.posts.map(({ placement }) => placement);
    void this.pools.add('winch posts', [{ model: 'trail-winch-post', upTo: VISIBLE, shadows: true }], placements).then((drawn) => { this.drawn = drawn; });
  }

  /** What a winch can hold on to within so many metres of a place on the map. */
  near(x: number, z: number, reach: number): WinchAnchor[] {
    return this.around(x, z, reach).map(({ placement: p }) => ({ x: p.x, y: p.y + POST.strap, z: p.z, radius: POST.radius, what: 'post' }));
  }

  /** The same for the physics, which makes them solid like the trunks of trees. */
  trunks(x: number, z: number, reach: number): Trunk[] {
    return this.around(x, z, reach).map(({ placement: p }) => ({ key: `winch post ${p.x} ${p.z}`, x: p.x, y: p.y, z: p.z, radius: POST.radius, height: POST.high }));
  }

  private around(x: number, z: number, reach: number): Post[] {
    return this.posts.filter(({ seated, placement: p }) => seated && Math.hypot(p.x - x, p.z - z) < reach);
  }

  update(view: ViewInfo): void {
    if (this.waiting) this.seat(view);
    this.pools.update(view);
  }

  private seat(view: ViewInfo): void {
    const { section, ground } = this.ctx;
    for (const post of this.posts) {
      const { placement: p } = post;
      if (post.seated || Math.hypot(p.x - view.x, p.z - view.z) > SEATS || section.finestTile(p.x, p.z)?.level !== 0) continue;
      p.y = ground.height(p.x, p.z, p.y + 2);
      post.seated = true;
      this.waiting--;
      this.drawn?.moved();
    }
  }

  dispose(): void {
    this.pools.dispose();
  }
}
