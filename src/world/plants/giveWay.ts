/**
 * Plants give way to the vehicle of the player. Where it has left the road, bushes would grow through its bodywork, and leaves would hang inside its cabin. So a plant lies flat
 * under it, and beside it is pressed down, the less the further away it is. The leaves of a tree go up instead, until they are above the roof.
 *
 * The vehicle counts as one box for each rigid part of it, which may have rolled over. The shader asks these about every corner of the plants close by; for all the others it is a single
 * comparison.
 */
import * as THREE from 'three';
import { SHARED_GLSL, sharedNumbers } from '../../render/sharedNumbers';
import type { VehicleBody } from '../../vehicles/Vehicle';

/** Most rigid parts of a vehicle: a tractor and its trailer. */
const PARTS = 2;
/**
 * A plant may be so many metres higher for every metre that it is further away from the bodywork. Twigs are up to a metre long: if this were steeper, one that begins high up beside
 * a door would reach through it.
 */
const SLOPE = 2;
/** The twigs of a plant are pressed down to different heights, or all of them would lie in one plane: the lowest to this share of the height where the highest stay. */
const LOWEST = 0.6;
/** A bush on a bank beside the road that stands higher than the roof is not in the way. It begins to rise from so many metres below the roof on, and so many times as fast. */
const BANK = { below: 0.4, rises: 20 };
/** A tree whose top is so many metres above the roof gives way upwards. One that stands on a slope below the road is pressed down like a bush. */
const CROWN = 1;
/** Only plants that the vehicle touches give way, and they begin when it is still so many metres away from them. Those beside the road are never so close to a vehicle on it: one would see them bow. */
const BEGINS = 0.5;
/** No plant reaches further than this from the place where it stands, metres. */
const REACH = 6;

/**
 * In the block that all shaders share (render/sharedNumbers.ts), four numbers per row:
 *   0        the middle of the vehicle, metres to the east and south, and the square of the distance within which plants may be in its way: 0 without a vehicle
 *   1 to 8   what turns a place in the scene into one in the frame of each part of the vehicle, which begins on the ground under its middle and has its y axis upwards
 *   9, 10    of each part: half its width, half its length, and how high its lower and its upper side are above the ground, metres
 */
const { vehicleOutline: rows } = sharedNumbers;
const INTO = (part: number): number => 1 + 4 * part;
const OUTLINE = (part: number): number => 1 + 4 * PARTS + part;

/** Call once per frame: tells the plants where the vehicle stands. */
export function makeRoom(bodies: readonly VehicleBody[]): void {
  rows.fill(0); // nothing gives way to a box of no size
  area.makeEmpty();
  for (let k = 0; k < Math.min(PARTS, bodies.length); k++) {
    const { object, middle, width, height, length, restHeight, parts = [] } = bodies[k]!;
    const top = middle.y + height / 2;
    const underside = parts.reduce((least, part) => Math.min(least, part.y - part.height / 2), top - height);
    up.set(0, 1, 0).applyQuaternion(turn.copy(object.quaternion).invert());
    const rolled = Math.round(Math.atan2(-up.x, up.y) / QUARTER); // quarter turns: 0 on its wheels, 1 or -1 on its side, 2 or -2 on its roof
    const [across, high] = rolled % 2 ? [top - underside, width] : [width, top - underside];
    const above = rolled ? 0 : restHeight + underside;
    rows.set([across / 2, length / 2, above, above + high], 4 * OUTLINE(k));
    into.compose(object.position, object.quaternion, UNSCALED).multiply(box.makeTranslation(middle.x, (top + underside) / 2, middle.z))
      .multiply(box.makeRotationZ(rolled * QUARTER)).multiply(box.makeTranslation(0, -high / 2 - above, 0));
    for (const end of [-length / 2, length / 2]) area.expandByPoint(place.set(0, 0, end).applyMatrix4(into));
    into.invert().toArray(rows, 4 * INTO(k));
  }
  if (area.isEmpty()) return;
  area.getCenter(place);
  rows.set([place.x, place.z, (area.getSize(size).length() / 2 + REACH) ** 2]);
}

const QUARTER = Math.PI / 2;
const UNSCALED = new THREE.Vector3(1, 1, 1);
const area = new THREE.Box3();
const box = new THREE.Matrix4();
const into = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const up = new THREE.Vector3();
const place = new THREE.Vector3();
const size = new THREE.Vector3();

/**
 * `giveWay`: where a corner of a plant goes. `foot` is where the plant stands, and `twig` a random number for each twig. `plant` is half its width; how much more room single pieces of it need,
 * because they are so large that they would still reach in with one end; and the height of a tree, or 0 for all other plants. All in metres.
 */
export const GIVE_WAY_GLSL = /* glsl */ `
${SHARED_GLSL}
vec3 besidePart(vec3 corner, vec3 foot, float twig, vec3 plant, mat4 into, vec4 outline) {
  vec3 stands = (into * vec4(foot, 1.0)).xyz;
  vec2 past = abs(stands.xz) - outline.xy;
  float touched = min(1.0 - ${(1 / BEGINS).toFixed(1)} * (max(past.x, past.y) - plant.x), 1.0);
  if (touched <= 0.0) return corner;
  vec3 at = (into * vec4(corner, 1.0)).xyz;
  past = abs(at.xz) - outline.xy;
  float slope = ${SLOPE.toFixed(1)} * max(max(past.x, past.y) - plant.y, 0.0);
  float above = stands.y - outline.w;
  float most = (outline.z + slope) * mix(${LOWEST.toFixed(1)}, 1.0, twig) + ${BANK.rises.toFixed(1)} * max(above + ${BANK.below.toFixed(1)}, 0.0);
  float up = above + plant.z > ${CROWN.toFixed(1)} ? max(outline.w - slope - at.y, 0.0) : min(most - at.y, 0.0);
  return corner + touched * up * vec3(into[0].y, into[1].y, into[2].y);
}
vec3 giveWay(vec3 corner, vec3 foot, float twig, vec3 plant) {
  vec4 vehicle = vehicleOutline[0];
  vec2 off = foot.xz - vehicle.xy;
  if (dot(off, off) > vehicle.z) return corner;
${Array.from({ length: PARTS }, (_, k) => {
  const into = Array.from({ length: 4 }, (_, column) => `vehicleOutline[${INTO(k) + column}]`).join(', ');
  return `  corner = besidePart(corner, foot, twig, plant, mat4(${into}), vehicleOutline[${OUTLINE(k)}]);`;
}).join('\n')}
  return corner;
}`;
