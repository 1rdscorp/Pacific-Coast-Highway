/**
 * Turns the material that came with a plant model into one that can draw thousands of them at once.
 *
 * Each plant is three small attributes: where it stands and how big it is (aPlace); the slope under it,
 * its turn and its girth (aLook); the colour of the ground there and how early it disappears (aTint).
 * The same vertex code runs in the shadow pass, so shadows always match.
 */
import * as THREE from 'three';
import { DRAWING, type Layer, type Species } from './species';
import { GIRTH, STEEPEST } from './Planter';

/** Shared by every plant. */
export interface PlantUniforms {
  /** Camera position, in the same coordinates as the scene. */
  uEye: { value: THREE.Vector3 };
  uTime: { value: number };
  /** 1 while plants close to the camera shall not be in the way, otherwise 0. */
  uClear: { value: number };
}

/** A plant whose turn to thin out has come shrinks into the ground while this much more of the others follow it. */
const FADE = 0.12;

/** Share of plants still standing at a distance: 1 near by, 0 at the end of the range. The shader repeats this. */
export function keep(distance: number, reach: number, layer: Layer): number {
  const t = Math.min(1, Math.max(0, (distance / reach - layer.thinFrom) / (1 - layer.thinFrom)));
  return (1 - t) ** layer.thinPower;
}

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aPlace;
attribute vec4 aLook;
attribute vec4 aTint;
uniform vec3 uEye;
uniform float uTime;
uniform vec4 uReach; // distance where thinning starts, 1 / its length, power, extra width far away
uniform float uClear;
uniform vec4 uHabit; // hug, sway, 1 / height, half the width
uniform vec3 uBlend; // distance where blending into the ground starts, 1 / its length, how far it goes
uniform vec2 uCards; // distance where flat cards begin to stand in for the plant, 1 / length of the change
varying vec3 vGroundTint;
varying float vBlend;
varying float vThere; // 1, or less while it fades away right in front of the camera

void growPlant(inout vec3 p, inout vec3 n) {
  vec3 foot = (modelMatrix * vec4(aPlace.xyz, 1.0)).xyz;
  float away = distance(foot, uEye);
  float far = clamp((away - uReach.x) * uReach.y, 0.0, 1.0);
  float grown = smoothstep(0.0, ${FADE.toFixed(2)}, pow(1.0 - far, uReach.z) - aTint.a);
  #ifdef PLANT_WIND
    // the wave repeats every 128 m, so it does not jump when the world origin moves
    float wave = dot(foot.xz, vec2(0.0490874, 0.0981748));
    float bend = p.y * uHabit.z;
    vec2 push = vec2(0.5, 0.35) * (1.0 + sin(uTime * 0.8 + wave)) + 0.35 * vec2(sin(uTime * 2.1 + wave * 3.0 + aLook.z * 25.0), cos(uTime * 1.7 + wave * 2.0 + aLook.z * 40.0));
    vec2 blown = push * uHabit.y * bend * bend * aPlace.w;
  #endif
  float height = aPlace.w * grown;
  float width = height * (${GIRTH[0].toFixed(2)} + ${GIRTH[1].toFixed(2)} * aLook.w) * (1.0 + uReach.w * far);
  float a = aLook.z * 6.2831853;
  mat2 turn = mat2(cos(a), -sin(a), sin(a), cos(a));
  p = vec3(turn * (p.xz * width), p.y * height).xzy;
  n.xz = turn * n.xz;
  #ifdef PLANT_WIND
    p.xz += blown * grown;
  #endif
  // tip the whole plant part of the way towards the slope it stands on
  vec2 slope = (aLook.xy * 2.0 - 1.0) * ${STEEPEST.toFixed(1)};
  vec3 ground = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), ground, uHabit.x));
  vec3 axis = vec3(up.z, 0.0, -up.x);
  p = p * up.y + cross(axis, p) + axis * dot(axis, p) / (1.0 + up.y);
  n = n * up.y + cross(axis, n) + axis * dot(axis, n) / (1.0 + up.y);
  // far away a plant takes the light and colour of the ground, so the hillside keeps its look as plants thin out;
  // one that has only just begun to grow is all ground colour
  vBlend = max(smoothstep(0.0, 1.0, (away - uBlend.x) * uBlend.y) * uBlend.z, 1.0 - grown);
  // the visible side of a round plant faces the viewer; flat cards far away must be told so, or they glow against the sun
  vec3 toEye = (uEye - foot) / away;
  n = mix(normalize(n), normalize(toEye + vec3(0.0, 1.35, 0.0) + 0.35 * n), clamp((away - uCards.x) * uCards.y, 0.0, 1.0));
  n -= toEye * min(0.0, dot(n, toEye) - 0.15);
  n = mix(n, ground, vBlend);
  p += aPlace.xyz;
  vec3 beside = uEye - foot;
  beside.y -= clamp(beside.y, 0.0, height / uHabit.z);
  vThere = max(1.0 - uClear, smoothstep(${DRAWING.clear[0].toFixed(1)}, ${DRAWING.clear[1].toFixed(1)}, length(beside) - uHabit.w * width));
  if (vThere <= 0.0) p = aPlace.xyz;
}`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vGroundTint;
varying float vBlend;
varying float vThere;
uniform vec2 uMelt; // how much of the ground colour to take, 1 / average brightness of the leaves
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
`;

