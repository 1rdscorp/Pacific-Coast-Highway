/**
 * Dresses the physics of a car, a tractor or a trailer in its GLB model: the wheels roll, steer and follow the road, the brake
 * calipers go with them, the steering wheel turns and the lamps light up. docs/MODELS.md lists the names it looks for; any of
 * them may be missing.
 */
import * as THREE from 'three';
import { isGlass } from '../assets/fromBlender';
import type { WiperSettings } from '../config/wipers';
import { inSight } from '../render/couldSee';
import { throwsBack } from '../world/light/lampPatch';
import { axisOfWheel } from './axes';
import { letBead } from './beads';
import { BodyLamps } from './BodyLamps';
import { CabGlass } from './CabGlass';
import { isInside, lightCabin } from './cabinLight';
import type { WheelPlace } from './checkModel';
import type { Wheel } from './parts/Wheel';
import { SPECIAL } from './prepareModel';
import { SpinningRim } from './SpinningRim';
import { Turning } from './Turning';
import type { Outlook } from './Vehicle';

/** Front and rear, left and right: the wheels of a car, and those of a trailer with two axles. */
export const WHEEL_NAMES = ['fl', 'fr', 'rl', 'rr'] as const;
/** A tractor has an axle in the middle too. */
export const TRACTOR_WHEEL_NAMES = ['fl', 'fr', 'ml', 'mr', 'rl', 'rr'] as const;

/** What throws the light of headlights back: reflecting tape and plates. */
const SHEET = /^(reflector|plate)$/;

/** Rain stands in drops on what is smoother than this: paint and glass, but not tyres and rubber. */
const SMOOTH = 0.6;

/** A hard landing pushes a wheel up further than this for a moment. That is not drawn, or it would show through the bodywork. Metres. */
const HIGHEST = 0.1;

/**
 * The finely made inside of a cabin is drawn while the camera is this close to its middle, and until it is a little further away: or it would come
 * and go while somebody walks round the vehicle at just that distance. Metres.
 */
const NEAR = { comes: 4.5, goes: 5 };
/** The origin of a wheel is in its middle if it is no further from its axle than this, and no further out along that, metres. */
const OFF = { beside: 0.01, along: 0.1 };

/** One corner of the car: `upright` goes up and down and steers, `hub` inside it rolls. */
interface Corner { upright: THREE.Group; hub: THREE.Group; rims: SpinningRim[]; rest: number; lift: number; steer: number }

export class CarModel {
  private readonly corners: (Corner | null)[];
  readonly lamps: BodyLamps;
  private readonly column: Turning | null;
  /** What is inside, as it is seen from near by, and a plainer one for the view from further away. */
  private readonly cabin: THREE.Object3D | null;
  private readonly cabinFar: THREE.Object3D | null;
  /** Middle of the cabin in the frame of the model. */
  private readonly middle = new THREE.Vector3();
  /** Somebody is near enough to see its details. */
  private near = false;
  /** The windows of the cabin with their wipers, or null if there are none. */
  readonly glass: CabGlass | null = null;

