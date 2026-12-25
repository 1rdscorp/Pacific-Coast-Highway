/**
 * Marks that tyres leave where they slide: rubber on hard ground, shallow ruts in loose ground.
 *
 * A mark is a chain of short flat pieces. All pieces sit in one RecordRing and are drawn in one go. The last piece of
 * each mark grows with its tyre. While nothing slides there is nothing to do.
 */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { TyreContact } from '../vehicles/Vehicle';
import type { WorldContext } from '../world/context';
import { makeMarkMaterial } from './markShader';
import { RecordRing } from './RecordRing';
import { isLoose, markStrength } from './tyreRules';

/**
 * Pieces there is room for: about 2,800 m of marks, or two emergency stops of a truck on 18 locked wheels. After that the oldest make
 * way. A multiple of STRETCHES.
 */
const PIECES = 8192;
/** The ring is divided into this many stretches. Marks are only drawn when one of them is in view. */
const STRETCHES = 16;
/** Length of a finished piece, metres. A fast car makes longer ones, one in every frame. */
const PIECE = 0.35;
/** Metres over which a mark swells, because rubber has to get hot first, and over which it fades again. */
const EASE = { swell: 0.5, fade: 0.3 };
/** Weaker marks than this cannot be seen. */
const INVISIBLE = 0.02;
/** A tyre has to move this far before its mark grows, metres. */
const LEAST = 0.01;
/** Height above the contact point, metres: just enough, because the shader also nudges marks towards the camera. */
const LIFT = { hard: 0.004, loose: 0.012 };
/** Share of the tread's width that touches the ground. */
const PRINT = 0.94;
/** A mark that turns more sharply than this from one piece to the next (cosine of the angle) starts afresh. */
const SHARPEST = 0.5;
/** Where so many tyres have slid over the same ground one after the other it is as dark as it gets. A truck has up to five in line. */
const LAYERS = 2;
/** A tyre slides over the mark of another one if that is at least this far ahead of it, metres. */
const AHEAD = 0.5;

/** For so many frames after the scenery has been built, a piece without any size is drawn, so that the first real mark does not make the picture stutter. */
const WARM_UP = 3;

/** Where the four parts of a piece start; markShader.ts says what is in them. */
const [FROM, TO, SIDE_FROM, SIDE_TO, STRIDE] = [0, 4, 8, 12, 16];

/** What one tyre is drawing. Two side by side have a pen each. */
interface Pen {
  down: boolean;
  /** The piece that grows with the tyre, and the one before it: -1 if it is the first of this mark. */
  piece: number;
  before: number;
  loose: boolean;
  /** Where the tyre was the last time (map) and how fast it went. */
  x: number; y: number; z: number;
  speed: number;
  strength: number;
  /** Length of the mark up to the start of the growing piece. */
  along: number;
}

const NEW_PEN: Pen = { down: false, piece: -1, before: -1, loose: false, x: 0, y: 0, z: 0, speed: 0, strength: 0, along: 0 };

export class SkidMarks {
  readonly ring: RecordRing;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private pens: Pen[][] = [];
  /** Box around the middle line of the marks in each stretch of the ring, local coordinates. */
  private readonly boxes = Array.from({ length: STRETCHES }, () => new THREE.Box3());
  private readonly origin: FloatingOrigin;
  private readonly unshift: () => void;
  private warm = WARM_UP;

  constructor(private readonly ctx: WorldContext, pieces = PIECES) {
    this.origin = ctx.origin;
    this.ring = new RecordRing(pieces, STRIDE);
    const g = new THREE.InstancedBufferGeometry();
    // x: left and right edge, y: start and end of the piece
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aFrom', this.ring.attribute(FROM));
    g.setAttribute('aTo', this.ring.attribute(TO));
    g.setAttribute('aSideFrom', this.ring.attribute(SIDE_FROM));
    g.setAttribute('aSideTo', this.ring.attribute(SIDE_TO));
    this.mesh = new THREE.Mesh(g, makeMarkMaterial(ctx, pieces, STRETCHES));
    this.mesh.name = 'tyre marks';
    this.mesh.renderOrder = -900; // straight after the ground and the sea, before shadows, glass and dust
    this.mesh.intersectsFrustum = (view) => (this.warm > 0 && this.warm-- > 0)
      || this.boxes.some((b) => !b.isEmpty() && view.intersectsBox(around.copy(b).expandByScalar(PIECE)));
    this.show();
    ctx.scene.add(this.mesh);
    this.unshift = this.origin.events.on('shift', ({ dx, dz }) => {
      this.ring.shift(dx, dz, [FROM, TO]);
      for (const b of this.boxes) if (!b.isEmpty()) b.translate(point.set(dx, 0, dz));
    });
  }

