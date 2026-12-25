/**
 * What a driver looks at besides the road, and where that is seen from the seat: the gauges and the mirrors on the doors. It is found
 * in the model, so it stays right when the model is replaced.
 */
import * as THREE from 'three';
import type { Vehicle } from '../vehicles/Vehicle';

/** Which way something lies from the driver's eyes, radians: to the left of straight ahead, and down from level. */
export interface Way { left: number; down: number }

/** The glass of a door mirror has a material of this name. The small ones on the hood of a truck do not count. */
const GLASS = /^mirror_(left|right)(_wide)?$/;
/** A dial is a little larger than the circle that its needle draws, and has at least this radius, metres. */
const DIAL = { larger: 1.2, least: 0.03 };
/** Dials further to the side than this are looked at now and then, and need not be in the picture all the time, radians. */
const AHEAD = 0.45;
/** Without any glass in the model and without a word in the settings: beside the bodywork, so far below the eyes and ahead of them, metres. */
const GUESS = { beside: 0.1, below: 0.2, ahead: 0.6 };

export class Sights {
  /** The middle of the mirrors on either door. */
  readonly left: Way;
  readonly right: Way;
  /** How far down the lowest edge of the dials ahead of him is, radians, or null if the dashboard has none that work. */
  readonly gauges: number | null;

  constructor({ object, bodies, views }: Vehicle) {
    const eyes = views.driver;
    object.updateWorldMatrix(true, true);
    const into = new THREE.Matrix4().copy(object.matrixWorld).invert();
    const glass = { left: new THREE.Box3(), right: new THREE.Box3() };
    const dials: number[] = [];
    object.traverse((part) => {
      if (part.name.startsWith('needle_')) {
        const pin = new THREE.Vector3().setFromMatrixPosition(part.matrixWorld).applyMatrix4(into);
        const long = Math.max(0, ...corners(part, into).map((p) => p.distanceTo(pin)));
        const edge = wayTo(eyes, pin.setY(pin.y - Math.max(DIAL.least, long * DIAL.larger)));
        if (Math.abs(edge.left) < AHEAD) dials.push(edge.down);
      }
      const side = part instanceof THREE.Mesh && GLASS.exec((part.material as THREE.Material).name ?? '')?.[1];
      if (side) for (const p of corners(part, into)) glass[side as 'left' | 'right'].expandByPoint(p);
    });
    this.gauges = dials.length ? Math.max(...dials) : null;
    const mirror = (name: 'left' | 'right'): Way => {
      const side = name === 'left' ? 1 : -1;
      const at = !glass[name].isEmpty() ? glass[name].getCenter(new THREE.Vector3())
        : views.mirrors?.[name].at ?? new THREE.Vector3(side * (bodies[0]!.width / 2 + GUESS.beside), eyes.y - GUESS.below, eyes.z + GUESS.ahead);
      return wayTo(eyes, at);
    };
    this.left = mirror('left');
    this.right = mirror('right');
  }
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

function wayTo(from: THREE.Vector3, to: THREE.Vector3): Way {
  const [x, y, z] = [to.x - from.x, to.y - from.y, to.z - from.z];
  return { left: Math.atan2(x, z), down: Math.atan2(-y, Math.hypot(x, z)) };
}
