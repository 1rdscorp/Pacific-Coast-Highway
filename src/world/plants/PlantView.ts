/**
 * The plants that one camera sees. Every few metres it gathers those in view from the planted squares into one PlantField per
 * species, so thousands of plants cost a few dozen draw calls. The main view has one of these, and the truck's mirrors share another.
 */
import * as THREE from 'three';
import { clamp } from '../../core/math';
import type { FloatingOrigin } from '../../core/origin';
import { keep, type PlantUniforms } from './PlantMaterial';
import { PlantField } from './PlantField';
import { left, type PlantSquare } from './Planter';
import { DRAWING, LAYERS, SPECIES, type LayerName, type SpeciesName } from './species';

export interface PlantViewOptions {
  /** How far the plants of each layer are drawn, metres. 0 leaves the layer out. */
  reach: Record<LayerName, number>;
  /** Whether a species is shown at all. */
  shows(name: SpeciesName): boolean;
  /** Distances where the middle and the far model of a species take over. */
  detail(name: SpeciesName): readonly [middle: number, far: number];
  /** The most detailed model that is ever used, 0 to 2. */
  finest: 0 | 1 | 2;
  /** Metres to which the shadow pictures reach, or what stands in for them. */
  shadowReach: number;
  /** Most detailed models that cast shadows, by species. */
  shadows(name: SpeciesName): number;
  wind: boolean;
  /** Multisampling is on. */
  softEdges: boolean;
  /** Sharpness of leaves that are seen from the side. */
  anisotropy: number;
  /** Pictures of leaves at half their size, which take a quarter of the memory. */
  smallPictures: boolean;
  /** One of render/layers.ts. */
  layer: number;
  /** Several cameras show these plants, each of them only a part. */
  shared: boolean;
}

export class PlantView {
  readonly group = new THREE.Group();
  /** False while other plants stand there than those that are shown. */
  fresh = false;
  private readonly fields = new Map<SpeciesName, PlantField>();
  private readonly uniforms: PlantUniforms;
  /** Species still to be gathered in this round. */
  private round: SpeciesName[] = [];
  /** Camera at the start of the last round, in map coordinates, so a jump of the origin does not count as movement. */
  private readonly lastEye = new THREE.Vector3(Infinity, 0, 0);
  private readonly lastAim = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  /** The camera has been within a hand's breadth of this place, in map coordinates, for so many seconds. */
  private readonly place = new THREE.Vector3(Infinity, 0, 0);
  private still = 0;
  /** The view a little wider than it is, for leaving out squares nobody can see. */
  private readonly wide = new THREE.PerspectiveCamera();
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere();

  constructor(
    name: string, private readonly origin: FloatingOrigin, private readonly squares: (layer: LayerName) => Iterable<PlantSquare>,
    private readonly options: PlantViewOptions,
  ) {
    this.group.name = name;
    this.uniforms = { uEye: { value: new THREE.Vector3() }, uClear: { value: 0 }, uStands: { value: 0 } };
  }

  /** Every plant that stands there is shown. */
  get complete(): boolean {
    return this.fresh && this.round.length === 0;
  }

  has(name: SpeciesName): boolean {
    return this.fields.has(name);
  }

  /** A model has arrived. */
  add(name: SpeciesName, model: THREE.Group): void {
    const { reach, detail, finest, shadows, shadowReach, wind, softEdges, anisotropy, smallPictures, layer, shared } = this.options;
    const species = SPECIES[name];
    if (!reach[species.layer] || !this.options.shows(name)) return;
    const field = new PlantField(name, model, {
      species, reach: reach[species.layer], detail: detail(name), layer: LAYERS[species.layer], shared: this.uniforms, shadowReach, wind, softEdges, anisotropy,
      smallPictures,
    }, finest, shadows(name));
    field.group.traverse((o) => o.layers.set(layer));
    if (shared) field.share(2 * Math.hypot(species.radius, species.height)); // far away plants are wider, and none is twice as tall
    this.fields.set(name, field);
    this.group.add(field.group);
    this.fresh = false;
  }

  /** Plants drawn at the moment. */
  get plants(): number {
    let sum = 0;
    for (const f of this.fields.values()) sum += f.plants;
    return sum;
  }

  /** Plants close to the camera are left out of the picture, but not their shadows. */
  set clearing(on: boolean) {
    this.uniforms.uClear.value = Number(on);
  }

