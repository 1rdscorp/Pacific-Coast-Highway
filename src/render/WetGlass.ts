/**
 * The windows of a cabin in the rain, for whoever sits inside: drops hit the glass, run, are blown up by the wind and wiped away.
 *
 * All windows together are one more shape, right on the glass. It is painted last of all, looks at the picture so far, and paints it again, bent and blurred by
 * the water. On the windshield there is real water, which remembers where it is (WindshieldWater.ts). On the other windows there are drops from a sheet, and
 * some that run. In dry weather, and for every camera outside of the cabin, none of this exists.
 */
import * as THREE from 'three';
import type { Conditions } from '../conditions/Conditions';
import { shower } from '../conditions/gusts';
import type { GraphicsPreset } from '../config/graphics';
import { clamp, damp, lerp } from '../core/math';
import type { CabGlass } from '../vehicles/CabGlass';
import type { Pull } from '../vehicles/glassWater';
import type { Vehicle } from '../vehicles/Vehicle';
import { Painter } from '../world/ocean/Painter';
import { dropTexture } from './dropTexture';
import type { LandView } from './LandView';
import { ONLY_MAIN_VIEW } from './layers';
import { WindshieldWater } from './WindshieldWater';
import { OUTSIDE_FRAGMENT, WET_GLASS_FRAGMENT, WET_GLASS_VERTEX } from './wetGlassShader';

/** The camera is inside while it is no further than this from the driver's eyes, metres. */
const INSIDE = 1.1;
/** The small picture of the outside is so many times smaller than the page. */
const SMALLER = 4;
/** What is no further from the eyes than the furthest corner of the glass times this is the cabin, and is not seen in drops. */
const CABIN = 1.05;
/** Seconds in which the other windows get wet and dry. */
const SIDES = { wet: 6, dry: 60 };
/** On these windows drops run down, metres per second, and in the wind they are blown back: at so many m/s as fast as they run down. */
const RUNS = { down: 0.05, wind: 9, most: 0.9 };
/** How the vehicle speeds up is evened out with this half-life, seconds: a drop does not feel every bump. */
const CALM = 0.12;
const G = 9.81;
/**
 * For so many frames after the vehicle or the settings have changed all this is painted although nobody sees it, so that its shaders are ready when it begins
 * to rain.
 */
const WARM_UP = 3;

export class WetGlass {
  private readonly outside = new Painter('Outside', {
    scenery: { value: null }, depths: { value: null }, pixel: { value: new THREE.Vector2() }, cabin: { value: new THREE.Vector2() },
  }, OUTSIDE_FRAGMENT);
  private readonly material = new THREE.ShaderMaterial({
    name: 'WetGlass', vertexShader: WET_GLASS_VERTEX, fragmentShader: WET_GLASS_FRAGMENT, side: THREE.BackSide,
    transparent: true, depthWrite: false, blending: THREE.NoBlending,
    uniforms: {
      scenery: { value: null }, depths: { value: null }, cabin: { value: new THREE.Vector2() }, outside: { value: null }, water: { value: null }, sheet: { value: null },
      pixel: { value: new THREE.Vector2() }, onto: { value: new THREE.Vector4() },
      wetness: { value: new THREE.Vector2() }, runs: { value: new THREE.Vector2(0, -1) }, ran: { value: 0 }, light: { value: new THREE.Color() },
    },
  });
  private small: THREE.WebGLRenderTarget | null = null;
  private vehicle: Vehicle | null = null;
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private water: WindshieldWater | null = null;
  /** How far the glass reaches from the driver's eyes, metres. */
  private reach = 1.5;
  private sides = 0;
  private readonly pull: { -readonly [K in keyof Pull]: Pull[K] } = { speed: 0, ahead: 0, left: 0 };
  private readonly before = new THREE.Vector3();
  private seconds = 0;
  private dt = 0;
  private rain = 0;
  /** The count of the jumps of the weather that the windows know of. */
  private jumps = -1;
  private warm = 0;

  /** `view` takes the picture so far. The sea and the road have had theirs by then, and need it no more. */
  constructor(private preset: GraphicsPreset, private readonly view: LandView) {}

  /** The player has got this vehicle. */
  carry(vehicle: Vehicle): void {
    this.empty();
    this.vehicle = vehicle;
    if (vehicle.glass) this.dress(vehicle, vehicle.glass);
  }

  /** Another quality was chosen, or the graphics card has lost everything. */
  setPreset(preset: GraphicsPreset): void {
    this.preset = preset;
    this.small?.dispose();
    this.small = null;
    if (this.vehicle) this.carry(this.vehicle);
  }

  private empty(): void {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.water?.dispose();
    this.mesh = this.water = null;
  }

