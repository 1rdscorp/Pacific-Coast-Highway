/**
 * The one material that all vehicles of traffic wear, and the one of their windows. What a corner is made of comes with the shape (trafficShape.ts), and what its vehicle does from the page
 * (trafficPage.ts). Light, shade, fog, rain and lamps are those of every other material of the game.
 */
import * as THREE from 'three';
import { LACQUER } from '../../world/light/lampPatch';
import { ROW_GLSL, rowUniforms } from './TrafficBatch';
import { LEANS_ALL, PAGE_GLSL, trafficUniforms } from './trafficPage';
import { LAMP, PART, PLATE, REFLECTOR, RIM, SPOKE, STEP, STRIPE, WORDS } from './trafficShape';
import { PLATE_GLSL } from './plates';

/** What new sheeting still throws back after some years, as on the signs (lampPatch.ts): reflectors, and plates, which one shall be able to read in one's own headlights. */
const SHEET = { reflector: 0.7, plate: 0.006 };
/** Share that is left of the images of lamps: in the flat back of a motorhome one would see one's own two headlights as white lamps of the other vehicle, as bright as if it were backing up. */
const MIRRORED = 0.02;

/** Height about which a body leans on its springs, metres. */
const PIVOT = 0.45;

/**
 * How a corner stands in its vehicle: wheels turn, steer, and go up and down with the ground, the body leans on its springs, and somebody is there or not. `stand` gives its place, and what its normal
 * has to be turned with. It is the same for the picture and for the shadows. `turns` and `there` are pixels 4 and 5 of the page.
 */
export const STAND_GLSL = /* glsl */ `
struct Stand { vec3 place; mat3 turned; };
mat3 aboutX(float a) { return mat3(1.0, 0.0, 0.0, 0.0, cos(a), sin(a), 0.0, -sin(a), cos(a)); }
mat3 aboutY(float a) { return mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a)); }
mat3 aboutZ(float a) { return mat3(cos(a), sin(a), 0.0, -sin(a), cos(a), 0.0, 0.0, 0.0, 1.0); }
Stand stand(vec3 corner, vec4 hub, int kind, vec4 turns, vec4 there) {
  Stand s;
  vec3 middle = hub.xyz * ${STEP};
  s.place = corner * ${STEP};
  if (hub.w > 0.5 && hub.w < 2.5) { // a wheel
    if (kind == ${SPOKE} && there.y >= 1.0) s.place = middle; // they have melted into the disc behind them
    s.turned = aboutX(turns.x);
    if (hub.w > 1.5) s.turned = aboutY(turns.y) * s.turned;
    s.place = s.turned * (s.place - middle) + middle;
    if (there.w == ${LEANS_ALL}.0) {
      s.place = aboutZ(turns.z) * s.place;
      s.turned = aboutZ(turns.z) * s.turned;
    } else s.place += vec3(0.0, there.w * middle.x * middle.z, 0.0);
    return s;
  }
  if (hub.w > 2.5) s.place = mix(middle, s.place, hub.w > 3.5 ? 1.0 - there.z : there.z); // a person, or a kickstand, which is down while nobody is there
  vec3 pivot = vec3(0.0, there.w == ${LEANS_ALL}.0 ? 0.0 : ${PIVOT}, 0.0);
  s.turned = aboutZ(turns.z) * aboutX(turns.w);
  s.place = s.turned * (s.place - pivot) + pivot;
  return s;
}
`;

/**
 * So that two of a kind that come along together do not look like twins: the bands on motorhomes are of another colour on each, by its number, and of whoever sits in a vehicle everything is a little lighter
 * or darker. Of the trucks and buses with words on their sides two in three have none.
 */
const oneOf = (many: number): string => `int(pageOf(trafficRow, 9).z) % ${many}`;
export const VARIED_GLSL = /* glsl */ `
vec3 bandOf(vec3 own, int which) {
  vec3 other = which == 1 ? own.bgr : which == 2 ? own.brg : which == 3 ? vec3(dot(own, vec3(0.2126, 0.7152, 0.0722))) : own;
  float most = max(own.r, max(own.g, own.b)), least = min(own.r, min(own.g, own.b));
  return mix(own, other, smoothstep(0.25, 0.5, (most - least) / max(most, 1e-3))); // gray ones stay as they are, or they would be pink
}
vec3 clothesOf(vec3 own, int which) { return min(own * (0.55 + 0.15 * float(which)), max(own, vec3(0.75))); }
`;

