/**
 * The winch in the front bumper: a hook that goes to a tree, a boulder or a post, and a cable that pulls the vehicle towards it.
 *
 * The cable is a stiff spring that can only pull. Its force is worked out in the small steps in which Chassis.ts works out the tyres, so the two never drive each other up. The motor of the drum is as slow
 * as a real one, and the slower the harder it has to pull; where it can do no more it stands still, and where somebody tears at the cable the drum slips.
 *
 * A vehicle that lies on its side or roof is pulled back onto its wheels as people do it: the cable is led from the bumper over an edge of the frame, in the middle of the vehicle, and from there to
 * something on the side to which the wheels shall come down. Once it has turned from the roof to the side, it is led over the other edge, which is the upper one then. Where nothing stands on that side, or
 * so near that there would be no cable left to pull in, a stake is driven into the ground.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { PHYSICS } from '../../config/physics';
import { clamp, M_TO_FT } from '../../core/math';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { axles, type CarNumbers } from '../carSpec';
import type { Chassis } from '../parts/Chassis';
import { table } from '../parts/Engine';
import type { Noise, OffroadDash, VehicleContext, WinchAnchor } from '../Vehicle';
import { CableLine, type Point } from './CableLine';
import { driveIn, findAnchor } from './findAnchor';

const { winch: N } = PHYSICS;
/** What the motor pulls with at most on the first layer, newtons. */
const MOST = N.speed[N.speed.length - 1]![0];
/** It needs so many seconds to get going, and to stop. Within this share above its most it comes to a standstill. */
const STARTS = 0.2;
const STALLS = 0.06;
/** With less slack than this the cable is as good as taut, metres. */
const TAUT = 0.2;
/** Standing still against the load for so many seconds it is worth a word. */
const IN_VAIN = 1.5;
/** Below the first height of its own "up" a vehicle lies on its side or roof, and above the second one it comes down on its wheels by itself. */
const LIES = 0.4;
/** To turn it over takes up to so much cable, metres, from its side and from its roof: what is nearer is of no use then. */
const TURNS = { side: 3.5, roof: 6 } as const;
const STANDS = 0.75;
/** It lies on its side as soon as its left is turned so far up or down, and on its roof when it is less than that again, 0 to 1. */
const ON_SIDE = [0.45, 0.6] as const;
/** Whoever hooks it on again before he has got this far means: not that one, another one. Metres. */
const SAME_PLACE = 1.5;
const CALLED: Record<WinchAnchor['what'], string> = { tree: 'a tree', boulder: 'a boulder', post: 'the winch post', stake: 'a stake in the ground' };
/** A cable that holds the vehicle back pulls at least as hard as this, newtons. */
const HOLDS = 2000;

export class Winch {
  readonly dash: OffroadDash['winch'] = { hooked: false, feet: 0, turns: null, load: 0 };
  /** What the hook is on, or null. */
  anchor: WinchAnchor | null = null;
  /** Pull in the cable, newtons. */
  pull = 0;
  /** Cable between drum and hook, metres, and how much longer than that its way is. Below 0 it hangs slack. */
  out = 0;
  stretch = 0;
  readonly line: CableLine;
  /** Cable that comes in, m/s. */
  private reels = 0;
  private turning = 0;
  private vain = 0;
  /** It has been told that the hook is at the bumper. */
  private there = false;
  /** Somebody has torn at it harder than the brake of the drum holds, in this tick. */
  private slips = false;
  /** What it has been hooked on to at this place already, so that the next time it takes another one. */
  private readonly tried: WinchAnchor[] = [];
  private readonly place: Point = { x: Infinity, y: 0, z: 0 };
  /** Where the cable leaves the bumper, and where it leaves the vehicle: there as well, or at the edge of the frame over which it is led. In the frame of the body. */
  readonly mouth: Vector3;
  readonly edge = new Vector3();
  /** It is there to put the vehicle back onto its wheels. */
  rights = false;
  private onSide = false;
  /** That place from the centre of mass in the directions of the world, and on the map. */
  private readonly lever = new Vector3();
  private readonly from: Point = { x: 0, y: 0, z: 0 };
  /** The way of the cable from there, one metre long. */
  private readonly way = new Vector3();

  constructor(
    private readonly physics: PhysicsWorld, private readonly body: RAPIER.RigidBody, private readonly ctx: VehicleContext, private readonly n: CarNumbers, private readonly chassis: Chassis,
    private readonly noises: { what: Noise; strength: number }[],
  ) {
    const { up, ahead } = n.offroad!.fairlead;
    this.mouth = new Vector3(0, up - n.centerOfMassHeight, axles(n).middle + ahead);
    this.line = new CableLine(physics, ctx.ground, body);
  }

