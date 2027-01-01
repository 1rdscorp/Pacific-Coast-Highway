/**
 * Dresses the physics of a car, a tractor or a trailer in its GLB model: the wheels roll, steer and follow the road, the brake
 * calipers go with them, the steering wheel turns and the lamps light up. Axles and springs are in Underpinnings.ts. docs/MODELS.md
 * lists the names it looks for; any of them may be missing.
 */
import * as THREE from 'three';
import { isGlass } from '../assets/fromBlender';
import type { WiperSettings } from '../config/wipers';
import { inSight } from '../render/couldSee';
import { throwsBack } from '../world/light/lampPatch';
import { axisOfWheel } from './axes';
import { letBead } from './beads';
import { BeamAxle } from './BeamAxle';
import { BodyLamps } from './BodyLamps';
import { CabGlass } from './CabGlass';
import { isInside, lightCabin } from './cabinLight';
import type { WheelPlace } from './checkModel';
import { cornerOf, type Corner } from './corner';
import type { Wheel } from './parts/Wheel';
import { SPECIAL } from './prepareModel';
import { Turning } from './Turning';
import { Underpinnings, type Axle } from './Underpinnings';
import type { Outlook } from './Vehicle';

/** Front and rear, left and right: the wheels of a car, and those of a trailer with two axles. */
export const WHEEL_NAMES = ['fl', 'fr', 'rl', 'rr'] as const;
/** A tractor has an axle in the middle too. */
export const TRACTOR_WHEEL_NAMES = ['fl', 'fr', 'ml', 'mr', 'rl', 'rr'] as const;

/** What throws the light of headlights back: reflecting tape and plates. */
const SHEET = /^(reflector|plate)$/;

/** Rain stands in drops on what is smoother than this: paint and glass, but not tyres and rubber. */
const SMOOTH = 0.6;

/**
 * The finely made inside of a cabin is drawn while the camera is this close to its middle, and until it is a little further away: or it would come
 * and go while somebody walks round the vehicle at just that distance. Metres.
 */
const NEAR = { comes: 4.5, goes: 5 };
/** Two wheels with a beam between them. */
interface Pair { beam: BeamAxle; left: Corner; right: Corner }
/** In the place of a wheel that the model does not have. */
const NO_WHEEL = { up: 0 };

export class CarModel {
  private readonly corners: (Corner | null)[];
  private readonly pairs: Pair[] = [];
  private readonly underpinnings: Underpinnings | null;
  readonly lamps: BodyLamps;
  private readonly column: Turning | null;
  /** What is inside, as it is seen from near by, and a plainer one for the view from further away. */
  private readonly cabin: THREE.Object3D | null;
  private readonly cabinFar: THREE.Object3D | null;
  /** Somebody at the wheel, for everybody but whoever sits there. */
  private readonly driver: THREE.Object3D | null;
  /** Middle of the cabin in the frame of the model. */
  private readonly middle = new THREE.Vector3();
  /** Somebody is near enough to see its details. */
  private near = false;
  /** The windows of the cabin with their wipers, or null if there are none. */
  readonly glass: CabGlass | null = null;

  /**
   * `sag` is how far the tyres are squashed at rest, on average: the whole model stands that much lower, tyres in the road. `cab` says where the driver's eyes are in the
   * model, how fast its wipers go, and whether it is open to the sky.
   */
  constructor(
    readonly model: THREE.Object3D, private readonly wheels: Wheel[], private readonly sag: number, names: readonly string[] = WHEEL_NAMES,
    private readonly cab?: { eyes: readonly number[]; wipers: WiperSettings; open?: boolean },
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
    this.corners = names.map((id, k) => {
      const wheel = model.getObjectByName(`wheel_${id}`);
      return wheel ? cornerOf(model, wheel, model.getObjectByName(`caliper_${id}`), wheels[k]) : null;
    });
    this.underpinnings = Underpinnings.of(model, { f: this.axle('axle_front', names.indexOf('fl')), r: this.axle('axle_rear', names.indexOf('rl')) });
    const column = model.getObjectByName('steering_wheel');
    this.column = column ? new Turning(column, axisOfWheel(column, model)) : null;
    this.driver = model.getObjectByName('driver') ?? null;
    this.cabin = model.getObjectByName('cabin') ?? null;
    this.cabinFar = model.getObjectByName('cabin_far') ?? null;
    if (this.cabin) {
      // nobody inside sees the shadows on the road, and from outside there is the other one. But without a roof the sun throws those of the seats onto the floor, which belongs to the bodywork
      if (!cab?.open) this.cabin.traverse((o) => { o.castShadow = false; });
      model.worldToLocal(new THREE.Box3().setFromObject(this.cabin).getCenter(this.middle));
      this.glass = CabGlass.of(model, this.cabin, cab ? new THREE.Vector3(...cab.eyes as [number, number, number]) : this.middle, cab?.wipers, cab?.open);
      this.showCabin(true);
    }
  }

