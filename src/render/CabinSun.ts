/**
 * Where the sun shines into the cabin, for whoever sits in it or stands beside it.
 *
 * The shadows of the whole view (SunShadows) have pixels of some centimetres. Half a metre from the eyes that is far too coarse, and the edges
 * crawl, because the vehicle moves through them. On Low there are none, and the sun would shine through the roof. So the vehicle gets a small
 * shadow picture of its own, fixed to it: of all its solid parts, seen from the sun. It is painted again only when the vehicle has turned towards
 * the sun or the steering wheel has moved, takes three draw calls then, or four if somebody sits in the open, and does not exist while the camera is further away.
 */
import * as THREE from 'three';
import { isGlass } from '../assets/fromBlender';
import { smoothstep } from '../core/math';
import { cabinUniforms, isInside, knowsDaylight } from '../vehicles/cabinLight';
import type { Vehicle } from '../vehicles/Vehicle';
import { Painter } from '../world/ocean/Painter';
import { stages } from './stages';

/**
 * Width and height of the picture, pixels. It covers what is inside and no more, whichever way the sun shines, so a pixel is 2 to 5 mm wide: the
 * finer, the less the edges of light and shade tremble while the vehicle turns.
 */
const PIXELS = 1024;
/** The picture reaches this much further than what is inside, metres, for the looks that go beside a place (cabinLight.ts). */
const RIM = 0.02;
/**
 * The picture is wider than it has to be, by up to twice this, metres: so its pixels keep their size while the vehicle turns, over a range of angles. And their grid turns round a place
 * in front of the driver, so far down and ahead of his eyes. Otherwise one picture would catch what is as fine as a pixel and the next one would miss it, and vents would flicker.
 */
const ROOM = 0.1;
const BEFORE = new THREE.Vector3(0, -0.35, 0.7);
/**
 * Gaps no wider than so many pixels count as closed. Where two parts of a model do not quite meet, one picture finds the gap and the next one misses it, and light
 * would flicker in the cabin while the vehicle turns.
 */
const GAP = 2;
/** The camera is inside while it is no further than this from the driver's eyes, also when they lean over or out of the window, but not on the hood. Metres. */
const INSIDE = 1.1;
/**
 * And it is close by while it is no further than this from the middle of the cabin, metres. That is for a model without a finely made `cabin`, which
 * CarModel.ts shows only while somebody is close to it.
 */
const CLOSE = 5;
/**
 * Where the world has no shadows, the plain cabin that takes the place of the fine one gets the sun from this picture as well: all of it up to the
 * first distance from the middle, metres, and none from the second on. So the light does not change all at once. In the view from behind the car,
 * which begins at 6.5 m, the picture need not be painted.
 */
const FADES = { from: 5.2, to: 6.2 };
/** The shadows of the world are looked up in their second picture, which reaches from 7 to 28 % of their distance (SunShadows.ts). */
const SECOND = 0.15;
/**
 * Painted again when the sun has moved by this angle around the vehicle, or a part that turns has turned by so much, radians. A shadow has moved by less than
 * a millimetre then, or by a few on the steering wheel.
 */
const TURNED = { sun: 0.0005, part: 0.01 };
/** A surface is moved this many pixels of the picture off itself, and this many metres towards the sun, or it would lie in its own shadow. */
const LIFT = { pixels: 2.5, metres: 0.002 };
/** Parts that turn, and the driver, who is there for everybody but himself. They are looked at anew each time. */
const TURNS = /^(steering_wheel|driver)$/;
/** What never matters: the wheels and what moves with them, which are under the floor, and the plain cabin that is shown from further away. */
const NEVER = /^((wheel|caliper)_|(wipers|underpinnings|cabin_far)$)/;