  /**
   * `sag` is how far the tyres are squashed at rest, on average: the whole model stands that much lower, tyres in the road. `cab` says where the driver's eyes are in the
   * model, and how fast its wipers go.
   */
  constructor(
    readonly model: THREE.Object3D, private readonly wheels: Wheel[], private readonly sag: number, names: readonly string[] = WHEEL_NAMES,
    cab?: { eyes: readonly number[]; wipers: WiperSettings },
  ) {
    model.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
        if (isInside(m)) lightCabin(m);
        // with only the faces away from the sun, light falls through the open wheel arches into the car's own shadow
        m.shadowSide = THREE.DoubleSide;
        if (isGlass(m) || SPECIAL.test(m.name)) o.castShadow = false; // nobody misses the shadow of a window, a lens or a dial
        if (SHEET.test(m.name)) throwsBack(m);
        if (!isInside(m) && !SPECIAL.test(m.name) && m.roughness < SMOOTH) letBead(m);
      }
    });
    this.lamps = new BodyLamps(model);
    this.corners = names.map((id) => {
      const wheel = model.getObjectByName(`wheel_${id}`);
      return wheel ? corner(model, wheel, model.getObjectByName(`caliper_${id}`)) : null;
    });
    const column = model.getObjectByName('steering_wheel');
    this.column = column ? new Turning(column, axisOfWheel(column, model)) : null;
    this.cabin = model.getObjectByName('cabin') ?? null;
    this.cabinFar = model.getObjectByName('cabin_far') ?? null;
    if (this.cabin) {
      this.cabin.traverse((o) => { o.castShadow = false; }); // nobody inside sees the shadows on the road, and from outside there is the other one
      model.worldToLocal(new THREE.Box3().setFromObject(this.cabin).getCenter(this.middle));
      this.glass = CabGlass.of(model, this.cabin, cab ? new THREE.Vector3(...cab.eyes as [number, number, number]) : this.middle, cab?.wipers);
      this.showCabin(true);
    }
  }

  /** Shows the wheels `behind` seconds before the last physics tick, whose length is `tick` seconds. `handwheel` is the steering wheel's turn to the right, radians. */
  pose(behind: number, tick: number, handwheel: number): void {
    const back = behind / tick;
    this.corners.forEach((c, i) => {
      const w = this.wheels[i]!;
      if (!c) return;
      const lift = Math.min(w.lift + (c.lift - w.lift) * back, HIGHEST);
      c.upright.position.y = c.rest + this.sag - w.spec.weight / w.spec.tyreSpring + lift;
      c.upright.rotation.y = w.steer + (c.steer - w.steer) * back;
      c.hub.rotation.x = w.angle - w.spin * behind;
      for (const rim of c.rims) rim.turn(w.spin);
    });
    this.column?.turn(handwheel);
  }

  /**
   * Shows the cabin with all its details only to a camera that is near enough to see them, as those in the driver's seat and on the hood always are. Over the
   * hood one mostly looks away from it: then there is nothing of the inside to draw.
   */
  seenFrom(camera: THREE.PerspectiveCamera, from: Outlook): void {
    if (!this.cabin) return;
    const far = from === 'outside' ? this.model.localToWorld(place.copy(this.middle)).distanceTo(camera.position) : 0;
    this.near = far < (this.near ? NEAR.goes : NEAR.comes);
    this.showCabin(from !== 'hood' || this.looksIn(camera));
  }

  private showCabin(on: boolean): void {
    this.cabin!.visible = on && (this.near || !this.cabinFar); // without a plain one the vehicle would be an empty shell from further away
    if (this.cabinFar) this.cabinFar.visible = on && !this.near;
  }

  /** Whether there is a window in the picture. A car without any may be an open one. */
  private looksIn(camera: THREE.PerspectiveCamera): boolean {
    if (!this.glass) return true;
    this.model.updateWorldMatrix(true, false);
    toPicture.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.model.matrixWorld);
    const { box, corners } = this.glass;
    return inSight(box, box.length, toPicture) && inSight(corners, 3, toPicture);
  }

  /** Before each physics tick: remembers how the wheels stood. */
  remember(): void {
    this.corners.forEach((c, i) => {
      if (c) [c.lift, c.steer] = [this.wheels[i]!.lift, this.wheels[i]!.steer];
    });
  }

  dispose(): void {
    this.glass?.dispose();
    for (const c of this.corners) for (const rim of c?.rims ?? []) rim.dispose();
  }
}

/**
 * Hangs a wheel and its caliper on an upright in the middle of the wheel, whatever they hang under in the model and
 * whichever way round they were made. The middle is the wheel's own origin, unless that is beside its axle or far out along it: a wheel is
 * round, so the middle of the box around it does as well.
 */
function corner(model: THREE.Object3D, wheel: THREE.Object3D, caliper: THREE.Object3D | undefined): Corner {
  const upright = new THREE.Group();
  const hub = new THREE.Group();
  model.add(upright);
  upright.add(hub);
  model.updateWorldMatrix(true, true);
  const middle = model.worldToLocal(new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3()));
  model.worldToLocal(wheel.getWorldPosition(upright.position));
  const { x, y, z } = middle.clone().sub(upright.position);
  if (Math.hypot(y, z) > OFF.beside || Math.abs(x) > OFF.along) upright.position.copy(middle);
  upright.updateWorldMatrix(true, true);
  hub.attach(wheel);
  if (caliper) upright.attach(caliper);
  const rims = allButTheTyre(wheel);
  for (const rim of rims) rim.castShadow = false; // that of the tyre hides it, and every part that casts one is drawn again for each shadow map
  const side = upright.position.x < 0 ? -1 : 1;
  return { upright, hub, rims: rims.map((rim) => SpinningRim.of(rim, hub, side)).filter((r) => !!r), rest: upright.position.y, lift: 0, steer: 0 };
}

/** The tyre is the largest part of a wheel. */
function allButTheTyre(wheel: THREE.Object3D): THREE.Mesh[] {
  const size = (m: THREE.Mesh) => {
    m.geometry.computeBoundingSphere();
    return m.geometry.boundingSphere!.radius;
  };
  const parts: THREE.Mesh[] = [];
  wheel.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });
  return parts.sort((a, b) => size(b) - size(a)).slice(1);
}

/** A grey box on wheels, for when the model cannot be read. Stands on y = 0, half way between its axles. */
export function plainCar(size: { width: number; height: number; length: number }, clearance: number, ahead: number, wheels: readonly WheelPlace[]): THREE.Group {
  const g = new THREE.Group();
  const height = size.height - clearance;
  const body = new THREE.Mesh(new THREE.BoxGeometry(size.width, height, size.length), new THREE.MeshStandardMaterial({ color: 0x9aa3a8 }));
  body.position.set(0, clearance + height / 2, ahead);
  g.add(body);
  wheels.forEach(({ x, z, radius }, i) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.22, 20).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x202224 }));
    wheel.name = `wheel_${WHEEL_NAMES[i]}`;
    wheel.position.set(x * 1.18, radius, z);
    g.add(wheel);
  });
  return g;
}

const place = new THREE.Vector3();
const toPicture = new THREE.Matrix4();
