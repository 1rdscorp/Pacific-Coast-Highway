/** Decides where the player looks from: the driver's seat, the hood, behind the vehicle, all round it, or flying freely. */
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Input } from '../input/Input';
import type { Ground } from '../map/Ground';
import type { Vehicle } from '../vehicles/Vehicle';
import { ChaseCamera } from './ChaseCamera';
import { FlyCamera } from './FlyCamera';
import { HoodCamera } from './HoodCamera';
import { Jolt } from './Jolt';
import { OrbitCamera } from './OrbitCamera';
import { PortraitCamera } from './PortraitCamera';
import { SeatCamera } from './SeatCamera';
import { TruckCamera } from './TruckCamera';
import { Wish } from './Wish';

export type CameraMode = 'seat' | 'hood' | 'chase' | 'orbit' | 'fly';
/** The camera key goes through these. */
export const VIEWS: readonly CameraMode[] = ['chase', 'seat', 'hood', 'orbit'];

/** Field of view from bottom to top, degrees. That from the driver's seat is set by the player, for the car and for the truck. */
const FOV: Record<Exclude<CameraMode, 'seat'>, number> = { hood: 60, chase: 55, orbit: 45, fly: 60 };
/**
 * In a window of unusual shape that has to give way, degrees from side to side: at least so much, or the dashboard would not fit in, and
 * at most so much, or everything at the sides would be stretched.
 */
const ACROSS = { least: 64, most: 126 };
/**
 * In a cabin things are closer to the eyes than anywhere else, so there the camera sees from this share of the usual distance on. With
 * precise depth that is 3 cm and costs nothing. In a browser without it, it is 13 cm: just enough for headrest, pillars and roof with the usual
 * field of view. Depth has steps there, and they grow by the same factor, to half a metre at a distance of 1 km: far shorelines can flicker.
 */
const SEAT_NEAR = 0.32;
/** How much a blow shakes each view when the dial for the movements of the head stands in its middle. Whoever looks on from further away stands still. */
const SHAKES: Record<CameraMode, number> = { seat: 1, hood: 1, chase: 0.45, orbit: 0, fly: 0 };

export class CameraRig {
  private current: CameraMode = 'chase';
  /** The last view that belongs to the vehicle. The one to come back to from the air. */
  private driving: CameraMode = 'chase';
  private readonly chase: ChaseCamera;
  private readonly truck: TruckCamera;
  private readonly seat: SeatCamera;
  private readonly hood: HoodCamera;
  private readonly orbit: OrbitCamera;
  private readonly fly: FlyCamera;
  private readonly portrait: PortraitCamera;
  /** The player is choosing a vehicle: show it from its best side. */
  private posing = false;
  /** The controls screen shows the view from the driver's seat, whatever the player has chosen. */
  private visiting = false;
  /** Go straight to the right place at the next update instead of gliding there. */
  private jump = true;
  /** Where this class last left the camera. If it is somewhere else, somebody moved it on purpose. */
  private readonly left = new THREE.Vector3();
  private borrowed = false;
  private readonly wish = new Wish();
  private readonly jolt = new Jolt();
  /** The nearest that the renderer lets a camera see, metres. */
  private readonly near: number;

  constructor(readonly camera: THREE.PerspectiveCamera, readonly input: Input, readonly origin: FloatingOrigin, readonly ground: Ground) {
    this.chase = new ChaseCamera(origin, ground);
    this.truck = new TruckCamera(origin, ground);
    this.seat = new SeatCamera();
    this.hood = new HoodCamera();
    this.orbit = new OrbitCamera(origin, ground);
    this.fly = new FlyCamera(origin, ground);
    this.portrait = new PortraitCamera(origin, ground);
    this.left.copy(camera.position);
    this.near = camera.near;
  }

  get mode(): CameraMode {
    return this.visiting ? 'seat' : this.current;
  }

