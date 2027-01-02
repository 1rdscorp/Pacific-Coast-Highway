/**
 * Soft dark patches on the ground under a vehicle, where daylight cannot reach. On Low, which has no real shadows, they are what
 * keeps it from seeming to float.
 *
 * Each rigid part of the vehicle has a patch of its own, which bends with the ground. How dark it is where comes from a small
 * picture that softShade.ts works out once. Where the patches of a tractor and its trailer overlap, both arrive at the same
 * darkness, and each spot is painted only by the one whose body is nearer.
 *
 * The picture follows the vehicle in every frame. The patch under it lies still on the ground until the vehicle has moved a little, because it takes time to ask how high the ground is in so many places.
 */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import { shadePicture } from './softShade';
import type { VehicleBody } from './Vehicle';

/**
 * It fades out where the ground is this much further below the vehicle than a road is, metres: in the air, or beyond the edge of a cliff. No corner of the
 * patch goes deeper than that, or it would hang down from a bridge like a curtain.
 */
const GONE_AT = 1.6;
/** Height above the ground, just enough not to flicker. */
const LIFT = 0.025;
/**
 * Bumps in the ground between the places where the patch bends would hide it, so it counts as this much nearer to the eye than it is,
 * metres. More than that, and it would show in front of the bumpers and sills.
 */
const NEARER = 0.15;
/** The patch bends with the ground at this many places across, and along at least at so many and after so many metres. */
const BENDS = { across: 5, along: 9, metres: 1.7 };
/**
 * Under a car on a trail it bends at so many and lies a little higher, metres. There the ground has holes and steps of 20 centimetres: between places far apart it would stand out of the
 * patch, bright and with sharp edges. To ask for the height of a place takes time, so everywhere else there are few.
 */
const ON_TRAIL = { across: 13, along: 25, lift: 0.03 };
/**
 * The patches are laid anew when one end of a body has moved so far over the ground, or so far up or down, metres. Either makes a difference of a hundredth of the darkness: to the rim of the picture,
 * which comes to lie beside the patch, or to all of it, which fades with the height. And they are laid anew after so many frames in any case, because finer land may have arrived.
 */
const LIES_STILL = { over: 0.05, up: 0.02, frames: 10 };
/** One patch goes over into the other within this distance of where both bodies are equally far away, metres. */
const MELTS = 0.15;
/** A body that has tipped over lies flat on the ground, dark up to its edge. It counts as lying as its side points down this much, 1 being straight down. */
const LIES = [0.5, 0.85] as const;

const vertexShader = /* glsl */ `
attribute vec2 near; // 1 where the ground is as close as a road, 0 where it is out of reach: of this body, and of the other
varying vec4 vAt;    // local x and z, and \`near\`
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = vec4(at.xz, near);
  vec4 eye = viewMatrix * at;
  gl_Position = projectionMatrix * eye;
  vec4 nearer = projectionMatrix * vec4(eye.xyz * (1.0 - ${NEARER.toFixed(2)} / max(length(eye.xyz), 1.0)), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

const fragmentShader = /* glsl */ `
varying vec4 vAt;
struct Patch {
  vec4 place; // middle, and the way ahead: x and z
  vec4 size;  // half the width and length of the picture and of the body
  float lies; // 0 on its wheels, 1 on its side
};
uniform sampler2D ownPicture, nextPicture;
uniform Patch own, next;
uniform float strength;

/** Metres to the left and ahead of the middle of a patch. */
vec2 within(Patch p) {
  vec2 d = vAt.xy - p.place.xy;
  return vec2(d.x * p.place.w - d.y * p.place.z, dot(d, p.place.zw));
}
/** Metres from the outline of the body, less than 0 under it. */
float beside(Patch p, vec2 at) {
  vec2 past = abs(at) - p.size.zw;
  return length(max(past, 0.0)) + min(max(past.x, past.y), 0.0);
}
float dark(Patch p, vec2 at, float picture) {
  return mix(picture, 1.0 - smoothstep(-0.3, 0.5, beside(p, at)), p.lies);
}

