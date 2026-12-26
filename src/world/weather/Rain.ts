/**
 * Falling rain around the camera: thousands of drops in a single draw call, all worked out on the graphics card (rainShader.ts). The script only says how far
 * the wind and their weight have carried them, how fast the eye moves, and where the walls of the cabin are. There are as many of them as it rains hard, so
 * rain begins and ends with single drops. Mirrors do without them, and they throw no shadow.
 */
import * as THREE from 'three';
import { gust, shower } from '../../conditions/gusts';
import { clamp, damp } from '../../core/math';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import { WALLS } from '../../vehicles/CabGlass';
import type { Vehicle } from '../../vehicles/Vehicle';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { lampUniforms } from '../light/lampShader';
import { FALLS, RAIN_FRAGMENT, RAIN_VERTEX, SHEETS_REPEAT } from './rainShader';
import { deckAbove } from './shelter';

/** Middle of the space with drops: so far ahead of the eye, as a share of its width. Behind the eye nobody sees them. And its height, as a share of its width. */
const AHEAD = 0.38;
const TALL = 0.62;
/** Width of the space with bundles, metres. */
const FAR = 58;
/** Share of the light of the whole sky that a drop throws to the eye: it shows nearly half of the sky, and some of the ground. */
const SKY = 0.92 / Math.PI;
/** Rain that counts as much as there is, mm per hour: there are as many drops as the settings for the graphics say. */
const MANY = 9;
/** The wind near the ground blows so much more in a gust, and turns by so many radians. */
const VEERS = 0.35;
/** Faster than this the camera does not move, it jumps, m/s; and its speed is evened out with this half-life, seconds. */
const JUMP = 120;
const STEADY = 0.04;
/** Under a bridge it is wet for so many metres along its edges. */
const WET_EDGE = 1.2;
/** For so many frames after the scenery has been built the rain is drawn even if there is none, so that its shader is ready when it begins. */
const WARM_UP = 3;

export class Rain implements WorldPart {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  /** For single drops and for bundles: how many there are when it rains hard, and the size of the space around the eye in which they are. */
  private readonly many: readonly [number, number];
  private readonly boxes: readonly THREE.Vector3[];
  private readonly middles = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly gone = [...FALLS, ...FALLS].map(() => new THREE.Vector3());
  private readonly falls = FALLS.map((fall) => new THREE.Vector3(0, -fall, 0));
  private readonly moves = new THREE.Vector3();
  private readonly sheets = new THREE.Vector2();
  private readonly light = new THREE.Color();
  private readonly walls = Array.from({ length: WALLS }, () => new THREE.Vector4());
  /** Where the eye was on the map. */
  private readonly before = new THREE.Vector3(Infinity, 0, 0);
  /** How far the drops of each size have come over the map, less whole boxes. */
  private readonly paths = this.gone.map(() => new THREE.Vector3());
  /** The wind of this moment over the ground, m/s to the east and to the south. */
  private readonly wind = new THREE.Vector2();
  private warm = WARM_UP;

  constructor(private readonly ctx: WorldContext, private readonly vehicle: () => Vehicle | null) {
    const { rain: { drops, reach, bundles } } = ctx.graphics;
    this.many = [drops, bundles];
    this.boxes = [reach, FAR].map((wide) => new THREE.Vector3(wide, wide * TALL, wide));
    const shape = new THREE.InstancedBufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    const { boxes, middles, gone, falls, moves, sheets, light, walls } = this;
    const uniforms = {
      ...lampUniforms, single: { value: 0 }, box: { value: boxes }, middle: { value: middles }, gone: { value: gone }, falls: { value: falls },
      eyeMoves: { value: moves }, pixel: { value: 1e-3 }, sheets: { value: sheets }, light: { value: light }, walls: { value: walls }, wallCount: { value: 0 },
    };
    this.mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
      name: 'Rain', vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.name = 'rain';
    this.mesh.frustumCulled = false; // it is always around the eye
    this.mesh.renderOrder = 12; // after dust and spray
    this.mesh.layers.set(ONLY_MAIN_VIEW);
    ctx.scene.add(this.mesh);
  }

