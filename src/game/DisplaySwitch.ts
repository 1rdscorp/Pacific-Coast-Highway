/**
 * Decides whether the instruments are drawn on the screen: speed and gears, the truck's gauges and the warning lamps. In most views they are. From the
 * driver's seat they go away when the dashboard says the same: when all that is needed for it is in the picture while he looks ahead, and large enough to
 * be read. The player can switch them on or off everywhere.
 */
import type * as THREE from 'three';
import type { CameraMode } from '../cameras/CameraRig';
import { sightsOf, type Place } from '../cameras/Sights';
import { latch } from '../ui/steady';
import { kindOf, type Vehicle, type VehicleKind } from '../vehicles/Vehicle';
import { Switch } from './Switch';

/** How high the view is: in pixels of the page, and in lines that are really drawn. A slow computer draws fewer than the page has. */
export interface Lines { page: number; drawn: number }

/**
 * So many pixels large the display and the dial of the speedometer have to be on the page to be read: the root of their area. A letter of 8 mm on the
 * dashboard is six pixels high then. The display of the truck is wider than that of the car, but its letters are no larger. Those of the 4x4s are a little smaller.
 */
const LEGIBLE: Record<VehicleKind, Record<string, number>> = {
  car: { display: 55, needle_speed: 63 }, '4x4': { display: 66, needle_speed: 63 }, truck: { display: 60, needle_speed: 63 },
};
/** And at least so many lines have to be drawn for each of these pixels, or the letters are a blur. */
const SHARP = 0.84;
/** It is just easy enough to read at 1. Then it may get a little harder before the instruments come back. */
const EASY = { on: 1, off: 0.92 };
/**
 * A computer near its limit draws the picture finer and coarser all the time (FramePacer.ts). When it is too coarse to read the dashboard the instruments
 * come at once, but they go only when it has been fine enough for so many seconds. Otherwise they would come and go with it, and most signs would move.
 */
const STAY = 120;
/** A dial or display may be cut off by this share of its width or height at the edge of the picture. */
const CUT = 0.03;

/** What the driver looks at, in the picture from his seat. */
export interface Cabin {
  /** Where his gauges, screens and mirrors are while he looks ahead. */
  places: readonly Place[];
  /** Whether the gauges among them can be read, instead of the instruments on the screen. */
  readable: boolean;
  /** Those that say the same as the instruments on the screen. The others are nowhere else. */
  again: readonly string[];
  /** Where the mirrors on the doors are at this moment, while he looks to the side. */
  doors: readonly Place[];
}

export class DisplaySwitch extends Switch {
  /** As of the last time that somebody sat in the seat. */
  readonly cabin: Cabin = { places: [], readable: false, again: [], doors: [] };
  /** The view is large enough on the page to read the dashboard. */
  private large = false;
  /** The picture is too coarse for that, or was: the instruments stay for so many more seconds. */
  private stay = 0;
  /** The vehicle and the lens that this is for. */
  private seen: { vehicle: Vehicle; fov: number; aspect: number } | null = null;

  constructor() {
    super(true);
  }

  /** Call at every frame, once the camera is in its place. */
  update(dt: number, vehicle: Vehicle, view: CameraMode, camera: THREE.PerspectiveCamera, { page, drawn }: Lines): boolean {
    if (view === 'seat') {
      const { cabin } = this;
      this.look(vehicle, camera);
      const easy = (lines: number): number => ease(vehicle, cabin.places, camera.aspect, lines);
      this.large = latch(easy(page), this.large, EASY);
      const fine = latch(easy(drawn / SHARP), !this.stay, EASY);
      this.stay = this.large && !fine ? STAY : Math.max(0, this.stay - dt);
      cabin.readable = this.large && !this.stay;
    } else this.stay = 0; // whoever comes back into the seat finds it as it is then
    this.useful = view !== 'seat' || !this.cabin.readable;
    return this.on;
  }

  /** Whoever turns round for a moment still knows where the speedometer is. So for what is ahead only another vehicle or another lens makes a difference. */
  private look(vehicle: Vehicle, camera: THREE.PerspectiveCamera): void {
    const { fov, aspect } = camera;
    const { cabin, seen } = this;
    if (seen?.vehicle !== vehicle) this.stay = 0;
    const sights = sightsOf(vehicle);
    cabin.again = vehicle.cockpit?.says ?? [];
    if (seen?.vehicle !== vehicle || seen.fov !== fov || seen.aspect !== aspect) cabin.places = sights.ahead(camera);
    this.seen = { vehicle, fov, aspect };
    cabin.doors = sights.doors(camera);
  }
}

/**
 * How easily the dashboard is read instead of the screen if the view is so many lines high: 1 is just enough, and 0 means that something is missing on it or
 * outside the picture.
 */
function ease({ cockpit, dash }: Vehicle, places: readonly Place[], aspect: number, lines: number): number {
  if (!cockpit?.says.length) return 0;
  const least = LEGIBLE[kindOf(dash)];
  return Math.min(...cockpit.says.map((name) => {
    const place = places.find((q) => q.name === name);
    if (!place || cut(place) > CUT) return 0;
    const size = Math.sqrt((place.right - place.left) * aspect * (place.bottom - place.top)); // as a share of the height of the view
    return name in least ? (size * lines) / least[name]! : Infinity; // the others are beside these
  }));
}

/** How much of its width or its height is outside the picture, 0 to 1. */
const cut = ({ left, top, right, bottom }: Place): number =>
  Math.max(-left / (right - left), (right - 1) / (right - left), -top / (bottom - top), (bottom - 1) / (bottom - top), 0);