  /**
   * Call once per frame, with the seconds since the last one. While the camera moves, one level of detail turns into the next over some metres. Somebody who stops half way would look at plants that are half
   * the one and half the other, and see through them. So as soon as the camera stands, every such change comes to its end.
   */
  rest({ position: { x, y, z } }: THREE.Camera, dt: number): void {
    const { stands: { within, wait, change } } = DRAWING;
    this.eye.set(this.origin.toMapX(x), y, this.origin.toMapZ(z));
    if (this.eye.distanceTo(this.place) > within) {
      this.place.copy(this.eye);
      this.still = 0;
    } else this.still += dt;
    const { uStands } = this.uniforms;
    uStands.value = clamp(uStands.value + (this.still > wait ? dt : -dt) / change, 0, 1);
  }

  /** Call at every frame. Refreshes one species, or several that are rare; all of them at once after a jump or a very quick turn, even if asked to wait. */
  gather(camera: THREE.PerspectiveCamera, wait: boolean): void {
    this.uniforms.uEye.value.copy(camera.position);
    const eye = this.eye.set(this.origin.toMapX(camera.position.x), camera.position.y, this.origin.toMapZ(camera.position.z));
    camera.getWorldDirection(this.aim);
    const moved = eye.distanceTo(this.lastEye);
    const turned = THREE.MathUtils.radToDeg(this.aim.angleTo(this.lastAim));
    const jumped = moved > 40 || turned > DRAWING.marginDegrees * 0.7;
    if (wait && !jumped) return;
    if (!this.round.length || jumped) {
      if (this.fresh && moved < DRAWING.refreshMetres && turned < DRAWING.refreshDegrees) return;
      this.fresh = true;
      this.lastEye.copy(eye);
      this.lastAim.copy(this.aim);
      this.round = [...this.fields.keys()];
    }
    this.widen(camera);
    let [plants, species] = [0, 0];
    do {
      const name = this.round.pop();
      if (!name) break;
      plants += this.fill(name);
      species++;
    } while (jumped || (plants < DRAWING.atOnce.plants && species < DRAWING.atOnce.species));
  }

  private widen(camera: THREE.PerspectiveCamera): void {
    const w = this.wide;
    w.fov = Math.min(150, camera.fov + 2 * DRAWING.marginDegrees);
    w.aspect = camera.aspect;
    w.near = 0.1;
    w.far = 5000;
    w.updateProjectionMatrix();
    matrix.multiplyMatrices(w.projectionMatrix, matrix2.copy(camera.matrixWorld).invert());
    this.frustum.setFromProjectionMatrix(matrix);
  }

  /** Returns how many plants there are now. */
  private fill(name: SpeciesName): number {
    const { eye, origin } = this;
    const field = this.fields.get(name)!;
    const { layer: layerName, radius } = SPECIES[name];
    const layer = LAYERS[layerName];
    const reach = this.options.reach[layerName];
    const half = layer.square / 2;
    field.begin(eye.x, eye.y, eye.z);
    for (const q of this.squares(layerName)) {
      const plants = q.groups[name];
      if (!plants) continue;
      const flat = Math.hypot(Math.max(q.x0 - eye.x, 0, eye.x - q.x0 - q.size), Math.max(q.z0 - eye.z, 0, eye.z - q.z0 - q.size));
      const distance = Math.hypot(flat, Math.max(q.low - eye.y, 0, eye.y - q.high));
      if (distance > reach) continue;
      if (flat > layer.always) {
        this.sphere.center.set(q.x0 + half - origin.x, (q.low + q.high) / 2, q.z0 + half - origin.z);
        this.sphere.radius = Math.hypot(half * 1.42 + radius, (q.high - q.low) / 2);
        if (!this.frustum.intersectsSphere(this.sphere)) continue;
      }
      // a few metres of slack: the camera moves on before the next round
      field.add(plants, q.x0, q.z0, left(plants, keep(Math.max(0, distance - 2 * DRAWING.refreshMetres), reach, layer)), distance);
    }
    field.finish();
    return field.plants;
  }

  dispose(): void {
    for (const f of this.fields.values()) f.dispose();
    this.fields.clear();
  }
}

const matrix = new THREE.Matrix4();
const matrix2 = new THREE.Matrix4();
