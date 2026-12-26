/**
 * The water on the windshield, as a picture of the glass that remembers from one frame to the next: drops stay where they hit until something takes them away.
 * In every frame new drops are painted into it, the trails of those that run and what the wipers have passed are wiped out of it (vehicles/glassWater.ts says
 * where), and what the blades leave behind dries. That is three draw calls for a few hundred small shapes, however large the picture is.
 *
 * Red and green are the slope of the water, to the left and up, and alpha says how much of a pixel is drop; blue is the film between the drops, which blurs the
 * view.
 */
import * as THREE from 'three';
import { DICE_GLSL } from '../core/dice';
import { clamp, random } from '../core/math';
import { DROP, GlassWater, WIPED, type Limits, type Pull } from '../vehicles/glassWater';
import type { Pane } from '../vehicles/panes';
import type { Wipers } from '../vehicles/Wipers';
import { stages } from './stages';

/** The picture reaches so much further than the glass, metres. */
const RIM = 0.015;
/**
 * Seconds in which the film of the blades dries to 37%, and in which drops do that: in rain, when it is over, and when it is over and the wind of 60 mph dries
 * them.
 */
const DRIES = { film: 0.8, drops: { rain: 50, still: 45, wind: 9 } };
/** The film that rain keeps making between the drops, 0 to 1, for rain of 6 mm per hour. */
const HAZE = 0.2;
/** A glass that has long been in the rain gets the drops of so many seconds at once. */
const LONG_WET = 7;
/** Steps in which that is done. */
const ROUNDS = 12;
/** Rain of one millimetre per hour makes so much of the glass wet in a second, as a share. */
const WETS = 0.12;

const SPOT = /* glsl */ `
uniform vec4 onto; // from metres on the glass to the picture: scale and offset
vec4 there(vec2 at) { return vec4(at * onto.xy + onto.zw, 0.0, 1.0); }
`;

const DROPS = {
  vertexShader: /* glsl */ `
${SPOT}
uniform float texel; // width of a pixel of the picture, metres
attribute vec4 aAt;   // place, radius, how many times longer than wide
attribute vec4 aLook; // the way along it, how strongly it covers, a random number
varying vec2 vAt;
varying vec4 vWay;
varying vec2 vLook;
void main() {
  float radius = max(aAt.z, 0.9 * texel);
  vec2 along = aLook.xy, aside = vec2(along.y, -along.x);
  vAt = position.xy * 1.35;
  vWay = vec4(along, aAt.w, radius / texel);
  vLook = vec2(aLook.z * min(1.0, aAt.z / radius), aLook.w);
  gl_Position = there(aAt.xy + (aside * vAt.x + along * vAt.y * aAt.w) * radius);
}`,
  fragmentShader: /* glsl */ `
varying vec2 vAt;
varying vec4 vWay;
varying vec2 vLook;
void main() {
  float angle = atan(vAt.y, vAt.x == 0.0 ? 1e-6 : vAt.x); // the middle of the drop lies nowhere
  float r = length(vAt) * (1.0 + 0.10 * sin(2.0 * angle + 40.0 * vLook.y) + 0.07 * sin(3.0 * angle + 91.0 * vLook.y));
  float share = clamp((1.0 - r) * vWay.w / 1.6 + 0.5, 0.0, 1.0) * vLook.x; // fades over a pixel and a half
  if (share <= 0.0) discard;
  float steep = 0.35 + 0.65 * min(r, 1.0) * min(r, 1.0);
  vec2 slope = clamp(vAt * steep, -1.0, 1.0);
  gl_FragColor = vec4((vec2(vWay.y, -vWay.x) * slope.x + vWay.xy * slope.y) * share, 0.0, share);
}`,
};

