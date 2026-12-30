/**
 * Turns the material that came with a plant model into one that can draw thousands of them at once.
 *
 * Each plant is four small attributes: where it stands and how big it is (aPlace); the slope under it, its turn and its girth (aLook); the colour of the ground there and
 * how early it disappears (aTint); and what is its own: how dry it is, how much of it is in flower, which of the pictures it wears or whether its flowers have the other colour, and a random number (aOwn).
 * One more is the same for all plants of a mesh: where its level of detail begins and ends (aShow). So the levels of a species wear the same material, and the renderer has fewer of them to put on.
 * The same vertex code runs in the shadow pass, so shadows always match.
 */
import * as THREE from 'three';
import { oneList } from '../../render/oneList';
import { shadowLook } from '../../render/shadowLook';
import '../atmosphere/ShadeMap'; // hills and clouds take their share of the sunlight before anything here asks for it
import { WET_GLSL } from '../atmosphere/wet';
import { num, vec3 } from '../terrain/glsl';
import { LAND_GLSL } from '../terrain/landNumbers';
import { LAND_TONE_GLSL } from '../terrain/landTone';
import { OVER_RIDGES_GLSL } from '../terrain/openShader';
import { GIVE_WAY_GLSL } from './giveWay';
import { keepLeaves } from './leafMips';
import type { PlantPart } from './PlantModel';
import { GIRTH, STEEPEST } from './Planter';
import { DRAWING, type Layer, type Species } from './species';
import { WIND_GLSL } from './wind';

/** Shared by every plant that one camera sees. */
export interface PlantUniforms {
  /** Camera position, in the same coordinates as the scene. */
  uEye: { value: THREE.Vector3 };
  /** 1 while plants close to the camera shall not be in the way, otherwise 0. */
  uClear: { value: number };
  /** 1 when the camera has come to a stand, 0 while it moves: see PlantView.rest. */
  uStands: { value: number };
}

/** One in so many pixels of a leaf picture is looked at to find out how bright it is on average: a number that does not divide its width. */
const SAMPLED = 37;
/** While the camera stands, a level of detail is all there or gone, but for plants within so many metres of the distance where that changes. */
const SHARP = 0.15;
/** No plant is so far away, metres. */
const NEVER = 1e5;

/** Share of plants still standing at a distance: 1 near by, 0 at the end of the range. The shader repeats this. */
export function keep(distance: number, reach: number, layer: Layer): number {
  const t = Math.min(1, Math.max(0, (distance / reach - layer.thinFrom) / (1 - layer.thinFrom)));
  return (1 - t) ** layer.thinPower;
}

/** `standsAt`: how much of a plant stands at a distance, 0 to 1. It begins to shrink into the ground when no more than the share `turn` of all is left. */
export const STANDS_GLSL = /* glsl */ `
uniform vec4 uReach; // distance where thinning starts, 1 / its length, power, extra width far away
uniform float uFade; // share of all that goes while one plant shrinks
float standsAt(float away, float turn) {
  return smoothstep(0.0, uFade, pow(1.0 - clamp((away - uReach.x) * uReach.y, 0.0, 1.0), uReach.z) - turn);
}`;