const FRAGMENT_COLOUR = /* glsl */ `
  // a fine pattern of holes that grow
  if (vThere < 1.0 && vThere <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
#ifdef USE_MAP
  // leaves shrink away in small mipmaps; give the outline back
  vec2 texel = vMapUv * vec2(textureSize(map, 0));
  float mip = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
  diffuseColor.a *= 1.0 + mip * 0.28;
#endif
#ifndef PLANT_FLAT
  // a leaf card seen from its edge is a thin line; let it vanish
  vec3 facing = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  diffuseColor.a *= smoothstep(0.04, 0.24, abs(dot(facing, normalize(vViewPosition))));
#endif
  float leaf = dot(diffuseColor.rgb, LUMA) * uMelt.y; // this spot against the average leaf
  vec3 rich = max(vec3(0.0), mix(vec3(dot(vGroundTint, LUMA)), vGroundTint, ${DRAWING.richness.toFixed(2)}));
  #ifdef PLANT_STRAW
    rich = vec3(rich.r, max(rich.g, 0.68 * rich.r), min(rich.b, 0.5 * max(rich.r, rich.g)));
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, rich * leaf, uMelt.x) * ${DRAWING.brightness.toFixed(2)};
`;

const SHINE = ['specularColor', 'specularColorBlended', 'specularF90'].map((name) => `material.${name} *= ${DRAWING.shine.toFixed(2)};`).join('\n');

export interface PlantMaterials { draw: THREE.Material; shadow: THREE.Material }

export interface PlantMaterialOptions {
  species: Species;
  layer: Layer;
  reach: number;
  /** Distances where the middle and far models take over. */
  detail: readonly [number, number];
  shared: PlantUniforms;
  wind: boolean;
  /** Multisampling is on: leaf edges can be soft. */
  softEdges: boolean;
}