  /** Hooks it onto the best thing ahead that holds, or lets go. Returns what the player is told. */
  hook(speed: number): string {
    if (this.anchor) {
      this.noises.push({ what: 'hook', strength: 0.5 });
      this.letGo();
      return 'The winch is off';
    }
    if (Math.abs(speed) > N.hooksBelow) return 'Stop first, then hook on the winch: {winch}';
    const { from, tried, place } = this;
    this.rights = this.lies();
    this.begin();
    if (Math.hypot(from.x - place.x, from.z - place.z) > SAME_PLACE) tried.length = 0;
    Object.assign(place, from);
    let found = this.choose();
    if (!found && tried.length) { // he has seen them all
      tried.length = 0;
      found = this.choose();
    }
    if (!found) return this.rights ? 'Nothing here holds a winch that could pull it back onto its wheels' : `Nothing to hook on to within ${Math.round((N.reach[1] * M_TO_FT) / 10) * 10} ft ahead`;
    if (this.rights) this.lead(found);
    tried.push(found);
    this.anchor = found;
    this.line.lay(from, found);
    this.out = Math.min(N.rope, this.line.length - this.bound);
    this.stretch = this.pull = this.reels = this.turning = this.vain = 0;
    this.there = false;
    this.noises.push({ what: 'hook', strength: 1 });
    this.show(null);
    return `Hooked on to ${CALLED[found.what]}, ${Math.round(this.out * M_TO_FT)} ft. Hold {cableIn} to pull ${this.rights ? 'it back onto its wheels' : 'in'}.`;
  }

  /** It lies on its side or roof. One that hangs in the cable half way up does so as well, and falls back as soon as it is let go. */
  private lies(): boolean {
    return up.set(0, 1, 0).applyQuaternion(turn.copy(this.body.rotation())).y < (this.rights ? STANDS : LIES);
  }

  /** Where the way of the cable begins for whoever looks for something: at the bumper, and if it lies on its side or roof in the middle of the frame, because it is led over that. */
  private begin(): void {
    this.edge.copy(this.mouth);
    if (this.rights) this.edge.z = 0;
    this.look();
  }

  /** Leads the cable over the edge of the frame that gives it the longest lever: on the roof the one on the side of the anchor, on its side the upper one. Tells whether that is another one than before. */
  private lead({ x, z }: WinchAnchor): boolean {
    const { edge, from, n, body } = this;
    left.set(1, 0, 0).applyQuaternion(turn.copy(body.rotation()));
    this.onSide = Math.abs(left.y) > ON_SIDE[this.onSide ? 0 : 1];
    const before = edge.x;
    const side = Math.sign(this.onSide ? left.y : left.x * (x - from.x) + left.z * (z - from.z));
    edge.set((side * n.size.width * N.turnsOver.edge) / 2, n.groundClearance - n.centerOfMassHeight, 0);
    this.look();
    return edge.x !== before;
  }

  letGo(): void {
    this.anchor = null;
    this.out = this.stretch = this.pull = this.reels = this.turning = 0;
    this.show(null);
  }

  /** From the middle of the anchor to the hook, metres: the strap. */
  get bound(): number {
    return (this.anchor?.radius ?? 0) + N.strap;
  }

  /** It pulls in, or holds the vehicle while it lets cable out: then no brake may be in its way. */
  get moves(): boolean {
    return this.dash.turns === 'in' || (this.dash.turns === 'out' && this.stretch > -TAUT);
  }

  /** Nobody turns the drum, and the cable is what holds the vehicle back: it pulls against the way that the wheels push. Whoever drives past the tree with his hook on it may not think of that. */
  get holds(): boolean {
    if (!this.anchor || this.dash.turns || this.pull < HOLDS) return false;
    const { ahead, wheels } = this.chassis;
    return wheels.reduce((sum, w) => sum + w.fx, 0) * this.way.dot(ahead) < 0;
  }

  /** It is hooked on to put the vehicle back onto its wheels. When they carry it again it lets go by itself. */
  get righting(): boolean {
    return this.anchor !== null && this.rights;
  }

  /** Once per tick, before the small steps. `cable`: 1 pulls in, -1 lets out. */
  tick(dt: number, cable: number): void {
    const { anchor, line, from, way } = this;
    if (!anchor) return;
    this.look();
    const torn = this.slips && Math.hypot(this.chassis.forward, this.chassis.leftward) > N.comesOff;
    this.slips = false;
    const again = this.rights && this.lead(anchor);
    line.follow(from, anchor, dt);
    if (again) this.out = line.length - this.bound - this.stretch;
    this.stretch = line.length - this.bound - this.out;
    const next = line.points[1]!;
    way.set(next.x - from.x, next.y - from.y, next.z - from.z).normalize();

    const share = table(LAYERS, this.out);
    const wanted = cable > 0 && this.out > N.nearest ? 1 : cable < 0 && this.out < N.rope ? -1 : 0;
    this.turning += clamp(wanted - this.turning, -dt / STARTS, dt / STARTS);
    const most = share * MOST;
    const able = this.turning > 0 ? clamp((1 + STALLS - this.pull / most) / STALLS, 0, 1) : 1;
    this.reels = (this.turning * able * table(N.speed, this.turning > 0 ? this.pull / share : 0)) / share;
    this.dash.load = wanted ? clamp(this.pull / most, 0, 1) : 0;
    this.show(wanted > 0 ? 'in' : wanted < 0 ? 'out' : null);

    if (this.rights && up.set(0, 1, 0).applyQuaternion(turn).y > STANDS) {
      this.letGo();
      this.ctx.say?.('Back on its wheels. The winch is off.');
      return;
    }
    if (cable > 0 && !wanted && !this.there) {
      this.there = true;
      this.ctx.say?.('All of the cable is in. {winch} lets go, and {winch} again takes the next tree or post.');
    }
    this.vain = wanted > 0 && able < 0.5 ? this.vain + dt : cable > 0 ? this.vain : 0;
    if (this.vain > IN_VAIN) {
      this.vain = -Infinity; // once for each time that he presses it
      this.ctx.say?.('Too heavy for the winch. Help it with the wheels: {throttle}.');
    }
    if (torn) {
      this.noises.push({ what: 'hook', strength: 1 });
      this.letGo();
      this.ctx.say?.('The cable has come off');
    }
  }

