/**
 * The last step of a frame: turns measured light into a picture, the way film and a camera would (film.ts).
 * Where the scene was drawn without smooth edges (MSAA), as on Low, jagged edges are softened here too.
 */
import * as THREE from 'three';
import { EXPOSURE, FILM } from './film';

/** A part of the canvas: its middle, and half its width and height. The canvas runs from -1 to 1 both ways, and up is positive. */
export interface Place { x: number; y: number; width: number; height: number }

const fragmentShader = /* glsl */ `
uniform sampler2D image;
uniform float exposure;
varying vec2 vUv;

${FILM}
#ifdef SMOOTH_EDGES
uniform vec2 pixel;
/** How bright a colour looks, roughly: enough to find edges by. */
float lightness(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)) * exposure;
  return sqrt(l / (1.0 + l));
}
/** Averages along edges, after "FXAA" by Timothy Lottes. Bright colours count for less, or they would swallow the dark side. */
vec3 smoothed(vec2 at) {
  vec4 found = texture2D(image, at);
  vec3 centre = found.rgb;
  if (found.a < 0.5) return centre; // lettering on a dashboard (cockpit/glow.ts) has smooth edges of its own and would only get blurred
  float nw = lightness(texture2D(image, at + pixel * vec2(-1.0, 1.0)).rgb);
  float ne = lightness(texture2D(image, at + pixel).rgb);
  float sw = lightness(texture2D(image, at - pixel).rgb);
  float se = lightness(texture2D(image, at + pixel * vec2(1.0, -1.0)).rgb);
  float here = lightness(centre);
  float low = min(here, min(min(nw, ne), min(sw, se)));
  float high = max(here, max(max(nw, ne), max(sw, se)));
  if (high - low < max(0.03, 0.12 * high)) return centre;
  vec2 along = vec2(sw + se - nw - ne, nw + sw - ne - se);
  float level = max((nw + ne + sw + se) * 0.03, 0.008);
  along = clamp(along / (min(abs(along.x), abs(along.y)) + level), -8.0, 8.0) * pixel;
  vec4 near = vec4(0.0), wide = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    vec3 c = textureLod(image, at + along * (float(k) / 3.0 - 0.5), 0.0).rgb;
    vec4 weighed = vec4(c, 1.0) / (1.0 + exposure * max(c.r, max(c.g, c.b)));
    wide += weighed;
    if (k == 1 || k == 2) near += weighed;
  }
  vec3 result = wide.rgb / wide.a;
  float l = lightness(result);
  return l < low || l > high ? near.rgb / near.a : result; // reached across another edge: stay close
}
#else
vec3 smoothed(vec2 at) { return texture2D(image, at).rgb; }
#endif

float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }

void main() {
  gl_FragColor = vec4(film(smoothed(vUv) * exposure), 1.0);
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
      uniforms: { image: { value: null }, exposure: { value: 1 }, pixel: { value: new THREE.Vector2() }, place: { value: new THREE.Vector4() } },
      vertexShader: 'uniform vec4 place; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(place.xy + place.zw * position.xy, 0.0, 1.0); }',
      fragmentShader, side: THREE.DoubleSide, // a mirrored picture is seen from behind
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  /** Softens jagged edges. Only useful when the scene is drawn without MSAA. */
  set smoothEdges(on: boolean) {
    this.material.defines = on ? { SMOOTH_EDGES: 1 } : {};
    this.material.needsUpdate = true;
  }

  /** Paints the finished scene onto whatever is bound, normally the canvas. */
  draw(gl: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget, exposure: number): void {
    this.paint(gl, scene, exposure, 0, 0, 1, 1);
  }

  /** Paints a small picture over it, with left and right swapped, as a mirror shows it. */
  drawMirrored(gl: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget, exposure: number, { x, y, width, height }: Place): void {
    gl.autoClear = false;
    this.paint(gl, picture, exposure, x, y, -width, height);
    gl.autoClear = true;
  }

  private paint(gl: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget, exposure: number, ...place: [number, number, number, number]): void {
    const { uniforms } = this.material;
    uniforms.image!.value = picture.texture;
    (uniforms.pixel!.value as THREE.Vector2).set(1 / picture.width, 1 / picture.height);
    uniforms.exposure!.value = exposure * EXPOSURE;
    (uniforms.place!.value as THREE.Vector4).set(...place);
    gl.render(this.scene, this.camera);
  }
}
