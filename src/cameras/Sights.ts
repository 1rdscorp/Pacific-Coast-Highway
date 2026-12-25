/**
 * What a driver looks at besides the road: the gauges and screens on the dashboard, and the mirrors. All of it is found in the model by its names
 * (docs/MODELS.md), so it stays right when the model is replaced. The view from the seat turns and tips by it, and the signs on the page keep clear of it.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Vehicle } from '../vehicles/Vehicle';

/** Which way something lies from the driver's eyes, radians: to the left of straight ahead, and down from level. */
export interface Way { left: number; down: number }
/** Where something is in the picture: shares of its width and height, from the upper left corner. Less than 0 and more than 1 is beyond its edges. */
export interface Place { name: string; left: number; top: number; right: number; bottom: number }

/** The materials of the flat pieces on the dashboard, and of the glass in mirrors. */
const PIECE = /^(display|screen|mirror_.+)$/;
/** The glass of a door mirror. The small ones on the hood of a truck do not count. */
const DOOR = /^mirror_(left|right)(_wide)?$/;
/** A dial is a little larger than the circle that its needle draws. Its radius is between these, metres: a needle that draws more has its origin elsewhere. */
const DIAL = { larger: 1.2, least: 0.03, most: 0.15 };
/** Dials further to the side than this are looked at now and then, and need not be in the picture all the time, radians. */
const AHEAD = 0.45;
/** Without any glass in the model and without a word in the settings: beside the bodywork, so far below the eyes and ahead of them, metres. */
const GUESS = { beside: 0.1, below: 0.2, ahead: 0.6 };
/** Looking ahead the view tips down so far, radians, or further if the gauges would not be in the picture; so much room stays below them. */
const TIP = 0.08;
const UNDER_GAUGES = 0.03;
/** And so much above the horizon, radians. */
const OVER_HORIZON = 0.09;
/** What is no further ahead of the eyes than this lies beside them, metres. */
const BESIDE = 0.05;
/** Turned to the side by more than this, he no longer looks ahead, radians. By itself the head turns less. */
const TURNED = 0.3;
/** The piece of road that he is about to drive on, his own lane: so many metres ahead of him, and so wide. */
const ROAD = { from: 12, to: 400, wide: 3.6 };

export class Sights {
  /** The middle of the mirrors on either door. */
  readonly left: Way;
  readonly right: Way;
  /** How far down the lowest edge of the dials ahead of him is, radians, or null if the dashboard has none that work. */
  private readonly gauges: number | null;
  /** Dials by the names of their needles, `road`, the rest by the names of their materials: corners, as seen from the eyes, metres to the left, up and ahead. */
  private readonly things = new Map<string, THREE.Vector3[]>();

  constructor(private readonly vehicle: Vehicle) {
    const { object, bodies, views } = vehicle;
    const eyes = views.driver;
    object.updateWorldMatrix(true, true);
    const toEyes = new THREE.Matrix4().makeTranslation(eyes.clone().negate()).multiply(new THREE.Matrix4().copy(object.matrixWorld).invert());
    const lowest: number[] = [];
    object.traverse((part) => {
      const dial = part.name.startsWith('needle_') ? dialRound(part, toEyes) : null;
      if (dial) {
        this.things.set(part.name, dial.rim);
        const edge = wayTo(dial.lowest);
        if (Math.abs(edge.left) < AHEAD) lowest.push(edge.down);
      }
      const { name } = part instanceof THREE.Mesh ? (part.material as THREE.Material) : { name: '' };
      if (PIECE.test(name)) this.things.set(name, [...(this.things.get(name) ?? []), ...corners(part, toEyes)]);
    });
    this.gauges = lowest.length ? Math.max(...lowest) : null;
    const { restHeight, width } = bodies[0]!;
    this.things.set('road', [ROAD.from, ROAD.to].flatMap((far) => [-1, 1].map((side) => new THREE.Vector3((side * ROAD.wide) / 2, -eyes.y - restHeight, far))));
    const mirror = (side: 'left' | 'right'): Way => {
      const glass = [...this.things].flatMap(([name, points]) => (DOOR.exec(name)?.[1] === side ? points : []));
      if (glass.length) return wayTo(new THREE.Box3().setFromPoints(glass).getCenter(new THREE.Vector3()));
      const beside = (side === 'left' ? 1 : -1) * (width / 2 + GUESS.beside);
      return wayTo(views.mirrors?.[side].at.clone().sub(eyes) ?? new THREE.Vector3(beside - eyes.x, -GUESS.below, GUESS.ahead));
    };
    this.left = mirror('left');
    this.right = mirror('right');
  }

