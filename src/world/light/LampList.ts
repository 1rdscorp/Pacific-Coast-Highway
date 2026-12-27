/**
 * Lamps as one sees them: a list of places on the graphics card, filled anew in every frame. From near by the lens of a lamp is part of a model that glows.
 * What is drawn from this list is all that a model cannot show: lamps so far away that their lens is smaller than a pixel (LampSpots.ts), and the light that
 * every bright lamp scatters in the eye (render/Glare.ts).
 */
import * as THREE from 'three';
import type { LampColour } from './Lamps';
import { LAMP_GLSL } from './lampShader';

/** Most lamps that can be seen at once. */
const MOST = 160;
/** Numbers for each: its place and half its size, the way it faces and how narrow it shines, its light. */
const STRIDE = 12;

export interface SeenLamp {
  /** In the scene, metres. */
  at: THREE.Vector3;
  facing: THREE.Vector3;
  /** 0 shines all round, 1 like a lit sheet of paper, more for a lens. HEADLIGHT is the low beam of a headlight, and up to 1 less than that its high beam. */
  narrow: number;
  /** Straight ahead. For a headlight this is a factor, 1 for one that is fully lit. */
  candela: number;
  colour: LampColour;
  /** Half the width of its lens, metres. */
  half: number;
  /** Its glare is spread as if half the width of its lens were at least this, metres. */
  soft?: number;
}
export const HEADLIGHT = -1;

/** For the vertex shader: `vec3 lampAtEye(vec3 ray)` is the light of this lamp at the eye. \`ray\` leads from the eye to the lamp, metres. */
export const SEEN_GLSL = /* glsl */ `
${LAMP_GLSL}
attribute vec4 aPlace;  // where it is, and half its size
attribute vec4 aFacing; // which way it shines, and how narrow
attribute vec4 aLight;  // candela straight ahead in the units of the game, and half the width from which its glare spreads, at least
vec3 lampAtEye(vec3 ray) {
  float far2 = max(dot(ray, ray), 0.01);
  float ahead = -dot(ray, aFacing.xyz) * inversesqrt(far2);
  float share = 1.0;
  if (aFacing.w < 0.0) {
    if (ahead < 0.05) return vec3(0.0);
    vec3 aside = normalize(vec3(-aFacing.z, 0.0, aFacing.x)); // to the right, as its driver sees it
    vec2 slope = -vec2(dot(ray, aside), dot(ray, cross(aside, aFacing.xyz))) * inversesqrt(far2) / ahead;
    share = headlight(slope, ${(-1).toFixed(1)} - aFacing.w) + 25.0 * ahead;
  } else if (aFacing.w > 0.0) share = pow(max(ahead, 0.0), aFacing.w);
  return aLight.rgb * (share / far2);
}`;

export class LampList {
  /** A square for each lamp, from -1 to 1. */
  readonly geometry = new THREE.InstancedBufferGeometry();
  /** So many of the first are too small or too far away for a model to show them. */
  spots = 0;
  count = 0;
  private readonly data = new Float32Array(MOST * STRIDE);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
  private readonly spotted: SeenLamp[] = [];
  private readonly others: SeenLamp[] = [];

  constructor() {
    const { geometry, buffer } = this;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    ['aPlace', 'aFacing', 'aLight'].forEach((name, k) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, 4 * k)));
    geometry.instanceCount = 0;
  }

  clear(): void {
    this.spotted.length = this.others.length = 0;
  }

  /** \`spot\` draws a point of light where it is. Without that its lens is already in the picture. */
  add(lamp: SeenLamp, spot: boolean): void {
    (spot ? this.spotted : this.others).push(lamp);
  }

  /** When all are in. \`unit\` is what one candela is in the units of the game. */
  send(unit: number): void {
    const { data, spotted, others, buffer } = this;
    this.spots = Math.min(MOST, spotted.length);
    this.count = Math.min(MOST, spotted.length + others.length);
    for (let k = 0; k < this.count; k++) {
      const { at, facing, narrow, candela, colour, half, soft = 0 } = spotted[k] ?? others[k - spotted.length]!;
      const light = candela * unit;
      data.set([at.x, at.y, at.z, half, facing.x, facing.y, facing.z, narrow, colour[0] * light, colour[1] * light, colour[2] * light, soft], k * STRIDE);
    }
    if (!this.count) return;
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, this.count * STRIDE);
    buffer.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