/** `shownAt`: share of this level of detail that is there at a distance. While the camera stands, that is all or nothing. */
export const SHOWN_GLSL = /* glsl */ `
uniform float uStands;
attribute vec4 aShow; // it appears between the first two distances, and goes between the last two
float shownAt(float away) {
  vec4 show = mix(aShow, aShow.yyzz + vec4(-${num(SHARP)}, 0.0, 0.0, ${num(SHARP)}), uStands);
  return smoothstep(show.x, show.y, away) * (1.0 - smoothstep(show.z, show.w, away));
}`;

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aPlace;
attribute vec4 aLook;
attribute vec4 aTint;
attribute vec4 aOwn;
attribute vec4 aSkylineA, aSkylineB; // height of the skyline there in eight directions, as the ground has it (terrain/tileShader.ts)
attribute vec4 aPart; // of the model: a number for each twig, 1 on petals, 1 on what is a twig, 1 on a picture of the whole plant
uniform vec3 uEye;
uniform float uClear;
uniform vec4 uHabit; // hug, sway, 1 / height, half the width
uniform vec3 uBlend; // distance where blending into the ground starts, 1 / its length, how far it goes
uniform vec2 uCards; // distance where flat cards begin to stand in for the plant, 1 / length of the change
uniform vec3 uDry;   // what the colour of dry leaves is multiplied by
uniform float uRows; // how many plants its picture shows below one another
uniform float uTree; // 1 for trees, whose trunks stay where they are
varying vec3 vGroundTint;
varying vec3 vOwnTint;
varying float vBlend;
varying float vThere; // 1, or less while it fades away
varying float vPetal;
varying float vOther;
varying float vSunny; // share of the sunlight that ridges nearby let through, further away than the shadow pictures reach
${LAND_GLSL}
${OVER_RIDGES_GLSL}
${LAND_TONE_GLSL}
${WIND_GLSL}
${GIVE_WAY_GLSL}
${STANDS_GLSL}
${SHOWN_GLSL}

void growPlant(inout vec3 p, inout vec3 n) {
  vec3 foot = (modelMatrix * vec4(aPlace.xyz, 1.0)).xyz;
  float away = distance(foot, uEye);
  float far = clamp((away - uReach.x) * uReach.y, 0.0, 1.0);
  float grown = standsAt(away, aTint.a);
  vThere = shownAt(away);
  #ifdef PLANT_TWIGS
    // no two bushes have the same twigs, nor the same outline
    grown *= step(aPart.x * aPart.z, mix(aOwn.y * 1.04 - 0.02, ${num(DRAWING.fullness[0])} + ${num(DRAWING.fullness[1] - DRAWING.fullness[0])} * aOwn.w, 1.0 - aPart.y));
    vec3 odd = sin(vec3(2.4, 3.1, 2.7) * p.yzx * uHabit.w + 6.2831853 * vec3(aOwn.w, aLook.w * 3.0, aOwn.w * 5.0));
    p *= 1.0 + ${num(DRAWING.uneven)} * odd;
    p.xz += (vec2(aOwn.w, fract(aOwn.w * 7.0)) - 0.5) * 0.35 * p.y;
  #endif
  float height = aPlace.w * grown;
  float width = height * (${num(GIRTH[0])} + ${num(GIRTH[1])} * aLook.w) * (1.0 + uReach.w * far);
  float bend = p.y * uHabit.z;
  float a = aLook.z * 6.2831853;
  mat2 turn = mat2(cos(a), -sin(a), sin(a), cos(a));
  p = vec3(turn * (p.xz * width), p.y * height).xzy;
  n.xz = turn * n.xz;
  #ifdef PLANT_WIND
    vec3 blown = windAt(foot.xz, bend, aOwn.w, aPart.x) * uHabit.y;
    p += blown * height;
    p.y -= dot(blown.xz, blown.xz) * height;
  #endif
  // tip the whole plant part of the way towards the slope it stands on
  vec2 slope = (aLook.xy * 2.0 - 1.0) * ${num(STEEPEST)};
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
  #ifdef PLANT_TWIGS
    const float LARGE = 0.0;
  #else
    const float LARGE = 1.0; // its pieces are as wide as the plant, and those of a tree about a metre
  #endif
  // a picture of the whole plant gives way all of it at once, or the middle of it would still be in the way when its corners are not. The trunk of a tree stays where it is
  if (max(aPart.z, aPart.w) >= uTree) {
    float wide = uHabit.w * width;
    p = giveWay(foot + p, foot, aPart.x, vec3(wide, mix(min(wide, LARGE), 2.0 * wide, aPart.w), uTree * height / uHabit.z)) - foot;
  }
  p += aPlace.xyz;
  vec3 beside = uEye - foot;
  beside.y -= clamp(beside.y, 0.0, height / uHabit.z);
  vThere *= max(1.0 - uClear, smoothstep(${num(DRAWING.clear[0])}, ${num(DRAWING.clear[1])}, length(beside) - uHabit.w * width));
  #ifdef PLANT_SHADOW
    p = mix(aPlace.xyz, p, vThere * step(0.001, grown)); // where the last model that throws a shadow goes, its shadow shrinks
  #else
    if (vThere * grown <= 0.0) p = aPlace.xyz;
  #endif
  vPetal = aPart.y;
  vOther = aOwn.z * 255.0;
  vSunny = overRidges(landSunHeight - dot(aSkylineA, landSunWay(0)) - dot(aSkylineB, landSunWay(1)), away);
  vOwnTint = mix(vec3(1.0), uDry, aOwn.x) * (${num(DRAWING.tones[0])} + ${num(DRAWING.tones[1] - DRAWING.tones[0])} * fract(aOwn.w * 13.0));
}`;

/** Every plant wears one of the rows of its picture. Where a picture has fewer of them than there are kinds, some kinds share one. */
const ROW = /* glsl */ `
#ifdef USE_MAP
  vMapUv.y += floor(mod(aOwn.z * 255.0 + 0.5, uRows)) / uRows;