  /** Once per frame. */
  update(tyres: readonly TyreContact[]): void {
    let busy = false;
    for (let i = 0; i < tyres.length; i++) {
      const t = tyres[i]!;
      const wanted = markStrength(t);
      const pens = (this.pens[i] ??= Array.from({ length: t.dual && t.left ? 2 : 1 }, () => ({ ...NEW_PEN })));
      for (let k = 0; k < pens.length; k++) {
        const pen = pens[k]!;
        if (!pen.down && wanted < INVISIBLE) continue;
        const one = pens.length > 1 ? oneOf(t, k ? -1 : 1) : t;
        this.draw(pen, one, wanted * this.room(pen, one));
        busy = true;
      }
    }
    if (busy) this.show();
  }

  /** The vehicle has been put somewhere else, or it is another one: ends all marks where they are. */
  lift(): void {
    for (const pen of this.pens.flat()) this.end(pen);
    this.pens = [];
    this.show();
  }

  private show(): void {
    const { ring, mesh } = this;
    ring.send();
    mesh.geometry.instanceCount = Math.max(1, ring.count); // an unused piece has no size
    if (ring.made) (mesh.material.uniforms.ring!.value as THREE.Vector2).x = (ring.made - 1) % ring.capacity;
  }

  /** Share of its rubber for which there is still room on the ground: none where the marks of others under it are dark enough. */
  private room(pen: Pen, t: TyreContact): number {
    const [dx, dz] = [t.x - pen.x, t.z - pen.z];
    const moved = Math.hypot(dx, dz);
    if (!pen.down || moved < LEAST) return 1;
    let covered = 0;
    for (const pens of this.pens) {
      for (const other of pens) {
        if (other === pen || !other.down) continue;
        const [x, z] = [other.x - t.x, other.z - t.z];
        const ahead = (x * dx + z * dz) / moved;
        if (ahead < AHEAD || ahead > other.along + PIECE) continue; // or it had not begun to slide yet when it was here
        covered += other.strength * Math.max(0, 1 - Math.abs(x * dz - z * dx) / moved / t.width);
      }
    }
    return clamp(LAYERS - covered, 0, 1);
  }

  private draw(pen: Pen, t: TyreContact, wanted: number): void {
    const loose = isLoose(t.surface);
    const moved = Math.hypot(t.x - pen.x, t.y - pen.y, t.z - pen.z);
    if (pen.down) {
      // the game never plays more than this much time in one frame, so a tyre that got further has been put there
      const furthest = 1.5 * PHYSICS.world.maxFrameSeconds * Math.max(t.speed, pen.speed) + 0.5;
      if (!t.touching || moved > furthest || loose !== pen.loose || !this.ring.has(pen.piece)) this.end(pen);
    }
    if (!pen.down) {
      if (wanted >= INVISIBLE) this.begin(pen, t, loose);
      return;
    }
    if (moved >= LEAST) {
      const ease = wanted > pen.strength ? EASE.swell : EASE.fade;
      pen.strength += (wanted - pen.strength) * (1 - Math.exp(-moved / ease));
      this.follow(pen, t);
    }
    if (wanted < INVISIBLE && (pen.strength < INVISIBLE || t.speed < LEAST)) this.end(pen);
  }

  /** Puts the pen to the ground. The mark starts from nothing. */
  private begin(pen: Pen, t: TyreContact, loose: boolean): void {
    Object.assign(pen, NEW_PEN, { down: true, loose, piece: this.newPiece() });
    remember(pen, t);
    const { data } = this.ring;
    const o = this.ring.at(pen.piece);
    data.fill(0, o, o + STRIDE);
    this.place(o + FROM, t, loose);
    this.place(o + TO, t, loose);
  }

