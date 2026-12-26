/**
 * Water that runs off a vehicle: along the edge of the roof over the side windows, from the lower edge of the mirrors, and from the sills of the car or of the
 * trailer. A drop hangs there and grows, falls, and the wind blows it back. So one sees it best while the vehicle stands. It is one draw call for a few dozen
 * drops.
 */
import * as THREE from 'three';
import { DICE_GLSL } from '../../core/dice';
import { clamp, random } from '../../core/math';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import type { Vehicle } from '../../vehicles/Vehicle';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { LAMP_GLSL, lampUniforms } from '../light/lampShader';

/** Metres from one place to the next along an edge; how far the edge of the roof is above the glass of the side windows, and out from it. */
const EVERY = { roof: 0.11, mirror: 0.045, sill: 0.5 };
const ROOF = { up: 0.035, out: 0.035 };
const MOST = 160;
const BODIES = 2;
/** In wind of so many m/s a drop is blown back as hard as it falls. */
const WIND = 8.5;
const SKY = 1.1 / Math.PI;
/** Seconds without rain after which nothing drips any more. */
const ENDS = 50;
const WARM_UP = 3;

const vertexShader = /* glsl */ `
${LAMP_GLSL}
${DICE_GLSL}
attribute vec4 aFrom; // place on the vehicle, and which of its bodies
attribute vec3 aOwn;  // seconds from one drop to the next, where in that time it begins, and how large the drops are, metres
uniform float time, wet, back; // seconds; how much drips, 0 to 1; how hard the wind blows a drop back, m/s^2
uniform mat4 bodies[${BODIES}];
uniform vec3 light;
uniform float pixel;
varying vec2 vAt;
varying vec4 vLight;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  float every = aOwn.x / max(wet, 0.05);
  float clock = time / every + aOwn.y;
  if (dice(ivec2(int(clock), floatBitsToInt(aOwn.y))).x > 0.35 + 0.65 * wet) return;
  float since = fract(clock) * every;
  float hangs = min(0.35, 0.4 * every);
  float t = max(since - hangs, 0.0);
  mat4 body = bodies[int(aFrom.w)];
  float grown = min(1.0, since / hangs);
  vec3 pull = vec3(0.0, -9.81, 0.0) - body[2].xyz * back;
  vec3 at = (body * vec4(aFrom.xyz, 1.0)).xyz + 0.5 * pull * t * t;
  vec3 streak = pull * t * 0.022 + vec3(0.0, 0.0018, 0.0);
  if (t > 0.75) return;
  vec4 a = viewMatrix * vec4(at, 1.0), b = viewMatrix * vec4(at - streak, 1.0);
  if (a.z > -0.15 || b.z > -0.15) return;
  vec2 way = a.xy / a.z - b.xy / b.z;
  vec2 aside = length(way) > 1e-6 ? normalize(vec2(way.y, -way.x)) : vec2(1.0, 0.0);
  float wide = aOwn.z * grown;
  float seen = max(wide, 0.7 * pixel * -a.z);
  vec4 place = mix(b, a, position.y);
  place.xy += aside * position.x * seen;
  gl_Position = projectionMatrix * place;
  vAt = vec2(position.x, position.y * 2.0 - 1.0);
  vec3 from;
  vec3 lamps = lampLight(at, from);
  lamps *= lampSoft(max(lamps.r, lamps.g), 2.0) * 0.3;
  vLight = vec4(light + lamps, 0.75 * min(1.0, wide / seen) / (1.0 + 8.0 * length(streak)));
}`;
const fragmentShader = /* glsl */ `
varying vec2 vAt;
varying vec4 vLight;
void main() {
  vec2 soft = max(1.0 - vAt * vAt, 0.0); // with several samples per pixel its middle may lie beside the streak
  gl_FragColor = vec4(vLight.rgb * (0.8 + 0.35 * vAt.x), vLight.a * soft.x * min(1.0, 2.0 * soft.y));
}`;

export class Drips implements WorldPart {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly from = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly own = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly light = new THREE.Color();
  private readonly bodies = Array.from({ length: BODIES }, () => new THREE.Matrix4());
  private carried: Vehicle | null = null;
  private count = 0;
  private wet = 0;
  private warm = WARM_UP;
  /** The count of the jumps of the weather that this knows of. */
  private jumps = -1;