  update({ camera, x, y, z, dt, time }: ViewInfo): void {
    const { conditions, atmosphere, gl } = this.ctx;
    const { material: { uniforms }, geometry } = this.mesh;
    const amount = Math.sqrt(clamp((conditions.now.rain * shower(time)) / MANY, 0, 1));
    this.follow(x, y, z, dt);
    const [single, bundles] = this.many.map((most) => Math.round(most * amount)) as [number, number];
    uniforms.single!.value = single;
    this.mesh.visible = single > 0 || this.warm > 0;
    geometry.instanceCount = Math.max(1, single + bundles);
    if (this.warm > 0) this.warm--;
    this.blow(dt, time);
    if (!this.mesh.visible) return;

    ahead.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.middles.forEach((middle, k) => middle.copy(camera.position).addScaledVector(ahead, this.boxes[k]!.x * AHEAD));
    uniforms.pixel!.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / gl.domElement.height;
    this.light.copy(atmosphere.skylight).multiplyScalar(SKY);
    this.putUpWalls(x, y, z);
  }

  /** How fast the eye goes over the ground. */
  private follow(x: number, y: number, z: number, dt: number): void {
    const { before, moves } = this;
    if (dt <= 0) return;
    step.set(x, y, z).sub(before).divideScalar(dt);
    if (step.lengthSq() < JUMP * JUMP) moves.lerp(step, damp(STEADY, dt));
    else moves.set(0, 0, 0);
    before.set(x, y, z);
  }

  /** The drops go on falling, and the wind carries them along. Everything is kept within one box, where numbers are exact. */
  private blow(dt: number, time: number): void {
    const { boxes, paths, gone, falls, wind, sheets, ctx: { conditions, origin } } = this;
    const strength = gust(time);
    const veer = VEERS * (gust(time * 0.7 + 50) - 1);
    const [east, south] = conditions.now.wind;
    wind.set(east * Math.cos(veer) - south * Math.sin(veer), east * Math.sin(veer) + south * Math.cos(veer)).multiplyScalar(strength);
    falls.forEach((fall, k) => fall.set(wind.x, -FALLS[k]!, wind.y));
    paths.forEach((path, k) => {
      const [box, fall] = [boxes[Math.floor(k / FALLS.length)]!, falls[k % FALLS.length]!];
      for (const axis of ['x', 'y', 'z'] as const) path[axis] = (path[axis] + fall[axis] * dt) % box[axis];
      // the paths are those on the map, and the scene has another origin
      gone[k]!.set((path.x - origin.x) % box.x, path.y, (path.z - origin.z) % box.z);
    });
    sheets.addScaledVector(wind, dt);
    sheets.set(sheets.x % SHEETS_REPEAT, sheets.y % SHEETS_REPEAT);
  }

  /** What the rain does not get into: the cabin, where it is now, or the space under a bridge while the eye is there. */
  private putUpWalls(x: number, y: number, z: number): void {
    const glass = this.vehicle()?.glass;
    const { wallCount } = this.mesh.material.uniforms;
    const deck = this.under(x, y, z);
    wallCount!.value = deck || (glass?.walls.length ?? 0);
    if (deck || !glass) return;
    glass.model.updateWorldMatrix(true, false);
    const { matrixWorld } = glass.model;
    corner.setFromMatrixPosition(matrixWorld);
    glass.walls.forEach((wall, k) => {
      step.set(wall.x, wall.y, wall.z).transformDirection(matrixWorld);
      this.walls[k]!.set(step.x, step.y, step.z, wall.w + step.dot(corner));
    });
  }

  /** Under a bridge: puts up the two edges of its deck and the deck itself, and tells how many walls that are. The wind blows a little rain in from the sides. */
  private under(x: number, y: number, z: number): number {
    const { section: { road }, origin } = this.ctx;
    const deck = deckAbove(road, x, y, z);
    if (!deck) return 0;
    const { x: mx, z: mz, tx, tz } = road.at(deck.s);
    const [nx, nz] = [-tz, tx]; // to the right
    const off = nx * origin.toLocalX(mx) + nz * origin.toLocalZ(mz);
    this.walls[0]!.set(0, 1, 0, deck.height);
    this.walls[1]!.set(nx, 0, nz, off + road.edge(deck.s, 1) - WET_EDGE);
    this.walls[2]!.set(-nx, 0, -nz, road.edge(deck.s, -1) - WET_EDGE - off);
    return 3;
  }

  dispose(): void {
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const ahead = new THREE.Vector3();
const step = new THREE.Vector3();
const corner = new THREE.Vector3();