  private dress(vehicle: Vehicle, { model, panes }: CabGlass): void {
    const [places, spots]: [number[], number[]] = [[], []];
    const at = new THREE.Vector3();
    const eyes = model.worldToLocal(vehicle.object.localToWorld(vehicle.views.driver.clone()));
    this.reach = 0;
    for (const pane of panes) {
      for (const p of pane.corners) {
        places.push(p.x, p.y, p.z);
        pane.onSheet(p, at);
        spots.push(at.x, at.y, pane.side === 'front' ? 0 : 1);
        if (pane.side !== 'back') this.reach = Math.max(this.reach, p.distanceTo(eyes));
      }
      if (pane.side === 'front') this.water = new WindshieldWater(pane, this.preset.glass.pixels, this.preset.glass);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    shape.setAttribute('aPane', new THREE.Float32BufferAttribute(spots, 3));
    this.mesh = new THREE.Mesh(shape, this.material);
    this.mesh.name = 'wet glass';
    this.mesh.renderOrder = 30; // after everything else
    this.mesh.layers.set(ONLY_MAIN_VIEW);
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (gl, _, camera) => this.look(gl, camera);
    model.add(this.mesh);
    this.warm = WARM_UP;
    this.jumps = -1; // its windows are as wet as if it had been in this weather for long
  }

  /** Once per frame, when the vehicle is in its place. `dt` is 0 while everything stands still. `sheltered`: it is under a bridge, where no drop falls on it. */
  follow(dt: number, { now, jumps }: Conditions, sheltered: boolean): void {
    const { vehicle, pull, before } = this;
    if (!vehicle) return;
    if (jumps !== this.jumps) this.jump(now.rain > 0);
    this.jumps = jumps;
    this.seconds += dt;
    this.dt += dt;
    this.rain = sheltered ? 0 : now.rain * shower(this.seconds);
    const { x, y, z } = vehicle.bodies[0]!.rigid.linvel();
    velocity.set(x, y, z);
    if (dt > 0) {
      const calm = damp(CALM, dt);
      push.copy(velocity).sub(before).divideScalar(dt * G).applyQuaternion(turn.copy(vehicle.object.quaternion).invert());
      if (push.lengthSq() > 9) push.set(0, 0, 0); // it has been put somewhere else
      pull.speed = lerp(pull.speed, vehicle.speed, calm);
      pull.ahead = lerp(pull.ahead, push.z, calm);
      pull.left = lerp(pull.left, push.x, calm);
      const { wet, dry } = SIDES;
      this.sides = clamp(this.sides + (this.rain > 0 ? (dt / wet) * Math.min(1, this.rain / 4) : -dt / dry), 0, 1);
      const back = Math.min(RUNS.most, RUNS.down * (Math.abs(pull.speed) / RUNS.wind) ** 2);
      const { uniforms } = this.material;
      (uniforms.runs!.value as THREE.Vector2).set(back, -RUNS.down).normalize();
      uniforms.ran!.value = (uniforms.ran!.value + Math.hypot(back, RUNS.down) * dt) % 1000;
    }
    before.copy(velocity);
  }

  /** All of a sudden it is another weather, and has been for long. */
  private jump(rains: boolean): void {
    if (!rains) this.water?.forget();
    this.sides = rains ? 1 : 0;
  }

  /** Call before the main view is painted. `light` is the brightness of the sky. */
  prepare(gl: THREE.WebGLRenderer, camera: THREE.Camera, light: THREE.Color): void {
    const { mesh, water, vehicle, warm, dt, rain, pull } = this;
    if (!mesh || !vehicle) return;
    this.dt = 0;
    eyes.copy(camera.position).sub(vehicle.object.position).applyQuaternion(turn.copy(vehicle.object.quaternion).invert());
    const inside = eyes.distanceTo(vehicle.views.driver) < INSIDE;
    const wet = rain > 0 || this.sides > 0 || (water?.wet ?? 0) > 0;
    mesh.visible = (inside && wet) || warm > 0;
    if (!mesh.visible) {
      water?.forget();
      return;
    }
    if (this.warm > 0) this.warm--;
    if (wet) water?.update(gl, Math.min(dt, 0.1), rain, pull, vehicle.glass?.wipers ?? null);
    else water?.warmUp(gl);
    const { uniforms } = this.material;
    uniforms.water!.value = water?.target.texture ?? null;
    if (water) (uniforms.onto!.value as THREE.Vector4).copy(water.onto);
    uniforms.sheet!.value = dropTexture();
    (uniforms.wetness!.value as THREE.Vector2).set(water?.wet ?? 0, this.sides);
    (uniforms.light!.value as THREE.Color).copy(light).multiplyScalar(1 / Math.PI);
  }

  /** Takes in the picture so far, when all the rest of it is finished. */
  private look(gl: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const { view, outside, material: { uniforms }, reach } = this;
    view.begin(); // what the sea and the road have looked at is an earlier state of this picture
    if (!view.capture(gl, camera)) return;
    const { landColour, landDepth, landPixel } = view.uniforms;
    const target = gl.getRenderTarget() as THREE.WebGLRenderTarget;
    const [width, height] = [target.width, target.height].map((side) => Math.max(1, Math.round(side / SMALLER))) as [number, number];
    if (this.small?.width !== width || this.small.height !== height) {
      this.small?.dispose();
      this.small = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      });
    }
    const { uniforms: from } = outside.material;
    from.scenery!.value = landColour.value;
    from.depths!.value = landDepth.value;
    (from.pixel!.value as THREE.Vector2).copy(landPixel.value);
    const reversed = gl.state.buffers.depth.getReversed();
    edge.set(0, 0, -reach * CABIN).applyMatrix4(camera.projectionMatrix);
    (from.cabin!.value as THREE.Vector2).set(reversed ? edge.z : edge.z * 0.5 + 0.5, reversed ? 1 : -1);
    outside.paint(gl, this.small);
    uniforms.scenery!.value = landColour.value;
    uniforms.depths!.value = landDepth.value;
    (uniforms.cabin!.value as THREE.Vector2).copy(from.cabin!.value as THREE.Vector2);
    uniforms.outside!.value = this.small.texture;
    (uniforms.pixel!.value as THREE.Vector2).copy(landPixel.value);
    this.material.uniformsNeedUpdate = true;
  }
}

const eyes = new THREE.Vector3();
const velocity = new THREE.Vector3();
const push = new THREE.Vector3();
const edge = new THREE.Vector3();
const turn = new THREE.Quaternion();
