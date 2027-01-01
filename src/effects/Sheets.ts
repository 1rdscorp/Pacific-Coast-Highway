/**
 * Water that the tyres throw aside in a puddle: a low fan on the outer side of each tyre. It leaves the tyre as a white mist, is torn into threads, and falls down in drops after half a
 * second. Under the vehicle there is no room for it.
 *
 * A fan is made of some hundred pieces that overlap. Each of them flies off on its own, lower or higher, faster or slower, and always shows its broad side, so nobody ever sees an edge.
 * Which way a piece goes and what it looks like is thrown with dice for every tyre and every sixtieth of a second, so no moment is like the one before.
 *
 * There is no list of pieces. Where the tyres were in the last half second, and how deep the water was there, stands in a small texture, one row for every tyre, and the graphics card
 * works out the rest. So a fan begins and ends where the puddle does.
 */
import * as THREE from 'three';
import { DICE_GLSL } from '../core/dice';
import type { Vehicle } from '../vehicles/Vehicle';
import type { WorldContext } from '../world/context';
import { PUFF_GLSL, puffUniforms, showBodies } from './dustShader';
import { makeSplashes, PIECES } from './splashTexture';
import { BEHIND, sheets } from './sprayRules';
import { WATER } from './sprayShader';
import { wades } from './tyreRules';

/** Most tyres that throw water, pairs counted as one: ten of a truck with its trailer. */
const TYRES = 10;
/** What is remembered of a tyre: so many places, one every so many seconds. */
const PLACES = 40;
const STEP = 1 / 60;
/** From all of these pieces fly off. The last two only tell which way the tyre has come from. */
const SOURCES = PLACES - 2;
/** A piece is gone after so many seconds. */
const FLIES = [0.34, 0.62] as const;
/**
 * It leaves with this share of the speed of the tyre to the side, and goes on ahead with so much of it. Most pieces fly low: the angles above the road, radians, and a power, by which
 * more of them are low than high. They are faster and slower by these factors.
 */
const THROWN = 0.36;
const AHEAD = 0.5;
const RISES = { from: 0.05, to: 0.95, low: 1.7 };
const FAST = [0.55, 1.2] as const;
/** From a tyre that is slower than this nothing flies off, m/s. In the first moment nobody knows which way it goes. */
const SLOWEST = 1;
/** The air slows it down over so many seconds: fine water sooner than thick. */
const BRAKE = [0.3, 0.9] as const;
/** Its width when it leaves the tyre of a car, metres, how much that grows in a second, and how many times as long as wide it is. */
const WIDE = { first: 0.12, grows: 1, long: 1.6 };
/** In a creek the tyre pushes a wave ahead of it, which breaks to the side: water is thrown as if the tyre were so much faster, m/s, and in broader pieces. */
const WADES = { faster: 4.5, broader: 1.35 } as const;
/** Seconds for which a shutter is open. Seen from the vehicle a piece is drawn out by as much as it moves in that time. */
const SHUTTER = 1 / 70;
/** Most of what is behind it that one piece hides, if this many fly off from every place. If there are fewer, they are larger and denser. */
const DENSE = { share: 0.5, many: 10 };
/** The share of the light that is left close to the road, between all the others. */
const LOW_DOWN = 0.68;
/** The water comes in waves, from one to the next so many places. */
const WAVES = 6;
/** Pieces fade between these distances from the eye, metres, and where they meet the road and the bodywork, over so many metres. */
const NEAR = [0.9, 2.6] as const;
const SOFT = { ground: 0.12, vehicle: 0.16 };
/** The dice are thrown for the number of the place where a piece came from. After so many it begins again. */
const ROUND = 1 << 20;
const WARM_UP = 3;

/** How many times larger pieces have to be if so few fly off from every place, and which share of what is behind them they hide. */
const larger = (each: number): number => (DENSE.many / each) ** 0.3;
const dense = (each: number): number => 1 - (1 - DENSE.share) ** Math.sqrt(DENSE.many / each);

