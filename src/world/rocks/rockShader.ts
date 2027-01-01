/** Vertex shader for loose rocks: copies of a few shapes, each turned, sized and sunk into the ground in its own way, and painted by the shader of the ground. */
import { num } from '../terrain/glsl';
import { ROCK_KINDS_GLSL } from '../terrain/rockKinds';
import type { GroundShape } from '../terrain/TerrainMaterial';
import { TILE_PROJECT } from '../terrain/tileShader';

/** The cracks on a loose rock are this many times finer than those on a cliff. */
const FINER = 2.3;
/**
 * Share of the light from all sides that gets into the crack between a rock and the ground, and how far up that crack is felt, in half widths. No more of it is dark: the side of a rock that lies free
 * sees half of the sky, and the bright ground in front of it.
 */
const FOOT = { open: 0.6, upTo: 0.3 };
/** Steepest ground that a shader can be told of, rise per metre. */
export const LEAN = 2;
/** A small stone is no piece of a cliff made small: one that is narrower than a stretch of a cliff with this much half width, metres, wears the pattern of that, but at most so many times finer. */
const PEBBLE = { like: 0.3, most: 24 };
/** What the shader is told of that, 0 to 255. */
export const finer = (size: number): number => Math.round(255 * Math.min(Math.max(PEBBLE.like / size - 1, 0) / PEBBLE.most, 1));
/** Up to so far away each level of detail is drawn, for each metre of half a rock's width. The last one throws no shadow. */
export const LEVELS = [26, 85, Infinity] as const;
/** The lists of what is drawn are written anew after the camera has moved so far, metres. */
export const REFRESH = 5;
/** A rock grows out of the ground over the last share of the distance up to which it is drawn, and never over less than so many metres: that is a second at 55 mph. */
const GROWS = { share: 0.22, metres: 25 };

/**
 * What changes with distance. `grownAt`: how far a rock of so much half width has come out of the ground, 0 to 1. `turnedAt`: how far a level of detail that is drawn up to
 * `far` metres has turned into the next one. All of it, before that one takes over: the camera moves on for some metres before the lists are written anew. A stone so small
 * that this would take all of its distance keeps half, and changes by a few millimetres at once. `throwsAt`: how large the shadow of a rock is, which has gone before the last level takes over.
 */
export const ROCK_CHANGES_GLSL = /* glsl */ `
uniform vec3 uRockReach; // metres up to which a rock is drawn, for each metre of half its width; and the least and the most of that
float grownAt(float away, float size) {
  float reach = clamp(size * uRockReach.x, uRockReach.y, uRockReach.z);
  return clamp((reach - away) / max(${num(GROWS.share)} * reach, ${num(GROWS.metres)}), 0.0, 1.0);
}
float turnedAt(float away, float far) {
  float done = max(far - ${num(REFRESH)}, 0.5 * far);
  return smoothstep(0.6 * done, done, away);
}
float throwsAt(float away, float size) { return 1.0 - turnedAt(away, ${num(LEVELS[LEVELS.length - 2]!)} * size); }`;

const HEAD = /* glsl */ `
attribute vec3 aNext;   // where this corner lies on the next simpler level of detail
attribute vec3 aNextUp; // which way that one faces there
attribute float aFar;   // this level's number in LEVELS
attribute vec4 aPlace;  // middle, and half the width
attribute vec4 aTurn;   // how it lies
attribute vec4 aColour; // of the rock on the photo, and the height of the ground: half is the middle of the rock, 1 its half width above that
attribute vec4 aSoil;   // rock, sand and earth on the ground there, and how much of the sky is open
attribute vec4 aLean;   // how much the ground rises to the east and to the south: from -LEAN to LEAN metres per metre. And how much finer its pattern is than that of a rock: see finer()
${ROCK_KINDS_GLSL}
${ROCK_CHANGES_GLSL}
vec3 rockCorner; // of the shape as it is at this distance
vec3 turned(vec3 v) { return v + 2.0 * cross(aTurn.xyz, cross(aTurn.xyz, v) + aTurn.w * v); }
vec3 rockVertex(out vec3 up) {
  vec3 middle = modelMatrix[3].xyz + aPlace.xyz;
  float away = distance(middle, landEye);
  float next = turnedAt(away, aFar * aPlace.w);
  float grown = grownAt(away, aPlace.w);
  rockCorner = mix(position, aNext, next);
  up = turned(normalize(mix(normal, aNextUp, next)));
  return middle + turned(rockCorner) * aPlace.w * grown - vec3(0.0, (1.0 - grown) * aPlace.w, 0.0);
}`;

const VARYINGS = /* glsl */ `
vec3 fromMiddle = groundAt - modelMatrix[3].xyz - aPlace.xyz;
vec2 lean = (aLean.xy * 2.0 - 1.0) * ${num(LEAN)};
float overGround = (fromMiddle.y - dot(fromMiddle.xz, lean)) / (aPlace.w * length(vec3(lean, 1.0))) - (aColour.a * 2.0 - 1.0); // in half widths
vGroundAt = groundAt;
vGroundUp = groundUp;
vGroundFace = groundUp;
// earth lies on the foot of a rock and hides where it dives into the ground
vGround = mix(vec4(aSoil.x * 0.2, aSoil.y, max(aSoil.z, 1.0 - aSoil.y), 0.0), vec4(1.0, 0.0, 0.0, 0.0), smoothstep(-0.02, 0.16, overGround));
vTile = vec2(0.0);
vRoadside = 0.0;
vRocks = rockKinds(groundAt.z);
vOwnColour = pow(aColour.rgb, vec3(2.2));
vRockAt = (turned(rockCorner) * aPlace.w) * (${num(FINER)} * (1.0 + ${num(PEBBLE.most)} * aLean.z)) + aTurn.xyz * 60.0;
vOpen = vec3(aSoil.w * mix(${num(FOOT.open)}, 1.0, smoothstep(-0.05, ${num(FOOT.upTo)}, overGround)), 0.5 * groundUp.y, 1.0);`;

export const ROCK_SHAPE: GroundShape = {
  name: 'rock', solid: true, loose: true, head: HEAD, varyings: VARYINGS, project: TILE_PROJECT,
  ground: 'vec3 groundUp;\nvec3 groundAt = rockVertex(groundUp);',
  begin: 'vec3 drawnAt = groundAt;\nvec3 transformed = drawnAt - modelMatrix[3].xyz;',
  shadow: `vec3 middle = modelMatrix[3].xyz + aPlace.xyz;
vec3 drawnAt = mix(middle, groundAt - groundUp * 0.02, throwsAt(distance(middle, landEye), aPlace.w));
vec3 transformed = drawnAt - modelMatrix[3].xyz;`,
};
