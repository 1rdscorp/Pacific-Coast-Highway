/**
 * Makes the dashboard of a vehicle's model work: needles, dials, the driver's display and the navigation screen. docs/MODELS.md lists
 * the names it looks for; any of them may be missing. The parts are in cockpit/.
 */
import * as THREE from 'three';
import type { Gauge, Needle } from '../config/gauges';
import type { GraphicsPreset } from '../config/graphics';
import type { MapSection } from '../map/MapSection';
import { ONLY_MAIN_VIEW } from '../render/layers';
import { cabinUniforms } from './cabinLight';
import { CarDisplay } from './cockpit/CarDisplay';
import { FlatPiece } from './cockpit/FlatPiece';
import { dashNight, glowing, IN_FRONT } from './cockpit/glow';
import { MapScreen, type Here } from './cockpit/MapScreen';
import { Needles } from './cockpit/Needles';
import { Sheet, type Fineness } from './cockpit/Sheet';
import { TrailDisplay } from './cockpit/TrailDisplay';
import { TruckDisplay } from './cockpit/TruckDisplay';
import type { Dash, VehicleKind } from './Vehicle';

/** Nobody can read a dashboard from further away than this, metres. Its moving parts and pictures are left out then. */
const LEGIBLE = 6;
/** The driver's display is drawn anew no more often than every so many seconds. */
const EVERY = 0.09;
/** More time than any needle needs to reach its reading, seconds. */
const AT_ONCE = 1000;
/** What these needles show is among the instruments on the screen as well (ui/Instruments.ts, ui/OffroadGauges.ts, ui/TruckGauges.ts). */
const ON_SCREEN: readonly Needle[] = ['needle_speed', 'needle_revs', 'needle_air_front', 'needle_air_rear', 'needle_braking'];
/** Light of the dials and of the map at one metre, in the units of the game: many times what they give, because whoever sits there is used to the dark. */
const INSTRUMENTS = [0.025, 0.03] as const;
/** Materials of dials and needles. */
const GAUGE = /^gauge(_|$)/;

export class Cockpit {
  private readonly needles: Needles;
  /** Middle of the dashboard, in the frame of the model. */
  private readonly middle: THREE.Vector3;
  /**
   * The needles and the display that say what the instruments on the screen say too, by their names in the model. None if some of that is nowhere on
   * this dashboard: without a display there are no gear and no warning lamps, and the one of the truck leaves the speed to a needle.
   */
  readonly says: readonly string[];
  private readonly display: { piece: FlatPiece; picture: CarDisplay | TrailDisplay | TruckDisplay; sheet: Sheet } | null;
  private readonly map: MapScreen | null;
  private readonly faces: THREE.MeshBasicMaterial[];
  /** The camera is close enough to make anything out. */
  private near = false;
  /** Where the vehicle was when that was last told. */
  private last: { section: MapSection; here: Here } | null = null;

  /** Null if the model has nothing of the kind. `kind` decides what is on the driver's display. */
  static find(model: THREE.Object3D, gauges: Partial<Record<Needle, Gauge>>, kind: VehicleKind): Cockpit | null {
    const found = new Cockpit(model, gauges, kind);
    return found.needles.count || found.display || found.map ? found : null;
  }

  private constructor(private readonly model: THREE.Object3D, gauges: Partial<Record<Needle, Gauge>>, kind: VehicleKind) {
    this.faces = light(model);
    this.needles = new Needles(model, gauges);
    const has = (name: Needle) => this.needles.find(name) !== null;
    const piece = FlatPiece.find(model, 'display');
    if (piece) {
      const picture = kind === 'truck' ? new TruckDisplay({ air: has('needle_air_front') || has('needle_air_rear'), braking: has('needle_braking') })
        : kind === '4x4' ? new TrailDisplay() : new CarDisplay();
      const sheet = new Sheet(picture, piece.width, piece.height, EVERY);
      piece.wear(glowing({ name: 'display', map: sheet.texture, ...IN_FRONT }), () => sheet.refresh());
      this.display = { piece, picture, sheet };
    } else this.display = null;
    const screen = FlatPiece.find(model, 'screen');
    this.map = screen && new MapScreen(screen);

    const speed = this.needles.find('needle_speed');
    this.says = this.display && (speed || !(this.display.picture instanceof TruckDisplay)) ? ['display', ...ON_SCREEN.filter(has)] : [];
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

  /** Once per frame, before the picture is painted. `eye` is where the camera is, in the scene. */
  update(dt: number, speedMph: number, dash: Dash, eye?: THREE.Vector3): void {
    const seen = this.near;
    this.near = !eye || this.model.localToWorld(at.copy(this.middle)).distanceTo(eye) < LEGIBLE;
    if (this.near !== seen) this.visible = this.near;
    this.shine();
    if (!this.near) return;
    if (!seen) this.wake();
    const { truck } = dash;
    this.needles.turn(seen ? dt : AT_ONCE, {
      needle_speed: speedMph, needle_revs: dash.rpm, needle_fuel: dash.fuel, needle_coolant: dash.coolant,
      needle_oil: dash.oil ?? 0, needle_boost: truck?.boost ?? 0,
      needle_air_front: truck?.air.front ?? 0, needle_air_rear: truck?.air.rear ?? 0, needle_braking: truck?.air.applied ?? 0,
    });
    if (this.display) {
      const { picture, sheet } = this.display;
      picture.update(dt, speedMph, dash);
      sheet.tick(dt);
      if (picture.arrows.update(dash)) sheet.wake(); // they blink together with the lamps outside
    }
    this.map?.tick(dt);
  }

  /** At night the dials and the screens light the cabin a little: wheel, seats and doors. */
  private shine(): void {
    const { model, map, middle } = this;
    const { dashGlow, dashFaces } = cabinUniforms;
    [middle, map?.middle].forEach((place, k) => {
      const light = place && this.near ? INSTRUMENTS[k]! * dashNight.value : 0;
      const { x, y, z } = place ? model.localToWorld(at.copy(place)) : at;
      dashGlow.value[k]!.set(x, y, z, light);
    });
    dashFaces.value.set(0, 0.25, -1).transformDirection(model.matrixWorld);
  }

  /** The vehicle is over the speed limit. In the truck only the speedometer shows its speed, so there it is up to the sign on the screen. */
  set tooFast(on: boolean) {
    if (this.display && !(this.display.picture instanceof TruckDisplay)) this.display.picture.tooFast = on;
  }

  /** Tells the navigation where the vehicle is. A few times a second will do, also while nobody looks. */
  guide(section: MapSection, here: Here): void {
    this.last = { section, here };
    if (this.near) this.map?.guide(section, here);
  }

  /** Somebody looks at it again. The very first picture shows how things are now, and not how they were when somebody last did. */
  private wake(): void {
    if (this.last) this.map?.guide(this.last.section, this.last.here);
    this.map?.wake();
    this.display?.sheet.wake();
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

/** Gives everything of the material `gauge` or `gauge_something` its own light. Returns the materials that it has now. */
function light(model: THREE.Object3D): THREE.MeshBasicMaterial[] {
  const lit = new Map<THREE.Material, THREE.MeshBasicMaterial>();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !GAUGE.test((o.material as THREE.Material).name)) return;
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