export class CabinSun {
  private readonly stage = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly material = new THREE.MeshBasicMaterial({ name: 'CabinSun', side: THREE.DoubleSide, colorWrite: false, fog: false });
  /** What the sun sees, and the same without gaps: that is the one to compare with. */
  private seen: THREE.WebGLRenderTarget | null = null;
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly closer: Painter;
  private vehicle: Vehicle | null = null;
  /** The finely made inside of the vehicle, if it has a plainer one for the view from further away too, and that one if it knows its daylight. */
  private fine: THREE.Object3D | null = null;
  private plain: THREE.Object3D | null = null;
  /** The parts that turn, and how they stood in the last picture. */
  private turning: { part: THREE.Object3D; whole: THREE.Object3D; copy: THREE.Mesh; was: THREE.Quaternion }[] = [];
  /** Around everything inside, in the frame of the vehicle: a box, and the ball around that. Its radius is 0 if the model has no cabin. */
  private readonly inside = new THREE.Box3();
  private readonly cabin = new THREE.Sphere(new THREE.Vector3(), 0);
  /** Direction of the sun in the frame of the vehicle, and what it was in the last picture. */
  private readonly sun = new THREE.Vector3();
  private readonly painted = new THREE.Vector3();
  /** Width and height that the picture covers, metres. */
  private readonly size = new THREE.Vector2();
  /** From the frame of the vehicle to the picture. */
  private readonly view = new THREE.Matrix4();

  /** `reversed`: in the depth buffer larger numbers are nearer. */
  constructor(reversed = true) {
    this.closer = gapCloser(reversed);
    this.stage.matrixWorldAutoUpdate = false;
    stages.add(this.stage);
  }

  /** The player has got this vehicle. */
  carry(vehicle: Vehicle): void {
    this.empty();
    this.vehicle = vehicle;
    cabinUniforms.cabinOpen.value = Number(vehicle.open);
    const { object } = vehicle;
    this.fine = object.getObjectByName('cabin') ?? null;
    this.plain = null;
    const far = object.getObjectByName('cabin_far') ?? null;
    far?.traverse((o) => { if (o instanceof THREE.Mesh && knowsDaylight(o.geometry)) this.plain = far; });
    object.updateWorldMatrix(true, true);
    const inverse = new THREE.Matrix4().copy(object.matrixWorld).invert();
    const inside = this.inside.makeEmpty();
    const solid: THREE.Mesh[] = [];
    const visit = (part: THREE.Object3D): void => {
      if (NEVER.test(part.name)) return;
      if (part instanceof THREE.Mesh) {
        const material = part.material as THREE.Material;
        const at = part.geometry.getAttribute('position') as THREE.BufferAttribute;
        if (isInside(material)) inside.union(new THREE.Box3().setFromBufferAttribute(at).applyMatrix4(placed(part, inverse)));
        if (!isGlass(material)) solid.push(part);
      }
      part.children.forEach(visit);
    };
    visit(object);
    if (inside.isEmpty()) return;
    inside.expandByScalar(RIM).getBoundingSphere(this.cabin);
    const still: THREE.Mesh[] = [];
    for (const mesh of solid) {
      const part = turningParent(mesh, object);
      if (!part) still.push(mesh);
      else {
        const copy = this.add(mesh.geometry);
        this.turning.push({ part: mesh, whole: part, copy, was: new THREE.Quaternion(9, 9, 9, 9) });
      }
    }
    this.add(joined(still, inverse, this.cabin));
    this.painted.set(0, 0, 0);
  }

