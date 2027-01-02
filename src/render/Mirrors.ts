/**
 * What the mirrors of the car and of the truck show.
 *
 * For each mirror an ordinary second camera looks back and paints what it sees into a small picture. The glass in the vehicle's model
 * shows these pictures, and so do the two panels that the page has for the truck. (three.js has ready-made mirrors, but with the
 * reversed depth buffer of this game everything that they should show gets lost.)
 *
 * What one sees in a real mirror changes with the place of the head. These pictures do not follow it. Those of the car are right for the
 * driver's eyes, which seem to be as far behind a flat glass as they are in front of it: so the camera stands there. In the truck, true pictures
 * would show too little of the trailer to judge it by, and the camera stands in the glass itself (`curve` in MirrorView).
 *
 * Seeing the world a second time is expensive. So a picture is painted the more often the larger it is on the page, never too many in one frame, and
 * none while nobody can see a mirror. They show the land in the detail that was chosen for the main view, with every other vertex left out
 * (TileView). They borrow the shadows of the main view (SunShadows), have simpler plants of their own (Plants), show small things only near by
 * (inView.ts) and leave out what is too small to be seen in them (layers.ts), and everything of the vehicle itself that a mirror cannot see.
 *
 * A mirror swaps left and right. A camera cannot do that without turning every surface inside out, so the pictures are painted the
 * plain way and swapped where they are shown.
 */
import * as THREE from 'three';
import type { GraphicsPreset } from '../config/graphics';
import { isInside } from '../vehicles/cabinLight';
import type { MirrorView, PanelName, Vehicle } from '../vehicles/Vehicle';
import type { SunShadows } from '../world/atmosphere/SunShadows';
import { paintingMirror } from '../world/inView';
import { couldSee } from './couldSee';
import type { FinalPass, Place } from './FinalPass';
import { ONE_MIRROR, ONLY_MAIN_VIEW, ONLY_MIRRORS } from './layers';
import { behindGlass, MirrorGlass } from './MirrorGlass';

/** What is closer to the glass than this is left out: the housing of the mirror and its arms. Metres. */
const NEAR = 0.5;
/**
 * Glass in the model that is as high as this gets a new picture in every frame, as a share of the height of the page. For smaller glass it is the
 * less often the smaller its area is: one frame in four at half the height. So a picture costs what it is worth, and none ever stands still.
 */
const LARGE = 0.1;
/** Smaller than this, three pixels of a thousand, nobody can tell whether the glass shows anything. */
const LEAST = 0.003;
/** While fog hides the view, each picture is painted in one frame out of so many. Then nothing has to be prepared when somebody sees it. */
const IN_FOG = 16;
/**
 * A picture that has missed so many turns shows a place that the vehicle has left. The glass was out of sight, or so small until now that it had a
 * turn only now and then. Such a picture is painted before anybody sees it. While all is well, none misses more than four.
 */
const LATE = 5;
/** Parts of the vehicle itself that fill less of a picture than this are left out of it, 0 to 1. */
const TRIFLE = 0.0025;
/** Everything looks smaller in a picture that shows more than this from side to side, radians. So it shows things less far away. */
const WIDE = 0.38;
/**
 * Materials that a trailer does without in the mirrors while it is on the truck. They see it from in front then and along its sides: nothing of what is
 * on its back, the tires but not the rims behind them, and of its lamps and reflectors less than a pixel as long as they do not glow. The same goes for
 * its legs. A trailer that stands somewhere by itself shows everything.
 */
const NOT_BEHIND_US = new Set([
  'brakelight', 'reverselight', 'indicator_left', 'indicator_right', 'plate', 'taillight', 'markerlight', 'reflector', 'rim',
]);
const LEGS = 'landing_gear';
/** These are on its sides too, and show the driver in the dark where it ends, or whether its turn signals work. */
const GLOWS_BEHIND_US = new Set(['markerlight', 'taillight', 'indicator_left', 'indicator_right']);

/** Where on the canvas the panels show each picture. */
export type MirrorPlaces = Record<PanelName, Place>;

interface Mirror {
  name: string;
  view: MirrorView;
  /** Middle of the glass, in the vehicle's own frame, and how far behind it the camera stands, metres. */
  at: THREE.Vector3;
  behind: number;
  camera: THREE.PerspectiveCamera;
  picture: THREE.WebGLRenderTarget | null;
  /** So many frames ago it was painted. Infinite if nothing is in it so far, or another place. */
  age: number;
  /** How many turns it has missed since, at the size in which it is seen in this frame. 0 while nobody can see it. */
  late: number;
  /** Where the model shows it. */
  glasses: MirrorGlass[];
}

/** The pictures that are painted in one frame: before the main view those that are too old to be seen, and after it those whose turn it is. */
type Plan = Readonly<Record<'before' | 'after', readonly Mirror[]>>;

