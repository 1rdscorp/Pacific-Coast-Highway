/**
 * Dresses the physics of a car, a tractor or a trailer in its GLB model: the wheels roll, steer and follow the road, the brake
 * calipers go with them, the steering wheel turns and the lamps light up. docs/MODELS.md lists the names it looks for; any of
 * them may be missing.
 */
import * as THREE from 'three';
import { inSight } from '../render/couldSee';
import { axisOfWheel } from './axes';
import { isInside, lightCabin } from './cabinLight';
import type { WheelPlace } from './checkModel';
import type { Wheel } from './parts/Wheel';
import { SPECIAL } from './prepareModel';
import { Turning } from './Turning';
import type { Outlook } from './Vehicle';

/** Front and rear, left and right: the wheels of a car, and those of a trailer with two axles. */
export const WHEEL_NAMES = ['fl', 'fr', 'rl', 'rr'] as const;
/** A tractor has an axle in the middle too. */
export const TRACTOR_WHEEL_NAMES = ['fl', 'fr', 'ml', 'mr', 'rl', 'rr'] as const;

/** How brightly a lamp's material glows when it is lit, on top of the colour it has in the model. */
const GLOW = { brakelight: 4, reverselight: 7 };
type LampName = keyof typeof GLOW;

/** A hard landing pushes a wheel up further than this for a moment. That is not drawn, or it would show through the bodywork. Metres. */
const HIGHEST = 0.1;

/**
 * The finely made inside of a cabin is drawn while the camera is this close to its middle, and until it is a little further away: or it would come
 * and go while somebody walks round the vehicle at just that distance. Metres.
 */
const NEAR = { comes: 4.5, goes: 5 };
/** Glass no further than this from the cabin is one of its windows, and not the cover of a lamp, metres. */
const WINDOW = 0.1;
/** The origin of a wheel is in its middle if it is no further from its axle than this, and no further out along that, metres. */
const OFF = { beside: 0.01, along: 0.1 };

/** The windows of a cabin as triangles, corner after corner, and the eight corners of a box around all of them. */
interface Windows { panes: THREE.Vector3[]; box: THREE.Vector3[] }
/** One corner of the car: `upright` goes up and down and steers, `hub` inside it rolls. */
interface Corner { upright: THREE.Group; hub: THREE.Group; rest: number; lift: number; steer: number }

export class CarModel {
  private readonly corners: (Corner | null)[];
  private readonly lamps: Record<LampName, THREE.MeshStandardMaterial[]> = { brakelight: [], reverselight: [] };
  private readonly lit: Record<LampName, boolean> = { brakelight: false, reverselight: false };
  private readonly column: Turning | null;
  /** What is inside, as it is seen from near by, and a plainer one for the view from further away. */
  private readonly cabin: THREE.Object3D | null;
  private readonly cabinFar: THREE.Object3D | null;
  /** Middle of the cabin in the frame of the model. */
  private readonly middle = new THREE.Vector3();
  /** Somebody is near enough to see its details. */
  private near = false;
  private readonly windows: Windows | null = null;

  /** `sag` is how far the tyres are squashed at rest, on average: the whole model stands that much lower, tyres in the road. */
  constructor(readonly model: THREE.Object3D, private readonly wheels: Wheel[], private readonly sag: number, names: readonly string[] = WHEEL_NAMES) {
    model.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
        if (isInside(m)) lightCabin(m);
        // with only the faces away from the sun, light falls through the open wheel arches into the car's own shadow
        m.shadowSide = THREE.DoubleSide;
        if (m.transparent || SPECIAL.test(m.name)) o.castShadow = false; // windows are transparent, and nobody misses the shadow of a lens or a dial
        const list = this.lamps[m.name as LampName];
        if (list && !list.includes(m)) list.push(m);
      }
    });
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
      this.windows = windowsOf(model, this.cabin);
      this.showCabin(true);
    }
    for (const name of Object.keys(GLOW) as LampName[]) { // the vehicle before may have left them on: models share their materials
      this.lit[name] = true;
      this.light(name, false);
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
    if (!this.windows) return true;
    this.model.updateWorldMatrix(true, false);
    toPicture.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.model.matrixWorld);
    const { box, panes } = this.windows;
    return inSight(box, box.length, toPicture) && inSight(panes, 3, toPicture);
  }

  /** Before each physics tick: remembers how the wheels stood. */
  remember(): void {
    this.corners.forEach((c, i) => {
      if (c) [c.lift, c.steer] = [this.wheels[i]!.lift, this.wheels[i]!.steer];
    });
  }

  light(name: LampName, on: boolean): void {
    if (this.lit[name] === on) return;
    this.lit[name] = on;
    for (const m of this.lamps[name]) {
      const own = (m.userData.unlit ??= { colour: m.emissive.clone(), strength: m.emissiveIntensity }) as { colour: THREE.Color; strength: number };
      m.emissive.copy(on ? m.color : own.colour);
      m.emissiveIntensity = on ? GLOW[name] : own.strength;
    }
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
  shadowOfLargestPart(wheel);
  return { upright, hub, rest: upright.position.y, lift: 0, steer: 0 };
}

/** Everything see-through that is on the cabin or close to it, in the frame of the model. */
function windowsOf(model: THREE.Object3D, cabin: THREE.Object3D): Windows | null {
  model.updateWorldMatrix(true, true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const near = new THREE.Box3().setFromObject(cabin).expandByScalar(WINDOW);
  const panes: THREE.Vector3[] = [];
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material as THREE.Material).transparent) return;
    const geometry = o.geometry as THREE.BufferGeometry;
    const [at, index] = [geometry.getAttribute('position'), geometry.getIndex()];
    for (let k = 0; k < (index ?? at).count; k += 3) {
      const triangle = [k, k + 1, k + 2].map((c) => new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(c) : c).applyMatrix4(o.matrixWorld));
      if (new THREE.Box3().setFromPoints(triangle).intersectsBox(near)) panes.push(...triangle.map((p) => p.applyMatrix4(toModel)));
    }
  });
  if (!panes.length) return null;
  const { min, max } = new THREE.Box3().setFromPoints(panes);
  return { panes, box: Array.from({ length: 8 }, (_, k) => new THREE.Vector3(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z)) };
}

/** The tyre's shadow hides the rim's and the hub's, and every part that casts one is drawn again for each shadow map. */
function shadowOfLargestPart(wheel: THREE.Object3D): void {
  const size = (m: THREE.Mesh) => {
    m.geometry.computeBoundingSphere();
    return m.geometry.boundingSphere!.radius;
  };
  const parts: THREE.Mesh[] = [];
  wheel.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });
  parts.sort((a, b) => size(b) - size(a)).slice(1).forEach((m) => { m.castShadow = false; });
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
