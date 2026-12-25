/**
 * What the mirrors of the truck show.
 *
 * In the place of each mirror hangs an ordinary second camera that looks back and paints what it sees into a small picture. The glass in
 * the truck's model shows these pictures, and so do the two panels on the screen. (three.js has ready-made mirrors, but with the
 * reversed depth buffer of this game everything that they should show gets lost.)
 *
 * Seeing the world a second time is expensive. So the pictures are painted in turns, and none while nobody can see a mirror. They show
 * the land in the detail that was chosen for the main view, with every other vertex left out (TileView). They borrow the shadows of the
 * main view (SunShadows), have simpler plants of their own (Plants), show small things only near by (inView.ts) and leave out what is
 * too small to be seen in them (layers.ts), and everything of the truck itself that a mirror cannot see.
 *
 * A mirror swaps left and right. A camera cannot do that without turning every surface inside out, so the pictures are painted the
 * plain way and swapped where they are shown.
 */
import * as THREE from 'three';
import type { GraphicsPreset } from '../config/graphics';
import type { MirrorName, MirrorView, Vehicle } from '../vehicles/Vehicle';
import type { SunShadows } from '../world/atmosphere/SunShadows';
import { paintingMirror } from '../world/inView';
import { couldSee } from './couldSee';
import type { FinalPass, Place } from './FinalPass';
import { ONE_MIRROR, ONLY_MAIN_VIEW, ONLY_MIRRORS } from './layers';
import { MirrorGlass } from './MirrorGlass';

/** What is closer to the glass than this is left out: the housing of the mirror and its arms. Metres. */
const NEAR = 0.5;
/** Glass in the truck's model shows live pictures from this height on the page, pixels. If it is smaller nobody can tell. */
const LEGIBLE = 30;
/** While neither panels nor such a glass are in sight, a picture that is still wanted is painted every so many frames only. */
const SELDOM = 4;
/** Everything looks smaller in the wide-angle ones. So they show things up to this share of the distance only. */
const WIDE = 0.5;
/**
 * Materials on the back of the trailer. The mirrors could see them only on one that stands somewhere by itself. The tail lamps are not
 * among them, because the red ones on its sides are of the same material, and at night they show where the trailer ends.
 */
const ON_THE_BACK = new Set(['brakelight', 'reverselight', 'indicator_left', 'indicator_right', 'plate']);
/** Whose turn it is. */
const TURNS: readonly MirrorName[] = ['left', 'right', 'left_wide', 'right_wide'];

/** Where on the canvas the panels show each picture. */
export type MirrorPlaces = Record<MirrorName, Place>;

