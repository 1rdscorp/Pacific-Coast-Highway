/**
 * What tyre marks look like (GLSL). A mark multiplies what has already been painted under it, so it keeps the grain and
 * the lines of the road and the shadows on it, and needs no light of its own.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import { hazeUniforms, HAZE_GLSL } from '../world/atmosphere/haze';
import { WET_GLSL } from '../world/atmosphere/wet';
import type { WorldContext } from '../world/context';
import { cloud, CLOUD_SIZE } from '../world/terrain/noise';

/** Share of its brightness that the ground keeps under a thick layer of rubber: dark grey, never black. */
const RUBBER = [0.4, 0.4, 0.41];
/** Share of a dark mark that is left to be seen on a wet road, which is dark itself, and mirrors the sky over it. */
const UNDER_WATER = 0.25;
/** Metres of mark per repeat of the streaks. */
const STREAKS = 4;
/** A rut is a little darker in the middle, where damper ground shows, and lighter where crumbs are pushed up at the sides. */
const RUT = { middle: -0.2, sides: 0.14 };
/** Steepness of its walls, which lie in the sun or turned away from it. Rise per metre. */
const RUT_WALLS = 0.3;
/** Marks fade out between these distances from the camera, metres. By then they are about a pixel wide. */
const FADES = [120, 240] as const;
/** Their depth counts as this much nearer than it is, or the road would flicker through them. They do not shift on screen. */
const NUDGE = 0.004;

const vertexShader = (stretches: number): string => /* glsl */ `
${HAZE_GLSL}
${WET_GLSL}
attribute vec4 aFrom;     // middle of the start of this piece, and how strong the mark is there; below 0 it is a rut
attribute vec4 aTo;       // the same at its end
attribute vec4 aSideFrom; // from the middle to the right-hand edge at the start, and metres since the mark began
attribute vec4 aSideTo;
uniform vec2 ring;        // place of the newest piece in the ring, and number of places
uniform vec3 sun;
varying vec3 vMark;       // across the tread -1..1, metres along, strength
varying float vWalls;     // how squarely the sun shines on the left wall of a rut

void main() {
  vec4 middle = mix(aFrom, aTo, position.y);
  vec4 side = mix(aSideFrom, aSideTo, position.y);
  vec4 at = viewMatrix * vec4(middle.xyz + side.xyz * position.x, 1.0);
  gl_Position = projectionMatrix * vec4(at.xyz * ${(1 - NUDGE).toFixed(4)}, 1.0);

  // the oldest stretch of the ring is out of sight before it is written over
  float age = mod(ring.x - float(gl_InstanceID) + ring.y, ring.y) / ring.y * ${stretches.toFixed(1)};
  float seen = 1.0 - smoothstep(${(stretches - 2).toFixed(1)}, ${(stretches - 1).toFixed(1)}, age);
  seen *= 1.0 - smoothstep(${FADES[0].toFixed(1)}, ${FADES[1].toFixed(1)}, length(at.xyz));
  vec3 ray = (vec4(at.xyz, 0.0) * viewMatrix).xyz;
  seen *= throughHaze(vec3(1.0), ray).g - throughHaze(vec3(0.0), ray).g; // a mark cannot darken the haze in front of it
  if (middle.w > 0.0) seen *= mix(1.0, ${UNDER_WATER.toFixed(2)}, wetNow.x);
  vMark = vec3(position.x, side.w, middle.w * seen);
  vWalls = dot(normalize(side.xyz), sun) / max(sun.y, 0.2);
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D streaks; // see makeStreaks
varying vec3 vMark;
varying float vWalls;

void main() {
  float edge = abs(vMark.x);
  vec2 at = vec2(0.5 + 0.5 * vMark.x, vMark.y / ${STREAKS.toFixed(1)});
  vec2 grain = texture2D(streaks, at).rg;
  float patchy = texture2D(streaks, vec2(0.4 + 0.2 * at.x, 0.29 * at.y + 0.4)).g; // changes slowly along the mark
  // far away at a low angle a mark is hardly a pixel thick: it gets an even tone then, or it would look dashed
  float thin = smoothstep(0.35, 1.0, fwidth(vMark.x));
  float strength = abs(vMark.z);
  if (vMark.z >= 0.0) {
    float rubbed = 0.7 * grain.r + 0.3 * patchy;
    float cover = strength * mix(1.0 - smoothstep(0.8, 1.0, edge), 0.9, thin);
    // a faint mark is a few streaks, a strong one nearly solid
    cover *= 1.0 + mix(1.0, 0.45, strength) * (2.0 * rubbed - 1.0);
    vec3 rubber = vec3(${RUBBER.map((v) => v.toFixed(3)).join(', ')});
    gl_FragColor = vec4(mix(vec3(1.0), rubber, clamp(cover, 0.0, 1.0)), 1.0);
  } else {
    float within = 1.0 - smoothstep(0.85, 1.0, edge);
    float walls = ${RUT_WALLS.toFixed(2)} * sin(3.14159 * vMark.x) * vWalls;
    float shade = ${RUT.middle.toFixed(2)} * (1.0 - smoothstep(0.25, 0.75, edge));
    shade += within * (${RUT.sides.toFixed(2)} * smoothstep(0.55, 0.8, edge) - walls);
    float crumbs = 0.4 + 0.8 * grain.g + 0.4 * (patchy - 0.5);
    gl_FragColor = vec4(vec3(1.0 + strength * crumbs * mix(shade, 0.4 * ${RUT.middle.toFixed(2)}, thin)), 1.0);
  }
}`;