export class Mirrors {
  /** Set these for every frame: where the panels are, or null while there are none; and whether fog hides the whole view. */
  panels: MirrorPlaces | null = null;
  covered = false;
  private mirrors: Mirror[] = [];
  private vehicle: Vehicle | null = null;
  /** For this frame, or null while that has not been decided. */
  private plan: Plan | null = null;
  /** Sees all that the mirrors show together. */
  private readonly sweep = new THREE.PerspectiveCamera();
  /** How many pictures may be painted now, mostly a part of one. */
  private allowed = 0;
  /** The vehicle has jumped, or is another one, and the shadows of the last main view know nothing of that. */
  private jumped = false;
  private painting = false;

  constructor(private preset: GraphicsPreset) {}

  /** The player has got this vehicle. It may have no mirrors. */
  carry(vehicle: Vehicle): void {
    for (const { picture, glasses } of this.mirrors) {
      picture?.dispose();
      for (const glass of glasses) glass.dispose();
    }
    this.vehicle = vehicle;
    const { mirrors, driver } = vehicle.views;
    this.mirrors = Object.entries(mirrors ?? {}).map(([name, view], i) => {
      turned.setFromEuler(turnBack(view.left, view.down));
      const [own, ...others] = [name, ...(view.also ?? [])].map((glass) => MirrorGlass.find(vehicle.object, glass, view, driver, turned));
      const at = own?.middle ?? view.at;
      const behind = behindGlass(view, at, driver);
      const camera = new THREE.PerspectiveCamera((2 * Math.atan(Math.tan(view.across / 2) / view.shape) * 180) / Math.PI, view.shape, behind + NEAR);
      camera.layers.enable(ONLY_MIRRORS);
      camera.layers.enable(ONE_MIRROR + i);
      return { name, view, at, behind, camera, picture: null, age: Infinity, late: 0, glasses: [own, ...others].filter((g) => !!g) };
    });
    this.leaveOut(vehicle);
    this.widen();
    this.setPreset(this.preset);
  }

