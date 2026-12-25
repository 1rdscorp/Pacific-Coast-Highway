/**
 * The light of dials and screens. A real instrument is lit from behind, just enough to be read easily in the shade of a cabin and in the sun.
 * So these do not depend on the light around them: they show the colours that they were drawn in.
 */
import * as THREE from 'three';
import { UNFILM } from '../../render/film';

/** One number for all of them: 1 by day. At night, when eyes are used to the dark, less is enough. */
export const dashLight = { value: 1 };

/** For shaders of screens: `vec3 glow(vec3 colour)` gives the light to paint, for a colour as it should be seen (without gamma). */
export const GLOW = /* glsl */ `
uniform float dashLight;
${UNFILM}
vec3 glow(vec3 colour) { return unfilm(colour) * dashLight; }
`;
/** The alpha of what is solid means nothing to the picture. 0 tells FinalPass not to soften these pixels. */
export const SHARP = 'gl_FragColor.a = 0.0;';

/**
 * For what lies on the dashboard: it is painted a hair in front of it, or the two would flicker through one another if a model has them in the
 * same plane. The number counts steps of the depth buffer. From the driver's eyes these are some hundredths of a millimetre.
 */
export const IN_FRONT = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -400 };

const patch: THREE.Material['onBeforeCompile'] = (shader) => {
  shader.uniforms.dashLight = dashLight;
  shader.fragmentShader = GLOW + shader.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight = glow(outgoingLight);
    #include <opaque_fragment>
    #ifdef OPAQUE
      ${SHARP}
    #endif`);
};

/** A material that shines in the colours of its picture. */
export function glowing(looks: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ fog: false, ...looks });
  material.onBeforeCompile = patch;
  return material;
}
