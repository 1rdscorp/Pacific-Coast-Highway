/**
 * Drops that burst: on the road around the camera, and on the hood, the roof and the trailer of the vehicle. A crown of tiny drops jumps up, a few centimetres
 * high, and is gone after a seventh of a second. From some metres away one sees a road that is alive with small sparks, and a thin bright line over the edge of
 * a roof.
 *
 * All of them are one draw call. Where each one is comes from its number and from the clock: on the ground at a random place, whose height the shader looks up
 * (GroundPatch.ts), on the vehicle at one of a list of places (topSide.ts).
 */
import * as THREE from 'three';
import { shower } from '../../conditions/gusts';
import { DICE_GLSL } from '../../core/dice';
import { clamp } from '../../core/math';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import { topSide } from '../../vehicles/topSide';
import type { Vehicle } from '../../vehicles/Vehicle';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { LAMP_GLSL, lampUniforms } from '../light/lampShader';
import { APART, GroundPatch, PLACES } from './GroundPatch';

/** Width of the square with splashes, metres: a part of 1,024, see core/origin.ts. Its middle is so far ahead of the camera. */
const SQUARE = 32;
const AHEAD = 11;
/** Seconds from one splash to the next, and the share of them for which one sees it. */
const PERIOD = 0.34;
const SEEN = 0.45;
/**
 * Half the width of a crown, and its height, metres; never narrower than this on the picture, pixels to either side; how large they are on a vehicle, where the
 * film of water is thinner than on the road; and of how many small drops one is made, whose radius is this share of half its width.
 */
const CROWN = { half: 0.035, high: 0.042, least: 1.05, onVehicle: 0.62, drops: 7, drop: 0.045 } as const;
/** Seconds for which the shutter is open. */
const SHUTTER = 1 / 60;
/** How much a splash hides of what is behind it, and share of the light of the sky that it throws to the eye. */
const DENSE = 0.85;
const SKY = 1.15 / Math.PI;
/** Between these distances from the eye they come into the picture, metres: on the glass in front of the driver there are real drops (render/WetGlass.ts). */
const NEAR = [1.2, 1.9] as const;
/** Rain that makes as many splashes as the settings allow, mm per hour. */
const MANY = 9;
/** Places on one body of a vehicle, and how many bodies there can be: a tractor and its trailer. */
const SPOTS = 256;
const BODIES = 2;
const WARM_UP = 3;