  /** Stretches the growing piece to where the tyre is now, and starts the next one if it is long enough. */
  private follow(pen: Pen, t: TyreContact): void {
    const { data } = this.ring;
    const o = this.ring.at(pen.piece);
    this.place(o + TO, t, pen.loose);
    const dx = data[o + TO]! - data[o + FROM]!;
    const dy = data[o + TO + 1]! - data[o + FROM + 1]!;
    const dz = data[o + TO + 2]! - data[o + FROM + 2]!;
    const length = Math.max(Math.hypot(dx, dy, dz), LEAST);
    // to the right of the way it goes, in the plane of the ground
    const half = 0.5 * PRINT * t.width;
    const sx = ((dy * t.nz - dz * t.ny) * half) / length;
    const sy = ((dz * t.nx - dx * t.nz) * half) / length;
    const sz = ((dx * t.ny - dy * t.nx) * half) / length;
    const side = o + SIDE_FROM;
    if (pen.before < 0) this.ring.put(side, sx, sy, sz, pen.along);
    else if (sx * data[side]! + sy * data[side + 1]! + sz * data[side + 2]! < SHARPEST * half * half) {
      this.end(pen);
      return;
    }
    this.ring.put(o + SIDE_TO, sx, sy, sz, pen.along + length);
    data[o + TO + 3] = pen.loose ? -pen.strength : pen.strength;
    this.ring.changed(pen.piece);
    remember(pen, t);
    if (length < PIECE) return;
    pen.along += length;
    pen.before = pen.piece;
    pen.piece = this.newPiece();
    const next = this.ring.at(pen.piece);
    // it starts where the last one ends, and has no length yet
    for (const part of [FROM, TO]) data.copyWithin(next + part, o + TO, o + TO + 4);
    for (const part of [SIDE_FROM, SIDE_TO]) data.copyWithin(next + part, o + SIDE_TO, o + SIDE_TO + 4);
  }

  /** Takes the pen off the ground. The mark fades out over its last two pieces, because the very last may be tiny. */
  private end(pen: Pen): void {
    if (!pen.down) return;
    pen.down = false;
    const { ring } = this;
    const { data } = ring;
    if (!ring.has(pen.piece)) return;
    const last = ring.at(pen.piece);
    data[last + TO + 3] = 0;
    ring.changed(pen.piece);
    if (!ring.has(pen.before)) return;
    const before = ring.at(pen.before);
    const [start, joint, end] = [data[before + SIDE_FROM + 3]!, data[last + SIDE_FROM + 3]!, data[last + SIDE_TO + 3]!];
    data[before + TO + 3] = data[last + FROM + 3] = (data[before + FROM + 3]! * (end - joint)) / (end - start);
    ring.changed(pen.before);
  }

  private newPiece(): number {
    const { ring, boxes } = this;
    const piece = ring.add();
    const stretch = ring.capacity / STRETCHES;
    // what is left of the oldest stretch has faded already, see makeMarkMaterial
    if (piece % stretch === 0) boxes[(piece / stretch) % STRETCHES]!.makeEmpty();
    ring.changed(piece);
    return piece;
  }

  /** Writes where a tyre touches the ground, in local coordinates and a little higher, to place `o` of the data. */
  private place(o: number, t: TyreContact, loose: boolean): void {
    const { data, capacity } = this.ring;
    const lift = loose ? LIFT.loose : LIFT.hard;
    point.set(this.origin.toLocalX(t.x) + t.nx * lift, t.y + t.ny * lift, this.origin.toLocalZ(t.z) + t.nz * lift);
    point.toArray(data, o);
    this.boxes[Math.floor((o / STRIDE / capacity) * STRETCHES)]!.expandByPoint(point);
  }

  dispose(): void {
    this.unshift();
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material.uniforms.streaks!.value as THREE.Texture).dispose();
    this.mesh.material.dispose();
  }
}

/** The left (1) or the right (-1) tyre of a pair. The answer is only good until the next call. */
function oneOf(pair: TyreContact, side: 1 | -1): TyreContact {
  Object.assign(single, pair);
  const [aside, { x, y, z }] = [(side * pair.dual!) / 2, pair.left!];
  single.x += x * aside;
  single.y += y * aside;
  single.z += z * aside;
  return single;
}

function remember(pen: Pen, t: TyreContact): void {
  pen.x = t.x;
  pen.y = t.y;
  pen.z = t.z;
  pen.speed = t.speed;
}

const single = {} as TyreContact;
const point = new THREE.Vector3();
const around = new THREE.Box3();