  constructor(private readonly ctx: WorldContext, private readonly vehicle: () => Vehicle | null) {
    const shape = new THREE.InstancedBufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    shape.setAttribute('aFrom', this.from);
    shape.setAttribute('aOwn', this.own);
    this.mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
      name: 'Drips', vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        ...lampUniforms, time: { value: 0 }, wet: { value: 0 }, back: { value: 0 }, bodies: { value: this.bodies }, light: { value: this.light }, pixel: { value: 1e-3 },
      },
    }));
    this.mesh.name = 'drips';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.layers.set(ONLY_MAIN_VIEW);
    ctx.scene.add(this.mesh);
  }

  update({ camera, dt, time }: ViewInfo): void {
    const { ctx: { conditions, atmosphere, gl }, mesh, bodies } = this;
    const { now: { rain }, jumps } = conditions;
    if (jumps !== this.jumps) this.wet = 0; // all of a sudden it is another weather, and has been for long
    this.jumps = jumps;
    this.wet = rain > 0 ? Math.max(this.wet, clamp(rain / 8, 0.15, 1)) : Math.max(0, this.wet - dt / ENDS);
    const vehicle = this.vehicle();
    mesh.visible = (this.wet > 0 && !!vehicle) || this.warm > 0;
    if (!mesh.visible) return;
    if (this.warm > 0) this.warm--;
    if (vehicle && vehicle !== this.carried) this.carry(vehicle);
    mesh.geometry.instanceCount = Math.max(1, this.wet > 0 ? this.count : 0);
    vehicle?.bodies.slice(0, BODIES).forEach(({ object }, k) => {
      object.updateMatrixWorld();
      bodies[k]!.copy(object.matrixWorld);
    });
    this.light.copy(atmosphere.skylight).multiplyScalar(SKY);
    const speed = vehicle?.speed ?? 0;
    const { uniforms } = mesh.material;
    uniforms.time!.value = time % 3600;
    uniforms.wet!.value = this.wet;
    uniforms.back!.value = 9.81 * Math.sign(speed) * (speed / WIND) ** 2;
    uniforms.pixel!.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / gl.domElement.height;
  }

  /** Looks for the edges of a vehicle from which water runs off. */
  private carry(vehicle: Vehicle): void {
    this.carried = vehicle;
    const places: number[] = [];
    const add = (p: THREE.Vector3, body = 0) => places.push(p.x, p.y, p.z, body);
    const { object, glass, bodies } = vehicle;
    object.updateWorldMatrix(true, true);
    const into = new THREE.Matrix4().copy(object.matrixWorld).invert();
    const at = new THREE.Vector3();
    for (const pane of glass?.panes ?? []) {
      if (pane.side !== 'left' && pane.side !== 'right') continue;
      const inVehicle = new THREE.Matrix4().multiplyMatrices(into, glass!.model.matrixWorld);
      for (let u = pane.low.x; u < pane.high.x; u += EVERY.roof) {
        let v = pane.high.y; // down to where the glass begins at this place: the roof is not level
        while (v > pane.low.y && !pane.has(u, v)) v -= 0.02;
        if (v > pane.low.y) add(pane.inModel(u, v + ROOF.up, pane.height(u, v) + ROOF.out, at).applyMatrix4(inVehicle));
      }
    }
    object.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !/^mirror_(left|right)/.test((part.material as THREE.Material).name)) return;
      const { min, max } = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute)
        .applyMatrix4(new THREE.Matrix4().multiplyMatrices(into, part.matrixWorld));
      for (let x = min.x; x <= max.x; x += EVERY.mirror) add(at.set(x, min.y - 0.012, (min.z + max.z) / 2 + 0.02));
    });
    bodies.slice(0, BODIES).forEach(({ middle, width, height, length }, body) => {
      const low = middle.y - height / 2 + 0.03;
      for (const side of [-1, 1]) {
        for (let z = -length * 0.44; z < length * 0.44; z += EVERY.sill) add(at.set(middle.x + side * width * 0.47, low, middle.z + z), body);
      }
      for (let x = -width * 0.42; x < width * 0.42; x += EVERY.sill / 2) add(at.set(middle.x + x, low, middle.z - length * 0.497), body);
    });
    const dice = random(3);
    const found = places.length / 4;
    this.count = Math.min(MOST, found);
    for (let k = 0; k < this.count; k++) {
      const i = Math.floor(((k + 0.5) * found) / this.count) * 4;
      this.from.setXYZW(k, places[i]!, places[i + 1]!, places[i + 2]!, places[i + 3]!);
      this.own.setXYZ(k, 0.5 + 1.6 * dice(), dice(), 0.0013 + 0.001 * dice());
    }
    this.from.needsUpdate = this.own.needsUpdate = true;
  }

  dispose(): void {
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
