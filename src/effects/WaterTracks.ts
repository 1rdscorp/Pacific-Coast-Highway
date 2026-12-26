/**
 * Tracks that tyres leave in the film of water on a road. They press the water aside, and for some seconds, until it has closed again, the road mirrors less there.
 *
 * Like the dark marks of sliding tyres (SkidMarks.ts) they are chains of flat pieces in one RecordRing, drawn in one go. How they fade is worked out by the shader.
 */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { smoothstep } from '../core/math';
import { ONLY_MAIN_VIEW } from '../render/layers';
import type { TyreContact } from '../vehicles/Vehicle';
import { HAZE_GLSL, hazeUniforms } from '../world/atmosphere/haze';
import type { WorldContext } from '../world/context';
import { RecordRing } from './RecordRing';

/** Room for so many pieces: seven seconds of four wheels at 60 mph. */
const PIECES = 512;
/** Length of a finished piece, metres. */
const PIECE = 1.5;
/** The road is wet enough between these: from where on there is a film at all, and where it is whole. */
const FILM = [0.55, 0.95] as const;
/** Seconds until hardly anything is left of a track, in a downpour and when it does not rain any more. */
const LIFE = { rain: 3.5, after: 16 };
/** Slower wheels than this, m/s, leave none that one could see. */
const SLOWEST = 0.5;
/** Share of the light that is missing there, seen from above and at a flat angle, where a wet road mirrors most. */
const DULL = [0.12, 0.34] as const;
/** Height above the contact point, metres, and how much nearer than that they count, or the road would flicker through them. */
const LIFT = 0.004;
const NUDGE = 0.004;
/** After the road and the sea, before the dark marks. */
const AFTER_THE_ROAD = -950;
/** Frames in which something without any size is drawn, so that the first real track does not make the picture stutter. */
const WARM_UP = 3;

/** Where the four parts of a piece start: its ends with the time when the tyre was there, and from the middle to the right-hand edge at both ends with the strength. */
const [FROM, TO, SIDE_FROM, SIDE_TO, STRIDE] = [0, 4, 8, 12, 16];

const vertexShader = /* glsl */ `
${HAZE_GLSL}
attribute vec4 aFrom, aTo, aSideFrom, aSideTo;
uniform float now;  // seconds
uniform float life;
varying vec2 vTrack; // across the tread -1 to 1, and share of the light that is missing
void main() {
  vec4 middle = mix(aFrom, aTo, position.y), side = mix(aSideFrom, aSideTo, position.y);
  vec4 at = viewMatrix * vec4(middle.xyz + side.xyz * position.x, 1.0);
  gl_Position = projectionMatrix * vec4(at.xyz * ${(1 - NUDGE).toFixed(4)}, 1.0);
  vec3 ray = (vec4(at.xyz, 0.0) * viewMatrix).xyz;
  Air air = airTo(ray); // a track cannot darken the air in front of it
  float seen = air.behind.g * air.clear.g * air.bank.a;
  float flatly = 1.0 - min(1.0, 4.0 * abs(ray.y) / max(length(ray), 0.1));
  vTrack = vec2(position.x, side.w * seen * exp(-3.0 * max(now - middle.w, 0.0) / life) * mix(${DULL[0].toFixed(2)}, ${DULL[1].toFixed(2)}, flatly));
}`;

const fragmentShader = /* glsl */ `
varying vec2 vTrack;
void main() {
  gl_FragColor = vec4(vec3(1.0 - vTrack.y * (1.0 - smoothstep(0.6, 1.0, abs(vTrack.x)))), 1.0);
}`;

/** What one wheel is drawing: the piece that grows with it, -1 if there is none, and where it was the last time (map). */
interface Pen { piece: number; x: number; z: number }

export class WaterTracks {
  readonly ring = new RecordRing(PIECES, STRIDE);
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private pens: Pen[] = [];
  private time = 0;
  private newest = -Infinity;
  private warm = WARM_UP;
  private readonly unshift: () => void;

