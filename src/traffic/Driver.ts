/** A vehicle of the traffic with somebody at the wheel: what it is, where it is, and what its driver is up to. What the driver decides stands in think.ts, and how the vehicle moves in move.ts. */
import { PHYSICS } from '../config/physics';
import { MANNERS, TRAFFIC, type Manner } from '../config/traffic';
import type { TrafficModelId } from '../config/trafficModels';
import { Driven } from './Driven';
import type { Blocker } from './Blocker';
import { MIDDLE, type Lane } from './Lane';
import { Memory, type Leader } from './Memory';
import type { Person } from './person';
import type { Pullout } from './Pullouts';
import { Rig } from './Rig';
import type { SideRoad } from './SideRoads';
import type { Track } from './Track';

/**
 * What a driver is up to: driving along; easing into a pullout; standing there; waiting for a gap to get out of it; pulling out onto the road; driving around something that stands in the lane; turning off
 * into a side road; coming out of one; and backing up a little to be able to get around something.
 */
export type Task = 'drive' | 'pullOver' | 'stand' | 'wait' | 'join' | 'round' | 'turnOff' | 'comeOut' | 'back';

/** Motorcycles that ride beside each other in one lane are in each other's way all the same: nobody passes closer to one than this from its middle, metres. */
const SLIMMEST = 0.8;
/** What is longer than this needs more room for everything, metres. */
export const LONG = 7;

export class Driver extends Driven {
  readonly pulledBy = null;
  readonly memory = new Memory();
  /** From the front bumper to the rear one, or to the end of the trailer, metres. */
  readonly long: number;
  /** From the front bumper to the front axle. */
  readonly nose: number;
  /** Half of what it takes from the lane, metres. */
  readonly half: number;
  readonly mass: number;
  /** Watts at the wheels, the force of the air at 1 m/s, newtons, and the hardest that it brakes on a dry road, m/s^2. */
  readonly power: number;
  readonly drag: number;
  readonly most: number;
  /** How far its tail comes inwards in a bend, metres for a curvature of 1 per metre: its rear wheels and those of a trailer cut the corner. */
  readonly sweep: number;
  /** And how far the outer corner of its nose swings out there. */
  readonly swings: number;
  readonly rig: Rig;

  /** Metres of its front bumper along the lane, and of its front axle to the right of the centreline; and how fast it moves sideways, m/s. */
  x = 0;
  y = MIDDLE;
  drift = 0;
  /** How sharply it turns, 1 / metres to the right, and by how many metres it has driven further round a corner than along the lane. */
  curve = 0;
  lag = 0;
  /** The same for its last axle, which follows the first one like the end of a stick of `trails` metres. */
  tail = MIDDLE;
  readonly trails: number;
  /** How fast it moved sideways a tick ago, and how its body moves on the springs, radians per second. */
  drifted = 0;
  rolling = 0;
  pitching = 0;
  /** How its speed changes, and what its driver wants of it, m/s^2. */
  accel = 0;
  want = 0;
  /** Where in the lane its driver wants to be. */
  place = MIDDLE;
  task: Task = 'drive';
  /** Seconds since it has begun with that, and since it has come to a stop. */
  busy = 0;
  stood = 0;
  /** Seconds since it has got any further, and where that was. Creeping up a little does not count, as it does for `stood`. */
  stuck = 0;
  mark = 0;
  /** It is about to go there, metres to the right of the centreline, and others have to keep that free. Its own place while it is about nothing. */
  claims = MIDDLE;
  /** The way sideways to there: from where, over so many metres of road from a place on it. Without one it keeps to its place in the lane. */
  shifting = false;
  shiftFrom = 0;
  shiftTo = 0;
  shiftStart = 0;
  shiftLength = 1;
  /** At this place it has to go so slowly, and there it has to stop. Infinite where nothing is planned. */
  slowAt = Infinity;
  slowTo = 0;
  stopAt = Infinity;
  /** The one in front, or whatever else is in the way: how far to it, and whether it comes towards us. */
  leader: Leader | null = null;
  gap = Infinity;
  meets = false;
  /** The next thing that stands in the lane, whoever is between: one sees that from afar. */
  thing: Blocker | null = null;
  toThing = Infinity;
  /** The pullout that it is in, or on the way into, and where in it it stands or will stand: along the lane, and to the right of the centreline. */
  pullout: Pullout | null = null;
  standsAt = 0;
  standsBeside = 0;
  /** Seconds that it will still stand there, and whether its driver gets out meanwhile. */
  stays = 0;
  getsOut = false;
  /** The last pullout at which its driver has thought about a stop, and seconds until he looks for one again. */
  asked: Pullout | null = null;
  looksIn = 0;
  /** The side road into which it turns, or out of which it comes, and its way through the junction; and the last one at which its driver has thought about that. */
  sideRoad: SideRoad | null = null;
  track: Track | null = null;
  passedBy: SideRoad | null = null;
  /** By so many metres to the right of the middle of the lane it was when it began to turn off. On the way round the corner that difference fades (Track.ts). */
  strays = 0;
  /** After a bump its driver looks for a place to stop, for so many seconds still. Above 0 also while he stands there. */
  bumped = 0;
  /** What it is driving around. */
  passes: Blocker | null = null;
  passTo = 0;
  /** It has a way past the thing ahead and does not stop for it, only slow down; and how long it had been stuck before it set off, seconds: its driver does not become patient again on the way there. */
  comes = false;
  tired = 0;
  /** It stops to let the player into the lane, or stands there for that. */
  lets = false;
  /** It backs up by so many metres, to there. */
  gives = 0;
  backTo = 0;
  /** Which one it is in a queue behind something that stands there, counted from 1, or 0. */
  inQueue = 0;
  /** Motorcycles that ride together keep to the left and to the right third of the lane in turns, metres from its middle. */
  flank = 0;
  /** Slow waves, each around 0: of its speed, of the gap that it keeps, and of its place in the lane. */
  speedWave = 0;
  gapWave = 0;
  sideWave = 0;
  /** Seconds since it has been moved on last, for as long as nobody sees it. */
  waited = 0;
  /** Seconds until its driver thinks again, and for how long the horn still sounds and the high beams are flashed. */
  thinks = 0;
  honks = -Infinity;
  flashes = 0;
  /** Seconds since headlights have been needed, and since nobody has been there whom high beams would blind. */
  lampsFor = 0;
  aloneFor = 0;
  /** Somebody comes towards it with high beams on. */
  blinded = false;
  /** Where its turn signals are between two flashes, 0 to 1. */
  beat = 0;
  /** Its gear, counted from 0, and seconds until the next one has taken hold. */
  gear = 0;
  changes = 0;
  /** It stands with the engine running: somebody is about to leave. */
  starts = false;
  /** It can be seen, but is too far away by now; and how far it is from the camera, metres. */
  shown = false;
  leaves = false;
  away = Infinity;
  /** It comes along with those who have the same number. */
  party = 0;

