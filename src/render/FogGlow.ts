/**
 * The light of lamps in fog, rain and mist: in front of one's own headlights hangs a wall of light, and every lamp that one looks at stands in a halo
 * (world/light/fogLight.ts has the formulas). The thicker the air the more of both, and nothing of either on a clear night or by day.
 *
 * Such light is soft, so it is worked out for a picture that is a few times smaller than the page. What stands in the way cuts it off: along every line of
 * sight it is added up only as far as the depths of the finished picture reach. Each pixel of the small picture remembers that distance, and FinalPass, which
 * lays the light over the page, takes for every pixel those neighbours that see as far as it does. So the light ends sharply at the frame of a windshield.
 */
import * as THREE from 'three';
import type { GraphicsPreset } from '../config/graphics';
import { FINITE_GLSL } from '../core/finite';
import { smoothstep } from '../core/math';
import { FOG_LIGHT_GLSL } from '../world/light/fogLight';
import { LampList, SEEN_GLSL } from '../world/light/LampList';
import { Painter } from '../world/ocean/Painter';
import { stages } from './stages';

/** Below the first of these amounts of light that is lost per metre the air counts as clear, and from the second on all of its glow shows. */
const MISTY = [2e-4, 6e-4] as const;
/**
 * A halo reaches so many degrees; so close to the lamp, in degrees, the eye sees nothing but the lamp itself; and lamps further away than so many times the way
 * in which 63% are lost are left out.
 */
const HALO = { reach: 14, least: 0.35, deep: 6 };
/** Things that stand nearer than these shares of the way to a lamp hide its halo, up to the first one all of it: most of it comes from around the lamp. */
const AROUND = [0.7, 0.97] as const;
/**
 * A screen shows so little of how dark a night is that the glow would get lost. So there is this many times more of it: of one's own headlights, and of the
 * halos.
 */
const MORE = { own: 3, halos: 1.6 };
/** Eyes see how many times brighter something is, not by how much. So from about here on, in the units of the game, such light adds less and less: lines shine through that of one's own headlights. */
const DAZZLES = 0.2;
/** So many frames are painted as if it were a night in fog, but not shown, so that no shader has to be made ready later. */
const WARM_UP = 3;

/** For shaders that read depths. */
export const DISTANCE_GLSL = /* glsl */ `
/** Metres straight ahead of the camera for a value of the depth buffer. \`lens\` are two numbers of the projection matrix, see FogGlow.lens. */
float straightAhead(float depth, vec2 lens) {
  #ifdef USE_REVERSED_DEPTH_BUFFER
    return lens.y / max(depth + lens.x, 1e-7);
  #else
    return lens.y / min(depth * 2.0 - 1.0 + lens.x, -1e-7);
  #endif
}`;

const OWN = /* glsl */ `
${FOG_LIGHT_GLSL}
${DISTANCE_GLSL}
uniform sampler2D depths;
uniform vec2 lens;       // two numbers of the projection matrix: what turns depths into metres
uniform vec4 corner;     // tangents of half the view, across and up
uniform mat3 turned;     // from the axes of the camera to those of the scene
uniform vec3 eyeAt;
uniform float loss;
void main() {
  vec3 look = vec3((2.0 * vUv - 1.0) * corner.xy, -1.0);
  float slant = length(look);
  float ahead = min(straightAhead(textureLod(depths, vUv, 0.0).r, lens), 5000.0);
  vec3 light = ${MORE.own.toFixed(2)} * ownFog(eyeAt, turned * look / slant, ahead * slant, loss);
  float most = max(max(light.r, light.g), max(light.b, 1e-6));
  gl_FragColor = vec4(light * (${DAZZLES.toFixed(2)} * log(1.0 + most / ${DAZZLES.toFixed(2)}) / most), ahead);
}`;

