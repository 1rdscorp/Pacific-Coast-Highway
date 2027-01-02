/** What the signs on the screen say: of all that could help the player the most important, and where he is, on the highway and on a trail. */
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Game } from '../../src/game/Game';
import { Headlines } from '../../src/game/Headlines';
import type { Along, Here } from '../../src/game/Whereabouts';
import type { Byway } from '../../src/map/Byway';
import type { RoadPath } from '../../src/map/RoadPath';
import type { HudState } from '../../src/ui/Ui';
import { features, loadByways, loadRoad, manifest } from './helpers';

let road: RoadPath;
let byways: Byway[];
beforeAll(async () => { [road, byways] = [await loadRoad(), await loadByways()]; });

interface State {
  s?: number; on?: string; speed?: number; upset?: boolean; truckSays?: string; trail?: string; task?: object; blocked?: boolean; waits?: 'left'; autodrive?: boolean; onRoad?: boolean; tail?: number;
  /** He has never been on the trail that is close by. */
  stranger?: boolean;
}
/** A game in which just that goes on. Tells what the display was given. */
function shown({ s = 9000, on, speed = 12, upset = false, truckSays, trail, task, blocked = false, waits, autodrive = !!waits, onRoad = true, tail = 2.5, stranger = false }: State): HudState {
  const byway = byways.find(({ id }) => id === on) ?? null;
  const own = byway ?? road;
  const p = own.at(s);
  let state: HudState | null = null;
  const game = {
    origin: { toMapX: (x: number) => x, toMapZ: (z: number) => z }, conditions: { clock: 12, lux: () => 50_000 }, renderer: { waiting: false }, section: { road, manifest: manifest() }, landmarks: features().landmarks,
    vehicle: { object: { position: new Vector3(p.x, p.y, p.z), quaternion: new Quaternion() }, speed, upset, hint: truckSays ?? null, tail, cockpit: null }, task, ui: { hud: (q: HudState) => { state = q; } }, autodrive, autopilot: { waits: waits ?? null, waited: 1 },
    standstill: { blocked }, trailside: { hint: trail ?? null, trail: byway?.level && !stranger ? byway : null }, input: { stranger: null }, cameras: { mode: 'chase' }, camera: { position: new Vector3() }, displaySwitch: { cabin: {} }, instruments: true, lost: false, world: { built: true },
  } as unknown as Game;
  const near = road.nearest(p.x, p.z);
  const along: Along = { s: near.s, d: near.d, direction: 1, onRoad: !byway };
  const here: Here = { road: own, byway, s, d: 0, beyond: onRoad ? -1 : 4, way: 1, onRoad };
  new Headlines().show(game, along, here);
  return state!;
}
/** A run on the easy trail. Its road is there as soon as the map has been read. */
const run = (hint: string | null) => ({ mode: 'offroad', get road() { return byways.find(({ id }) => id === 'fog-meadow'); }, goal: 488, live: { next: 'Fog Meadow Trail', metres: 100, left: null, score: 100, hint } });

describe('the line that helps', () => {
  const BACK = 'Press {reset} to get back on the road';
  const STUCK = 'Stuck? Press {winch} for the winch, or {reset} to get back on the trail';
  it('is empty while all is well, and for somebody who stops beside a trail', () => {
    expect(shown({}).hint).toBeNull();
    expect(shown({ on: 'condor-ladder', s: 500, onRoad: false, speed: 0 }).hint).toBeNull();
  });

  it.each<[string, State, string]>([
    ['on its roof', { upset: true, speed: 0 }, BACK],
    ['on its roof on a trail', { upset: true, speed: 0, on: 'condor-ladder', s: 500, trail: 'Press {winch} for the winch, or {reset} to get back on the trail' }, 'Press {winch} for the winch, or {reset} to get back on the trail'],
    ['on its side with something to say', { upset: true, speed: 0, truckSays: 'The trailer is off.' }, `The trailer is off. ${BACK}`],
    ['stuck on a trail, also against the clock', { on: 'fog-meadow', s: 500, trail: STUCK, task: run('You have left the trail. Press {reset} to get back on it.') }, STUCK],
    ['against the clock', { on: 'fog-meadow', s: 500, task: run('You have missed the checkpoint. It is 100 ft behind you.') }, 'You have missed the checkpoint. It is 100 ft behind you.'],
    ['beside the road, at rest', { onRoad: false, speed: 0 }, BACK],
    ['on its roof on a trail where it has only just come to rest', { upset: true, speed: 0, on: 'condor-ladder', s: 500 }, 'Press {reset} to get back on the trail'],
    ['beside a trail that he has come close to from the highway', { onRoad: false, speed: 0, on: 'condor-ladder', s: 60, stranger: true }, BACK],
    ['at the end of the map', { s: 23_640, speed: 0 }, 'The road is closed here: turn around, or press {map} to go somewhere else.'],
    ['there with a long truck', { s: 23_640, speed: 0, tail: 18 }, 'The road is closed here: press {map} to go somewhere else.'],
    ['behind somebody who stands for good', { blocked: true, speed: 0 }, 'The road is blocked. Drive around it, or press {reset} to clear it.'],
    ['auto-drive that waits beside its lane', { waits: 'left', onRoad: false, speed: 0 }, 'Waiting for a gap'],
  ])('%s', (_, state, says) => expect(shown(state).hint).toBe(says));
});

describe('where he is', () => {
  it('on a trail: its name, no postmile, no landmark ahead, and the flag at the next checkpoint', () => {
    const now = shown({ on: 'fog-meadow', s: 400, task: run(null) });
    const gate = byways.find(({ id }) => id === 'fog-meadow')!.at(488);
    expect(now).toMatchObject({ place: 'Fog Meadow Trail', postmile: NaN, next: null, task: { goal: { x: gate.x, z: gate.z } } });
    expect([now.limitMph, now.tooFast], 'there is no speed limit').toEqual([null, false]);
    expect(now.byway!.height).toBeCloseTo(byways.find(({ id }) => id === 'fog-meadow')!.at(400).y, 3);
  });

  it('on the highway: what is near, and what comes next', () => {
    const now = shown({ s: 9000 });
    expect([now.byway, now.task ?? null]).toEqual([null, null]);
    expect(now.postmile).toBeGreaterThan(50);
    expect(now.limitMph).toBeGreaterThan(20);
    expect(now.next!.miles).toBeGreaterThan(0);
  });
});