export function makePlantMaterials(source: THREE.Material, o: PlantMaterialOptions): PlantMaterials {
  const { species, layer, reach } = o;
  const map = (source as THREE.MeshStandardMaterial).map ?? null;
  const from = reach * layer.thinFrom;
  const uniforms = {
    ...o.shared,
    uReach: { value: new THREE.Vector4(from, 1 / (reach - from), layer.thinPower, layer.spread) },
    uHabit: { value: new THREE.Vector4(species.hug, species.sway, 1 / species.height, species.radius) },
    uCards: { value: new THREE.Vector2(o.detail[0] * 0.8, 1 / Math.max(1, o.detail[1] - o.detail[0] * 0.8)) },
    uBlend: { value: new THREE.Vector3(reach * DRAWING.blend[0], 1 / (reach * (DRAWING.blend[1] - DRAWING.blend[0])), species.fade) },
    uMelt: { value: new THREE.Vector2(species.melt, 1 / averageBrightness(map)) },
  };
  const wind = o.wind && species.sway > 0;
  const flat = species.hug === 1; // mats lie on the ground and are always seen at a low angle
  const { straw } = species;
  const defines = { ...(wind ? { PLANT_WIND: '' } : {}), ...(flat ? { PLANT_FLAT: '' } : {}), ...(straw ? { PLANT_STRAW: '' } : {}) };
  const key = `plant${wind ? '-wind' : ''}${flat ? '-flat' : ''}${straw ? '-straw' : ''}`;

  const draw = source.clone();
  if (draw.transparent) { // an export with smooth transparency: cut the leaves out instead, or they would hide one another
    draw.transparent = false;
    draw.depthWrite = true;
    draw.alphaTest = 0.5;
  }
  draw.defines = { ...draw.defines, ...defines };
  draw.side = THREE.DoubleSide;
  draw.alphaToCoverage = o.softEdges && draw.alphaTest > 0;
  draw.customProgramCacheKey = () => key;
  draw.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = swap(swap(swap(shader.vertexShader,
      'common', `#include <common>\n${VERTEX_HEAD}`),
      'beginnormal_vertex', /* glsl */ `
        vec3 objectNormal = normal;
        vec3 grown = position;
        growPlant(grown, objectNormal);
        objectNormal = normalize(objectNormal);
        vGroundTint = pow(aTint.rgb, vec3(2.2)) * ${DRAWING.groundBrightness.toFixed(2)};`),
      'begin_vertex', 'vec3 transformed = grown;');
    shader.fragmentShader = swap(swap(swap(swap(swap(shader.fragmentShader,
      'common', `#include <common>\n${FRAGMENT_HEAD}`),
      'lights_physical_fragment', `#include <lights_physical_fragment>\n${SHINE}`),
      'map_fragment', `#include <map_fragment>\n${FRAGMENT_COLOUR}`),
      'color_fragment', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vGroundTint, vBlend);'),
      // leaves are lit by the shape of the whole plant, the same from both sides
      'normal_fragment_begin', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };

  const shadow = new THREE.MeshDepthMaterial();
  shadow.defines = { ...defines };
  shadow.customProgramCacheKey = () => `${key}-shadow`;
  shadow.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uClear: { value: 0 } }); // or shadows would come and go with the camera
    shader.vertexShader = swap(swap(shader.vertexShader,
      'common', `#include <common>\n${VERTEX_HEAD}`),
      'begin_vertex', 'vec3 anyNormal = vec3(0.0, 1.0, 0.0); vec3 transformed = position; growPlant(transformed, anyNormal);');
  };
  return { draw, shadow };
}

function swap(source: string, chunk: string, code: string): string {
  const tag = `#include <${chunk}>`;
  if (!source.includes(tag)) throw new Error(`Shader chunk <${chunk}> not found in three.js r${THREE.REVISION}`);
  return source.replace(tag, () => code);
}

/** Average brightness (linear) of the solid parts of a leaf picture, whatever model it came from. */
function averageBrightness(map: THREE.Texture | null): number {
  const image = map?.image as CanvasImageSource & { width: number; height: number } | undefined;
  if (!image) return 0.2;
  const n = 64;
  const pen = new OffscreenCanvas(n, n).getContext('2d')!;
  pen.drawImage(image, 0, 0, n, n);
  const p = pen.getImageData(0, 0, n, n).data;
  let sum = 0;
  let weight = 0;
  for (let k = 0; k < p.length; k += 4) {
    const a = p[k + 3]! / 255;
    const [r, g, b] = [p[k]! / 255, p[k + 1]! / 255, p[k + 2]! / 255];
    sum += (0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2) * a;
    weight += a;
  }
  return weight > 0 ? Math.max(0.02, sum / weight) : 0.2;
}