const vertexShader = (each: number): string => /* glsl */ `
${PUFF_GLSL}
${DICE_GLSL}
uniform highp sampler2D track; // where each tyre was, and how much water it threw there, and 1 more if that was in a creek
uniform vec3 latest;      // the newest place in a row, the part of a step that has passed since, and the number of that place
uniform float rubber[${TYRES}]; // half the width of each tyre or pair, metres, 0 if there is none
varying vec4 vPlace;      // on the picture of torn water, and on that of the mist
varying vec4 vWater;      // how much there is of it as mist, as threads and as drops; and how thin the threads are
varying vec3 vSoft;       // distance from the road and from the bodywork, 1 = clear of it; and share of the light
varying vec3 vLight;
vec4 was(int tyre, int k) {
  return texelFetch(track, ivec2(int(mod(latest.x - float(k), ${PLACES.toFixed(1)})), tyre), 0);
}
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  int source = gl_InstanceID / ${each}, tyre = source / ${SOURCES}, k = source - tyre * ${SOURCES};
  float tread = rubber[tyre];
  if (tread <= 0.0) return;
  int place = int(latest.z) - k;
  ivec3 name = ivec3(place < 0 ? place + ${ROUND} : place, tyre, gl_InstanceID - source * ${each});
  vec4 own = dice(name), more = dice(name + ivec3(0, ${TYRES}, 0)), look = dice(name + ivec3(0, ${2 * TYRES}, 0));
  // it flew off somewhere between this place and the one before
  float age = (float(k) + latest.y + own.w) * ${STEP.toFixed(6)};
  float share = age / mix(${FLIES[0].toFixed(2)}, ${FLIES[1].toFixed(2)}, more.x);
  vec4 here = mix(was(tyre, k), was(tyre, k + 1), own.w);
  if (share >= 1.0 || here.w <= 0.02) return;
  float wades = step(1.0, here.w);
  here.w -= wades;
  vec3 way = (was(tyre, max(k - 1, 0)).xyz - was(tyre, k + 1).xyz) / (${STEP.toFixed(6)} * (k > 0 ? 2.0 : 1.0));
  vec3 going = (was(tyre, 0).xyz - was(tyre, 2).xyz) / ${(2 * STEP).toFixed(6)};
  float speed = length(way);
  if (speed < ${SLOWEST.toFixed(1)}) return;
  way /= speed;
  vec3 aside = vec3(-way.z, 0.0, way.x) / max(length(way.xz), 1e-4) * (float(tyre & 1) * 2.0 - 1.0); // out from under the vehicle: the left tyres come first

  float steep = mix(${RISES.from.toFixed(2)}, ${RISES.to.toFixed(2)}, pow(own.x, ${RISES.low.toFixed(1)}));
  float thrown = speed + wades * here.w * ${WADES.faster.toFixed(1)};
  float fast = thrown * mix(${FAST[0].toFixed(2)}, ${FAST[1].toFixed(2)}, own.y) * (0.6 + 0.4 * here.w);
  float brake = mix(${BRAKE[0].toFixed(2)}, ${BRAKE[1].toFixed(2)}, own.z), left = exp(-age / brake);
  vec3 push = way * (${AHEAD.toFixed(2)} * speed / thrown) + ${THROWN.toFixed(2)} * (aside * cos(steep) + vec3(0.0, sin(steep), 0.0));
  vec3 middle = here.xyz + aside * (tread * (0.6 + 0.4 * more.y)) + push * (brake * (1.0 - left) * fast) + vec3(0.0, 0.05 - 4.9 * age * age, 0.0);
  vec3 flight = push * (fast * left) - vec3(0.0, 9.8 * age, 0.0) - going; // as whoever drives along sees it

  vec3 eye = (viewMatrix * vec4(middle, 1.0)).xyz;
  if (eye.z > -${NEAR[0].toFixed(1)} || middle.y < here.y - 0.15) return;
  vec3 moves = mat3(viewMatrix) * flight * ${SHUTTER.toFixed(5)};
  vec2 along = moves.xy - eye.xy * (moves.z / eye.z); // on the picture
  float drawn = length(along), turn = 0.5 * (more.z - 0.5);
  along = drawn > 1e-4 ? along / drawn : vec2(0.0, 1.0);
  along = vec2(along.x * cos(turn) - along.y * sin(turn), along.x * sin(turn) + along.y * cos(turn));
  float wide = ${larger(each).toFixed(3)} * mix(1.0, ${WADES.broader.toFixed(2)}, wades) * (0.8 + 1.9 * tread) * (${WIDE.first.toFixed(2)} + ${WIDE.grows.toFixed(2)} * age * (0.7 + 0.6 * more.w)); // broader tyres throw broader pieces
  vec2 off = 0.5 * (vec2(along.y, -along.x) * (position.x * wide) + along * (position.y * (${WIDE.long.toFixed(2)} * wide + drawn)));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 at = middle + right * off.x + up * off.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);

  float piece = floor(look.x * ${PIECES.toFixed(1)});
  vPlace.xy = vec2((piece + 0.5 + (look.y < 0.5 ? -0.5 : 0.5) * position.x) / ${PIECES.toFixed(1)}, 0.5 + 0.5 * position.y);
  vPlace.zw = (0.5 + 0.5 * position.xy + vec2(mod(piece, 2.0), floor(piece * 0.5))) * 0.5;
  float beat = float(name.x) / ${WAVES.toFixed(1)}, wave = mix(dice(ivec2(int(beat), tyre)).x, dice(ivec2(int(beat) + 1, tyre)).x, smoothstep(0.0, 1.0, fract(beat)));
  float strength = here.w * (0.45 + 0.6 * look.z + 0.5 * wave) * smoothstep(${NEAR[0].toFixed(1)}, ${NEAR[1].toFixed(1)}, -eye.z);
  vWater.x = strength * mix(0.7, 0.0, sqrt(share)) * smoothstep(0.0, 0.03, age);
  vWater.y = strength * smoothstep(0.02, 0.15, share) * (1.0 - smoothstep(0.5, 1.0, share));
  vWater.z = strength * smoothstep(0.15, 0.45, share) * (1.0 - smoothstep(0.7, 1.0, share));
  vWater.w = mix(0.05, 0.8, share);
  vSoft = vec3(vec2(at.y - here.y, besideVehicle(at)) / vec2(${SOFT.ground.toFixed(2)}, ${SOFT.vehicle.toFixed(2)}), mix(${LOW_DOWN.toFixed(2)}, 1.0, clamp(2.0 * (at.y - here.y), 0.0, 1.0)));
  vec3 shady, sunny;
  puffLight(middle, vec3(0.0), right, up, wide, vec3(${WATER.toFixed(2)}), shady, sunny);
  vLight = (shady + sunny) * (0.85 + 0.3 * look.w);
}`;

