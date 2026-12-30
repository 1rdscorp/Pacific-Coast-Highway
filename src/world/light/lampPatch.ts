/**
 * Gives every material of three.js's standard kind the light of lamps: road, land, plants, signs, houses, other vehicles. It is added once to the shader code
 * of three.js, before anything is compiled, behind a comparison that is false while no lamp is lit. three.js's own spotlights would not do. Their number is
 * part of every shader, so switching one on compiles all materials again, and their round cone cannot look like the beam of a headlight.
 *
 * What a material can say about itself:
 *   - `throwsBack(material)`: it is reflecting sheet, as on signs, marker posts and the tape on a trailer.
 *   - In its own shader code, `lampBeads`: candela per lux and square metre that glass beads in white paint throw back; `lampShare`: the part of the light of lamps
 *     that gets to it, for what is inside a cabin; `lampWater`: the share of it that lies under smooth water, as in a puddle; `lampMirror`: the share that is
 *     left of the images of lamps in a smooth surface; `lampEach`: the two headlights of a vehicle count one by one however far away they are.
 *     After the lamps, `lampLost` is the light that would have come back without that water.
 */
import * as THREE from 'three';
import { shadowLook } from '../../render/shadowLook';
import { SLICES } from '../atmosphere/SunShadows';
import { LAMP_GLSL, lampUniforms, ROWS } from './lampShader';
import { THROW_BACK_GLSL } from './throwBack';

/**
 * Where the shadow picture of the player's headlights is: beside those of the sun, in the same texture (LampShadows.ts). So it takes no place from other
 * textures.
 */
export const lampShadowMatrix = new Float32Array(16);
/** The headlights light nothing that is nearer than this ahead of them, metres: that is the bumper around them. */
const CLEAR = 0.6;
/**
 * No surface gets much more light than this, units of the game: white paper would have a brightness of a third of it. A bank or a bush a few metres in front
 * of the car would have ten times as much and be a white blot.
 */
const BURNS = 8;
/** And a sign throws no more light of one lamp back than this. From far away it is thirty times as bright as the road, and nobody could read a white blot. */
const SHINES = 0.8;
/** Bumps on a surface count less with distance, and beyond the second number not at all, metres. Light that comes in so low would make them flicker. */
const BUMPS = [7, 28] as const;
/** Share of the light of lamps that clean lacquer does not mirror away from whoever sits behind them: a white car in low beams would be a white blot, and a red one orange. */
export const LACQUER = 0.25;
/**
 * Share that is left of the images of lamps in lacquer, where one sees the two headlights of somebody who comes toward the driver as two, one for each. A smooth surface spreads the image of a point of
 * light, and a lamp is a thousand times as bright as white paper at night: on the hood it would be a ball of light larger than the lamps themselves.
 */
const LACQUER_MIRRORS = 0.03;
/** And in place of BURNS: whoever is right behind a white car in low beams still sees where its bumper begins. */
const LACQUER_BURNS = 3;
/**
 * The same for sheeting: what comes to it goes back to the lamp for the most part, and there is little left for whoever looks from elsewhere. The white pieces of the tape on a trailer would be one white
 * bar with the red ones, and nobody could read a license plate.
 */
const SHEET_LEFT = 0.25;
const SHEET_BURNS = 1.5;

const PARS = /* glsl */ `
#ifdef STANDARD
${LAMP_GLSL}
${THROW_BACK_GLSL}
uniform float lampSheet;
float lampBeads = 0.0;
#ifdef USE_CLEARCOAT
  #define LAMP_BURNS ${LACQUER_BURNS.toFixed(1)}
  float lampShare = ${LACQUER.toFixed(2)}, lampMirror = ${LACQUER_MIRRORS.toFixed(3)};
  bool lampEach = true;
#else
  #define LAMP_BURNS ${BURNS.toFixed(1)}
  float lampShare = 1.0, lampMirror = 1.0;
  bool lampEach = false;
#endif
float lampWater = 0.0;
vec3 lampLost = vec3(0.0);
#endif`;

