/** To whom the key R is a promise to come back to the trail, and where that is: with the real roads, however far away somebody is, on the highway beside the mouth of a trail, and after a fall to another bend of it. */
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Trailside } from '../../src/game/Trailside';
import { ahead, Whereabouts } from '../../src/game/Whereabouts';
import type { Byway } from '../../src/map/Byway';
import { MapSection } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { loadByways, loadRoad } from './helpers';

const UP = new Vector3(0, 1, 0);
const DT = 0.1;
const origin = { toMapX: (x: number) => x, toMapZ: (z: number) => z };
const BACK = 'Press {reset} to get back on the trail';
let section: Pick<MapSection, 'road' | 'byways' | 'roadAt'>;
beforeAll(async () => { section = { road: await loadRoad(), byways: await loadByways(), roadAt: MapSection.prototype.roadAt }; });
const trail = (id: string): Byway => section.byways.find((b) => b.id === id)!;

interface Stands { d?: number; way?: 1 | -1; turned?: number; speed?: number; upset?: boolean; lower?: number; wheels?: number }
/** A 4x4 that stands or drives `d` metres beside the middle of a road, or so much lower than that, and faces along it or back, or is turned aside by so many degrees. */
function at(road: RoadPath, s: number, { d = 0, way = 1, turned = 0, speed = 0, upset = false, lower = 0, wheels = 4 }: Stands = {}) {
  const p = road.offset(s, d);
  const heading = road.at(s).heading + (way > 0 ? 0 : Math.PI) + (turned * Math.PI) / 180;
  return {
    object: { position: new Vector3(p.x, p.y + 0.7 - lower, p.z), quaternion: new Quaternion().setFromAxisAngle(UP, Math.PI - heading) }, speed, upset, wheelsDown: wheels,
    tyres: Array.from({ length: 4 }, () => ({ touching: true, slide: 0, surface: 'dirt', water: 0 })), dash: { offroad: { winch: { hooked: false, turns: null } } }, winchReaches: () => false,
  };
}

/** Somebody on his way. `run`: his clock runs on that trail. */
class Trip {
  readonly side = new Trailside();
  private readonly game = { origin, section, vehicle: at(section.road, 9000) };
  readonly where = new Whereabouts(this.game as never);

  constructor(readonly run: Byway | null = null) {}

  is(road: RoadPath, s: number, stands: Stands = {}, throttle = 0): this {
    this.game.vehicle = at(road, s, stands);
    this.side.look(DT, this.game.vehicle as never, origin as never, this.where.here, throttle, false, this.run);
    return this;
  }

  /** Along a road at 5 m/s. */
  drives(road: RoadPath, from: number, to: number, stands: Stands = {}): this {
    const way = to > from ? 1 : -1;
    for (let s = from; (to - s) * way >= 0; s += 0.5 * way) this.is(road, s, { way, speed: 5, ...stands });
    return this;
  }

  /** Off the side of a road, as far as `d`. */
  falls(road: RoadPath, s: number, d: number): this {
    for (let k = 0; k <= Math.abs(d); k += 0.4) this.is(road, s, { d: Math.sign(d) * k, speed: 4 });
    return this;
  }

  rests(road: RoadPath, s: number, stands: Stands = {}, seconds = 5): this {
    for (let t = 0; t < seconds; t += DT) this.is(road, s, stands);
    return this;
  }

  /** Presses R, and stands there for a while: as in the game, which keeps a little way off the ends of a trail. Where that is, metres along the trail, and which way he faces. */
  presses(): { s: number; way: 1 | -1 } {
    const { trail, s: to, way, pose } = this.side.back()!;
    this.side.again();
    const s = pose ? to : Math.min(Math.max(to, 10.2), trail.length - 10.2);
    if (pose) expect(ahead(trail, s, pose.turn) * way, 'as he has stood there, along the trail').toBeGreaterThan(0.75);
    this.rests(trail, s, { way });
    return { s, way };
  }
}