  /** Every part of the vehicle that a mirror cannot show would cost it a draw call. */
  private leaveOut(vehicle: Vehicle): void {
    const { object, bodies } = vehicle;
    // a car or a tractor never moves in its own mirrors, so it is enough to find out once what they can see of it
    object.updateWorldMatrix(true, true);
    for (const { camera, at, behind, view } of this.mirrors) {
      this.hang(camera, at, view.left, view.down, behind);
      camera.updateMatrixWorld();
    }
    object.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !part.layers.isEnabled(0)) return;
      part.layers.set(ONLY_MAIN_VIEW);
      const inside = isInside(part.material as THREE.Material); // that shows only in the mirror which hangs there
      this.mirrors.forEach(({ name, camera }, i) => {
        if ((!inside || name === 'inside') && couldSee(camera, part) > TRIFLE) part.layers.enable(ONE_MIRROR + i);
      });
    });
    for (const { object: trailer } of bodies.slice(1)) {
      trailer.traverse((part) => {
        if (!(part instanceof THREE.Mesh) || !(part.name === LEGS || NOT_BEHIND_US.has((part.material as THREE.Material).name))) return;
        const seen = THREE.Mesh.prototype.intersectsFrustum.bind(part);
        const glows = () => GLOWS_BEHIND_US.has((part.material as THREE.Material).name) && (part.material as THREE.MeshStandardMaterial).emissiveIntensity > 0;
        part.intersectsFrustum = (view) => (!this.painting || vehicle.dash.truck?.trailer !== 'on' || glows()) && seen(view);
      });
    }
  }

  /** Makes the view of `behind` wide enough for every corner of every picture. */
  private widen(): void {
    let [aside, up] = [0, 0];
    for (const { view, camera } of this.mirrors) {
      const top = Math.tan((camera.fov * Math.PI) / 360);
      turned.setFromEuler(turnBack(view.left, view.down));
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        ray.set(x * top * camera.aspect, y * top, -1).applyQuaternion(turned);
        aside = Math.max(aside, Math.abs(ray.x / ray.z));
        up = Math.max(up, Math.abs(ray.y / ray.z));
      }
    }
    this.sweep.fov = (2 * Math.atan(up) * 180) / Math.PI;
    this.sweep.aspect = aside / up;
  }

  /** Makes new pictures: the picture quality has changed, or the graphics card has lost everything. */
  setPreset(preset: GraphicsPreset): void {
    this.preset = preset;
    const { pixels } = preset.mirrors;
    for (const m of this.mirrors) {
      m.picture?.dispose();
      const width = Math.round(pixels * (m.view.detail ?? 1));
      m.picture = new THREE.WebGLRenderTarget(width, Math.round(width / m.camera.aspect), {
        type: THREE.HalfFloatType, samples: preset.mirrors.samples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      });
      m.camera.far = preset.viewDistance;
      m.camera.updateProjectionMatrix();
      for (const glass of m.glasses) glass.picture = m.picture.texture;
    }
    this.jump();
  }

  /** The vehicle has been put down at another place, or is another one. */
  jump(): void {
    for (const m of this.mirrors) m.age = Infinity;
    this.jumped = !!this.preset.shadows;
  }

  /** What is painted in this frame depends on how large this camera sees each glass, and on how old its picture is. */
  private decide(camera: THREE.Camera): Plan {
    const { panels, covered } = this;
    camera.updateMatrixWorld();
    let earned = 0;
    for (const m of this.mirrors) {
      const height = panels ? LARGE : Math.max(0, ...m.glasses.map((glass) => glass.height(camera)));
      const share = covered ? 1 / IN_FOG : height > LEAST ? Math.min(1, (height / LARGE) ** 2) : 0;
      m.age++;
      m.late = share && m.age * share;
      earned += share;
    }
    const seen = this.mirrors.filter((m) => m.late).sort((a, b) => b.late - a.late);
    const before = covered ? [] : seen.filter((m) => m.late > LATE);
    const most = Math.min(this.preset.mirrors.perFrame, this.vehicle?.views.mirrorsAtOnce ?? Infinity);
    this.allowed = before.length ? 0 : this.allowed + Math.min(earned, most);
    const count = Math.floor(this.allowed);
    this.allowed -= count;
    return { before, after: seen.slice(0, count) };
  }

  /**
   * Call this in every frame when vehicle and camera are in their places. It gives a camera that sees everything that the mirrors are going to show, so that
   * the land and the plants there can be got ready. Null if no picture is painted in this frame.
   */
  behind(camera: THREE.Camera): THREE.PerspectiveCamera | null {
    const { before, after } = (this.plan = this.decide(camera));
    if (!before.length && !after.length) return null;
    this.hang(this.sweep, ray.copy(this.mirrors[0]!.at).setX(0), 0, 0);
    return this.sweep;
  }

  /** What to paint before the main view that is seen through this camera, and what after it. */
  wanted(when: keyof Plan, camera: THREE.Camera): readonly Mirror[] {
    const { [when]: pictures } = (this.plan ??= this.decide(camera));
    if (when === 'after') { // the main view has been painted, and the next frame is another matter
      this.plan = null;
      this.jumped = false;
    }
    return pictures;
  }

  /** Puts a camera in its place on the vehicle, or so far behind that. */
  private hang(camera: THREE.Camera, at: THREE.Vector3, left: number, down: number, behind = 0): void {
    const { object } = this.vehicle!;
    turned.setFromEuler(turnBack(left, down));
    camera.position.set(0, 0, behind).applyQuaternion(turned).add(at).applyQuaternion(object.quaternion).add(object.position);
    camera.quaternion.copy(object.quaternion).multiply(turned);
  }

  /** Paints these pictures, with the shadows that were painted last: for the main view of this frame, or of the one before. */
  paint(gl: THREE.WebGLRenderer, scene: THREE.Scene, shadows: SunShadows | null, pictures: readonly Mirror[]): void {
    for (const mirror of pictures) this.paintOne(gl, scene, shadows, mirror);
  }

  private paintOne(gl: THREE.WebGLRenderer, scene: THREE.Scene, shadows: SunShadows | null, mirror: Mirror): void {
    const { camera, view } = mirror;
    this.hang(camera, mirror.at, view.left, view.down, mirror.behind);
    shadows?.lend(camera);
    paintingMirror({ eye: camera.position, reach: this.preset.mirrors.distance * Math.min(1, WIDE / view.across) });
    gl.setRenderTarget(mirror.picture);
    this.painting = true;
    gl.render(scene, camera);
    this.painting = false;
    paintingMirror(null);
    mirror.age = this.jumped ? Infinity : 0; // with the wrong shadows it is good for one frame
  }

  /** Paints the panels over the finished picture on the canvas. */
  show(gl: THREE.WebGLRenderer, finalPass: FinalPass): void {
    const { panels } = this;
    if (panels) for (const { name, picture } of this.mirrors) finalPass.drawMirrored(gl, picture!, panels[name as PanelName]);
  }
}

/**
 * How a camera on the vehicle has to be turned to look back, so many radians to the left of straight behind and down from level. Cameras
 * look along their own -z, and the vehicle's front is at +z: one that is turned like the vehicle looks straight back.
 */
const turnBack = (left: number, down: number): THREE.Euler => angles.set(-down, -left, 0, 'YXZ');

const ray = new THREE.Vector3();
const angles = new THREE.Euler();
const turned = new THREE.Quaternion();