  private add(geometry: THREE.BufferGeometry): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    this.stage.add(mesh);
    return mesh;
  }

  /** The graphics card has lost everything, or another quality was chosen. */
  forget(): void {
    for (const picture of [this.seen, this.target]) {
      picture?.depthTexture?.dispose();
      picture?.dispose();
    }
    this.seen = this.target = null;
    this.painted.set(0, 0, 0);
    cabinUniforms.cabinPicture.value = null;
  }

  private empty(): void {
    for (const mesh of this.stage.children as THREE.Mesh[]) if (!this.turning.some(({ copy }) => copy === mesh)) mesh.geometry.dispose();
    this.stage.clear();
    this.turning = [];
    this.cabin.radius = 0;
    cabinUniforms.cabinSeen.value = 0;
  }

  /**
   * Call before the main view is painted. `sun` points towards it, or towards the moon at night. `shadows` is how far the shadows of the world reach, metres. While
   * neither sun nor moon `shines` there is nothing to paint.
   */
  prepare(gl: THREE.WebGLRenderer, camera: THREE.Camera, sun: THREE.Vector3, shadows = 0, shines = true): void {
    const { vehicle, cabin } = this;
    cabinUniforms.cabinSeen.value = cabinUniforms.cabinInside.value = 0;
    cabinUniforms.cabinAway.value.set(0, 0, 0, 0);
    if (!vehicle || !cabin.radius) return;
    const { object, views } = vehicle;
    turn.copy(object.quaternion).invert();
    eye.copy(camera.position).sub(object.position).applyQuaternion(turn);
    const counts = this.counts(eye.distanceTo(cabin.center), shadows > 0);
    if (!counts) return;
    this.sun.copy(sun).applyQuaternion(turn);
    object.updateMatrixWorld(true);
    if (shines && (this.sun.angleTo(this.painted) > TURNED.sun || this.partsMoved(object))) this.paint(gl, object);
    cabinUniforms.cabinSeen.value = counts;
    cabinUniforms.cabinInside.value = eye.distanceTo(views.driver) < INSIDE ? 1 : 0;
    const away = 2 * cabin.radius; // any place inside is outside after that
    cabinUniforms.cabinAway.value.set(sun.x * away, sun.y * away, sun.z * away, shadows * SECOND);
    cabinUniforms.cabinView.value.copy(object.matrixWorld).invert().premultiply(this.view);
  }

  /** How much the picture counts for an eye so many metres from the middle of the cabin, 0 to 1. */
  private counts(far: number, worldHasShadows: boolean): number {
    if (!this.fine) return Number(far <= CLOSE);
    if (this.fine.visible) return 1;
    return this.plain?.visible && !worldHasShadows ? 1 - smoothstep(FADES.from, FADES.to, far) : 0;
  }

  private partsMoved(object: THREE.Object3D): boolean {
    inverse.copy(object.matrixWorld).invert();
    return this.turning.some(({ part, whole, copy, was }) => (
      copy.visible !== whole.visible || was.angleTo(howTurned(place.multiplyMatrices(inverse, part.matrixWorld), turn)) > TURNED.part));
  }

  private paint(gl: THREE.WebGLRenderer, object: THREE.Object3D): void {
    const { camera, cabin: { center, radius } } = this;
    const reversed = gl.state.buffers.depth.getReversed();
    this.seen ??= picture();
    this.target ??= picture(reversed ? THREE.GreaterEqualCompare : THREE.LessEqualCompare);
    this.painted.copy(this.sun);
    inverse.copy(object.matrixWorld).invert();
    for (const { part, whole, copy, was } of this.turning) {
      copy.visible = whole.visible;
      copy.matrixWorld.multiplyMatrices(inverse, part.matrixWorld);
      howTurned(copy.matrixWorld, was);
    }
    // everything within three radii towards the sun can throw a shadow into the cabin, whose length lies along one side of the picture
    camera.position.copy(center).addScaledVector(this.sun, 3 * radius);
    camera.quaternion.setFromRotationMatrix(place.lookAt(camera.position, center, AHEAD));
    camera.updateMatrixWorld();
    const { min, max } = covered.copy(this.inside).applyMatrix4(camera.matrixWorldInverse);
    const { x, y } = anywhere.copy(this.vehicle!.views.driver).add(BEFORE).applyMatrix4(camera.matrixWorldInverse);
    const { size } = this;
    size.set(roomy(max.x - min.x, size.x), roomy(max.y - min.y, size.y));
    [camera.left, camera.right] = side(min.x, size.x, x);
    [camera.bottom, camera.top] = side(min.y, size.y, y);
    camera.near = 0;
    camera.far = 4 * radius;
    (camera as unknown as { _reversedDepth: boolean })._reversedDepth = reversed;
    camera.updateProjectionMatrix();
    const before = gl.getRenderTarget();
    gl.setRenderTarget(this.seen);
    gl.render(this.stage, camera);
    gl.setRenderTarget(before);
    this.closer.material.uniforms.seen!.value = this.seen.depthTexture;
    this.closer.paint(gl, this.target);
    // the depth runs from 1 near by to 0 far away, or from -1 to 1 the other way round without the precise depth buffer
    const lift = LIFT.metres / (4 * radius);
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).premultiply(reversed
      ? place.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, lift, 0, 0, 0, 1) : place.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5 - lift, 0, 0, 0, 1));
    cabinUniforms.cabinPicture.value = this.target.depthTexture;
    cabinUniforms.cabinLift.value = (LIFT.pixels * Math.max(camera.right - camera.left, camera.top - camera.bottom)) / PIXELS;
  }
}

/** What the picture covers to have room for so many metres: as much as `before`, unless that is too little or far too much. */
const roomy = (needed: number, before: number): number => (before >= needed && before < needed + 2 * ROOM ? before : Math.ceil(needed / ROOM) * ROOM);