#endif`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vGroundTint;
varying vec3 vOwnTint;
varying float vBlend;
varying float vThere;
varying float vPetal;
varying float vOther; // 1 on plants whose flowers have the other colour, if this kind has one
varying float vSunny;
uniform vec4 uOther; // that colour, and 1 if there is one
uniform vec3 uMelt; // how much of the ground's colour to take, close to the camera and far away, and 1 / average brightness of the leaves
uniform float uStraw; // 1 for grass, which is golden or green whatever the colour of the soil
uniform vec2 uThin; // light that comes through a leaf, compared with what it throws back, and how much of it goes straight on
uniform vec4 uHabit; // hug, sway, 1 / height, half the width
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
/** A fine pattern of numbers from 0 to 1, one for each pixel. */
float pattern() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
`;

const FRAGMENT_COLOUR = /* glsl */ `
#ifndef PLANT_FLAT
  vec3 facing = cross(dFdx(vViewPosition), dFdy(vViewPosition)); // before any pixel is left out, or its neighbours would not know
#endif
#ifndef ALPHA_TO_COVERAGE
  if (vThere < 1.0 && vThere <= pattern()) discard; // what comes or goes has a fine pattern of holes
#endif
#ifndef PLANT_FLAT
  // a leaf card seen from its edge is a thin line; let it vanish
  diffuseColor.a *= smoothstep(0.04, 0.24, abs(dot(facing, normalize(vViewPosition))) / max(length(facing), 1e-12));
#endif
  float leaf = dot(diffuseColor.rgb, LUMA) * uMelt.z; // this spot against the average leaf
  vec3 rich = max(vec3(0.0), mix(vec3(dot(vGroundTint, LUMA)), vGroundTint, ${num(DRAWING.richness)}));
  rich = mix(rich, vec3(rich.r, max(rich.g, 0.68 * rich.r), min(rich.b, 0.5 * max(rich.r, rich.g))), uStraw);
  float melt = mix(uMelt.x, uMelt.y, smoothstep(${num(DRAWING.meltFrom[0])}, ${num(DRAWING.meltFrom[1])}, length(vViewPosition)));
  vec3 leaves = mix(diffuseColor.rgb * vOwnTint, rich * leaf, melt) * ${num(DRAWING.brightness)};
  diffuseColor.rgb = mix(diffuseColor.rgb, uOther.rgb * dot(diffuseColor.rgb, LUMA), uOther.a * vOther * vPetal);
  diffuseColor.rgb = mix(leaves, diffuseColor.rgb, vPetal);
`;

/**
 * Where a pixel has several samples, a plant that comes or goes covers some of them, which looks as if one could see through it. The pattern hides the steps between one sample and the next: with two of
 * them there are only three.
 */
const COMES_AND_GOES = /* glsl */ `#include <alphatest_fragment>
#ifdef ALPHA_TO_COVERAGE
  diffuseColor.a *= clamp(1.25 * vThere - 0.25 + 0.25 * pattern(), 0.0, 1.0);