describe('whoever has left the trail', () => {
  it.each([['fog-meadow', 150, -75], ['steelhead-crossing', 650, 75], ['condor-ladder', 150, -75]] as const)('of %s comes back from 75 m beside it, against the clock and without a clock', (id, s, d) => {
    const road = trail(id);
    for (const run of [road, null]) {
      const trip = new Trip(run).drives(road, s - 90, s).falls(road, s, d).rests(road, s, { d });
      expect(trip.side.hint).toBe(BACK);
      const back = trip.side.back()!;
      expect(back.trail).toBe(road);
      expect(s - back.s).toBeGreaterThanOrEqual(6);
      expect(s - back.s).toBeLessThan(12);
      expect(back.pose, 'as he has stood there').toBeDefined();
    }
  });

  it('and falls to another bend of it comes back up, and whoever drives on from there belongs there', () => {
    const road = trail('condor-ladder');
    const [up, down] = [465, 364];
    const falls = () => new Trip(road).drives(road, 380, up).falls(road, up, -4).rests(road, down, { way: -1 });
    expect(falls().side.hint).toBe('Press {reset} to get back to where you left the trail');
    const { s } = falls().side.back()!;
    expect(s).toBeGreaterThan(up - 20);
    expect(s).toBeLessThan(up - 3);
    const rolls = falls().drives(road, down, down - 20).side.back()!;
    expect(rolls.s, 'a few metres are not yet a drive').toBe(s);
    const slides = falls().drives(road, down, down - 60, { upset: true }).side.back()!;
    expect(slides.s, 'nor is whoever slides along there on his roof').toBe(s);
    const on = falls().drives(road, down, down + 40);
    expect(on.side.hint).toBeNull();
    const here = on.side.back()!;
    expect(here.s).toBeGreaterThan(down + 25);
    expect(here.s).toBeLessThan(down + 35);
  });

  it('at a flat angle comes back from where he has got over its edge, and whoever drives on right beside it from where he is', () => {
    const road = trail('fog-meadow');
    const edge = road.edge(300, 1);
    const trip = new Trip(road).drives(road, 200, 300);
    for (let k = 0; k <= 20; k++) trip.is(road, 300 + k, { d: edge + 0.15 * k, speed: 10 });
    expect(trip.side.back()!.s).toBeLessThan(302);
    const beside = new Trip(road).drives(road, 200, 300).drives(road, 300, 400, { d: edge + 2 });
    expect(beside.side.hint).toBeNull();
    expect(beside.side.back()!.s).toBeGreaterThan(390);
    const rests = new Trip(road).drives(road, 200, 300).rests(road, 306, { d: edge + 2 }, 10);
    expect(rests.side.back()!.s, 'and whoever comes to rest there has not driven on').toBeLessThan(295);
  });

  it('and lies under it, as under a ledge, is not on it', () => {
    const road = trail('condor-ladder');
    const trip = new Trip(road).drives(road, 100, 150);
    for (let s = 150; s > 120; s -= 0.5) trip.is(road, s, { lower: 6, speed: 3, way: -1 });
    expect(trip.side.back()!.s).toBeGreaterThan(138);
  });

  it('comes back further and further the more often he asks, and never to the same place twice', () => {
    const road = trail('fog-meadow');
    const trip = new Trip(road).drives(road, 200, 300);
    const places = Array.from({ length: 12 }, () => {
      const { s } = trip.side.back()!;
      trip.side.again();
      expect(trip.rests(road, s).side.hint, 'he is where he belongs').toBeNull();
      return s;
    });
    places.forEach((s, k) => expect(s, `time ${k + 1}`).toBeLessThan((places[k - 1] ?? 300) - 2));
    expect(places[0]).toBeGreaterThan(290);
    expect(places.at(-1)).toBeGreaterThan(150);
  });

  it('on his way back down it faces that way again', () => {
    const road = trail('fog-meadow');
    expect(new Trip().drives(road, 300, 200).side.back()).toMatchObject({ way: -1 });
    expect(new Trip().drives(road, 300, 200).side.back()!.s).toBeGreaterThan(205);
    const turns = new Trip().drives(road, 200, 260, { wheels: 3 }).drives(road, 260, 220, { wheels: 3 });
    expect(turns.side.back(), 'also where he has not stood well anywhere').toMatchObject({ way: -1, s: expect.closeTo(226, 0) });
    const rolls = new Trip().drives(road, 200, 260, { wheels: 3 }).drives(road, 260, 258, { upset: true });
    expect(rolls.side.back(), 'and whoever slides on his roof has not turned around').toMatchObject({ way: 1, s: expect.closeTo(254, 0) });
  });
});

