/**
 * Lets straight guardrail panels follow the road.
 *
 * Panels are modelled straight and placed end to end. Each copy also knows in which direction the rail runs at its
 * two joints, and the graphics card bends the panel into the smooth curve between them. Neighbours share the
 * direction at their joint, so the rail has no kinks, gaps or overlaps however tight the bend.
 */
import * as THREE from 'three';
import { RAIL } from './RoadsideRail';

/** Name of the per-copy attribute: sideways slope at the start and end of the panel, then upward slope at both. */
export const BEND = 'aBend';

const HEAD = /* glsl */ `
attribute vec4 ${BEND};
// How far the rail strays from the straight line x along the panel (up, towards the road), and how far it has turned.
void railCurve(float x, out vec2 offset, out float turn) {
  float t = x / float(${RAIL.panel}) + 0.5;
  float a = t * (1.0 - t) * (1.0 - t);
  float b = -t * t * (1.0 - t);
  offset = float(${RAIL.panel}) * vec2(${BEND}.z * a + ${BEND}.w * b, ${BEND}.x * a + ${BEND}.y * b);
  turn = ${BEND}.x * (1.0 - 4.0 * t + 3.0 * t * t) + ${BEND}.y * (3.0 * t * t - 2.0 * t);
}`;

const NORMAL = /* glsl */ `{
  vec2 offset; float turn;
  railCurve(position.x, offset, turn);
  objectNormal = normalize(vec3(objectNormal.x - turn * objectNormal.z, objectNormal.y, objectNormal.z + turn * objectNormal.x));
}`;

const POSITION = /* glsl */ `{
  vec2 offset; float turn;
  railCurve(position.x, offset, turn);
  transformed.x -= turn * position.z;
  transformed.yz += offset;
}`;

/**
 * Shadow maps are too coarse for the 8 cm wave in the steel: it would cover itself in dots of its own shadow. So the
 * steel casts the shadow of a flat strip instead, held just behind whichever side the light is on. The rays of the sun are
 * all parallel. Those of headlights are not, and which side they fall on depends on where the panel is.
 */
const FLAT = /* glsl */ `{
  mat4 seen = modelViewMatrix * instanceMatrix;
  bool rays = projectionMatrix[2][3] == 0.0;
  transformed.z = dot(seen[2].xyz, rays ? vec3(0.0, 0.0, 1.0) : -seen[3].xyz) > 0.0 ? -0.1 : 0.1;
}`;

/** Adds the bending to a material of the panel. `flat` is for the shadow of the steel only. */
export function bendable<T extends THREE.Material>(material: T, flat = false): T {
  material.customProgramCacheKey = () => (flat ? 'guardrail-bend-flat' : 'guardrail-bend');
  material.onBeforeCompile = (shader) => {
    const after = (chunk: string, code: string) => {
      shader.vertexShader = shader.vertexShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    after('common', HEAD);
    after('beginnormal_vertex', NORMAL);
    after('begin_vertex', (flat ? FLAT : '') + POSITION);
  };
  return material;
}

/** The material that draws the shadow of a bent part. `steel` marks the thin sheet described at FLAT. */
export const bendableShadow = (steel: boolean): THREE.Material => bendable(new THREE.MeshDepthMaterial(), steel);