void main() {
  vec2 at = within(own);
  float shade = vAt.z * dark(own, at, texture2D(ownPicture, 0.5 + 0.5 * at / own.size.xy).r);
  float mine = 1.0;
  #ifdef NEIGHBOUR
  vec2 other = within(next);
  float b = vAt.w * dark(next, other, texture2D(nextPicture, 0.5 + 0.5 * other / next.size.xy).r);
  vec2 both = vec2(shade * shade, b * b); // with several samples per pixel they may be a hair below 0 at the rim
  shade = min(1.0, sqrt(length(both))); // the darker of the two, without a crease between them
  mine = smoothstep(-${MELTS.toFixed(2)}, ${MELTS.toFixed(2)}, beside(next, other) - beside(own, at));
  #endif
  gl_FragColor = vec4(vec3(0.0), 1.0 - pow(1.0 - strength * shade, mine));
}`;

/** `flat` is where each corner belongs, metres to the left and ahead. */
interface Sheet { geometry: THREE.PlaneGeometry; flat: THREE.BufferAttribute }

interface Patch {
  body: VehicleBody;
  picture: THREE.Texture;
  /** What the shader has to know about it. */
  looks: { place: THREE.Vector4; size: THREE.Vector4; lies: number };
  /** Height of the road that the body would stand or lie on, under its middle, and how that rises along it. */
  road: number;
  rise: number;
  /** All of that as it was when it was spread over the ground. */
  laid: { place: THREE.Vector4; road: number; rise: number };
  /** What it is spread out of: one with few places where it bends, and one with many, unless it belongs to a truck with a trailer. */
  coarse: Sheet;
  fine: Sheet | null;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
}

export class SoftShadow {
  private readonly patches: Patch[];
  /** Frames since they were laid. */
  private age = 0;

  /** `strength` is how dark it is where no light gets to at all, 0 to 1. */
  constructor(
    private readonly scene: THREE.Scene, private readonly origin: FloatingOrigin, private readonly ground: Ground,
    bodies: readonly VehicleBody[], strength: number,
  ) {
    const known = bodies.map((body) => {
      const { picture, width, length } = shadePicture(body);
      return { body, picture, width, length, looks: { place: new THREE.Vector4(), size: new THREE.Vector4(width / 2, length / 2, body.width / 2, body.length / 2), lies: 0 } };
    });
    this.patches = known.map(({ body, picture, width, length, looks }, k) => {
      const next = known[k ? 0 : 1];
      const coarse = sheet(width, length, BENDS.across, Math.max(BENDS.along, Math.ceil(length / BENDS.metres) + 1));
      const fine = next ? null : sheet(width, length, ON_TRAIL.across, ON_TRAIL.along); // a truck with its trailer is too long for trails that are so uneven
      const mesh = new THREE.Mesh(coarse.geometry, new THREE.ShaderMaterial({
        name: 'SoftShadow', vertexShader, fragmentShader, defines: next ? { NEIGHBOUR: '' } : {},
        uniforms: {
          strength: { value: strength }, own: { value: looks }, ownPicture: { value: picture },
          ...(next && { next: { value: next.looks }, nextPicture: { value: next.picture } }),
        },
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }));
      mesh.name = 'soft shadow';
      mesh.renderOrder = -1; // before all glass, and before the water of a creek, or it would lie on that
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { body, picture, looks, road: 0, rise: 0, laid: { place: new THREE.Vector4(Infinity), road: 0, rise: 0 }, coarse, fine, mesh };
    });
  }

  /** Once per frame, after the vehicle has been moved. */
  update(): void {
    this.patches.forEach(follow);
    if (++this.age < LIES_STILL.frames && this.patches.every(liesStill)) return;
    this.age = 0;
    this.patches.forEach((p, k) => this.lay(p, this.patches[k ? 0 : 1] ?? p));
  }

  /** Spreads a patch over the ground. */
  private lay(own: Patch, next: Patch): void {
    const { mesh, road, rise, laid } = own;
    laid.place.copy(own.looks.place);
    laid.road = road;
    laid.rise = rise;
    const { x, y: z, z: east, w: south } = own.looks.place;
    const fine = own.fine && this.ground.onTrail(this.origin.toMapX(x), this.origin.toMapZ(z)) ? own.fine : null;
    const { geometry, flat } = fine ?? own.coarse;
    const lift = fine ? ON_TRAIL.lift : LIFT;
    mesh.geometry = geometry;
    const corners = geometry.getAttribute('position') as THREE.BufferAttribute;
    const near = geometry.getAttribute('near') as THREE.BufferAttribute;
    mesh.visible = false;
    for (let k = 0; k < corners.count; k++) {
      const left = flat.getX(k), ahead = flat.getZ(k);
      const dx = east * ahead + south * left, dz = south * ahead - east * left;
      const h = this.ground.height(this.origin.toMapX(x + dx), this.origin.toMapZ(z + dz), road + 1);
      corners.setXYZ(k, dx, Math.max(h - road, rise * ahead - GONE_AT) + lift, dz);
      near.setXY(k, reaches(own, x + dx, z + dz, h), reaches(next, x + dx, z + dz, h));
      mesh.visible ||= near.getX(k) > 0;
    }
    corners.needsUpdate = near.needsUpdate = true;
    mesh.matrix.makeTranslation(x, road, z);
    mesh.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const { mesh, picture, coarse, fine } of this.patches) {
      this.scene.remove(mesh);
      coarse.geometry.dispose();
      fine?.geometry.dispose();
      mesh.material.dispose();
      picture.dispose();
    }
  }
}

/** A sheet with so many corners across and along. */
function sheet(width: number, length: number, across: number, along: number): Sheet {
  const geometry = new THREE.PlaneGeometry(width, length, across - 1, along - 1).rotateX(-Math.PI / 2);
  geometry.setAttribute('near', new THREE.BufferAttribute(new Float32Array(2 * across * along), 2));
  return { geometry, flat: geometry.getAttribute('position').clone() as THREE.BufferAttribute };
}

/** Finds out where a body is and how it stands. */
function follow(p: Patch): void {
  const { object, middle, restHeight, width, height } = p.body;
  left.set(1, 0, 0).applyQuaternion(object.quaternion);
  up.set(0, 1, 0).applyQuaternion(object.quaternion);
  forward.set(0, 0, 1).applyQuaternion(object.quaternion);
  const lies = up.y < 0 ? 1 : smoothstep(LIES[0], LIES[1], Math.abs(left.y));
  // on its wheels it is dark around their feet, which do not lean with the body; lying down, under the body itself
  const at = foot.set(middle.x, lerp(-restHeight, middle.y, lies), middle.z).applyQuaternion(object.quaternion).add(object.position);
  const level = Math.max(Math.hypot(forward.x, forward.z), 0.1);
  p.road = at.y - (lies * (height * Math.abs(up.y) + width * Math.abs(left.y))) / 2;
  p.rise = clamp(forward.y / level, -1, 1);
  p.looks.lies = lies;
  p.looks.place.set(at.x, at.z, forward.x / level, forward.z / level);
  p.looks.size.z = lerp(width, height, lies) / 2;
}

/** Whether a body has hardly moved since its patch was laid. */
function liesStill({ looks: { place, size }, road, rise, laid }: Patch): boolean {
  const over = Math.abs(place.x - laid.place.x) + Math.abs(place.y - laid.place.y) + size.y * (Math.abs(place.z - laid.place.z) + Math.abs(place.w - laid.place.w));
  return over < LIES_STILL.over && Math.abs(road - laid.road) + size.y * Math.abs(rise - laid.rise) < LIES_STILL.up;
}

/** 1 where the ground is as close to a body as a road, 0 where it is out of reach. */
function reaches({ road, rise, looks: { place } }: Patch, x: number, z: number, ground: number): number {
  const ahead = (x - place.x) * place.z + (z - place.y) * place.w;
  return clamp(1 - (road + rise * ahead - ground) / GONE_AT, 0, 1);
}

const left = new THREE.Vector3();
const up = new THREE.Vector3();
const forward = new THREE.Vector3();
const foot = new THREE.Vector3();
