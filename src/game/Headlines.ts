/** What the signs on the screen say, about ten times a second: where the player is, what comes next, how fast he may go, and the one line that helps him now. The map in the cabin gets the same. */
import { Vector3 } from 'three';
import { METRES_PER_MILE, MPS_TO_MPH } from '../core/math';
import { dimming } from '../ui/dimming';
import { notSetUp, placesOf } from '../ui/prompts';
import { tooFast } from '../ui/speeding';
import { course } from '../ui/words';
import type { Autopilot } from '../vehicles/Autopilot';
import { towards } from './byways';
import type { Game } from './Game';
import type { Along, Here } from './Whereabouts';

/** Closer to a landmark than this, you are there; further away, near it. Metres. */
const AT_PLACE = 350;
/** A landmark that is nearer than this is no longer the next one, metres. */
const REACHED = 30;
/** The road is closed this far before each end of the map, metres. */
const ROAD_ENDS = 45;
/** A vehicle that reaches further back than this from its centre of mass cannot turn round on the road, metres. */
const TURNS_ROUND = 8;
/** Auto-drive has waited so long for a gap that the player may want to know what else helps, seconds. */
const LONG_WAIT = 45;
/** Slower than this the vehicle stands, m/s. */
const STANDS = 0.5;

export class Headlines {
  /** What helps now, or null. It may name {actions}. */
  hint: string | null = null;
  private tooFast = false;

  /** `highway` is the place along that one, and `here` the one on the road that the vehicle is really on. */
  show(game: Game, highway: Along, here: Here): void {
    const { origin, conditions, renderer } = game;
    const section = game.section!;
    const v = game.vehicle!;
    const { byway } = here;
    const list = game.landmarks;
    const ahead = highway.direction > 0 ? list.find((l) => l.s > highway.s + REACHED) : [...list].reverse().find((l) => l.s < highway.s - REACHED);
    const nearest = list.reduce((a, b) => (Math.abs(b.s - highway.s) < Math.abs(a.s - highway.s) ? b : a));
    this.hint = hintFor(game, highway, here);
    const place = {
      x: origin.toMapX(v.object.position.x), z: origin.toMapZ(v.object.position.z), s: highway.s, direction: highway.direction,
      place: byway ? byway.name : Math.abs(nearest.s - highway.s) < AT_PLACE ? nearest.name : `Near ${nearest.name}`, postmile: byway ? NaN : section.road.value('postmile', highway.s),
      next: ahead && !byway ? { name: ahead.name, miles: Math.abs(ahead.s - highway.s) / METRES_PER_MILE } : null, clock: conditions.clock,
    };
    const { task } = game;
    const limitMph = task?.live.mph ?? (byway?.level ? null : here.road.nearestValue('limit', here.s)); // that of a trail is only for auto-drive
    const goal = task?.road.at(task.goal);
    this.tooFast = limitMph !== null && tooFast(Math.abs(v.speed) * MPS_TO_MPH, limitMph, this.tooFast);
    const at = here.road.at(here.s);
    forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
    game.ui.hud({
      ...place, task: task && { ...task.live, goal: { x: goal!.x, z: goal!.z } }, limitMph, tooFast: this.tooFast, autodrive: game.autodrive,
      course: byway ? towards(forward) : course(section.manifest.direction, highway.direction),
      byway: byway && { height: at.y, heading: at.heading + (here.way > 0 ? 0 : Math.PI) },
      view: game.cameras?.mode ?? 'chase', instruments: game.instruments, cabin: game.displaySwitch.cabin,
      eye: { x: origin.toMapX(game.camera.position.x), z: origin.toMapZ(game.camera.position.z) },
      altitude: game.camera.position.y, hint: this.hint, built: !!game.world?.built && !game.lost && !renderer.waiting,
      dark: dimming(conditions.lux(v.object.position.y)),
    });
    if (!v.cockpit) return;
    v.cockpit.guide(section, { ...place, ...(byway ? { road: byway, s: here.s, direction: here.way } : {}), heading: Math.atan2(forward.x, -forward.z) });
    v.cockpit.tooFast = this.tooFast;
  }
}

/** The most important of all that could be said. */
function hintFor(game: Game, highway: Along, here: Here): string | null {
  const { vehicle, autodrive, autopilot, standstill, trailside, task, input: { stranger } } = game;
  const v = vehicle!;
  if (stranger) return notSetUp(stranger);
  const trail = !!trailside.trail;
  const back = placesOf('reset').length ? trailside.hint ?? `Press {reset} to get back on the ${trail ? 'trail' : 'road'}` : 'No key for getting back on the road. Give it one in the menu, under Change controls.';
  if (v.upset) return `${v.hint ? `${v.hint} ` : ''}${back}`;
  if (autodrive && autopilot!.waits) return waiting(autopilot!);
  if (trailside.hint) return back;
  if (task?.live.hint && !v.hint && !standstill.blocked) return task.live.hint;
  const still = Math.abs(v.speed) < STANDS;
  if (!here.onRoad && still && !trail) return back; // whoever has left a trail may have a reason to stop, and Trailside.ts waits a little
  if (still && !here.byway && ends(highway, game.section!.road.length)) {
    const elsewhere = placesOf('map').length ? 'press {map} to go somewhere else' : 'choose another place on the map';
    return `The road is closed here: ${v.tail > TURNS_ROUND ? '' : 'turn around, or '}${elsewhere}.`;
  }
  if (standstill.blocked) return `The road is blocked. ${autodrive ? 'Steer to take over' : 'Drive around it'}${placesOf('reset').length ? ', or press {reset} to clear it' : ''}.`;
  return v.hint;
}

/** Just before the end of the map that the vehicle faces. */
const ends = ({ s, direction }: Along, length: number): boolean => (direction > 0 ? s > length - ROAD_ENDS : s < ROAD_ENDS);

/** What auto-drive says while it stands beside its lane. */
function waiting({ waits, waited }: Autopilot): string {
  const instead = placesOf('reset').length ? 'press {reset} to start in your lane' : '';
  if (waits === 'way') return `Something is in the way. Steer to take over${instead && `, or ${instead}`}.`;
  return `Waiting for a gap${waited > LONG_WAIT && instead ? `. Or ${instead}.` : ''}`;
}

const forward = new Vector3();
