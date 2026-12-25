/**
 * The lines between tractor and trailer: a red hose with the air supply, a blue one for the brakes and the black cable for the
 * lamps. They hang in a bow behind the cab, and their coils are pulled out when the trailer turns. Before the tractor drives away
 * they are taken off the trailer and hung up on the back of the cab.
 *
 * Nothing is simulated. The way of a line follows from where its ends are right now: a smooth curve from the cab over a point in
 * the middle to the trailer. That point is pulled round the corner of the trailer when the corner gets in the way.
 * docs/MODELS.md tells how a model says where the lines are fixed.
 */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';
import { CoiledHose, STRAIGHT, type HoseLook } from './CoiledHose';

const { truck: TRUCK, trailer: VAN } = PHYSICS;
/** The back wall of the sleeper, metres ahead of the kingpin. */
const WALL = TRUCK.wheelbase - TRUCK.fifthWheel.ahead - TRUCK.bodywork.cabBack;
/** Where the cable starts and ends if the models have no empty objects called lines_cab and lines_trailer: left, up, ahead of the kingpin. */
const CAB = new THREE.Vector3(0.3, 1.8, WALL);
const NOSE = new THREE.Vector3(0.6, 1.61, VAN.kingpin + 0.075);
/** The hoses are fixed this far to the left and right of the cable, wherever that is. */
const APART = 0.125;

interface LineLook extends HoseLook {
  /** To the left of the cable (1), to the right (-1), or the cable itself (0). */
  aside: number;
  /** How far the middle hangs down when the trailer is straight behind the tractor, metres. */
  sag: number;
  /** On a cab without an object called lines_hook: where the end is hung up, left of and above where the line comes out, and how far it then hangs down. */
  hook: [left: number, up: number];
  hangs: number;
}

const LINES: readonly LineLook[] = [
  { colour: 0xa81a16, aside: 1, thick: 0.007, loop: 0.047, turns: 14, sag: 0.25, hook: [0.21, 0], hangs: 0.5 },
  { colour: 0x141517, aside: 0, thick: 0.0085, loop: 0.052, turns: 11, sag: 0.33, hook: [0, -0.46], hangs: 0.22 },
  { colour: 0x17489c, aside: -1, thick: 0.007, loop: 0.047, turns: 14, sag: 0.29, hook: [-0.21, 0], hangs: 0.5 },
];
/** How far they hang down between lines_cab and lines_hook, metres. */
const HANGS = 0.26;
/** Pulled tight they would lie in one another, so they then keep this far apart, one above the other, metres. */
const TIERS = 0.075;

/** The lines leave cab and trailer straight away from the wall and this much downwards. */
const DOWN = 0.4;
/** Between two ends this near each other a line hangs as low as `sag` says; when they are that far apart it is nearly straight. Metres. */
const NEAR = 1.15;
const FAR = 2.9;
/** Space between a coil and a wall, metres. */
const SPARE = 0.014;
/** With less movement than this the lines are left as they are, metres. */
const STILL = 0.0004;
/** Points along the way of a line. */
const POINTS = 25;

export class AirLines {
  readonly object = new THREE.Group();
  readonly hoses = LINES.map((look) => new CoiledHose(look, POINTS));
  private readonly walls: Walls;
  /** Where the cable is fixed on the cab, on the trailer, and on the cab again when there is no trailer. */
  private readonly cab: THREE.Vector3;
  private readonly nose: THREE.Vector3;
  private readonly hook: THREE.Vector3 | null;
  /** Where the end on the trailer was and which way it looked when the lines were last laid. */
  private readonly was = { end: new THREE.Vector3(NaN), way: new THREE.Vector3(), hooked: -1 };