const fragmentShader = (each: number): string => /* glsl */ `
uniform sampler2D puffs;
uniform sampler2D torn; // splashTexture.ts
varying vec4 vPlace;
varying vec4 vWater;
varying vec3 vSoft;
varying vec3 vLight;
void main() {
  vec2 water = texture2D(torn, vPlace.xy).rg;
  vec3 cover = vWater.xyz * vec3(texture2D(puffs, vPlace.zw).a, smoothstep(vWater.w, vWater.w + 0.5, water.r), smoothstep(0.1, 0.8, water.g));
  vec3 gaps = 1.0 - min(cover, 1.0);
  float opacity = ${dense(each).toFixed(3)} * (1.0 - gaps.x * gaps.y * gaps.z) * smoothstep(0.0, 1.0, vSoft.x) * smoothstep(0.0, 1.0, vSoft.y);
  gl_FragColor = vec4(vLight * (vSoft.z * opacity), opacity);
}`;

export class Sheets {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly track = new THREE.DataTexture(new Float32Array(PLACES * TYRES * 4), PLACES, TYRES, THREE.RGBAFormat, THREE.FloatType);
  /** Half the width of each tyre. */
  private readonly rubber = new Float32Array(TYRES);
  private readonly latest = new THREE.Vector3();
  private readonly last = Array.from({ length: TYRES }, () => new THREE.Vector4());
  private readonly unshift: () => void;
  /** Seconds since the last place was noted, and since a tyre was in a puddle. */
  private since = 0;
  private quiet: number = FLIES[1];
  /** The tyres have been put somewhere else: nothing may lead from there to here. */
  private lost = true;
  private warm = WARM_UP;

