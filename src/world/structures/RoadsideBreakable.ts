/** One copy in a RoadsideInstances, such as a marker post, in a form that the physics can push over. */
import * as THREE from 'three';
import type { Breakable } from '../../physics/Breakable';
import type { Placement, RoadsideInstances } from './RoadsideInstances';

type Shape = Pick<Breakable, 'kind' | 'posts' | 'plates' | 'visible'>;

export class RoadsideBreakable implements Breakable {
  readonly kind: Breakable['kind'];
  readonly posts: Breakable['posts'];
  readonly plates: Breakable['plates'];
  readonly visible: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  /** How it was turned while it stood. */
  private readonly standing: THREE.Matrix4;

  constructor(private readonly copy: Placement, private readonly drawnBy: RoadsideInstances, shape: Shape) {
    ({ kind: this.kind, posts: this.posts, plates: this.plates, visible: this.visible } = shape);
    ({ x: this.x, y: this.y, z: this.z } = copy);
    this.standing = copy.turn.clone();
    const front = copy.turn.elements;
    this.yaw = Math.atan2(front[8]!, front[10]!);
  }

  /** Nothing to do: the model has been cut beforehand, and its stump is drawn as a copy of its own. */
  cut(): void {}

  move(motion: THREE.Matrix4): void {
    at.set(this.x, this.y, this.z).applyMatrix4(motion);
    this.put(at.x, at.y, at.z, turn.extractRotation(motion).multiply(this.standing));
  }

  stand(): void {
    this.put(this.x, this.y, this.z, this.standing);
  }

  private put(x: number, y: number, z: number, turned: THREE.Matrix4): void {
    Object.assign(this.copy, { x, y, z });
    this.copy.turn.copy(turned);
    this.drawnBy.moved();
  }
}

const at = new THREE.Vector3();
const turn = new THREE.Matrix4();
