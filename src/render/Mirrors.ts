/**
 * What the mirrors of the car and of the truck show.
 *
 * For each mirror an ordinary second camera looks back and paints what it sees into a small picture. The glass in the vehicle's model
 * shows these pictures, and so do the two panels that the page has for the truck. (three.js has ready-made mirrors, but with the
 * reversed depth buffer of this game everything that they should show gets lost.)
 *
 * What one sees in a real mirror changes with the place of the head. These pictures do not follow it: each is right for the driver's
 * eyes, and in a flat mirror those seem to be as far behind the glass as they are in front of it. So the camera can stand there.
 *
 * Seeing the world a second time is expensive. So the pictures are painted in turns, and none while nobody can see a mirror. They show
 * the land in the detail that was chosen for the main view, with every other vertex left out (TileView). They borrow the shadows of the
 * main view (SunShadows), have simpler plants of their own (Plants), show small things only near by (inView.ts) and leave out what is
 * too small to be seen in them (layers.ts), and everything of the vehicle itself that a mirror cannot see.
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
/** Glass in the model shows live pictures from this height on, as a share of the height of the page. If it is smaller nobody can tell. */
const LEGIBLE = 0.035;
/** While no glass in sight is higher than this, one picture in two frames is enough: the driver of the truck who looks ahead sees only the small ones on the hood. */
const SMALL = 0.065;
/** While neither panels nor legible glass are in sight, a picture that is still wanted is painted every so many frames only. */
const SELDOM = 4;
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
  /** Nothing has been painted into it so far. */
  blank: boolean;
  /** Where the model shows it. */
  glasses: MirrorGlass[];
}

export class Mirrors {
  /** Set these for every frame: where the panels are, or null while there are none; and whether fog hides the whole view. */
  panels: MirrorPlaces | null = null;
  covered = false;
  private mirrors: Mirror[] = [];
  private vehicle: Vehicle | null = null;
  /** Sees all that the mirrors show together. */
  private readonly sweep = new THREE.PerspectiveCamera();
  private turn = 0;
  private pause = 0;
  private painting = false;
  /** Whether any picture was wanted in the last frame, and whether the panels were there. */
  private used = false;
  private shown = false;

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
      return { name, view, at, behind, camera, picture: null, blank: true, glasses: [own, ...others].filter((g) => !!g) };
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
        part.intersectsFrustum = (view) => !(this.painting && vehicle.dash.truck?.trailer === 'on') && seen(view);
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
      m.blank = true;
      m.camera.far = preset.viewDistance;
      m.camera.updateProjectionMatrix();
      for (const glass of m.glasses) glass.picture = m.picture.texture;
    }
  }

  /** A camera that sees everything that the mirrors show, so that the plants there can be got ready. Null while no picture is needed. */
  get behind(): THREE.PerspectiveCamera | null {
    const [mirror] = this.mirrors;
    if (!mirror || !(this.used || this.panels)) return null;
    this.hang(this.sweep, ray.copy(mirror.at).setX(0), 0, 0);
    return this.sweep;
  }

  /** Puts a camera in its place on the vehicle, or so far behind that. */
  private hang(camera: THREE.Camera, at: THREE.Vector3, left: number, down: number, behind = 0): void {
    const { object } = this.vehicle!;
    turned.setFromEuler(turnBack(left, down));
    camera.position.set(0, 0, behind).applyQuaternion(turned).add(at).applyQuaternion(object.quaternion).add(object.position);
    camera.quaternion.copy(object.quaternion).multiply(turned);
  }

  /**
   * Paints the pictures whose turn it is. Call this once the main view has been painted: only then is it known which glass the player
   * sees, and are there shadows to borrow.
   */
  paint(gl: THREE.WebGLRenderer, scene: THREE.Scene, shadows: SunShadows | null): void {
    const { panels } = this;
    const height = (m: Mirror) => Math.max(0, ...m.glasses.map((g) => g.height));
    // While fog hides the view all of them are painted too. Then nothing has to be prepared when the panels appear.
    const wanted = this.mirrors.filter((m) => panels || this.covered || m.blank || height(m) > LEGIBLE);
    const largest = Math.max(0, ...wanted.map(height));
    const every = panels || largest > SMALL ? 1 : largest > LEGIBLE ? 2 : SELDOM;
    for (const { glasses } of this.mirrors) for (const glass of glasses) glass.height = 0;
    this.used = wanted.length > 0;
    const appearing = !!panels && !this.shown;
    this.shown = !!panels;
    if (!this.used || (!appearing && ++this.pause % every)) return;
    // when the panels appear all at once, or they would show where the truck was before
    const count = appearing ? wanted.length : every === 1 ? Math.min(this.preset.mirrors.perFrame, wanted.length) : 1;
    for (let k = 0; k < count; k++) this.paintOne(gl, scene, shadows, wanted[this.turn++ % wanted.length]!);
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
    mirror.blank = false;
  }

  /** Paints the panels over the finished picture on the canvas. */
  show(gl: THREE.WebGLRenderer, finalPass: FinalPass, exposure: number): void {
    const { panels } = this;
    if (panels) for (const { name, picture } of this.mirrors) finalPass.drawMirrored(gl, picture!, exposure, panels[name as PanelName]);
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