  /** One axle, and the number of its left wheel. Its wheels are tied together if the model has a beam of this name, or if the physics says so. */
  private axle(name: string, k: number): Axle {
    const [left, right] = [this.corners[k] ?? null, this.corners[k + 1] ?? null];
    const beam = left && right && (this.model.getObjectByName(name) || this.wheels[k]?.spec.beam) ? new BeamAxle(left.rest, right.rest, left.highest) : null;
    if (beam) {
      for (const c of [left!, right!]) {
        c.highest = Infinity; // one wheel gets further up than both together
        c.upright.rotation.order = 'ZYX'; // it steers about a pin that leans with the beam
      }
      this.pairs.push({ beam, left: left!, right: right! });
    }
    return { beam, left: left ?? NO_WHEEL, right: right ?? NO_WHEEL };
  }

  /** Shows the wheels `behind` seconds before the last physics tick, whose length is `tick` seconds. `handwheel` is the steering wheel's turn to the right, radians. */
  pose(behind: number, tick: number, handwheel: number): void {
    const back = behind / tick;
    this.corners.forEach((c, i) => {
      const w = this.wheels[i]!;
      if (!c) return;
      const { upright, hub, rest, was } = c;
      c.up = this.sag - w.spec.weight / w.spec.tyreSpring + Math.min(w.lift + (was.lift - w.lift) * back, c.highest);
      c.aside = w.aside + (was.aside - w.aside) * back;
      upright.position.y = rest.y + c.up;
      upright.rotation.y = w.steer + (was.steer - w.steer) * back;
      hub.rotation.x = w.angle - w.spin * behind;
      for (const rim of c.rims) rim.turn(w.spin);
    });
    for (const { beam, left, right } of this.pairs) {
      beam.stand(left.up, right.up, left.aside);
      left.upright.position.copy(left.rest).applyMatrix4(beam.moved);
      right.upright.position.copy(right.rest).applyMatrix4(beam.moved);
      left.upright.rotation.z = right.upright.rotation.z = beam.lean;
    }
    this.column?.turn(handwheel);
  }

  /**
   * Shows the cabin with all its details only to a camera that is near enough to see them, as those in the driver's seat and on the hood always are. Over the
   * hood one mostly looks away from it: then there is nothing of the inside to draw. And what is under the vehicle can be seen from outside only.
   */
  seenFrom(camera: THREE.PerspectiveCamera, from: Outlook): void {
    if (this.driver) this.driver.visible = from !== 'seat';
    if (this.underpinnings) {
      this.underpinnings.visible = from === 'outside';
      if (from === 'outside') this.underpinnings.show();
    }
    if (!this.cabin) return;
    const far = from === 'outside' ? this.model.localToWorld(place.copy(this.middle)).distanceTo(camera.position) : 0;
    this.near = far < (this.near ? NEAR.goes : NEAR.comes);
    this.showCabin(from !== 'hood' || this.looksIn(camera));
  }

  private showCabin(on: boolean): void {
    this.cabin!.visible = on && (this.near || !this.cabinFar); // without a plain one the vehicle would be an empty shell from further away
    if (this.cabinFar) this.cabinFar.visible = on && !this.near;
  }

  /** Whether there is a window in the picture, or anything of a cabin that is open to the sky. */
  private looksIn(camera: THREE.PerspectiveCamera): boolean {
    if (!this.glass) return true;
    this.model.updateWorldMatrix(true, false);
    toPicture.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.model.matrixWorld);
    const { box, corners } = this.glass;
    return inSight(box, box.length, toPicture) && (this.cab?.open || inSight(corners, 3, toPicture));
  }

  /** Before each physics tick: remembers how the wheels stood. */
  remember(): void {
    this.corners.forEach((c, i) => {
      if (!c) return;
      const { lift, steer, aside } = this.wheels[i]!;
      [c.was.lift, c.was.steer, c.was.aside] = [lift, steer, aside];
    });
  }

  dispose(): void {
    this.glass?.dispose();
    this.underpinnings?.dispose();
    for (const c of this.corners) for (const rim of c?.rims ?? []) rim.dispose();
  }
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