  constructor(private readonly ctx: WorldContext) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    for (const [name, part] of [['aFrom', FROM], ['aTo', TO], ['aSideFrom', SIDE_FROM], ['aSideTo', SIDE_TO]] as const) g.setAttribute(name, this.ring.attribute(part));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'WaterTracks', vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { ...hazeUniforms, now: { value: 0 }, life: { value: LIFE.rain } },
    }));
    this.mesh.name = 'tracks in the water';
    this.mesh.renderOrder = AFTER_THE_ROAD;
    // three.js asks this only when it paints: then the frames count in which the shader gets ready
    this.mesh.intersectsFrustum = () => (this.warm > 0 && this.warm-- > 0) || this.fresh;
    this.mesh.layers.set(ONLY_MAIN_VIEW);
    ctx.scene.add(this.mesh);
    this.show();
    this.unshift = ctx.origin.events.on('shift', ({ dx, dz }) => this.ring.shift(dx, dz, [FROM, TO]));
  }

  /** Once per frame. */
  update(tyres: readonly TyreContact[], dt: number): void {
    const { wet, raining } = this.ctx.conditions;
    this.time += dt;
    const film = smoothstep(...FILM, wet);
    const { uniforms } = this.mesh.material;
    uniforms.now!.value = this.time;
    uniforms.life!.value = LIFE.after + (LIFE.rain - LIFE.after) * Math.min(1, 1.5 * raining);
    // the wheels in front roll where those behind them roll soon after; of a long vehicle the first ones show in bends
    const rolling = tyres.length > 4 ? [...tyres.slice(0, 2), ...tyres.slice(-2)] : tyres.slice(-2);
    rolling.forEach((t, k) => {
      const pen = (this.pens[k] ??= { piece: -1, x: 0, z: 0 });
      if (film > 0 && t.touching && t.speed > SLOWEST && (t.surface === 'asphalt' || t.surface === 'concrete')) this.draw(pen, t, film);
      else pen.piece = -1;
    });
    this.show();
  }

  /** The vehicle has been put somewhere else, or it is another one. */
  lift(): void {
    this.pens = [];
  }

  private show(): void {
    this.ring.send();
    this.mesh.geometry.instanceCount = Math.max(1, this.ring.count);
  }

  /** True while there may be anything to see. */
  get fresh(): boolean {
    return this.time - this.newest < LIFE.after;
  }

  private draw(pen: Pen, t: TyreContact, film: number): void {
    const { ring } = this;
    const [dx, dz] = [t.x - pen.x, t.z - pen.z];
    const moved = Math.hypot(dx, dz);
    // nothing gets further than this in one frame, so it has been put there
    if (pen.piece >= 0 && (moved > 1.5 * PHYSICS.world.maxFrameSeconds * t.speed + 0.5 || !ring.has(pen.piece))) pen.piece = -1;
    if (pen.piece < 0) {
      pen.piece = ring.add();
      const o = ring.at(pen.piece);
      ring.data.fill(0, o, o + STRIDE);
      this.place(o + FROM, t);
      this.place(o + TO, t);
    } else if (moved > 0.01) {
      const o = ring.at(pen.piece);
      const { data } = ring;
      this.place(o + TO, t);
      const [ax, az] = [data[o + TO]! - data[o + FROM]!, data[o + TO + 2]! - data[o + FROM + 2]!];
      const length = Math.max(Math.hypot(ax, az), 0.01);
      const half = (t.width + (t.dual ?? 0)) / 2 / length;
      const side = [-az * half, (az * t.nx - ax * t.nz) * half, ax * half] as const; // to the right of the way it goes, along the ground
      if (!data[o + SIDE_FROM] && !data[o + SIDE_FROM + 2]) ring.put(o + SIDE_FROM, ...side, 0); // it begins from nothing
      ring.put(o + SIDE_TO, ...side, film);
      ring.changed(pen.piece);
      this.newest = this.time;
      if (length > PIECE) {
        pen.piece = ring.add();
        const next = ring.at(pen.piece);
        for (const part of [FROM, TO]) data.copyWithin(next + part, o + TO, o + TO + 4);
        for (const part of [SIDE_FROM, SIDE_TO]) data.copyWithin(next + part, o + SIDE_TO, o + SIDE_TO + 4);
        ring.changed(pen.piece);
      }
    }
    pen.x = t.x;
    pen.z = t.z;
  }

  private place(o: number, t: TyreContact): void {
    const { origin } = this.ctx;
    this.ring.put(o, origin.toLocalX(t.x) + t.nx * LIFT, t.y + t.ny * LIFT, origin.toLocalZ(t.z) + t.nz * LIFT, this.time);
  }

  dispose(): void {
    this.unshift();
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