/** What may be remembered when it happens, `way` up the trail or back down: the whole way there, one or two places just before it, or none because he has not stood on all wheels. */
const KNOWS: Record<string, (trip: Trip, road: Byway, s: number, way: 1 | -1) => Trip> = {
  'many places': (trip, road, s, way) => trip.drives(road, s - 60 * way, s),
  'one place': (trip, road, s, way) => { trip.side.begin(road, s - 4 * way, way); return trip.drives(road, s - 4 * way, s); },
  'no place': (trip, road, s, way) => { trip.side.begin(road, s - 60 * way, way); return trip.drives(road, s - 60 * way, s, { wheels: 3 }); },
};
/** What happens to him at `s`, and how many metres before that he belongs then. */
const HAPPENS: Record<string, (trip: Trip, road: Byway, s: number, way: 1 | -1) => number> = {
  'gets stuck': (trip, road, s, way) => { trip.rests(road, s, { way }, 8); return 0; },
  'stands across it': (trip, road, s, way) => { for (let a = 0; a <= 90; a += 5) trip.is(road, s, { way, turned: a, speed: 1.5 }); trip.rests(road, s, { way, turned: 90 }, 20); return 0; },
  'spins, slides on, and rolls a few metres the way it faces then': (trip, road, s, way) => {
    for (let k = 0; k <= 18; k++) trip.is(road, s + 0.3 * k * way, { way, turned: 10 * k, speed: 4 * Math.cos(k / 5.7) });
    for (let m = 0; m <= 8; m += 0.25) trip.is(road, s + (5.4 - m) * way, { way: way > 0 ? -1 : 1, speed: 2.5 });
    trip.rests(road, s - 2.6 * way, { way: way > 0 ? -1 : 1 });
    return 2.6;
  },
  'rolls back a little': (trip, road, s, way) => { for (let m = 0; m <= 12; m += 0.3) trip.is(road, s - m * way, { way, speed: -3 }); return 12; },
  'leaves it, turns round and is far down the hill for minutes': (trip, road, s, way) => {
    for (let k = 0; k <= 60; k++) trip.is(road, s - 0.5 * k * way, { way, d: -0.6 * k, turned: Math.min(170, 9 * k), speed: 6 });
    trip.rests(road, s - 30 * way, { way: way > 0 ? -1 : 1, d: -36, turned: 10 }, 180);
    return 0;
  },
  'leaves it and lies on his roof': (trip, road, s, way) => { for (let k = 0; k <= 20; k++) trip.is(road, s, { way, d: -0.5 * k, turned: 9 * k, upset: k > 8, speed: 3 }); trip.rests(road, s, { way, d: -10, turned: 180, upset: true }, 8); return 0; },
  'drives on close beside it, and leaves it back down the hill there': (trip, road, s, way) => {
    const d = -(road.edge(s, -1) + 2.4);
    trip.drives(road, s, s + 45 * way, { d });
    for (let k = 0; k <= 60; k++) trip.is(road, s + (45 - 0.7 * k) * way, { way, d: d - 0.5 * k, turned: Math.min(180, 20 * k), speed: 8 });
    return -45;
  },
};