const vertexShader = /* glsl */ `
${LAMP_GLSL}
${DICE_GLSL}
uniform highp sampler2D ground; // height, and how well drops splash
uniform highp sampler2D spots;  // places on the vehicle, a row for each of its bodies
uniform vec4 origin;            // of the scene on the map, in places of the grid; seconds in periods; how many of the splashes are on the vehicle
uniform vec2 middle;            // of the square, in the scene
uniform mat4 bodies[${BODIES}];
uniform ivec2 spotCount;
uniform float pixel;            // size of a pixel at one metre
uniform vec3 light;
varying vec4 vAt;               // -1 to 1 across, 0 to 1 up, age 0 to 1, and a random number
varying vec4 vLight;
varying float vPixel;

vec2 groundAt(vec2 place) {
  vec2 at = place / ${APART.toFixed(2)} + origin.xy;
  ivec2 k = ivec2(floor(at));
  vec2 t = at - floor(at);
  #define PLACE(i, j) texelFetch(ground, ((k + ivec2(i, j)) % ${PLACES} + ${PLACES}) % ${PLACES}, 0).rg
  return mix(mix(PLACE(0, 0), PLACE(1, 0), t.x), mix(PLACE(0, 1), PLACE(1, 1), t.x), t.y);
}
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  float clock = origin.z + dice(gl_InstanceID).x;
  float age = fract(clock) / ${SEEN.toFixed(2)};
  if (age >= 1.0) return;
  vec4 own = dice(ivec2(gl_InstanceID, int(floor(clock))));
  vec3 at;
  float share = 1.0;
  if (float(gl_InstanceID) < origin.w) {
    int body = gl_InstanceID & ${BODIES - 1};
    int count = body == 0 ? spotCount.x : spotCount.y;
    if (count == 0) return;
    at = (bodies[body] * vec4(texelFetch(spots, ivec2(int(own.x * float(count)), body), 0).xyz, 1.0)).xyz;
  } else {
    vec2 place = mod(own.xy * ${SQUARE.toFixed(1)} - middle, ${SQUARE.toFixed(1)}) - ${(SQUARE / 2).toFixed(1)};
    vec2 edge = abs(place) / ${(SQUARE / 2).toFixed(1)};
    place += middle;
    vec2 found = groundAt(place);
    at = vec3(place.x, found.x, place.y);
    share = found.y * (1.0 - smoothstep(0.75, 1.0, max(edge.x, edge.y)));
  }
  vec4 seen = viewMatrix * vec4(at, 1.0);
  share *= smoothstep(${NEAR[0].toFixed(1)}, ${NEAR[1].toFixed(1)}, -seen.z);
  if (share < 0.02) return;
  float size = (0.6 + 0.8 * own.z) * (float(gl_InstanceID) < origin.w ? ${CROWN.onVehicle.toFixed(2)} : 1.0);
  float least = ${CROWN.least.toFixed(2)} * pixel * -seen.z;
  float half0 = ${CROWN.half.toFixed(3)} * size;
  float wide = max(half0, least);
  float high = max(${CROWN.high.toFixed(3)} * size, 1.6 * least);
  vPixel = pixel * -seen.z / wide;
  seen.x += position.x * wide;
  seen.xyz += viewMatrix[1].xyz * (position.y * high - 0.004);
  gl_Position = projectionMatrix * seen;
  vAt = vec4(position.xy, age, own.z);
  vec3 from;
  vec3 lamps = lampLight(at + vec3(0.0, 0.03, 0.0), from);
  lamps *= lampSoft(max(lamps.r, lamps.g), 2.0) * 0.3;
  vLight = vec4(light + lamps, ${DENSE.toFixed(2)} * share * (1.0 - age) * sqrt(half0 / wide));
}`;

const fragmentShader = /* glsl */ `
varying vec4 vAt;
varying vec4 vLight;
varying float vPixel; // size of a pixel, where 1 is half the width of the crown
/** Where a small drop is that flies up and out. The whole crown leans a little to one side. */
vec2 flies(float side, float high, float age) {
  float up = 0.04 + high * age * (1.05 - age);
  return vec2(side * (0.25 + 0.85 * age) + (vAt.w - 0.5) * 0.9 * up, up);
}
/** Small drops on their way, each as long as it goes while the shutter is open, and in the first moment the flash of water where the large one has hit. */
void main() {
  float age = vAt.z;
  float share = 0.0;
  for (int k = 0; k < ${CROWN.drops}; k++) {
    float own = fract(float(k) * 0.618 + vAt.w * 37.0);
    if (fract(own * 29.0) < 0.35) continue; // no crown has all of them, or they would look alike
    float side = (float(k) + own - ${(CROWN.drops / 2).toFixed(1)}) * ${(2 / CROWN.drops).toFixed(3)};
    float high = (1.6 + 3.0 * fract(own * 7.0)) * (0.7 + 0.6 * fract(vAt.w * 17.0));
    float radius = ${CROWN.drop.toFixed(3)} * (0.6 + 0.8 * fract(own * 13.0)), wide = max(radius, 0.75 * vPixel);
    vec2 from = flies(side, high, age), way = flies(side, high, age + ${(SHUTTER / (PERIOD * SEEN)).toFixed(3)}) - from;
    vec2 off = vAt.xy - from;
    off = (off - way * clamp(dot(off, way) / max(dot(way, way), 1e-9), 0.0, 1.0)) / wide;
    share += max(0.0, 1.0 - dot(off, off)) * min(1.0, 1.6 * radius / wide);
  }
  vec2 foot = vec2(vAt.x, vAt.y * 3.0) / (0.22 + 0.4 * age);
  share += 0.8 * max(0.0, 1.0 - dot(foot, foot)) * (1.0 - smoothstep(0.0, 0.45, age));
  gl_FragColor = vec4(vLight.rgb, vLight.a * min(1.0, share));
}`;