  /** How far the view tips down while he looks ahead, radians. `high` is the angle from the middle of the picture to its upper edge. */
  tip(high: number): number {
    return clamp(Math.max(TIP, (this.gauges ?? 0) + UNDER_GAUGES - high), 0, Math.max(0, high - OVER_HORIZON));
  }

  /** What of all this is in the picture, or a part of it, while he looks ahead and holds his head still. */
  ahead(camera: THREE.PerspectiveCamera): Place[] {
    const tip = new THREE.Matrix4().makeRotationX(this.tip((camera.fov * Math.PI) / 360));
    return this.inPicture(camera, tip.multiply(new THREE.Matrix4().makeRotationY(Math.PI)), [...this.things.keys()]);
  }

  /** The mirrors on the doors as they are in the picture right now, once he has turned his head to one side. */
  doors(camera: THREE.PerspectiveCamera): Place[] {
    const { object, views } = this.vehicle;
    object.updateWorldMatrix(true, false);
    const toCamera = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    if (Math.abs(new THREE.Vector3(0, 0, 1).transformDirection(toCamera).x) < Math.sin(TURNED)) return [];
    toCamera.multiply(new THREE.Matrix4().makeTranslation(views.driver));
    return this.inPicture(camera, toCamera, [...this.things.keys()].filter((name) => DOOR.test(name)));
  }

  /** Where these things are in the picture of a camera, if they are in it at all. `toCamera` leads from the frame of the eyes to that of the camera. */
  private inPicture({ fov, aspect }: THREE.PerspectiveCamera, toCamera: THREE.Matrix4, names: readonly string[]): Place[] {
    const half = Math.tan((fov * Math.PI) / 360);
    return names.flatMap((name) => {
      const points = this.things.get(name)!.map((p) => p.clone().applyMatrix4(toCamera));
      if (points.some(({ z }) => z > -BESIDE)) return [];
      const [across, down] = [points.map(({ x, z }) => 0.5 - x / (2 * half * aspect * z)), points.map(({ y, z }) => 0.5 + y / (2 * half * z))];
      const [left, top, right, bottom] = [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)];
      return left < 1 && right > 0 && top < 1 && bottom > 0 ? [{ name, left, top, right, bottom }] : [];
    });
  }
}

/** The dial behind a needle: its rim, and the lowest place on it. It is taken to face the eyes, whatever the axes of the needle are. */
function dialRound(needle: THREE.Object3D, into: THREE.Matrix4): { rim: THREE.Vector3[]; lowest: THREE.Vector3 } | null {
  const pin = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(into, needle.matrixWorld));
  const long = Math.max(0, ...corners(needle, into).map((p) => p.distanceTo(pin)));
  const radius = Math.max(DIAL.least, long * DIAL.larger);
  if (radius > DIAL.most) return null;
  const across = new THREE.Vector3(pin.z, 0, -pin.x).normalize();
  const up = new THREE.Vector3().crossVectors(pin, across).normalize();
  const rim = Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12).map((angle) => (
    pin.clone().addScaledVector(across, radius * Math.cos(angle)).addScaledVector(up, radius * Math.sin(angle))));
  return { rim, lowest: pin.setY(pin.y - radius) };
}

/** Every corner of a part and of what hangs on it, in the frame that `into` leads to. */
function corners(part: THREE.Object3D, into: THREE.Matrix4): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  part.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    for (let k = 0; k < at.count; k++) out.push(new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(o.matrixWorld).applyMatrix4(into));
  });
  return out;
}

/** The way from the eyes to a place. */
const wayTo = ({ x, y, z }: THREE.Vector3): Way => ({ left: Math.atan2(x, z), down: Math.atan2(-y, Math.hypot(x, z)) });