/** Goes behind the code that says how a material throws light back. */
const LIT = /* glsl */ `
#ifdef STANDARD
/**
 * Adds one lamp: its light on a surface that faces it, and the way there in the axes of the camera. \`plain\` is the normal without small bumps, \`apart\`
 * the square of the sine of the angle between the lamp and the eyes that see what comes back.
 */
void lampLit(vec3 light, vec3 to, float apart, vec3 plain, vec3 position, vec3 normal, vec3 view, vec3 coat, PhysicalMaterial material, inout ReflectedLight lit) {
  float facing = max(dot(plain, to), 0.0);
  vec3 before = lit.directDiffuse;
  bool sheet = lampSheet > 0.0;
  vec3 soft = light * (sheet ? ${SHEET_LEFT.toFixed(2)} : 1.0);
  soft *= lampSoft(max(soft.r, soft.g) * facing, sheet ? ${SHEET_BURNS.toFixed(1)} : LAMP_BURNS);
  IncidentLight lamp;
  lamp.color = soft;
  lamp.direction = to;
  lamp.visible = true;
  RE_Direct(lamp, position, normal, view, coat, material, lit);
  // grains that stand up throw much more of it straight back
  float back = roughGround(facing, max(dot(plain, view), 0.0), dot(to, view), grainsOf(material.roughness));
  lit.directDiffuse += soft * material.diffuseContribution * (RECIPROCAL_PI * (back - max(dot(normal, to), 0.0)));
  if (lampSheet + lampBeads > 0.0) {
    vec3 shine = light * (lampSheet * sheeting(apart) * sheetFacing(facing) + lampBeads * lampCounts.w * beads(apart));
    lit.directDiffuse += shine * lampSoft(max(shine.r, shine.g), ${SHINES.toFixed(1)}) * material.diffuseColor;
  }
  // what throws light back in every direction lies under the water, and light has to get in and out again: a puddle is a black patch on the lit road
  if (lampWater > 0.0) {
    vec3 lost = (lit.directDiffuse - before) * lampWater * (1.0 - throughWater(facing) * throughWater(dot(plain, view)));
    lit.directDiffuse -= lost;
    lampLost += lost;
  }
}
#endif`;

const SHADE = /* glsl */ `
#ifdef STANDARD
uniform mat4 lampShadowMatrix;
/** 0 where something stands between a place and the headlights that have a shadow picture. */
float lampShade(vec3 place) {
  #if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_SUN_LIGHT_SHADOWS > 0
    vec4 at = lampShadowMatrix * vec4(place, 1.0);
    at.xyz /= at.w;
    if (at.w <= 0.0 || at.y <= 0.002 || at.y >= 0.998 || at.x <= ${((SLICES + 0.002) / (SLICES + 1)).toFixed(5)} || at.x >= 0.9995) return 1.0;
    vec2 pixel = 0.75 / vec2(textureSize(sunShadowMap[0], 0));
    return 0.25 * (${shadowLook('sunShadowMap[0]', 'at.xyz + vec3(-pixel, 0.0)')} + ${shadowLook('sunShadowMap[0]', 'at.xyz + vec3(pixel, 0.0)')}
      + ${shadowLook('sunShadowMap[0]', 'at.xyz + vec3(-pixel.x, pixel.y, 0.0)')} + ${shadowLook('sunShadowMap[0]', 'at.xyz + vec3(pixel.x, -pixel.y, 0.0)')});
  #else
    return 1.0;
  #endif
}
#endif`;

