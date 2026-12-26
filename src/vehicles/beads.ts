/**
 * Drops that stand on the paint and the windows of a vehicle, for whoever looks at it from close by. They come from the same sheet as those on the glass
 * (render/dropTexture.ts), laid on from above, from the sides and from the ends, whichever a place faces. Each is a little hill of water: it only turns the
 * light another way. More of them come while it rains, and they go one by one when it is over. In dry weather, and where the settings do without them, all this
 * is one comparison.
 */
import * as THREE from 'three';
import { DROP_GLSL, dropTexture, SHEET } from '../render/dropTexture';

/** How much of the drops one sees: 0 without them. One number for all vehicles. */
export const beadStrength = { value: 0 };
/** How steep a drop is, and between which distances from the camera they fade away, metres: further off they are smaller than a pixel. */
const STEEP = 0.75;
const FADES = [4, 11] as const;
/** So many of the drops on the sheet are there on a wet roof, and on a wet door. */
const MANY = { roof: 0.62, door: 0.36 };

const VERTEX_HEAD = /* glsl */ `
varying vec3 vBeadAt;
varying vec3 vBeadUp;
`;
const VERTEX = /* glsl */ `
#include <begin_vertex>
vBeadAt = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
vBeadUp = objectNormal;
`;
const HEAD = /* glsl */ `
${DROP_GLSL}
uniform sampler2D beadSheet;
uniform float beadStrength;
uniform mat3 normalMatrix;
varying vec3 vBeadAt;
varying vec3 vBeadUp;
`;
const CODE = /* glsl */ `
#include <clearcoat_normal_fragment_maps>
float beads = beadStrength * dropsNow();
if (beads > 0.0) {
  vec3 beadX = dFdx(vBeadAt), beadY = dFdy(vBeadAt); // to the next pixel: in the next branch no card would know
  float beadFar = 1.0 - smoothstep(${FADES[0].toFixed(1)}, ${FADES[1].toFixed(1)}, length(vViewPosition));
  if (beadFar > 0.0) {
    vec3 faces = abs(vBeadUp);
    bool above = faces.y > max(faces.x, faces.z), aside = faces.x > faces.z;
    #define ON_SHEET(p) ((above ? (p).xz : aside ? (p).zy : (p).xy) / ${(SHEET * 1.15).toFixed(3)})
    vec4 drop = textureGrad(beadSheet, ON_SHEET(vBeadAt), ON_SHEET(beadX), ON_SHEET(beadY));
    float many = dropsNow() * (above ? step(0.0, vBeadUp.y) * ${MANY.roof.toFixed(2)} : ${MANY.door.toFixed(2)});
    float there = smoothstep(0.3, 0.7, drop.a) * dropThere(drop.b, many) * beadFar * beadStrength;
    if (there > 0.0) {
      vec2 lean = (drop.rg * 2.0 - 1.0) * (${STEEP.toFixed(2)} * there);
      vec3 turned = normalMatrix * (above ? vec3(lean.x, 0.0, lean.y) : aside ? vec3(0.0, lean.y, lean.x) : vec3(lean.x, lean.y, 0.0));
      normal = normalize(normal + turned);
      #ifdef USE_CLEARCOAT
        clearcoatNormal = normalize(clearcoatNormal + turned);
      #endif
    }
  }
}
`;

const patch: THREE.Material['onBeforeCompile'] = (shader) => {
  Object.assign(shader.uniforms, { beadStrength, beadSheet: { value: dropTexture() } });
  shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERTEX);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <clearcoat_normal_fragment_maps>', CODE);
};

/** Lets drops stand on a material. Once is enough: vehicles of one kind share their materials. */
export function letBead(material: THREE.Material): void {
  if (material.onBeforeCompile === patch) return;
  material.onBeforeCompile = patch;
  material.needsUpdate = true;
}