  constructor(model: TrafficModelId, paint: number, plate: number, readonly me: Person, readonly lane: Lane, readonly trailer: Trailer | null = null) {
    super(model, paint, plate);
    const { mass, power, drag, most } = PHYSICS.traffic.vehicles[model];
    this.most = most;
    this.power = power * 1000;
    const { axles, ahead, length, width, hitch } = this.kind;
    const base = axles[0]! - axles[axles.length - 1]!;
    this.nose = ahead - axles[0]!;
    this.swings = this.nose * (base + this.nose / 2);
    this.half = Math.max(SLIMMEST, width / 2);
    if (trailer) {
      const its = trailer.kind;
      const load = PHYSICS.traffic.vehicles[trailer.model];
      this.long = ahead - hitch!.z + its.hitch!.z + its.length - its.ahead;
      this.half = Math.max(this.half, its.width / 2);
      this.mass = mass + load.mass;
      this.drag = drag + load.drag;
      this.sweep = (base * base + its.hitch!.z ** 2) / 2;
      this.trails = base + its.hitch!.z;
      trailer.pulledBy = this;
    } else {
      this.long = length;
      this.mass = mass;
      this.drag = drag;
      this.sweep = (base * base) / 2;
      this.trails = base;
    }
    this.rig = new Rig(this);
  }

  get way(): 1 | -1 { return this.lane.way; }
  /** Where its end is along the lane. Round a corner that is less far than it has driven. */
  get rear(): number { return this.x - this.lag - this.long; }
  /** What it takes from the road from side to side, now and in a moment, metres to the right of the centreline. */
  get left(): number { return Math.min(this.y, this.tail, this.claims) - this.half; }
  get right(): number { return Math.max(this.y, this.tail, this.claims) + this.half; }
  /** The same for its innermost corner, which is its tail in a bend to the left. */
  get reach(): number { return this.y - this.half + Math.min(0, this.lane.bend(this.x) * this.sweep); }
  /** So much more room than usual it leaves to something that stands in its lane, to be able to swing out around it. */
  get swing(): number {
    const { car, long, motorcycle } = TRAFFIC.blocked.swing;
    return this.kind.drives === 'motorcycle' ? motorcycle : this.long > LONG ? long : car;
  }
  get manner(): Manner { return MANNERS[this.kind.drives!]; }

  /** Begins with something else. */
  begin(task: Task): void {
    this.task = task;
    this.busy = 0;
    this.stopAt = Infinity;
    this.lets = false;
  }

  /** Goes sideways to there within so many metres of road, and lets nobody else in. */
  shift(to: number, length: number): void {
    this.shifting = true;
    this.shiftFrom = this.y;
    this.shiftTo = this.claims = to;
    this.shiftStart = this.x;
    this.shiftLength = length;
  }

  /** It has come along like this for long. */
  settle(): void {
    this.accel = this.want = this.stuck = 0;
    this.mark = this.x;
    this.claims = this.place = this.tail = this.y;
    this.drift = this.drifted = 0;
    this.memory.settle(this);
  }
}

/** A trailer: it only follows. */
export class Trailer extends Driven {
  override occupied = false;
  /** Whoever pulls it takes it along when it is made. */
  pulledBy: Driver = null!;

  get way(): 1 | -1 { return this.pulledBy.way; }
}