const VERTEX_HEAD = /* glsl */ `
${ROW_GLSL}
${PAGE_GLSL}
${STAND_GLSL}
${VARIED_GLSL}
attribute vec4 finish;
attribute vec4 hub;
varying vec4 vFinish;
flat varying int vKind;
flat varying vec4 vThere; // how much of the vehicle is there, share of its own colour in the paint, and its plate
varying vec3 vGlow;
`;
/** In place of beginnormal_vertex. */
const NORMAL = /* glsl */ `
int row = trafficRow, kind = int(finish.w * 255.0 + 0.5);
vec4 there = pageOf(row, 5);
Stand stands = stand(position, hub, kind, pageOf(row, 4), there);
if (kind == ${WORDS} && ${oneOf(3)} > 0) stands.place = vec3(0.0); // it has nothing to say
vec3 objectNormal = stands.turned * normal;
vFinish = finish;
vKind = kind;
vThere = vec4(there.x, color.a, pageOf(row, 3).w, pageOf(row, 6).x);
vGlow = vec3(0.0);
if (kind > 0 && kind <= ${LAMP.markerlight}) { // the light has the colour of the lens, as on the player's vehicle
  vec3 lens = color.rgb * color.rgb;
  vGlow = lens * (pageOf(row, 7 + kind / 4)[kind % 4] / max(max(lens.r, lens.g), max(lens.b, 0.05)));
}
`;
const COLOUR = /* glsl */ `
vColor = vec4(color.rgb * color.rgb, 1.0);
#ifdef TRAFFIC_GLASS
  vColor.a = color.a;
#else
  // the faster a wheel turns the more do its spokes and the disc behind them take on the same colour
  int part = int(finish.w * 255.0 + 0.5);
  vec3 blurred = vec3(finish.z * finish.z);
  if (part == ${SPOKE}) vColor.rgb = mix(vColor.rgb, blurred, pageOf(trafficRow, 5).y);
  if (part == ${RIM}) vColor.rgb = mix(vColor.rgb, max(vColor.rgb, blurred), pageOf(trafficRow, 5).y);
  if (part == ${STRIPE}) vColor.rgb = bandOf(vColor.rgb, ${oneOf(4)});
  if (abs(hub.w - ${PART.person.toFixed(1)}) < 0.5) vColor.rgb = clothesOf(vColor.rgb, ${oneOf(7)});
  vColor.rgb *= mix(vec3(1.0), pageOf(trafficRow, 3).rgb, color.a);
#endif
`;

/** Which pixels belong to something that is there in part: below 0 those that the same number above 0 leaves. So one level of detail gives way to another. */
export const FADE_GLSL = /* glsl */ `
bool trafficGone(float there) {
  float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  return there >= 0.0 ? grain >= there : grain < -there;
}
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec4 vFinish;
flat varying int vKind;
flat varying vec4 vThere;
varying vec3 vGlow;
${FADE_GLSL}
`;
const FINISH = /* glsl */ `
float roughnessFactor = vFinish.x, coatOfPaint = vFinish.z;
#ifndef TRAFFIC_GLASS
  vec2 across = dFdx(vFinish.xy), upward = dFdy(vFinish.xy);
  if (vKind == ${PLATE}) {
    diffuseColor.rgb = plateLook(vFinish.xy, vThere.zw, across, upward);
    roughnessFactor = 0.45;
    lampSheet = ${SHEET.plate};
  }
  if (vKind == ${RIM} || vKind == ${SPOKE}) coatOfPaint = 0.0;
  if (vKind == ${REFLECTOR}) lampSheet = ${SHEET.reflector};
  lampShare = mix(1.0, ${LACQUER}, vThere.y);
#endif
lampMirror = ${MIRRORED};
lampEach = false; // nobody would see the difference in so little
`;
/** Under a clear coat nothing shines by itself. */
const COAT = /* glsl */ `
#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat = coatOfPaint;
  float bare = 1.0 - step(0.1, coatOfPaint);
  material.specularColor *= bare;
  material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
  material.specularF90 = max(bare, metalnessFactor);
#endif
`;

function patched(material: THREE.MeshPhysicalMaterial, letters: THREE.Texture | null): THREE.MeshPhysicalMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, trafficUniforms, rowUniforms, letters && { plateLetters: { value: letters } });
    shader.vertexShader = shader.vertexShader.replace('#include <batching_pars_vertex>', VERTEX_HEAD)
      .replace('#include <batching_vertex>', 'mat4 batchingMatrix = placeOf(trafficRow);')
      .replace('#include <color_vertex>', COLOUR)
      .replace('#include <beginnormal_vertex>', NORMAL)
      .replace('#include <begin_vertex>', 'vec3 transformed = stands.place;');
    // whether something is reflecting sheet is a number for a whole material elsewhere. Here every corner has its own
    const lights = THREE.ShaderChunk.lights_pars_begin.replace('uniform float lampSheet;', 'float lampSheet = 0.0;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}${letters ? PLATE_GLSL : ''}`)
      .replace('#include <lights_pars_begin>', lights)
      .replace('#include <roughnessmap_fragment>', FINISH)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vKind == ${PLATE} ? 0.0 : vFinish.y;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow;')
      .replace('#include <lights_physical_fragment>', COAT)
      // at the end: a pixel that goes earlier could not tell its neighbours how anything changes
      .replace('#include <opaque_fragment>', 'if (vThere.x != 1.0 && trafficGone(vThere.x)) discard;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => material.name;
  return material;
}

/** `letters` are those for the plates (plates.ts). */
export function solidMaterial(letters: THREE.Texture): THREE.MeshPhysicalMaterial {
  return patched(new THREE.MeshPhysicalMaterial({ name: 'traffic', vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.06, shadowSide: THREE.DoubleSide }), letters);
}

/** For the windows that one looks through. */
export function glassMaterial(): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({ name: 'traffic glass', vertexColors: true, transparent: true, depthWrite: false });
  material.defines = { ...material.defines, TRAFFIC_GLASS: '' };
  return patched(material, null);
}

/** For the pictures of the shadows. */
export function shadowMaterial(): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, trafficUniforms, rowUniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <batching_pars_vertex>', `${ROW_GLSL}${PAGE_GLSL}${STAND_GLSL}attribute vec4 hub;`)
      .replace('#include <batching_vertex>', 'mat4 batchingMatrix = placeOf(trafficRow);')
      .replace('#include <begin_vertex>', 'vec3 transformed = stand(position, hub, 0, pageOf(trafficRow, 4), pageOf(trafficRow, 5)).place;');
  };
  material.customProgramCacheKey = () => 'shadow of traffic';
  return material;
}
