/** One of the two slim posts beside a checkpoint, as a copy among others in a form that the physics can bend: a blade of plastic that lies down under a vehicle and comes back up. */
import * as THREE from 'three';
import type { Breakable } from '../../physics/Breakable';
import type { Copies } from '../signs/BreakableSign';
import type { SignPlace } from './trailPlaces';

/** Size of the model, metres. */
const MARKER = { top: 1.25, thick: 0.152 } as const;

export class MarkerPost implements Breakable {
  readonly kind = 'marker';
  readonly posts = [{ x: 0, z: 0, ...MARKER }];
  readonly plates = [];
  readonly x: number;
  y: number;
  readonly z: number;
  readonly yaw: number;
  private readonly copy: number;
  private readonly stands: THREE.Matrix4;

  constructor({ x, y, z, yaw }: SignPlace, private readonly copies: Copies, area: THREE.Vector4, readonly visible: number) {
    [this.x, this.y, this.z, this.yaw] = [x, y, z, yaw];
    this.stands = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    this.copy = copies.add(this.stands, area);
  }

  /** The ground there is known better than it was. */
  seat(y: number): void {
    this.y = this.stands.elements[13] = y;
    this.stand();
  }

  /** It never breaks. */
  cut(): void {}

  move(motion: THREE.Matrix4): void {
    this.copies.move(this.copy, moved.multiplyMatrices(motion, this.stands));
  }

  stand(): void {
    this.copies.move(this.copy, this.stands);
  }
}

const moved = new THREE.Matrix4();