#endif`;

/** Along the edge of a thin triangle the graphics card guesses the colour of a corner from outside it. That can be far below 0, and light that wanders about in there makes a glaring spot of it. */
const GROUND_COLOUR = `#include <color_fragment>
diffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vGroundTint, vBlend * (1.0 - 0.6 * vPetal));`;

/** Rain makes leaves darker and shiny, and dry grass much darker. */
const WET = /* glsl */ `#include <roughnessmap_fragment>
wetten(diffuseColor.rgb, roughnessFactor, mix(0.45, 0.75, uStraw), wetNow.x * 0.6);
roughnessFactor = max(roughnessFactor, 0.5);`; // leaves point every way, so a bush never mirrors the sky as a whole

/** Leaves throw light back from both sides, and some of it comes through them: a plant between you and the sun glows at its edges. */
const THROUGH = /* glsl */ `#include <lights_physical_pars_fragment>
void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir,
  const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float straight = max(0.0, -dot(geometryViewDir, directLight.direction));
  float behind = 0.25 + 0.75 * (1.0 - smoothstep(-0.5, 0.5, dot(geometryNormal, directLight.direction)));
  vec3 through = material.diffuseContribution * ${vec3([1.15, 1.2, 0.5])};
  reflectedLight.directDiffuse += directLight.color * through * RECIPROCAL_PI * uThin.x * behind * (0.3 + uThin.y * straight * straight * straight) * (1.0 - 0.8 * vBlend);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf`;

/**
 * `sunBeyond(towards)`: whether the sun would shine on this leaf without the plant around it. The shadow picture is asked about a place that lies nearer to the sun by the size of the plant: if that is in
 * the shade too, a wall or a ridge is in the way. Without shadow pictures `sunReaches` knows this already.
 */
const BEYOND = /* glsl */ `#include <shadowmap_pars_fragment>
float sunBeyond(vec3 towards) {
  #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
    vec4 place = vec4(vSunShadowWorldPosition.xyz + towards * 1.3 * max(1.0 / uHabit.z, 2.0 * uHabit.w), 1.0);
    for (int i = 0; i < SUN_LIGHT_CASCADES; i++) {
      if (vSunShadowWorldPosition.w < sunShadowCascade[i].y) return ${shadowLook('sunShadowMap[0]', '(sunShadowMatrix[i] * place).xyz')};
    }
  #endif
  return 1.0;
}`;

/**
 * Replaces <lights_fragment_begin>, and leaves in `sunAround` how much sunlight falls on level ground around the plant, whether or not the plant throws its own shadow on this leaf. Ask for it when the
 * shader is made: others change this chunk too.
 */
function lightsWithSunAround(): string {
  const line = 'directLight.color *= sunReaches( cameraPosition + vHazeRay );';
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(line)) throw new Error(`three.js r${THREE.REVISION} changed how it adds up lights; PlantMaterial.ts needs a look`);
  return `vec3 sunAround = vec3(0.0);\n${chunk.replace(line, `${line}\n      directLight.color *= vSunny;\n      sunAround = directLight.color * max(dot(directLight.direction, viewMatrix[1].xyz), 0.0) * sunBeyond(inverseTransformDirection(directLight.direction, viewMatrix));`)}`;
}

/**
 * Light of the sun and the sky that goes from leaf to leaf, through them and back from the ground below, until it has got to the side in the shade as well. Without it a plant between you and the sun would
 * be black. The brighter the sun shines on a leaf by itself, the less of this is added.
 */
const WANDERS = /* glsl */ `#include <lights_fragment_end>
{
  float within = 1.0 - vBlend;
  vec3 wandering = sunAround * ${vec3(DRAWING.wanders.sun)} * within * BRDF_Lambert(material.diffuseContribution);
  reflectedLight.indirectDiffuse *= 1.0 + ${num(DRAWING.wanders.sky)} * within;
  reflectedLight.indirectDiffuse += wandering * wandering / max(wandering + reflectedLight.directDiffuse, 1e-9);
}`;

