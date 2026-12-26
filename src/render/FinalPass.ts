/**
 * The last step of a frame: turns measured light into a picture, the way film and a camera would (film.ts). At night it also does what eyes do in the dark: they see hardly any
 * colour, and blue things brighter than red ones.
 * Where the scene was drawn without smooth edges (MSAA), as on Low, jagged edges are softened here too.
 */
import * as THREE from 'three';
import { FINITE_GLSL } from '../core/finite';
import { LUX } from '../world/atmosphere/units';
import { DISTANCE_GLSL, type FogGlow } from './FogGlow';
import { CONTRAST, EXPOSURE, FILM } from './film';
import { SMOOTH_EDGES_GLSL } from './smoothEdges';

/** A part of the canvas: its middle, and half its width and height. The canvas runs from -1 to 1 both ways, and up is positive. */
export interface Place { x: number; y: number; width: number; height: number }

/** Eyes that are so much more sensitive than on a clear afternoon begin to lose the colours: from sunset on. */
const DIM = 12;
/** Between these the contrast goes from that of the day to that of the night: at 60 and at 3 lux. */
const NIGHTFALL = [90, 1500] as const;
/**
 * Where film shows black, eyes still make something out: a rock face in the shade of a mountain, the crown of a tree against the sky, the foot of the bank at night. Light that is as weak as `light`, in
 * the units of the game, counts for 1.4 times as much, and still weaker light for more. What is four times as bright changes by a tenth, and most of a picture not at all. In the darkest nights, under
 * clouds or in fog without a moon, `darkest` stands in its place: from there on where eyes are more sensitive than `from`, which they never are under a clear sky with a moon, and all of it at `to`.
 */
const SHADOWS = { light: 0.006, darkest: 0.009, from: 55_000, to: 120_000 };

const fragmentShader = /* glsl */ `
uniform sampler2D image;
uniform float eye;      // how much more sensitive the eye is than on a clear afternoon
uniform float contrast; // of the picture, for everything but the dials
uniform float shadows;  // light that is as weak as this counts for 1.4 times as much, and weaker light for more
uniform vec3 balance;   // against the colour of the light outside
uniform float lamplight; // what lamps light is this much brighter than it is painted, in powers of ten: 0 while no lamp is lit
uniform sampler2D glare; // light that is scattered in the eye (Glare.ts), and how much of the picture's own is left
uniform float kept;
uniform sampler2D fogGlow; // light of lamps in fog, a few times smaller than the page, and how far ahead things are there (FogGlow.ts)
uniform float fogShare;    // how much of it shows
uniform sampler2D depths;  // of the picture
uniform vec2 lens;
varying vec2 vUv;
const float EXPOSURE = ${EXPOSURE.toFixed(3)};

${FILM}
${DISTANCE_GLSL}
${FINITE_GLSL}
vec3 seen(vec2 at) { return finite(textureLod(image, at, 0.0).rgb); }
/** Between those of the four nearest pixels that are as far away as this one: what is close by hides the glow behind it. */
vec3 lampsInFog() {
  ivec2 size = textureSize(fogGlow, 0);
  vec2 at = vUv * vec2(size) - 0.5, f = fract(at);
  float here = log2(min(straightAhead(textureLod(depths, vUv, 0.0).r, lens), 5000.0));
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    ivec2 aside = ivec2(k & 1, k >> 1);
    vec4 found = finite(texelFetch(fogGlow, clamp(ivec2(floor(at)) + aside, ivec2(0), size - 1), 0));
    vec2 near = mix(1.0 - f, f, vec2(aside));
    sum += vec4(found.rgb, 1.0) * near.x * near.y * (exp(-6.0 * abs(log2(max(found.a, 0.01)) - here)) + 1e-4);
  }
  return sum.rgb / max(sum.a, 1e-9);
}
/**
 * Below about 3 candela per square metre the eye goes over from colours to a grey that is made of blue and green. One remembers it as blue, and that is how it is painted.
 * In the light of headlights there are colours. The weights of the grey are those of the eye in the dark (CIE 1951).
 */
vec3 inTheDark(vec3 light) {
  float candela = dot(light, vec3(0.2126, 0.7152, 0.0722)) * ${LUX.toFixed(1)} / eye;
  float grey = dot(light, vec3(0.01, 0.62, 0.37));
  return mix(light, grey * vec3(0.80, 0.98, 1.40), 0.8 * (1.0 - smoothstep(-2.5, 0.5 - lamplight, 0.30103 * log2(max(candela, 1e-6)))));
}
#ifdef SMOOTH_EDGES
${SMOOTH_EDGES_GLSL}
#else
vec3 smoothed(vec2 at, vec4 found) { return finite(found.rgb); }
#endif

float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }

void main() {
  vec4 found = texture2D(image, vUv);
  vec3 light = smoothed(vUv, found);
  if (kept < 1.0) light = light * kept + finite(texture2D(glare, vUv).rgb);
  if (fogShare > 0.0) light += fogShare * lampsInFog();
  // dials shine by themselves, and look at night as they were drawn (cockpit/glow.ts). Leaves that cover only some samples of a pixel leave a little less than 1 there as well, but hardly less than 0.7
  float dial = 1.0 - min(found.a / 0.7, 1.0);
  light = mix(light * balance, light, dial);
  if (eye > ${DIM.toFixed(1)}) light = mix(inTheDark(light), light, dial);
  light *= mix(sqrt(1.0 + shadows / max(dot(light, vec3(0.2126, 0.7152, 0.0722)), 1e-6)), 1.0, dial);
  gl_FragColor = vec4(film(light * EXPOSURE, mix(contrast, ${CONTRAST.day.toFixed(3)}, dial)), 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += grain(gl_FragCoord.xy) / 255.0; // half a shade of noise hides bands in the sky
}`;