/** Where a side of the picture begins and ends that covers so many metres from `min` on. A line between two pixels goes through `pivot`. */
function side(min: number, metres: number, pivot: number): [from: number, to: number] {
  const pixel = metres / (PIXELS - 1);
  const from = pivot - Math.ceil((pivot - min) / pixel) * pixel;
  return [from, from + PIXELS * pixel];
}

/** A picture of depths only. A shader reads them as they are, or `compare` says when a place that it asks about is in the light. */
function picture(compare: THREE.TextureComparisonFunction | null = null): THREE.WebGLRenderTarget {
  const depthTexture = new THREE.DepthTexture(PIXELS, PIXELS, THREE.UnsignedIntType);
  depthTexture.compareFunction = compare;
  depthTexture.minFilter = depthTexture.magFilter = compare ? THREE.LinearFilter : THREE.NearestFilter;
  return new THREE.WebGLRenderTarget(PIXELS, PIXELS, { depthTexture, format: THREE.RedFormat }); // there have to be colours too, but nobody looks at them
}

/** Copies such a picture without its gaps: what has something nearer to the sun on both sides, close by, is as near as the further one of them. */
function gapCloser(reversed: boolean): Painter {
  const closer = new Painter('CabinGaps', { seen: { value: null } }, /* glsl */ `
uniform highp sampler2D seen;
float near(int x, int y) { return float(NEARER) * texelFetch(seen, ivec2(gl_FragCoord.xy) + GAP * ivec2(x, y), 0).r; }
void main() {
  float across = min(near(-1, 0), near(1, 0));
  float along = min(near(0, -1), near(0, 1));
  gl_FragDepth = float(NEARER) * max(near(0, 0), max(across, along));
}`, { GAP, NEARER: reversed ? 1 : -1 });
  Object.assign(closer.material, { depthTest: true, depthWrite: true, colorWrite: false });
  return closer;
}

const placed = (part: THREE.Object3D, inverse: THREE.Matrix4) => new THREE.Matrix4().multiplyMatrices(inverse, part.matrixWorld);

/** A part may have been made larger or smaller, which a file does to store its points in fewer bytes. */
const howTurned = (matrix: THREE.Matrix4, into: THREE.Quaternion): THREE.Quaternion => {
  matrix.decompose(anywhere, into, anySize);
  return into;
};

/** The part that turns which this one belongs to, if any. */
function turningParent(part: THREE.Object3D, top: THREE.Object3D): THREE.Object3D | null {
  for (let p: THREE.Object3D | null = part; p && p !== top; p = p.parent) if (TURNS.test(p.name)) return p;
  return null;
}

/**
 * All these meshes in one, in the frame of the vehicle, without anything but their shape: that takes a single draw call. Triangles that do not
 * reach into the ball around the cabin are left out: roof, pillars and doors are in it, and what lies further out is lower than the windows.
 */
function joined(meshes: THREE.Mesh[], inverse: THREE.Matrix4, cabin: THREE.Sphere): THREE.BufferGeometry {
  const place: number[] = [];
  const index: number[] = [];
  const box = new THREE.Box3();
  for (const mesh of meshes) {
    const at = mesh.geometry.getAttribute('position');
    const own = mesh.geometry.getIndex();
    const into = placed(mesh, inverse);
    const corners = Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(into));
    /** What a corner is called among all of them, once it has been used. */
    const names = new Map<number, number>();
    for (let k = 0; k < (own ?? at).count; k += 3) {
      const triangle = [0, 1, 2].map((i) => (own ? own.getX(k + i) : k + i));
      if (!box.setFromPoints(triangle.map((i) => corners[i]!)).intersectsSphere(cabin)) continue;
      for (const i of triangle) {
        if (!names.has(i)) names.set(i, place.push(...corners[i]!.toArray()) / 3 - 1);
        index.push(names.get(i)!);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setIndex(index);
  return g;
}

const AHEAD = new THREE.Vector3(0, 0, 1);
const covered = new THREE.Box3();
const eye = new THREE.Vector3();
const turn = new THREE.Quaternion();
const inverse = new THREE.Matrix4();
const place = new THREE.Matrix4();
const anywhere = new THREE.Vector3();
const anySize = new THREE.Vector3();