interface Mirror {
  name: MirrorName;
  view: MirrorView;
  /** Middle of the glass, in the vehicle's own frame. */
  at: THREE.Vector3;
  camera: THREE.PerspectiveCamera;
  picture: THREE.WebGLRenderTarget | null;
  /** Nothing has been painted into it so far. */
  blank: boolean;
  /** Where the model shows it: on the glass of that name, and the wide one on the small mirror on the hood as well. */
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
    const views = vehicle.views.mirrors;
    this.mirrors = !views ? [] : TURNS.map((name, i) => {
      const view = views[name];
      const camera = new THREE.PerspectiveCamera((2 * Math.atan(Math.tan(view.across / 2) / view.shape) * 180) / Math.PI, view.shape, NEAR);
      camera.layers.enable(ONLY_MIRRORS);
      camera.layers.enable(ONE_MIRROR + i);
      const own = MirrorGlass.find(vehicle.object, name, view.shape);
      const hood = name.endsWith('_wide') ? MirrorGlass.find(vehicle.object, name.replace('wide', 'hood'), view.shape) : null;
      return { name, view, at: own?.middle ?? view.at, camera, picture: null, blank: true, glasses: [own, hood].filter((g) => g !== null) };
    });
    if (views) this.leaveOut(vehicle);
    this.widen();
    this.setPreset(this.preset);
  }

  /** Every part of the truck that a mirror cannot show would cost it a draw call. */
  private leaveOut({ object, bodies }: Vehicle): void {
    // the tractor never moves in its own mirrors, so it is enough to find out once what they can see of it
    object.updateWorldMatrix(true, true);
    for (const { camera, at, view } of this.mirrors) {
      this.hang(camera, at, view.left, view.down);
      camera.updateMatrixWorld();
    }
    object.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !part.layers.isEnabled(0)) return;
      part.layers.set(ONLY_MAIN_VIEW);
      this.mirrors.forEach(({ camera }, i) => {
        if (couldSee(camera, part)) part.layers.enable(ONE_MIRROR + i);
      });
    });
    for (const { object: body } of bodies) {
      body.traverse((part) => {
        if (part instanceof THREE.Mesh && ON_THE_BACK.has((part.material as THREE.Material).name)) part.layers.set(ONLY_MAIN_VIEW);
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
      m.picture = new THREE.WebGLRenderTarget(pixels, Math.round(pixels / m.camera.aspect), {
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

  /** Puts a camera in its place on the truck. */
  private hang(camera: THREE.Camera, at: THREE.Vector3, left: number, down: number): void {
    const { object } = this.vehicle!;
    camera.position.copy(at).applyQuaternion(object.quaternion).add(object.position);
    camera.quaternion.copy(object.quaternion).multiply(turned.setFromEuler(turnBack(left, down)));
  }

  /**
   * Paints the pictures whose turn it is. Call this once the main view has been painted: only then is it known which glass the player
   * sees, and are there shadows to borrow.
   */
  paint(gl: THREE.WebGLRenderer, scene: THREE.Scene, shadows: SunShadows | null): void {
    const { panels } = this;
    const height = (m: Mirror) => Math.max(0, ...m.glasses.map((g) => g.pixels));
    // While fog hides the view all of them are painted too. Then nothing has to be prepared when the panels appear.
    const wanted = this.mirrors.filter((m) => panels || this.covered || m.blank || height(m) > LEGIBLE);
    const often = !!panels || wanted.some((m) => height(m) > LEGIBLE);
    for (const { glasses } of this.mirrors) for (const glass of glasses) glass.pixels = 0;
    this.used = wanted.length > 0;
    const appearing = !!panels && !this.shown;
    this.shown = !!panels;
    if (!this.used || (!often && ++this.pause % SELDOM)) return;
    // when the panels appear all at once, or they would show where the truck was before
    const count = appearing ? wanted.length : often ? Math.min(this.preset.mirrors.perFrame, wanted.length) : 1;
    for (let k = 0; k < count; k++) this.paintOne(gl, scene, shadows, wanted[this.turn++ % wanted.length]!);
  }

  private paintOne(gl: THREE.WebGLRenderer, scene: THREE.Scene, shadows: SunShadows | null, mirror: Mirror): void {
    const { name, camera, view } = mirror;
    this.hang(camera, mirror.at, view.left, view.down);
    shadows?.lend(camera);
    paintingMirror({ eye: camera.position, reach: this.preset.mirrors.distance * (name.endsWith('wide') ? WIDE : 1) });
    gl.setRenderTarget(mirror.picture);
    gl.render(scene, camera);
    paintingMirror(null);
    mirror.blank = false;
  }

  /** Paints the panels over the finished picture on the canvas. */
  show(gl: THREE.WebGLRenderer, finalPass: FinalPass, exposure: number): void {
    const { panels } = this;
    if (panels) for (const { name, picture } of this.mirrors) finalPass.drawMirrored(gl, picture!, exposure, panels[name]);
  }
}

/**
 * How a camera on the truck has to be turned to look back, so many radians to the left of straight behind and down from level. Cameras
 * look along their own -z, and the truck's front is at +z: one that is turned like the truck looks straight back.
 */
const turnBack = (left: number, down: number): THREE.Euler => angles.set(-down, -left, 0, 'YXZ');

const ray = new THREE.Vector3();
const angles = new THREE.Euler();
const turned = new THREE.Quaternion();