const SHINE = `float shiny = mix(${num(DRAWING.shine[0])}, ${num(DRAWING.shine[1])}, wetNow.x);\n${['specularColor', 'specularColorBlended', 'specularF90'].map((name) => `material.${name} *= shiny;`).join('\n')}`;

export interface PlantMaterials { draw: THREE.Material; shadow: THREE.Material }

export interface PlantMaterialOptions {
  species: Species;
  layer: Layer;
  reach: number;
  /** Metres to which the shadow pictures reach, or what stands in for them. */
  shadowReach: number;
  /** Distances where the middle and far models take over. */
  detail: readonly [number, number];
  shared: PlantUniforms;
  wind: boolean;
  /** Multisampling is on: leaf edges can be soft. */
  softEdges: boolean;
  /** Sharpness of leaves that are seen from the side. */
  anisotropy: number;
  /** Pictures of leaves at half their size. */
  smallPictures: boolean;
}

/** For all levels of detail that wear this picture. */
export function makePlantMaterials({ material: source, rows }: Pick<PlantPart, 'material' | 'rows'>, o: PlantMaterialOptions): PlantMaterials {
  const { species, layer, reach } = o;
  const map = (source as THREE.MeshStandardMaterial).map ?? null;
  if (map) map.anisotropy = o.anisotropy;
  keepLeaves(map, o.smallPictures);
  const from = reach * layer.thinFrom;
  const [cards, flat] = [species.detail[0] * 0.8, species.detail[1]]; // by distance alone, so that it is the same for both models where one takes over from the other
  /** They do not change any more. */
  const own = {
    uReach: { value: new THREE.Vector4(from, 1 / (reach - from), layer.thinPower, layer.spread) },
    uFade: { value: layer.fade },
    uShadowReach: { value: o.shadowReach },
    uHabit: { value: new THREE.Vector4(species.hug, species.sway / species.height, 1 / species.height, species.radius) },
    uCards: { value: new THREE.Vector2(cards, 1 / (flat - cards)) },
    uBlend: { value: new THREE.Vector3(reach * DRAWING.blend[0], 1 / (reach * (DRAWING.blend[1] - DRAWING.blend[0])), species.fade) },
    uDry: { value: new THREE.Vector3(...(species.dry ?? [1, 1, 1])) },
    uRows: { value: rows },
    uTree: { value: Number(species.layer === 'trees') },
    uStraw: { value: Number(species.straw ?? false) },
    uMelt: { value: new THREE.Vector3(...species.melt, 1 / averageBrightness(map)) },
    uOther: { value: new THREE.Vector4(...(species.other ?? [1, 1, 1]), species.other ? 1 : 0) },
    uThin: { value: new THREE.Vector2(...species.thin) },
  };
  // as few of these as possible: each combination is one more shader. Mats lie on the ground and are always seen at a low angle
  const on = { PLANT_WIND: o.wind && species.sway > 0, PLANT_FLAT: species.hug === 1, PLANT_TWIGS: layer.twigs && rows === 1 };
  const defines = Object.fromEntries(Object.entries(on).filter(([, yes]) => yes).map(([name]) => [name, '']));
  const key = `plant ${Object.keys(defines).join(' ')}`;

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
    Object.assign(shader.uniforms, o.shared, own);
    shader.vertexShader = [
      ['common', `#include <common>\n${VERTEX_HEAD}`],
      ['uv_vertex', `#include <uv_vertex>\n${ROW}`],
      ['beginnormal_vertex', /* glsl */ `
        vec3 objectNormal = normal;
        vec3 grown = position;
        growPlant(grown, objectNormal);
        objectNormal = normalize(objectNormal);
        vGroundTint = landTone(pow(aTint.rgb, vec3(2.2)));`],
      ['begin_vertex', 'vec3 transformed = grown;'],
    ].reduce(swap, shader.vertexShader);
    shader.fragmentShader = [
      ['common', `#include <common>\n${FRAGMENT_HEAD}\n${WET_GLSL}`],
      ['lights_physical_pars_fragment', THROUGH],
      ['shadowmap_pars_fragment', BEYOND],
      ['lights_physical_fragment', `#include <lights_physical_fragment>\n${SHINE}`],
      ['lights_fragment_begin', lightsWithSunAround()],
      ['lights_fragment_end', WANDERS],
      ['map_fragment', `#include <map_fragment>\n${FRAGMENT_COLOUR}`],
      ['color_fragment', GROUND_COLOUR],
      ['alphatest_fragment', COMES_AND_GOES],
      ['roughnessmap_fragment', WET],
      // leaves are lit by the shape of the whole plant, the same from both sides
      ['normal_fragment_begin', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')],
    ].reduce(swap, shader.fragmentShader);
    oneList(shader, own);
  };

  const shadow = new THREE.MeshDepthMaterial();
  shadow.defines = { ...defines, PLANT_SHADOW: '' };
  shadow.customProgramCacheKey = () => `${key} shadow`;
  shadow.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, o.shared, own, { uClear: { value: 0 }, uStands: { value: 0 } }); // or shadows would come and go with the camera
    shader.vertexShader = [
      ['common', `#include <common>\n${VERTEX_HEAD}`],
      ['uv_vertex', `#include <uv_vertex>\n${ROW}`],
      ['begin_vertex', 'vec3 anyNormal = vec3(0.0, 1.0, 0.0); vec3 transformed = position; growPlant(transformed, anyNormal);'],
    ].reduce(swap, shader.vertexShader);
    oneList(shader, own);
  };
  return { draw, shadow };
}