  constructor(private readonly ctx: WorldContext) {
    const shape = new THREE.InstancedBufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    shape.instanceCount = 1;
    const { track, rubber, latest, ctx: { graphics: { puddleSpray } } } = this;
    this.mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
      name: 'Sheets', vertexShader: vertexShader(puddleSpray), fragmentShader: fragmentShader(puddleSpray), transparent: true, premultipliedAlpha: true, depthWrite: false,
      lights: true, // so that three.js hands us the shadow maps
      uniforms: { ...puffUniforms(ctx), torn: { value: makeSplashes() }, track: { value: track }, rubber: { value: rubber }, latest: { value: latest } },
    }));
    this.mesh.name = 'sheets of water';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    ctx.scene.add(this.mesh);
    this.unshift = ctx.origin.events.on('shift', ({ dx, dz }) => this.shift(dx, dz));
  }

  /** Once per frame. `dt` is the time that has passed for the vehicle. */
  update(vehicle: Vehicle, dt: number): void {
    const { mesh, last, rubber, latest, ctx: { origin, graphics } } = this;
    const { tyres } = vehicle;
    const strength = tyres.slice(0, TYRES).map((t, i) => sheets(t) * (i > 1 ? BEHIND : 1));
    this.quiet = strength.some((s) => s > 0) ? 0 : this.quiet + dt;
    mesh.visible = this.quiet < FLIES[1] || this.warm > 0;
    if (this.warm > 0) this.warm--;
    if (this.quiet >= FLIES[1]) { // no water is in the air, and it does not matter where the tyres have been
      this.lost = true;
      return;
    }
    const now = strength.map((s, i) => {
      const { x, y, z, water = 0 } = tyres[i]!;
      const creek = wades(tyres[i]!);
      // out of a creek it comes where its surface is, and not from its bed
      return [origin.toLocalX(x), creek ? y + water / 1000 : y, origin.toLocalZ(z), creek && s > 0 ? s + 1 : s] as const;
    });
    if (this.lost) this.fill(now);
    this.since += dt;
    for (let left = Math.floor(this.since / STEP); left > 0; left--) {
      this.since -= STEP;
      latest.x = (latest.x + 1) % PLACES;
      latest.z = (latest.z + 1) % ROUND;
      // somewhere on the way since the last frame
      const share = Math.max(0, 1 - this.since / Math.max(dt, 1e-6));
      now.forEach(([x, y, z, s], i) => {
        const l = last[i]!;
        this.note(latest.x, i, l.x + (x - l.x) * share, l.y + (y - l.y) * share, l.z + (z - l.z) * share, s);
      });
    }
    latest.y = this.since / STEP;
    now.forEach((p, i) => last[i]!.set(...p));
    this.track.needsUpdate = true;
    rubber.forEach((_, i) => { rubber[i] = tyres[i] ? (tyres[i].width + (tyres[i].dual ?? 0)) / 2 : 0; });
    mesh.geometry.instanceCount = now.length * SOURCES * graphics.puddleSpray;
    showBodies(mesh.material, vehicle.bodies);
  }

  /** The vehicle has been put somewhere else. */
  jump(): void {
    this.lost = true;
    this.quiet = FLIES[1];
  }

  /** Writes down where a tyre was. */
  private note(k: number, tyre: number, x: number, y: number, z: number, strength: number): void {
    (this.track.image.data as Float32Array).set([x, y, z, strength], (tyre * PLACES + k) * 4);
  }

  /** As if every tyre had always stood where it is. */
  private fill(now: readonly (readonly [number, number, number, number])[]): void {
    this.lost = false;
    this.since = 0;
    now.forEach(([x, y, z], i) => {
      for (let k = 0; k < PLACES; k++) this.note(k, i, x, y, z, 0);
      this.last[i]!.set(x, y, z, 0);
    });
  }

  private shift(dx: number, dz: number): void {
    const data = this.track.image.data as Float32Array;
    for (let k = 0; k < data.length; k += 4) {
      data[k]! += dx;
      data[k + 2]! += dz;
    }
    for (const l of this.last) l.set(l.x + dx, l.y, l.z + dz, l.w);
    this.track.needsUpdate = true;
  }

  dispose(): void {
    this.unshift();
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    for (const name of ['puffs', 'torn']) (this.mesh.material.uniforms[name]!.value as THREE.Texture).dispose();
    this.mesh.material.dispose();
    this.track.dispose();
  }
}
