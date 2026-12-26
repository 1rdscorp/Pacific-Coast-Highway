/**
 * Vertex shader shared by everything that draws terrain tiles: the visible ground and its shadow.
 *
 * Neighbouring tiles must place the vertices they share at exactly the same spot, down to the last bit,
 * or pinholes appear along the border. So heights are added up as whole steps and positions are built in
 * world space, never through each tile's own rounded matrix.
 */
import { LAND_GLSL } from './landNumbers';

export const TILE_VERTEX_HEAD = /* glsl */ `
${LAND_GLSL}
attribute vec2 aHeight;  // height here, and the next coarser level's height here, in steps
attribute vec4 aNormal;  // x, z of the normal, and of the coarser level's normal
attribute vec2 aRim;     // skirts only: points sideways, away from the ground they belong to
uniform float uSize, uLow, uUnit, uSkirt;
uniform vec2 uMorph;
float coarse;            // how far this vertex has moved on to the coarser level, 0 to 1

/** Where the ground is at this vertex, and which way it faces. World space. */
vec3 groundVertex(out vec3 up) {
  vec3 at = modelMatrix[3].xyz + vec3(position.x * uSize, (uLow + aHeight.x) * uUnit, position.z * uSize);
  coarse = clamp((distance(at, landEye) - uMorph.x) * uMorph.y, 0.0, 1.0);
  at.y = mix(uLow + aHeight.x, uLow + aHeight.y, coarse) * uUnit;
  vec2 xz = mix(aNormal.xy, aNormal.zw, coarse);
  up = vec3(xz.x, sqrt(max(0.0, 1.0 - dot(xz, xz))), xz.y);
  return at;
}

/**
 * Hairline gaps can open where two levels meet. Skirts cover them: flaps that go into the ground and a
 * little outwards, so they lie under the neighbour's edge and work from every viewing angle.
 * Under water there is nothing to cover, so they are folded away.
 */
vec3 skirtOffset(vec3 at, vec3 up) {
  float depth = at.y < -0.3 ? 0.0 : uSkirt * position.y;
  return (vec3(aRim.x, 0.0, aRim.y) * 0.25 - up) * depth;
}`;

/**
 * How the ground lies in the land around it, from map/openness.ts: the share of the sky that is open, the bulge, and how far the sun or the moon stands above the skyline
 * in its direction. Heights in the sky are sines here.
 */
export const TILE_OPENNESS_HEAD = /* glsl */ `
attribute vec4 aSky;                 // open sky here and on the coarser level, bulge here and there
attribute vec4 aSkylineA, aSkylineB; // height of the skyline in eight directions, from the east by way of the south`;
export const TILE_OPENNESS = /* glsl */ `
vOpen = vec3(mix(aSky.x, aSky.y, coarse), mix(aSky.z, aSky.w, coarse) * 2.0 - 1.0, landSunHeight - dot(aSkylineA, landSunWay(0)) - dot(aSkylineB, landSunWay(1)));`;

/** Declares groundAt and groundUp; every material does this first. */
export const TILE_GROUND = 'vec3 groundUp;\nvec3 groundAt = groundVertex(groundUp);';

/** Replaces <begin_vertex>. `drawnAt` is where the vertex really goes: skirts leave the ground's surface. */
export const TILE_BEGIN = 'vec3 drawnAt = groundAt + skirtOffset(groundAt, groundUp);\nvec3 transformed = drawnAt - modelMatrix[3].xyz;';

/** The same for the shadow map: sunk into the ground, and no skirts, which would throw specks of shadow on rough cliffs. */
export const TILE_BEGIN_SHADOW = 'vec3 drawnAt = groundAt - groundUp * uSink;\nvec3 transformed = drawnAt - modelMatrix[3].xyz;';

/** Replaces <project_vertex>. */
export const TILE_PROJECT = 'vec4 mvPosition = viewMatrix * vec4(drawnAt, 1.0);\ngl_Position = projectionMatrix * mvPosition;';