  set mode(mode: CameraMode) {
    const inside = this.current === 'seat';
    if (mode === 'fly' && this.current !== 'fly') this.fly.startFrom(this.camera);
    this.current = mode;
    if (mode !== 'fly') this.driving = mode;
    this.input.flying = mode === 'fly'; // the movement keys now belong to the camera, not the car
    this.input.around = mode === 'orbit'; // and here some buttons bring it closer
    this.takeBack(mode !== 'fly' || inside); // nobody flies through the roof: from the seat it starts behind the vehicle
  }

  set choosing(on: boolean) {
    if (on !== this.posing) this.jump = true;
    this.posing = on;
  }

  get seated(): boolean {
    return this.visiting;
  }

  /** The view from the driver's seat for a while. The chosen one comes back afterwards, and the free camera to its place in the air. */
  set seated(on: boolean) {
    if (on === this.visiting) return;
    this.visiting = on;
    this.takeBack(on || this.current !== 'fly');
  }

  /** The next one of the views that belong to the vehicle. From the air it goes back to the last one. */
  next(): void {
    this.mode = this.current === 'fly' ? this.driving : VIEWS[(VIEWS.indexOf(this.current) + 1) % VIEWS.length]!;
  }

  /** Takes off, or goes back to the vehicle. */
  toggleFlying(): void {
    this.mode = this.current === 'fly' ? this.driving : 'fly';
  }

  /** The driver has his head out of the window. */
  get leaning(): boolean {
    return this.mode === 'seat' && this.seat.leaning;
  }

  /** Jump straight to the right place instead of gliding (after a teleport). */
  snap(): void {
    this.takeBack(true);
  }

  /** Something has hit the vehicle and pushed it that way, one metre long, which has changed its speed by so much, m/s. */
  shake(push: THREE.Vector3, deltaV: number): void {
    this.jolt.hit(push, deltaV, this.camera);
  }

  /** From now on the camera is moved by this class again, whoever has placed it. */
  private takeBack(jump: boolean): void {
    if (jump) this.jolt.stop();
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
    const view = this.posing ? 'chase' : this.mode; // while a vehicle is being chosen it is seen from outside, whatever the last view was
    this.focus(view, vehicle);
    const wish = this.wish.read(input);
    if (view === 'fly') {
      if (this.jump && vehicle) { // the car was moved to another place: go and look at it there
        this.behind(vehicle).update(camera, dt, vehicle, wish, true);
        this.fly.startFrom(camera);
      }
      this.fly.update(camera, dt, input, wish);
    } else if (!vehicle) return;
    else if (this.posing && vehicle.views.portrait) this.portrait.update(camera, vehicle);
    else if (view === 'seat') this.seat.update(camera, dt, vehicle, wish, input.controls.dial('headMovement'), this.jump);
    else (view === 'hood' ? this.hood : view === 'orbit' ? this.orbit : this.behind(vehicle)).update(camera, dt, vehicle, wish, this.jump);
    this.jump = false;
    this.jolt.update(dt, camera, this.posing ? 0 : SHAKES[view] * Math.min(1.5, 2 * input.controls.dial('headMovement')));
    camera.updateMatrixWorld(true);
    this.left.copy(camera.position);
  }

  /** How much the camera takes in, and from how near on it sees. */
  private focus(view: CameraMode, vehicle: Vehicle | null): void {
    const { camera } = this;
    const seat = view === 'seat';
    const fov = seat ? fitting(this.input.controls.dial(vehicle?.dash.truck ? 'truckSeatView' : 'seatView'), camera.aspect) : FOV[view];
    const near = seat ? this.near * SEAT_NEAR : this.near;
    if (camera.fov === fov && camera.near === near) return;
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

/** The field of view from bottom to top, degrees, that keeps to the limits from side to side in a window that is `aspect` times as wide as high. */
export function fitting(fov: number, aspect: number): number {
  const upwards = (across: number) => (Math.atan(Math.tan((across * Math.PI) / 360) / aspect) * 360) / Math.PI;
  return clamp(fov, upwards(ACROSS.least), upwards(ACROSS.most));
}