const HALOS = {
  vertexShader: /* glsl */ `
${SEEN_GLSL}
${DISTANCE_GLSL}
uniform sampler2D depths;
uniform vec2 lens;
uniform vec2 size; // of the picture that this is painted into, pixels
uniform float loss;
varying vec3 vRay;   // to a corner, in the axes of the camera
varying vec3 vLamp;  // to the lamp, one unit long
varying vec4 vLight; // candela, and how far away the lamp is
varying vec3 vHalf;  // from its middle to its end, metres for each metre that it is away
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  vec4 at = viewMatrix * vec4(aPlace.xyz, 1.0);
  if (at.z > -0.5) return;
  float far = length(at.xyz);
  if (far * loss > ${HALO.deep.toFixed(1)}) return;
  vec3 candela = lampAtEye(aPlace.xyz - cameraPosition) * far * far;
  if (candela.r + candela.g <= 0.0) return;
  // a long lamp lies level, and across the way that it faces
  float level = length(aFacing.xz);
  vec3 end = level > 0.2 ? mat3(viewMatrix) * vec3(-aFacing.z, 0.0, aFacing.x) * (aPlace.w / level) : vec3(0.0);
  // the halo comes and goes with the lamp when something passes in front of it
  float open = 0.0;
  for (int k = 0; k < 9; k++) {
    vec2 off = vec2(k % 3, k / 3) - 1.0;
    vec4 part = vec4(at.xyz + 0.7 * off.x * end, 1.0), place = projectionMatrix * part;
    open += step(-part.z, straightAhead(textureLod(depths, 0.5 + 0.5 * place.xy / place.w + 1.5 * off / size, 0.0).r, lens) + 0.45);
  }
  if (open == 0.0) return;
  vLight = vec4(candela * open / 9.0, far);
  vHalf = end / far;
  vLamp = at.xyz / far;
  float reach = far * ${Math.tan((HALO.reach * Math.PI) / 180).toFixed(4)};
  vRay = at.xyz + vec3(position.xy * reach, 0.0);
  gl_Position = projectionMatrix * vec4(vRay, 1.0);
}`,
  fragmentShader: /* glsl */ `
${FINITE_GLSL}
${FOG_LIGHT_GLSL}
${DISTANCE_GLSL}
uniform sampler2D depths;
uniform vec2 lens;
uniform vec2 size;
uniform float loss;
varying vec3 vRay;
varying vec3 vLamp;
varying vec4 vLight;
varying vec3 vHalf;
void main() {
  vec3 look = normalize(vRay);
  float angle = asin(min(length(cross(look, vLamp)), 1.0));
  const float REACH = ${((HALO.reach * Math.PI) / 180).toFixed(5)}, LEAST = ${((HALO.least * Math.PI) / 180).toFixed(5)};
  if (angle > REACH) discard;
  float far = straightAhead(textureLod(depths, gl_FragCoord.xy / size, 0.0).r, lens) / -look.z;
  float edge = 1.0 - angle / REACH;
  // how far one looks past the lamp, along it and across it, on a sheet at right angles to the way there
  vec3 off = look / max(dot(look, vLamp), 1e-4) - vLamp, end = vHalf - vLamp * dot(vHalf, vLamp);
  float reaches = max(length(end), 1e-5), along = dot(off, end) / reaches, across = sqrt(max(dot(off, off) - along * along, 0.0) + LEAST * LEAST);
  float halo = fogHalo(vLight.w, across, along, reaches, loss) * edge * edge * smoothstep(${AROUND[0]}, ${AROUND[1]}, far / vLight.w);
  vec3 light = finite(${MORE.halos.toFixed(2)} * vLight.rgb * halo);
  float most = max(max(light.r, light.g), max(light.b, 1e-6));
  gl_FragColor = vec4(light * (${DAZZLES.toFixed(2)} * log(1.0 + most / ${DAZZLES.toFixed(2)}) / most), 0.0); // headlights that come through the fog would be a white disc
}`,
};

export class FogGlow {
  /** The light, and in the fourth number how far ahead of the camera things are there, metres. */
  texture: THREE.Texture;
  /** How much of it shows, 0 to 1. */
  share = 0;
  /** What turns depths into metres. */
  readonly lens = new THREE.Vector2();
  private readonly black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  private readonly own: Painter;
  private readonly halos: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly stage = new THREE.Scene();
  private target: THREE.WebGLRenderTarget | null = null;
  private smaller = 4;
  private warm = WARM_UP;
  private readonly common = { depths: { value: null as THREE.Texture | null }, lens: { value: this.lens }, loss: { value: 0 } };

  constructor(lamps: Record<string, THREE.IUniform>) {
    this.black.needsUpdate = true;
    this.texture = this.black;
    this.own = new Painter('FogGlowOwn', {
      ...lamps, ...this.common, corner: { value: new THREE.Vector4() }, turned: { value: new THREE.Matrix3() }, eyeAt: { value: new THREE.Vector3() },
    }, OWN);
    this.halos = new THREE.Mesh(new LampList().geometry, new THREE.ShaderMaterial({ // an empty list, as in Glare.ts
      name: 'FogGlowHalos', ...HALOS, uniforms: { ...lamps, ...this.common, size: { value: new THREE.Vector2() } },
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }));
    this.halos.frustumCulled = false;
    this.stage.add(this.halos);
    stages.add(this.stage);
  }

  setPreset({ fog }: GraphicsPreset): void {
    this.smaller = fog.glow;
    this.forget();
  }

  /** The picture has another size, or the graphics card has lost everything. */
  forget(): void {
    this.target?.dispose();
    this.target = null;
    this.texture = this.black;
    this.share = 0;
  }

  /** Call when the picture is finished. `loss` is the light that the air takes away around the eye, per metre, and `dark` 0 by day and 1 at night. */
  paint(gl: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera, list: LampList, loss: number, dark: number): void {
    this.share = dark * smoothstep(...MISTY, loss);
    this.texture = this.black;
    const shown = this.share > 0 && list.count > 0;
    if (!shown && !this.warm) return;
    const [w, h] = [picture.width, picture.height].map((side) => Math.max(1, Math.round(side / this.smaller))) as [number, number];
    this.target ??= new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    const { target, own, halos, common, lens } = this;
    const { elements } = camera.projectionMatrix;
    lens.set(elements[10]!, elements[14]!);
    common.depths.value = picture.depthTexture;
    common.loss.value = Math.max(loss, MISTY[0]);
    const { corner, turned, eyeAt } = own.material.uniforms;
    (corner!.value as THREE.Vector4).set(1 / elements[0]!, 1 / elements[5]!, 0, 0);
    (turned!.value as THREE.Matrix3).setFromMatrix4(camera.matrixWorld);
    (eyeAt!.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
    own.paint(gl, target);
    halos.geometry = list.geometry;
    list.geometry.instanceCount = Math.max(1, list.count);
    (halos.material.uniforms.size!.value as THREE.Vector2).set(w, h);
    const before = gl.getRenderTarget();
    const { autoClear } = gl;
    gl.autoClear = false;
    gl.setRenderTarget(target);
    gl.render(this.stage, camera);
    gl.setRenderTarget(before);
    gl.autoClear = autoClear;
    if (this.warm > 0) this.warm--;
    if (shown) this.texture = target.texture;
    else this.share = 0;
  }
}
