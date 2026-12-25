/**
 * Makes the dashboard of a vehicle's model work: needles, dials, the driver's display and the navigation screen. docs/MODELS.md lists
 * the names it looks for; any of them may be missing. The parts are in cockpit/.
 */
import * as THREE from 'three';
import type { Gauge, Needle } from '../config/gauges';
import type { GraphicsPreset } from '../config/graphics';
import type { MapSection } from '../map/MapSection';
import { ONLY_MAIN_VIEW } from '../render/layers';
import { CarDisplay } from './cockpit/CarDisplay';
import { FlatPiece } from './cockpit/FlatPiece';
import { glowing, IN_FRONT } from './cockpit/glow';
import { MapScreen, type Here } from './cockpit/MapScreen';
import { Needles } from './cockpit/Needles';
import { Sheet, type Fineness } from './cockpit/Sheet';
import { TruckDisplay } from './cockpit/TruckDisplay';
import type { Dash } from './Vehicle';

/** Nobody can read a dashboard from further away than this, metres. Its moving parts and pictures are left out then. */
const LEGIBLE = 6;
/** The driver's display is drawn anew no more often than every so many seconds. */
const EVERY = 0.09;
/** More time than any needle needs to reach its reading, seconds. */
const AT_ONCE = 1000;

export class Cockpit {
  private readonly needles: Needles;
  /** Middle of the dashboard, in the frame of the model. */
  private readonly middle: THREE.Vector3;
  /** Across the dial of the speedometer, metres. */
  private readonly dial: number;
  private readonly display: { piece: FlatPiece; picture: CarDisplay | TruckDisplay; sheet: Sheet } | null;
  private readonly map: MapScreen | null;
  private readonly faces: THREE.MeshBasicMaterial[];
  /** The camera is close enough to make anything out. */
  private near = false;

  /** Null if the model has nothing of the kind. */
  static find(model: THREE.Object3D, gauges: Partial<Record<Needle, Gauge>>): Cockpit | null {
    const found = new Cockpit(model, gauges);
    return found.needles.count || found.display || found.map ? found : null;
  }

  private constructor(private readonly model: THREE.Object3D, gauges: Partial<Record<Needle, Gauge>>) {
    this.faces = light(model);
    this.needles = new Needles(model, gauges);
    const has = (name: Needle) => this.needles.find(name) !== null;
    const piece = FlatPiece.find(model, 'display');
    if (piece) {
      const truck = 'needle_braking' in gauges; // a car has no air brakes
      const picture = truck ? new TruckDisplay({ air: has('needle_air_front') || has('needle_air_rear'), braking: has('needle_braking') }) : new CarDisplay();
      const sheet = new Sheet(picture, piece.width, piece.height, EVERY);
      piece.wear(glowing({ map: sheet.texture, ...IN_FRONT }), () => sheet.refresh());
      this.display = { piece, picture, sheet };
    } else this.display = null;
    const screen = FlatPiece.find(model, 'screen');
    this.map = screen && new MapScreen(screen);

    const speed = this.needles.find('needle_speed');
    this.dial = speed ? 2 * new THREE.Box3().setFromObject(speed).getBoundingSphere(new THREE.Sphere()).radius : 0;
    this.middle = model.worldToLocal((speed ?? model).getWorldPosition(new THREE.Vector3()));
    this.visible = false;
  }

  /** Suits the pictures to the picture quality. Call it again when the graphics card has lost everything. */
  setPreset({ dashboard, anisotropy }: GraphicsPreset): void {
    const fineness: Fineness = { pixels: dashboard, anisotropy };
    this.display?.sheet.setFineness(fineness);
    this.map?.setFineness(fineness);
    for (const { map } of this.faces) {
      if (!map || map.anisotropy === anisotropy) continue;
      map.anisotropy = anisotropy;
      map.needsUpdate = true;
    }
  }

  /** How large the speedometer is on the page, pixels. 0 if there is none. `height` is that of the view on the page. */
  pixels(camera: THREE.PerspectiveCamera, height: number): number {
    const speed = this.needles.find('needle_speed');
    if (!speed) return 0;
    const far = speed.getWorldPosition(at).distanceTo(camera.position);
    return (this.dial / far) * camera.projectionMatrix.elements[5]! * 0.5 * height;
  }

  /** Once per frame, before the picture is painted. `eye` is where the camera is, in the scene. */
  update(dt: number, speedMph: number, dash: Dash, eye?: THREE.Vector3): void {
    const seen = this.near;
    this.near = !eye || this.model.localToWorld(at.copy(this.middle)).distanceTo(eye) < LEGIBLE;
    if (this.near !== seen) this.visible = this.near;
    if (!this.near) return;
    const { truck } = dash;
    this.needles.turn(seen ? dt : AT_ONCE, {
      needle_speed: speedMph, needle_revs: dash.rpm, needle_fuel: dash.fuel, needle_coolant: dash.coolant,
      needle_oil: truck?.oil ?? 0, needle_boost: truck?.boost ?? 0,
      needle_air_front: truck?.air.front ?? 0, needle_air_rear: truck?.air.rear ?? 0, needle_braking: truck?.air.applied ?? 0,
    });
    this.display?.picture.update(dt, speedMph, dash);
    this.display?.sheet.tick(dt);
    this.map?.tick(dt);
  }

  /** Tells the navigation where the vehicle is. A few times a second will do. */
  guide(section: MapSection, here: Here): void {
    if (this.near) this.map?.guide(section, here);
  }

  private set visible(on: boolean) {
    this.needles.visible = on;
    if (this.display) this.display.piece.visible = on;
    if (this.map) this.map.visible = on;
  }

  dispose(): void {
    this.display?.sheet.dispose();
    this.display?.piece.dispose();
    this.map?.dispose();
    this.needles.dispose();
    for (const face of this.faces) face.dispose();
  }
}

/** Gives everything of the material `gauge` its own light. Returns the materials that it has now. */
function light(model: THREE.Object3D): THREE.MeshBasicMaterial[] {
  const lit = new Map<THREE.Material, THREE.MeshBasicMaterial>();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || (o.material as THREE.Material).name !== 'gauge') return;
    const old = o.material as THREE.MeshStandardMaterial;
    const { name, color, map, vertexColors, side, transparent, opacity, alphaTest } = old;
    if (!lit.has(old)) lit.set(old, glowing({ name, color, map, vertexColors, side, transparent, opacity, alphaTest }));
    o.material = lit.get(old)!;
    o.castShadow = false;
    o.layers.set(ONLY_MAIN_VIEW);
  });
  return [...lit.values()];
}

const at = new THREE.Vector3();