export class Splashes implements WorldPart {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly patch: GroundPatch;
  private readonly spots = new THREE.DataTexture(new Float32Array(SPOTS * BODIES * 4), SPOTS, BODIES, THREE.RGBAFormat, THREE.FloatType);
  private readonly spotCount = new Int32Array(BODIES);
  private readonly light = new THREE.Color();
  private readonly middle = new THREE.Vector2();
  private readonly origin = new THREE.Vector4();
  private readonly bodies = Array.from({ length: BODIES }, () => new THREE.Matrix4());
  private carried: Vehicle | null = null;
  private warm = WARM_UP;

  constructor(private readonly ctx: WorldContext, private readonly vehicle: () => Vehicle | null) {
    this.patch = new GroundPatch(ctx.ground);
    const shape = new THREE.InstancedBufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    const { patch, spots, spotCount, light, middle, origin, bodies } = this;
    const uniforms = {
      ...lampUniforms, ground: { value: patch.texture }, spots: { value: spots }, origin: { value: origin }, middle: { value: middle }, bodies: { value: bodies },
      spotCount: { value: spotCount }, pixel: { value: 1e-3 }, light: { value: light },
    };
    this.mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
      name: 'Splashes', vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.name = 'splashes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9; // before spray and rain
    this.mesh.layers.set(ONLY_MAIN_VIEW);
    ctx.scene.add(this.mesh);
  }

  update({ camera, x, y, z, time }: ViewInfo): void {
    const { ctx: { conditions, graphics: { splashes }, atmosphere, origin, gl }, mesh, patch } = this;
    const amount = Math.sqrt(clamp((conditions.now.rain * shower(time)) / MANY, 0, 1));
    const [road, onVehicle] = [Math.round(splashes.ground * amount), Math.round(splashes.vehicle * amount)];
    mesh.visible = road > 0 || this.warm > 0;
    if (!mesh.visible) return;
    if (this.warm > 0) this.warm--;
    const vehicle = this.vehicle();
    if (vehicle && vehicle !== this.carried) this.carry(vehicle);
    mesh.geometry.instanceCount = Math.max(1, road + onVehicle);
    ahead.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize().multiplyScalar(AHEAD);
    patch.follow(x + ahead.x, z + ahead.z, y);
    this.middle.set(camera.position.x + ahead.x, camera.position.z + ahead.z);
    const place = (v: number) => ((v / APART) % PLACES + PLACES) % PLACES;
    this.origin.set(place(origin.x), place(origin.z), (time / PERIOD) % 65_536, vehicle ? onVehicle : 0);
    vehicle?.bodies.slice(0, BODIES).forEach(({ object }, k) => {
      object.updateMatrixWorld();
      this.bodies[k]!.copy(object.matrixWorld);
    });
    this.light.copy(atmosphere.skylight).multiplyScalar(SKY);
    mesh.material.uniforms.pixel!.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / gl.domElement.height;
  }

  /** Looks for the places on a vehicle that drops fall on. */
  private carry(vehicle: Vehicle): void {
    this.carried = vehicle;
    const data = this.spots.image.data as Float32Array;
    this.spotCount.fill(0);
    vehicle.bodies.slice(0, BODIES).forEach(({ object }, k) => {
      const places = topSide(object, SPOTS);
      this.spotCount[k] = places.length / 3;
      for (let i = 0; i < places.length / 3; i++) data.set(places.subarray(3 * i, 3 * i + 3), (k * SPOTS + i) * 4);
    });
    this.spots.needsUpdate = true;
  }

  dispose(): void {
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.patch.dispose();
    this.spots.dispose();
  }
}

const ahead = new THREE.Vector3();