  /** In every small step: pulls at the bumper. */
  haul(h: number): void {
    if (!this.anchor) return;
    const { chassis, lever, way } = this;
    const longer = this.reels - chassis.speedAt(lever).dot(way); // the way compared with the cable, m/s
    this.out = Math.max(0, this.out - this.reels * h);
    this.stretch += longer * h;
    this.pull = 0;
    if (this.stretch <= 0) return;
    const stiff = 1 / (this.out / N.stretches + 1 / N.gives);
    this.pull = Math.max(0, this.stretch * stiff + longer * 2 * N.damping * Math.sqrt(stiff * this.n.mass));
    const holds = N.brake * MOST * table(LAYERS, this.out);
    this.slips ||= this.pull > holds;
    if (this.pull > holds && this.out < N.rope) {
      const more = Math.min((this.pull - holds) / stiff, this.stretch);
      this.out += more;
      this.stretch -= more;
      this.pull = holds;
    }
    chassis.pull(force.copy(way).multiplyScalar(this.pull), lever);
    if (this.rights) this.hold();
  }

  /** The edge over which it turns keeps it from sliding along instead: for the physics engine there is only smooth bodywork there. */
  private hold(): void {
    const { chassis, n, edge } = this;
    const { digsIn, slides } = N.turnsOver;
    if (this.onSide) to.set((-Math.sign(edge.x) * n.track.front) / 2, 0, 0);
    else to.set(edge.x, n.size.height - n.centerOfMassHeight, 0);
    to.applyQuaternion(turn.copy(this.body.rotation()));
    force.copy(chassis.speedAt(to)).setY(0);
    chassis.pull(force.multiplyScalar((-digsIn * n.mass * PHYSICS.world.gravity) / Math.max(force.length(), slides)), to);
  }

  private show(turns: OffroadDash['winch']['turns']): void {
    const { dash } = this;
    dash.hooked = this.anchor !== null;
    dash.feet = this.out * M_TO_FT;
    dash.turns = turns;
    if (!turns) dash.load = 0;
  }

  /** Finds out where the fairlead is. */
  private look(): void {
    const { body, physics, from, lever } = this;
    const at = body.translation();
    lever.copy(this.edge).applyQuaternion(turn.copy(body.rotation()));
    from.x = physics.toMapX(at.x + lever.x);
    from.y = at.y + lever.y;
    from.z = physics.toMapZ(at.z + lever.z);
  }

  /** Whether the key would find something to hook on to here. It looks as hook() does, and leaves everything as it was. */
  reaches(): boolean {
    if (this.anchor) return true;
    const { rights, edge } = this;
    was.copy(edge);
    this.rights = this.lies();
    this.begin();
    const found = this.choose([]) !== null;
    this.rights = rights;
    edge.copy(was);
    this.look();
    return found;
  }

  /** The best anchor ahead. If it lies on its side, that is one to which its wheels point, and if on its roof, one to its left or right; and if there is none, a stake there. */
  private choose(tried: readonly WinchAnchor[] = this.tried): WinchAnchor | null {
    turn.copy(this.body.rotation());
    left.set(1, 0, 0).applyQuaternion(turn);
    const onRoof = this.rights && Math.abs(left.y) < 0.5;
    if (!this.rights) ahead.set(0, 0, 1).applyQuaternion(turn);
    else if (onRoof) ahead.copy(left);
    else ahead.set(0, -1, 0).applyQuaternion(turn);
    ahead.setY(0).normalize();
    const { physics, ctx, from, rights } = this;
    if (!rights) return findAnchor(physics, ctx, from, ahead, false, tried);
    const nearest = TURNS[onRoof ? 'roof' : 'side'];
    return findAnchor(physics, ctx, from, ahead, onRoof, tried, nearest) ?? driveIn(physics, ctx, from, ahead, onRoof, nearest);
  }
}

/** The share of its pull by metres of cable that are out, without jumps from one layer to the next. */
const LAYERS: readonly (readonly [number, number])[] = [...N.layers].reverse().flatMap(([from, share], k, all) => {
  const next = all[k + 1];
  return next ? [[from, share], [next[0] - 0.3, share]] as const : [[from, share]] as const;
});

const turn = new Quaternion();
const up = new Vector3();
const left = new Vector3();
const ahead = new Vector3();
const to = new Vector3();
const was = new Vector3();
const force = new Vector3();
