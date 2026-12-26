/**
 * How amounts of light turn into the colours of the picture, the way film and a camera would: bright things roll off gently to white
 * instead of clipping, and a touch of contrast and colour is added. FinalPass does it to the whole picture. Dials and screens on a dashboard
 * should look as they were drawn, so they go the other way first: which light turns into this colour?
 */
import * as THREE from 'three';

/** Brings white paint in full sun to just below pure white. */
export const EXPOSURE = 2;
/** Above 1 deepens the shadows. At night there is less of it, or everything beside the road would be black. */
export const CONTRAST = { day: 1.4, night: 1.15 };
/** Lifts bright things towards white. */
const HIGHLIGHTS = 1.165;
/** 1 leaves colours as they are, 0 is black and white. */
const SATURATION = 1.26;
/** Cancels the slight orange of sun plus sky, so grey asphalt looks grey. Raise red or lower blue for a warmer picture. */
const WHITE_BALANCE: [red: number, green: number, blue: number] = [0.95, 1, 1.06];

/** The "AgX" film curve works on mixed colours: red gets a little of green and blue, and so on. Columns, as in GLSL. */
const INSET = [
  0.842479062253094, 0.0423282422610123, 0.0423756549057051,
  0.0784335999999992, 0.878468636469772, 0.0784336,
  0.0792237451477643, 0.0791661274605434, 0.879142973793104,
];
const OUTSET = [
  1.19687900512017, -0.0528968517574562, -0.0529716355144438,
  -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
  -0.0990297440797205, -0.0989611768448433, 1.15107367264116,
];
/** It counts light in doublings, over this many of them, from the darkest one on. */
const DOUBLINGS = 16.5;
const DARKEST = -12.47393;

const list = (numbers: readonly number[]): string => numbers.map((v) => v.toFixed(12)).join(', ');
const reverse = (matrix: number[]): number[] => new THREE.Matrix3().fromArray(matrix).invert().toArray();
const GREY = 'vec3(0.2126, 0.7152, 0.0722)';

/** GLSL: vec3 film(vec3 light, float contrast) gives the colour, without gamma. "AgX" by Troy Sobotka, in the short form by Benjamin Wrensch (MIT). */
export const FILM = /* glsl */ `
vec3 film(vec3 light, float contrast) {
  light *= vec3(${list(WHITE_BALANCE)});
  vec3 v = clamp((log2(max(mat3(${list(INSET)}) * light, 1e-10)) - (${DARKEST})) / ${DOUBLINGS}, 0.0, 1.0);
  vec3 v2 = v * v, v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
  v = ${HIGHLIGHTS.toFixed(3)} * pow(max(v, 0.0), vec3(contrast));
  v = mix(vec3(dot(v, ${GREY})), v, ${SATURATION.toFixed(3)});
  return pow(clamp(mat3(${list(OUTSET)}) * v, 0.0, 1.0), vec3(2.2));
}
`;

/** GLSL: vec3 unfilm(vec3 colour) gives the light that comes out of the film as this colour, at the normal brightness of the picture and with the contrast of the day. */
export const UNFILM = /* glsl */ `
vec3 unfilm(vec3 colour) {
  vec3 v = mat3(${list(reverse(OUTSET))}) * pow(colour, vec3(1.0 / 2.2));
  v = mix(vec3(dot(v, ${GREY})), v, ${(1 / SATURATION).toFixed(6)});
  v = pow(max(v, 0.0) / ${HIGHLIGHTS.toFixed(3)}, vec3(${(1 / CONTRAST.day).toFixed(6)}));
  vec3 x = vec3(0.5); // the curve is steep here, and Newton's method finds every other point of it from here in six steps
  for (int k = 0; k < 6; k++) {
    vec3 curve = ((((((15.5 * x - 40.14) * x + 31.96) * x - 6.868) * x + 0.4298) * x + 0.1191) * x - 0.00232);
    vec3 slope = (((((93.0 * x - 200.7) * x + 127.84) * x - 20.604) * x + 0.8596) * x + 0.1191);
    x = clamp(x - (curve - v) / slope, 0.0, 1.0);
  }
  vec3 light = mat3(${list(reverse(INSET))}) * exp2(x * ${DOUBLINGS} + (${DARKEST}));
  return max(light, 0.0) / (${EXPOSURE.toFixed(3)} * vec3(${list(WHITE_BALANCE)}));
}
`;