/** An attribute holds one value for so many plants: that is the longest that every graphics card can. */
const STAYS = 65_535;
/** No mesh has more plants than so many times that. */
const TIMES = 16;

/** aShow for the plants of one level of detail, 0 to 2. */
export function showsAttribute(detail: readonly [number, number], level: number): THREE.InstancedBufferAttribute {
  const { x, y, z, w } = shows(detail, level);
  return new THREE.InstancedBufferAttribute(Float32Array.from({ length: 4 * TIMES }, (_, k) => [x, y, z, w][k % 4]!), 4, false, STAYS);
}

/** The distances over which a level of detail appears and goes. A new one is all there before the old one begins to go. */
export function shows([middle, far]: readonly [number, number], level: number): THREE.Vector4 {
  const { change } = DRAWING;
  const [start, half] = [1 - change, 1 - change / 2];
  const begins = [null, middle, far][level] || null;
  const ends = [middle, far, null][level] ?? null;
  return new THREE.Vector4(begins ? begins * start : -2, begins ? begins * half : -1, ends === null ? NEVER : ends * half, ends === null ? 2 * NEVER : Math.max(ends, 1e-3));
}

function swap(source: string, [chunk, code]: string[]): string {
  const tag = `#include <${chunk}>`;
  if (!source.includes(tag)) throw new Error(`Shader chunk <${chunk}> not found in three.js r${THREE.REVISION}`);
  return source.replace(tag, () => code!);
}

/** Average brightness (linear) of the solid parts of a leaf picture, whatever model it came from. keepLeaves() has laid its pixels open. */
function averageBrightness(map: THREE.Texture | null): number {
  const p = (map?.image as ImageData | undefined)?.data;
  if (!p) return 0.2;
  let sum = 0;
  let weight = 0;
  for (let k = 0; k < p.length; k += 4 * SAMPLED) {
    const a = p[k + 3]! / 255;
    const [r, g, b] = [p[k]! / 255, p[k + 1]! / 255, p[k + 2]! / 255];
    sum += (0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2) * a;
    weight += a;
  }
  return weight > 0 ? Math.max(0.02, sum / weight) : 0.2;
}