const LOOP = /* glsl */ `
#if defined( STANDARD ) && defined( RE_Direct )
if (lampCounts.x + lampCounts.y > 0.0 && lampShare > 0.0) {
  vec3 lampImage = reflectedLight.directSpecular;
  #ifdef USE_CLEARCOAT
    vec3 lampOnCoat = clearcoatSpecularDirect;
  #endif
  mat3 toScene = mat3(viewMatrix); // from the right it turns the axes of the camera back into those of the scene
  vec3 lampAt = (geometryPosition - viewMatrix[3].xyz) * toScene;
  float lampFar = dot(geometryPosition, geometryPosition);
  vec3 toEyes = normalize(lampEye - lampAt);
  vec3 lampFlat = normalize(mix(geometryNormal, nonPerturbedNormal, smoothstep(${(BUMPS[0] ** 2).toFixed(1)}, ${(BUMPS[1] ** 2).toFixed(1)}, lampFar)));
  for (int k = 0; k < int(lampCounts.x); k++) {
    vec4 middle = lampValues[${ROWS} * k], aside = lampValues[${ROWS} * k + 1], ahead = lampValues[${ROWS} * k + 2], colour = lampValues[${ROWS} * k + 3];
    vec3 away = lampAt - middle.xyz;
    float far2 = dot(away, away), forth = dot(away, ahead.xyz);
    if (forth < ${CLEAR.toFixed(2)} || far2 > colour.w * colour.w) continue;
    vec2 slope = vec2(dot(away, aside.xyz), dot(away, cross(aside.xyz, ahead.xyz))) / forth;
    float apart = abs(aside.w);
    bool asOne = far2 > lampCounts.z && lampSheet == 0.0 && !lampEach; // for sheeting the angle between lamp and eye counts, and that is another one for each lamp
    vec2 candela = asOne ? vec2(2.0 * headlight(slope, ahead.w), 0.0)
      : vec2(headlight(slope + vec2(apart / forth, 0.0), ahead.w), headlight(slope - vec2(apart / forth, 0.0), ahead.w));
    if (candela.x + candela.y <= 0.0) continue;
    vec3 light = colour.rgb * (middle.w * lampShare * lampAir(sqrt(far2)) * (1.0 - far2 / (colour.w * colour.w)));
    if (aside.w < 0.0 && receiveShadow) light *= lampShade(lampAt + (0.02 + 0.0015 * sqrt(far2)) * (lampFlat * toScene));
    for (int side = 0; side < (asOne ? 1 : 2); side++) {
      vec3 to = aside.xyz * (asOne ? 0.0 : side == 0 ? -apart : apart) - away;
      float d2 = max(dot(to, to), 0.1);
      to = normalize(to);
      lampLit(light * ((side == 0 ? candela.x : candela.y) / d2), toScene * to, sine2(to, toEyes), lampFlat, geometryPosition, geometryNormal, geometryViewDir,
        geometryClearcoatNormal, material, reflectedLight);
    }
  }
  // nobody sits behind these lamps, so what they light throws it back to whoever looks from there
  vec3 toCamera = geometryViewDir * toScene;
  for (int k = 0; k < int(lampCounts.y); k++) {
    vec3 to;
    vec3 light = glowLight(k, lampAt, to) * lampShare;
    if (light.r + light.g <= 0.0) continue;
    lampLit(light, toScene * to, sine2(to, toCamera), lampFlat, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
  reflectedLight.directSpecular = mix(lampImage, reflectedLight.directSpecular, lampMirror);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect = mix(lampOnCoat, clearcoatSpecularDirect, lampMirror);
  #endif
}
#endif
`;

const chunks = THREE.ShaderChunk as Record<string, string>;
function add(chunk: string, at: string, code: string): void {
  const before = chunks[chunk]!;
  chunks[chunk] = before.replace(at, () => `${code}\n${at}`);
  if (chunks[chunk] === before) throw new Error(`three.js r${THREE.REVISION} changed its chunk ${chunk}; lampPatch.ts needs a look`);
}
add('lights_pars_begin', 'uniform vec3 ambientLightColor;', PARS);
chunks.lights_physical_pars_fragment += LIT;
chunks.shadowmap_pars_fragment += SHADE;
add('lights_fragment_begin', '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )', LOOP);
// what a rough surface loses to light that bounces about in it is only worked out when three.js knows of a light. Lamps need it too
{
  const before = chunks.lights_fragment_begin!;
  chunks.lights_fragment_begin = before.replace('#if ( NUM_SUN_LIGHTS > 0 || NUM_DIR_LIGHTS > 0', '#if ( 1 > 0 || NUM_DIR_LIGHTS > 0');
  if (chunks.lights_fragment_begin === before) throw new Error(`three.js r${THREE.REVISION} changed how it adds up lights; lampPatch.ts needs a look`);
}
for (const { uniforms } of Object.values(THREE.ShaderLib)) {
  if (!('receiveShadow' in uniforms || 'directionalLights' in uniforms)) continue;
  Object.assign(uniforms, lampUniforms, { lampShadowMatrix: { value: lampShadowMatrix }, lampSheet: { value: 0 } });
}

/** Share of what new sheeting throws back that is left after some years in the sun. */
const AGED = 0.7;
const sheets = new WeakSet<THREE.Material>();

/**
 * Tells a material that it is reflecting sheet, which shines in headlights in its own colours. By day nothing changes. It needs no shader program of its own
 * for that, only a number.
 */
export function throwsBack(material: THREE.Material, share = AGED): void {
  if (sheets.has(material)) return; // copies of a model share their materials
  sheets.add(material);
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.lampSheet = { value: share };
  };
  material.customProgramCacheKey = () => key;
}