export class FinalPass {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      name: 'FinalPass', depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        image: { value: null }, glare: { value: null }, kept: { value: 1 },
        fogGlow: { value: null }, fogShare: { value: 0 }, depths: { value: null }, lens: { value: null }, eye: { value: 1 }, contrast: { value: CONTRAST.day },
        shadows: { value: SHADOWS.light }, balance: { value: new THREE.Color(1, 1, 1) }, lamplight: { value: 0 }, pixel: { value: new THREE.Vector2() }, place: { value: new THREE.Vector4() },
      },
      vertexShader: 'uniform vec4 place; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(place.xy + place.zw * position.xy, 0.0, 1.0); }',
      fragmentShader, side: THREE.DoubleSide, // a mirrored picture is seen from behind
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  /** How many times more sensitive eyes are now than on a clear afternoon. */
  set eye(eye: number) {
    const { uniforms } = this.material;
    const between = (from: number, to: number) => THREE.MathUtils.smoothstep(Math.log(eye), Math.log(from), Math.log(to));
    uniforms.eye!.value = eye;
    uniforms.contrast!.value = THREE.MathUtils.lerp(CONTRAST.day, CONTRAST.night, between(...NIGHTFALL));
    uniforms.shadows!.value = THREE.MathUtils.lerp(SHADOWS.light, SHADOWS.darkest, between(SHADOWS.from, SHADOWS.to));
  }

  /** Eyes get used to the colour of the light as well: this evens out a part of it, and is white for white light. */
  set balance(colour: THREE.Color) {
    (this.material.uniforms.balance!.value as THREE.Color).copy(colour);
  }

  /** How many times brighter than it is painted everything is that lamps light, 1 while none is lit (world/light/Lamps.ts). */
  set lamplight(times: number) {
    this.material.uniforms.lamplight!.value = Math.log10(times);
  }

  /** Softens jagged edges. Only useful when the scene is drawn without MSAA. */
  set smoothEdges(on: boolean) {
    this.material.defines = on ? { SMOOTH_EDGES: 1 } : {};
    this.material.needsUpdate = true;
  }

  /** Asks for its shader, which is needed later. Call this with the canvas bound. */
  makeShader(gl: THREE.WebGLRenderer): void {
    gl.compile(this.scene, this.camera);
  }

  /** Paints the finished scene onto whatever is bound, normally the canvas, with its glare and with the light of lamps in fog. */
  draw(gl: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget, { texture, kept }: { texture: THREE.Texture; kept: number }, fog: FogGlow): void {
    const { uniforms } = this.material;
    uniforms.glare!.value = texture;
    uniforms.kept!.value = kept;
    uniforms.fogGlow!.value = fog.texture;
    uniforms.fogShare!.value = fog.share;
    uniforms.depths!.value = scene.depthTexture;
    uniforms.lens!.value = fog.lens;
    this.paint(gl, scene, 0, 0, 1, 1);
    uniforms.kept!.value = 1;
    uniforms.fogShare!.value = 0;
  }

  /** Paints a small picture over it, with left and right swapped, as a mirror shows it. */
  drawMirrored(gl: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget, { x, y, width, height }: Place): void {
    gl.autoClear = false;
    this.paint(gl, picture, x, y, -width, height);
    gl.autoClear = true;
  }

  private paint(gl: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget, ...place: [number, number, number, number]): void {
    const { uniforms } = this.material;
    uniforms.image!.value = picture.texture;
    (uniforms.pixel!.value as THREE.Vector2).set(1 / picture.width, 1 / picture.height);
    (uniforms.place!.value as THREE.Vector4).set(...place);
    gl.render(this.scene, this.camera);
  }
}