const WIPE = {
  vertexShader: /* glsl */ `
${SPOT}
attribute vec4 aFrom; // the two corners where it was
attribute vec4 aTo;   // and where it is
attribute vec4 aHow;  // film that stays, how strongly it is wiped, 1 for a blade, a random number
varying vec2 vAt;     // 0 to 1 along the blade, and on the way
varying vec4 vHow;
void main() {
  vec2 from = mix(aFrom.xy, aFrom.zw, position.x), to = mix(aTo.xy, aTo.zw, position.x);
  vAt = position.xy;
  vHow = aHow;
  gl_Position = there(mix(from, to, position.y));
}`,
  fragmentShader: /* glsl */ `
varying vec2 vAt;
varying vec4 vHow;
${DICE_GLSL}
/** Fine lines along the way of the blade, always at the same places of the rubber. */
float lines(float at, float many) {
  float n = at * many, k = floor(n), f = fract(n);
  ivec2 line = ivec2(int(many), int(k));
  return mix(dice(line).x, dice(line + ivec2(0, 1)).x, f * f * (3.0 - 2.0 * f));
}
void main() {
  float share = vHow.y, film = vHow.x;
  if (vHow.z > 0.5) {
    float rough = lines(vAt.x, 190.0) * 0.6 + lines(vAt.x, 61.0) * 0.4;
    film *= 0.10 + 0.75 * smoothstep(0.60, 0.92, rough);
    share *= 1.0 - 0.5 * smoothstep(0.80, 0.97, lines(vAt.x, 143.0)); // here the rubber does not touch
  } else share *= smoothstep(0.0, 0.25, vAt.x) * (1.0 - smoothstep(0.75, 1.0, vAt.x));
  gl_FragColor = vec4(0.0, 0.0, film * share, share);
}`,
};

export class WindshieldWater {
  readonly target: THREE.WebGLRenderTarget;
  /** From metres on the glass to the picture, 0 to 1: scale and offset. */
  readonly onto = new THREE.Vector4();
  /** Share of the glass that is wet, roughly, 0 to 1. While it is 0 nothing has to be painted or shown. */
  wet = 0;
  private readonly water: GlassWater;
  private readonly stage = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly drops: Painted;
  private readonly wiped: Painted;
  private readonly dry: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private empty = true;

