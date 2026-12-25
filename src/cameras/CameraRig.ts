/**
 * Decides where the player looks from: behind the car or truck, on its hood, or flying freely.
 * The full set of views comes in Stage 4.
 */
import * as THREE from 'three';
import type { FloatingOrigin } from '../core/origin';
import type { Input } from '../input/Input';
import type { Ground } from '../map/Ground';
import type { Vehicle } from '../vehicles/Vehicle';
import { ChaseCamera } from './ChaseCamera';
import { FlyCamera } from './FlyCamera';
import { HoodCamera } from './HoodCamera';
import { PortraitCamera } from './PortraitCamera';
import { TruckCamera } from './TruckCamera';

export type CameraMode = 'chase' | 'hood' | 'fly';

/** Vertical field of view in degrees. */
const FOV: Record<CameraMode, number> = { chase: 55, hood: 60, fly: 60 };

export class CameraRig {
  private current: CameraMode = 'chase';
  private readonly chase: ChaseCamera;
  private readonly truck: TruckCamera;
  private readonly hood: HoodCamera;
  private readonly fly: FlyCamera;
  private readonly portrait: PortraitCamera;
  /** The player is choosing a vehicle: show it from its best side. */
  private posing = false;
  /** Go straight to the right place at the next update instead of gliding there. */
  private jump = true;
  /** Where this class last left the camera. If it is somewhere else, somebody moved it on purpose. */
  private readonly left = new THREE.Vector3();
  private borrowed = false;

  constructor(readonly camera: THREE.PerspectiveCamera, readonly input: Input, readonly origin: FloatingOrigin, readonly ground: Ground) {
    this.chase = new ChaseCamera(origin, ground);
    this.truck = new TruckCamera(origin, ground);
    this.hood = new HoodCamera();
    this.fly = new FlyCamera(origin, ground);
    this.portrait = new PortraitCamera(origin, ground);
    this.left.copy(camera.position);
  }

  get mode(): CameraMode {
    return this.current;
  }

  set mode(mode: CameraMode) {
    if (mode === 'fly' && this.current !== 'fly') this.fly.startFrom(this.camera);
    this.current = mode;
    this.input.flying = mode === 'fly'; // the movement keys now belong to the camera, not the car
    this.takeBack(mode !== 'fly');
  }

  set choosing(on: boolean) {
    if (on !== this.posing) this.jump = true;
    this.posing = on;
  }

  /** Chase -> hood -> chase. */
  next(): void {
    this.mode = this.mode === 'chase' ? 'hood' : 'chase';
  }

  /** Jump straight to the right place instead of gliding (after a teleport). */
  snap(): void {
    this.takeBack(true);
  }

  /** From now on the camera is moved by this class again, whoever has placed it. */
  private takeBack(jump: boolean): void {
    this.jump = jump;
    this.borrowed = false;
    this.left.copy(this.camera.position);
  }

  /** The camera that follows such a vehicle. */
  private behind(vehicle: Vehicle): ChaseCamera | TruckCamera {
    return vehicle.views.chaseTrailer ? this.truck : this.chase;
  }

  update(dt: number, vehicle: Vehicle | null): void {
    const { camera, input } = this;
    // Game.look() places the camera for screenshots; it stays there until the next snap() or view change
    this.borrowed ||= !camera.position.equals(this.left);
    if (this.borrowed) return;
    if (camera.fov !== FOV[this.current]) {
      camera.fov = FOV[this.current];
      camera.updateProjectionMatrix();
    }
    if (this.current === 'fly') {
      if (this.jump && vehicle) { // the car was moved to another place: go and look at it there
        this.behind(vehicle).update(camera, dt, vehicle, input.look, true);
        this.fly.startFrom(camera);
      }
      this.fly.update(camera, dt, input);
    } else if (vehicle?.views.portrait && this.posing) this.portrait.update(camera, vehicle);
    else if (vehicle) {
      const view = this.current === 'hood' ? this.hood : this.behind(vehicle);
      view.update(camera, dt, vehicle, input.look, this.jump);
    } else return;
    this.jump = false;
    camera.updateMatrixWorld(true);
    this.left.copy(camera.position);
  }
}