/**
 * `capacity` is the number of pieces in the ring. It is divided into this many `stretches`: the oldest one is no longer
 * drawn and the one before it fades.
 */
export function makeMarkMaterial(ctx: WorldContext, capacity: number, stretches: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'TyreMarks', vertexShader: vertexShader(stretches), fragmentShader,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // colour already there x colour of the mark
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: {
      ...hazeUniforms, streaks: { value: makeStreaks(ctx.graphics.anisotropy) }, ring: { value: new THREE.Vector2(0, capacity) },
      sun: { value: ctx.atmosphere.sunDirection },
    },
  });
}

/** Ribs of a tread, and the share of its width that the grooves between them take. */
const RIBS = 5;
const GROOVES = 0.22;

/**
 * u runs across the tread, v along the mark. Red: rubber smeared out in long streaks, partly along the ribs of the
 * tread. Green: crumbs of loose ground. Both are 0.5 on average, so a mark keeps its tone when it is too far away to
 * show them.
 */
function makeStreaks(anisotropy: number): THREE.DataTexture {
  const [w, h] = [64, 256];
  const smear = level(cloud(311));
  const crumbs = level(cloud(977));
  const data = new Uint8Array(w * h * 2);
  const at = (c: Float32Array, x: number, y: number) => c[(Math.floor(y) % CLOUD_SIZE) * CLOUD_SIZE + (x % CLOUD_SIZE)]!;
  for (let y = 0, k = 0; y < h; y++) {
    for (let x = 0; x < w; x++, k += 2) {
      const rib = (((x + 0.5) / w) * RIBS) % 1;
      const ribs = Math.min(1, (1 - Math.abs(2 * rib - 1)) / GROOVES); // 1 on a rib, 0 in the middle of a groove
      const rubber = 0.5 + 0.3 * (ribs - 1 + GROOVES / 2) + 1.1 * (at(smear, x * 2, y / 4) - 0.5);
      data[k] = 255 * clamp(rubber, 0, 1);
      data[k + 1] = 255 * clamp(at(crumbs, x, y / 2), 0, 1);
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGFormat);
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Moves the average of a pattern to 0.5. */
function level(pattern: Float32Array): Float32Array {
  const off = 0.5 - pattern.reduce((sum, v) => sum + v, 0) / pattern.length;
  return pattern.map((v) => v + off);
}