describe('back on the trail is before the place where he was, the way that he was driving, and further back every time', () => {
  const cases = [['fog-meadow', 300], ['fog-meadow', 2300], ['steelhead-crossing', 650], ['condor-ladder', 150], ['condor-ladder', 700]] as const;
  for (const [id, s] of cases) for (const [knows, comes] of Object.entries(KNOWS)) for (const [what, happens] of Object.entries(HAPPENS)) {
    it(`for whoever ${what}, at ${s} m of ${id}, with ${knows} to remember`, () => {
      const road = trail(id);
      for (const way of [1, -1] as const) {
        const trip = comes(new Trip(road), road, s, way);
        let last = s - happens(trip, road, s, way) * way;
        for (const time of [1, 2, 3, 4, 5]) {
          const back = trip.presses();
          expect(back.way, `time ${time}, on the way ${way}`).toBe(way);
          const further = (last - back.s) * way;
          expect(further, `time ${time}, on the way ${way}`).toBeGreaterThan(2);
          expect(further, `time ${time}, on the way ${way}`).toBeLessThan(21);
          last = back.s;
        }
      }
    });
  }

  it('whoever has turned round on it and driven back a good piece faces that way, and before that he has not', () => {
    for (const [id, s] of cases) {
      const road = trail(id);
      for (const way of [1, -1] as const) for (const [metres, faces] of [[10, way], [25, way > 0 ? -1 : 1]] as const) {
        const trip = new Trip(road).drives(road, s - 60 * way, s).drives(road, s, s - metres * way);
        const back = trip.presses();
        expect(back.way, `after ${metres} m`).toBe(faces);
        expect((s - metres * way - back.s) * faces, 'a little before where he is').toBeGreaterThan(5);
        expect((back.s - trip.presses().s) * faces, 'and then further back').toBeGreaterThan(5);
      }
    }
  });

  it('at the end of a trail nobody has to drive that far back: there he can do nothing but turn round', () => {
    for (const id of ['condor-ladder', 'steelhead-crossing']) {
      const road = trail(id);
      const top = road.length - 4;
      expect(new Trip(road).drives(road, top - 60, top).presses()).toMatchObject({ way: 1 });
      expect(new Trip(road).drives(road, top - 60, top).drives(road, top, top - 6).presses()).toMatchObject({ way: -1 });
    }
  });

  it('behind either end of a trail, out on the highway: a little before that end, facing out, and then further in', () => {
    const road = trail('fog-meadow');
    for (const way of [1, -1] as const) {
      const end = way > 0 ? road.length : 0;
      const mouth = section.road.nearest(road.at(end).x, road.at(end).z).s;
      const trip = new Trip(road).drives(road, end - 80 * way, end - way).drives(section.road, mouth, mouth + 200, { d: 1.8 });
      let last = end;
      for (let k = 0; k < 4; k++) {
        const back = trip.presses();
        expect(back.way).toBe(way);
        expect((last - back.s) * way).toBeGreaterThan(4);
        last = back.s;
      }
    }
  });

  it('whoever has come in around the corner, at any angle, is on his way in', () => {
    const road = trail('condor-ladder');
    const trip = new Trip().drives(section.road, 6900, 6950, { d: 1.8 });
    for (let k = 0; k <= 12; k++) trip.is(road, 6 + 0.5 * k, { turned: 120 - 10 * k, speed: 4 });
    expect(trip.presses()).toMatchObject({ way: 1 });
  });
});

describe('beside the mouth of a trail', () => {
  const mouths = [['fog-meadow', null], ['condor-ladder', null], ['steelhead-crossing', 'old-coast-road']] as const;
  it.each(mouths)('of %s somebody who has driven out and stops in his lane is left in peace, and comes back into his lane', (id, other) => {
    const [out, road] = [trail(id), other ? trail(other) : section.road];
    const mouth = road.nearest(out.at(0).x, out.at(0).z).s;
    const lane = other ? 0 : 1.8;
    for (const ahead of [15, 30, 45, 70]) {
      const trip = new Trip().drives(out, 40, 1).drives(road, mouth + 1, mouth + ahead, { d: lane }).rests(road, mouth + ahead, { d: lane }, 8);
      expect([trip.side.hint, trip.side.trail?.id, trip.side.back()], `${ahead} m further on`).toEqual([null, undefined, null]);
      expect(trip.where.home.road).toBe(road);
      // a crash there beside the road does not lead him to the trail either, even where that is nearer
      const aside = (trip.where.here.d || 1) < 0 ? -1 : 1;
      trip.falls(road, mouth + ahead, aside * (road.edge(mouth + ahead, aside) + 4)).rests(road, mouth + ahead, { d: aside * (road.edge(mouth + ahead, aside) + 4) });
      expect(trip.side.back()).toBeNull();
      expect(trip.where.home.byway?.level ?? null).toBeNull();
    }
  });

  it('but against the clock he comes back to the trail from there, too', () => {
    const road = trail('condor-ladder');
    const mouth = section.road.nearest(road.at(0).x, road.at(0).z).s;
    const trip = new Trip(road).drives(road, 60, 100).drives(road, 100, 30).drives(section.road, mouth, mouth + 200, { d: 1.8 });
    expect(trip.side.back()).toMatchObject({ trail: road });
  });

  it('nobody who has never been on a trail is led to it, however close it is', () => {
    const road = trail('condor-ladder');
    const trip = new Trip().drives(section.road, 6900, 6930, { d: 1.8 }).rests(road, 60, { d: 9, upset: true });
    expect(trip.where.here.byway).toBe(road);
    expect([trip.side.trail?.id, trip.side.hint]).toEqual([undefined, null]);
    expect(trip.where.home.byway).toBeNull();
  });
});