  /** Both models stand with their kingpin over the origin, as docs/MODELS.md asks for. */
  constructor(tractor: THREE.Object3D, trailer: THREE.Object3D) {
    this.object.name = 'air lines';
    this.walls = new Walls(tractor, trailer);
    const cab = find(tractor, 'lines_cab');
    this.cab = cab ?? CAB;
    this.nose = find(trailer, 'lines_trailer') ?? NOSE;
    this.hook = find(tractor, 'lines_hook');
    for (const { mesh } of this.hoses) {
      // it never gets out of this ball, so there is no need to measure it again and again
      mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 1), 3.5);
      this.object.add(mesh);
    }
    if (!cab) this.object.add(holder());
    tractor.add(this.object);
  }

  /** Before each frame, once both models are in their places. `hooked` is 1 on the trailer, 0 on the cab, and in between on the way. */
  present(hooked: number): void {
    const { walls, was } = this;
    walls.coupled = hooked > 0;
    if (walls.coupled) {
      walls.measure();
      end.copy(this.nose).applyMatrix4(walls.toTractor);
      ahead.set(0, 0, 1).transformDirection(walls.toTractor);
    } else {
      end.copy(this.cab);
      ahead.set(0, 0, -1);
    }
    if (was.hooked === hooked && was.end.distanceTo(end) < STILL && was.way.distanceTo(ahead) < STILL) return;
    was.hooked = hooked;
    was.end.copy(end);
    was.way.copy(ahead);
    LINES.forEach((look, k) => this.hoses[k]!.follow(this.lay(look, hooked * hooked * (3 - 2 * hooked))));
  }

  /** The way of one line, from the cab to where its end is. `on` is 1 when that is on the trailer. */
  private lay({ aside, sag, hook, hangs, loop, thick }: LineLook, on: number): THREE.Vector3[] {
    const { walls, cab, hook: rack } = this;
    from.set(cab.x + aside * APART, cab.y, cab.z);
    out.set(0, -DOWN, -1).normalize();
    if (rack) to.set(rack.x + aside * APART, rack.y, rack.z);
    else to.set(from.x + hook[0], from.y + hook[1], from.z);
    into.copy(out);
    if (on > 0) {
      end.set(this.nose.x + aside * APART, this.nose.y, this.nose.z).applyMatrix4(walls.toTractor);
      to.lerp(end, on);
      to.z -= 0.6 * on * (1 - on); // clear of the wall while it is carried over
      into.lerp(ahead.set(0, -DOWN, 1).normalize().transformDirection(walls.toTractor), on).normalize();
    }
    a.copy(from).addScaledVector(out, 0.15);
    b.copy(to).addScaledVector(into, 0.15);
    middle.addVectors(a, b).multiplyScalar(0.5);
    const loose = clamp((FAR - from.distanceTo(to)) / (FAR - NEAR), 0, 1);
    middle.y -= lerp(rack ? HANGS : hangs, sag * loose * loose + 0.03 - aside * TIERS * (1 - loose), on);
    const clear = loop + thick + SPARE;
    walls.round(a, b, middle, clear);
    over.subVectors(b, a);
    over.y *= lerp(1, 0.5, on);
    over.normalize();
    const [one, two] = [from.distanceTo(middle), middle.distanceTo(to)];
    points.forEach((p, k) => {
      const t = k / (POINTS - 1);
      if (t < 0.5) arc(from, out, one, middle, over, t * 2, p);
      else arc(middle, over, two, to, into, t * 2 - 1, p, -1);
      walls.keepOut(p, clear * Math.min(1, Math.min(t, 1 - t) / STRAIGHT));
    });
    return points;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

/** The back of the cab and the front of the trailer, seen from the tractor. */
class Walls {
  /** From the trailer's directions to the tractor's, and back. */
  readonly toTractor = new THREE.Matrix4();
  private readonly toTrailer = new THREE.Matrix4();
  /** The trailer is there. */
  coupled = true;

  constructor(private readonly tractor: THREE.Object3D, private readonly trailer: THREE.Object3D) {}

  measure(): void {
    this.tractor.updateWorldMatrix(true, false);
    this.trailer.updateWorldMatrix(true, false);
    this.toTrailer.copy(this.trailer.matrixWorld).invert().multiply(this.tractor.matrixWorld);
    this.toTractor.copy(this.toTrailer).invert();
  }

  /** Moves a point out of the wall and the trailer, until it is `clear` metres away from them. */
  keepOut(p: THREE.Vector3, clear: number): void {
    p.z = Math.min(p.z, WALL - clear);
    if (!this.coupled) return;
    local.copy(p).applyMatrix4(this.toTrailer);
    const deep = VAN.kingpin + clear - local.z;
    const beside = VAN.size.width / 2 + clear - Math.abs(local.x);
    if (deep <= 0 || beside <= 0 || local.y < VAN.floor - clear) return;
    if (deep < beside) local.z += deep;
    else local.x += beside * (local.x < 0 ? -1 : 1);
    p.copy(local).applyMatrix4(this.toTractor);
  }

  /**
   * Pulls the middle of a line to the corner of the trailer if the straight way from `a` to `b` leads through it. How far depends
   * on how much is in the way, so that the line does not jump there.
   */
  round(a: THREE.Vector3, b: THREE.Vector3, middle: THREE.Vector3, clear: number): void {
    if (!this.coupled) return;
    const front = VAN.kingpin + clear;
    p1.copy(a).applyMatrix4(this.toTrailer);
    p2.copy(b).applyMatrix4(this.toTrailer);
    if (p1.z >= front) return;
    const across = lerp(p1.x, p2.x, clamp((front - p1.z) / Math.max(1e-3, p2.z - p1.z), 0, 1));
    const side = p1.x < 0 ? -1 : 1;
    const corner = VAN.size.width / 2 + clear;
    const pull = clamp((corner - across * side) / 0.6, 0, 1);
    local.copy(middle).applyMatrix4(this.toTrailer);
    local.x = lerp(local.x, side * corner, pull);
    local.z = lerp(local.z, front, pull);
    middle.copy(local).applyMatrix4(this.toTractor);
  }
}

/** Where an empty object of a model is, in the model's own directions. */
function find(model: THREE.Object3D, name: string): THREE.Vector3 | null {
  const mark = model.getObjectByName(name);
  if (!mark) return null;
  mark.updateWorldMatrix(true, false);
  return model.worldToLocal(mark.getWorldPosition(new THREE.Vector3()));
}

/** A steel plate on the back of a cab that has nothing to hold the lines: they come out of it, and their ends are hung up there. */
function holder(): THREE.Mesh {
  const [wide, high, thick] = [0.72, 0.13, 0.014];
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(wide, high, thick), new THREE.MeshStandardMaterial({ color: 0x9a9ea1, roughness: 0.55, metalness: 0.2 }));
  mesh.position.set(CAB.x, CAB.y - 0.01, CAB.z - thick / 2 + 0.002);
  mesh.receiveShadow = true;
  return mesh;
}

/** A place a share t of the way from p to q on a curve that leaves p along u and arrives at q along v, or against it (-1). `size` is how wide it swings. */
function arc(p: THREE.Vector3, u: THREE.Vector3, size: number, q: THREE.Vector3, v: THREE.Vector3, t: number, place: THREE.Vector3, sign = 1): void {
  const [t2, t3] = [t * t, t * t * t];
  place.set(0, 0, 0).addScaledVector(p, 2 * t3 - 3 * t2 + 1).addScaledVector(u, (t3 - 2 * t2 + t) * size)
    .addScaledVector(q, 3 * t2 - 2 * t3).addScaledVector(v, (t3 - t2) * size * sign);
}

const points = Array.from({ length: POINTS }, () => new THREE.Vector3());
const end = new THREE.Vector3();
const ahead = new THREE.Vector3();
const from = new THREE.Vector3();
const out = new THREE.Vector3();
const to = new THREE.Vector3();
const into = new THREE.Vector3();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const middle = new THREE.Vector3();
const over = new THREE.Vector3();
const local = new THREE.Vector3();
const p1 = new THREE.Vector3();
const p2 = new THREE.Vector3();