  constructor(pane: Pane, width: number, limits: Limits) {
    this.water = new GlassWater(pane, limits, random(4711));
    const size = new THREE.Vector2(pane.high.x - pane.low.x + 2 * RIM, pane.high.y - pane.low.y + 2 * RIM);
    const height = Math.max(64, Math.round((width * size.y) / size.x / 4) * 4);
    this.target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.onto.set(1 / size.x, 1 / size.y, (RIM - pane.low.x) / size.x, (RIM - pane.low.y) / size.y);
    const onto = { value: new THREE.Vector4(2 * this.onto.x, 2 * this.onto.y, 2 * this.onto.z - 1, 2 * this.onto.w - 1) };
    const over = {
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true, depthTest: false, depthWrite: false,
    } as const;
    this.drops = painted(square(-1, 1), this.water.drops, { aAt: 0, aLook: 4 }, DROP, new THREE.ShaderMaterial({
      name: 'GlassDrops', ...DROPS, uniforms: { onto, texel: { value: size.x / width } }, ...over, side: THREE.DoubleSide,
    }));
    // what is wiped takes its share of the drops along, and leaves none of its own
    this.wiped = painted(square(0, 1), this.water.wiped, { aFrom: 0, aTo: 4, aHow: 8 }, WIPED, new THREE.ShaderMaterial({
      name: 'GlassWipe', ...WIPE, uniforms: { onto }, ...over, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
    }));
    this.dry = new THREE.Mesh(square(-1, 1), new THREE.ShaderMaterial({
      name: 'GlassDries', vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', uniforms: { film: { value: 0 } },
      fragmentShader: 'uniform float film; void main() { gl_FragColor = vec4(0.0, 0.0, film, 0.0); }',
      ...over, blendDst: THREE.ConstantColorFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ConstantAlphaFactor,
    }));
    [this.dry, this.wiped.mesh, this.drops.mesh].forEach((mesh, k) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = k;
      this.stage.add(mesh);
    });
    stages.add(this.stage);
  }

  /** Nothing of what is on the glass is true any more: next time it begins with what a glass would have that has been in this weather for long. */
  forget(): void {
    this.empty = true;
    this.wet = 0;
  }

  /** Paints once with drops of no size, so that the shaders are ready when it begins to rain. */
  warmUp(gl: THREE.WebGLRenderer): void {
    for (const { mesh } of [this.drops, this.wiped]) {
      mesh.geometry.instanceCount = 1;
      mesh.visible = true;
    }
    this.render(gl);
    this.forget();
  }

  /** The next `dt` seconds. `rain` is what falls, mm per hour. */
  update(gl: THREE.WebGLRenderer, dt: number, rain: number, pull: Pull, wipers: Wipers | null): void {
    const { water } = this;
    if (this.empty) {
      this.clear(gl);
      this.empty = false;
      if (rain > 0) {
        for (let k = 0; k < ROUNDS; k++) {
          water.begin();
          water.rain(LONG_WET / ROUNDS, rain, pull.speed);
          water.run(1 / 60, rain, pull);
          this.paint(gl, 1 / 60, rain, pull.speed);
        }
        this.wet = Math.min(1, LONG_WET * rain * WETS);
      }
    }
    if (dt <= 0 || (rain <= 0 && this.wet <= 0)) return;
    water.begin();
    water.rain(dt, rain, pull.speed);
    water.run(dt, rain, pull);
    for (const { before, now } of wipers?.blades ?? []) {
      water.sweep([before.near.x, before.near.y, before.far.x, before.far.y], [now.near.x, now.near.y, now.far.x, now.far.y], this.wet);
    }
    this.paint(gl, dt, rain, pull.speed);
  }

  private paint(gl: THREE.WebGLRenderer, dt: number, rain: number, speed: number): void {
    const { water, drops, wiped, dry } = this;
    const { film, drops: { rain: inRain, still, wind } } = DRIES;
    const lasts = rain > 0 ? inRain : still + (wind - still) * clamp(speed / 27, 0, 1);
    const [keepsFilm, keepsDrops] = [Math.exp(-dt / film), Math.exp(-dt / lasts)];
    dry.material.blendColor.setRGB(keepsDrops, keepsDrops, keepsFilm);
    dry.material.blendAlpha = keepsDrops;
    dry.material.uniforms.film!.value = HAZE * Math.min(1.6, Math.sqrt(rain / 6)) * (1 - keepsFilm);
    send(drops, water.count);
    send(wiped, water.wipes);
    this.wet = rain > 0 ? Math.min(1, this.wet + dt * rain * WETS) : this.wet < 0.03 ? 0 : this.wet * keepsDrops;
    this.render(gl);
  }

  private clear(gl: THREE.WebGLRenderer): void {
    this.water.clear();
    this.wet = 0;
    const before = gl.getRenderTarget();
    gl.getClearColor(colour);
    const alpha = gl.getClearAlpha();
    gl.setRenderTarget(this.target);
    gl.setClearColor(0, 0);
    gl.clear(true, false, false);
    gl.setClearColor(colour, alpha);
    gl.setRenderTarget(before);
  }

  private render(gl: THREE.WebGLRenderer): void {
    const before = gl.getRenderTarget();
    const { autoClear } = gl;
    gl.autoClear = false;
    gl.setRenderTarget(this.target);
    gl.render(this.stage, this.camera);
    gl.setRenderTarget(before);
    gl.autoClear = autoClear;
  }

  dispose(): void {
    stages.delete(this.stage);
    this.target.dispose();
    for (const mesh of this.stage.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

interface Painted { mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; list: THREE.InstancedInterleavedBuffer }

function square(from: number, to: number): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute([from, from, 0, to, from, 0, to, to, 0, from, to, 0], 3));
  return shape.setIndex([0, 1, 2, 0, 2, 3]);
}

/** Many copies of a shape, whose numbers stand in one list. */
function painted(shape: THREE.BufferGeometry, numbers: Float32Array, attributes: Record<string, number>, stride: number, material: THREE.ShaderMaterial): Painted {
  const many = new THREE.InstancedBufferGeometry().copy(shape as THREE.InstancedBufferGeometry);
  const list = new THREE.InstancedInterleavedBuffer(numbers, stride);
  list.setUsage(THREE.DynamicDrawUsage);
  for (const [name, at] of Object.entries(attributes)) many.setAttribute(name, new THREE.InterleavedBufferAttribute(list, 4, at));
  many.instanceCount = 0;
  return { mesh: new THREE.Mesh(many, material), list };
}

function send({ mesh, list }: Painted, count: number): void {
  mesh.geometry.instanceCount = count;
  mesh.visible = count > 0;
  if (!count) return;
  list.clearUpdateRanges();
  list.addUpdateRange(0, count * list.stride);
  list.needsUpdate = true;
}

const colour = new THREE.Color();
