/** Vertex shader for the fine rock faces of crag.ts. What it hands on is the same as for a terrain tile, so both are painted by one and the same fragment shader. */
import { num } from '../terrain/glsl';
import { ROCK_KINDS_GLSL } from '../terrain/rockKinds';
import { TILE_PROJECT } from '../terrain/tileShader';
import { OUT, STEP } from './crag';

/** Where a face has faded away, it lies this far below the ground, metres. */
const GONE = 0.12;
/** Cracks and hollows keep this share of the light of the sky away. Together with the finest cracks, which the scans know, that is dark enough: the bright rock around throws light into them. */
const DARK = 0.62;

export const CRAG_VERTEX_HEAD = /* glsl */ `
attribute vec4 aBase;  // place on the surface of the map, and how far rock stands out there, in steps
attribute vec4 aFace;  // x and z of the way that surface faces, how far out the coarse level is, open sky
attribute vec4 aRock, aRockCoarse; // the way the rock faces, and how deep in a crack it lies, on both levels
uniform vec4 uCragFades; // the fine level turns into the coarse one, and that one into the plain ground: distance where it starts, 1 / length of the change
${ROCK_KINDS_GLSL}
vec4 cragRock; // the way the rock faces and how deep in a crack it lies, at this distance

vec3 cragFace() { return vec3(aFace.x, sqrt(max(0.0, 1.0 - dot(aFace.xy, aFace.xy))), aFace.y); }

vec3 cragVertex(out vec3 up) {
  vec3 at = modelMatrix[3].xyz + aBase.xyz * ${num(STEP)};
  up = cragFace();
  float away = distance(at, landEye);
  float coarser = clamp((away - uCragFades.x) * uCragFades.y, 0.0, 1.0);
  float gone = clamp((away - uCragFades.z) * uCragFades.w, 0.0, 1.0);
  at += up * mix(mix(aBase.w * ${num(STEP)}, aFace.z * ${num(OUT)}, coarser), ${num(-GONE)}, gone);
  cragRock = mix(mix(aRock, aRockCoarse, coarser), vec4(up, 0.0), gone);
  up = normalize(cragRock.xyz);
  return at;
}`;

/** Declares groundAt and groundUp, as TILE_GROUND does. */
export const CRAG_GROUND = 'vec3 groundUp;\nvec3 groundAt = cragVertex(groundUp);';

export const CRAG_VARYINGS = /* glsl */ `
vGroundAt = groundAt;
vGroundUp = groundUp;
vGroundFace = cragFace();
vGround = vec4(1.0, 0.0, 0.0, 0.0);
vTile = (uCragCorner + aBase.xz * ${num(STEP)}) / uSize;
vRoadside = 0.0;
vRocks = rockKinds(groundAt.z);
vOpen = vec3(aFace.w * sqrt(1.0 - ${num(DARK)} * clamp(cragRock.w, 0.0, 1.0)), -cragRock.w, 1.0); // openTo() counts it twice`;

export const CRAG_BEGIN = 'vec3 drawnAt = groundAt;\nvec3 transformed = drawnAt - modelMatrix[3].xyz;';
/** For the shadow picture: a little inside the rock, so that no face throws a shadow on itself. */
export const CRAG_BEGIN_SHADOW = 'vec3 drawnAt = groundAt - groundUp * 0.03;\nvec3 transformed = drawnAt - modelMatrix[3].xyz;';
export const CRAG_PROJECT = TILE_PROJECT;
