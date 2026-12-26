/** What the screens on a dashboard say, and how often they have to be drawn for that. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { MapSection } from '../../src/map/MapSection';
import { LAMPS } from '../../src/ui/lamps';
import { Cockpit } from '../../src/vehicles/Cockpit';
import { CarDisplay } from '../../src/vehicles/cockpit/CarDisplay';
import { FlatPiece } from '../../src/vehicles/cockpit/FlatPiece';
import { MapScreen, type Here } from '../../src/vehicles/cockpit/MapScreen';
import type { Pen } from '../../src/vehicles/cockpit/pen';
import type { Picture } from '../../src/vehicles/cockpit/Sheet';
import { Telltales } from '../../src/vehicles/cockpit/Telltales';
import { TruckDisplay } from '../../src/vehicles/cockpit/TruckDisplay';
import { warning } from '../../src/vehicles/cockpit/warnings';
import type { Dash, Lamp, TruckDash } from '../../src/vehicles/Vehicle';
import { TestTrack } from '../../tools/car/TestTrack';
import { hasMap, loadRoad, manifest, repeat } from './helpers';

const DARK: Record<Lamp, boolean> = { lowBeams: false, highBeams: false, parkingBrake: false, abs: false, stability: false, stabilityOff: false, antiLockOff: false, lowAir: false, hotBrakes: false };
const car = (more: Partial<Dash> = {}): Dash => ({
  selector: 'D', gear: 8, rpm: 1500, redline: 6600, maxRpm: 8000, lamps: { ...DARK }, fuel: 0.8, coolant: 192, odometer: 11204.02, ...more,
});
const TRUCK: TruckDash = {
  air: { front: 120, rear: 118, applied: 0 }, lowAir: 60, mostAir: 150, drum: 160, fades: 480, half: 700,
  engineBrake: 0, engineBrakeSteps: 3, retarding: false, trailer: 'on', oil: 40, boost: 5,
};
const truck = (more: Partial<TruckDash> = {}, dash: Partial<Dash> = {}): Dash => car({ gear: 9, ...dash, truck: { ...TRUCK, ...more } });

/** What a picture has where, millimetres from its left and its upper edge. Words are `long`, and are made narrower if that is more than `most`. */
interface Drawing {
  words: { text: string; x: number; long: number; most: number; colour: string }[];
  fields: { x: number; width: number; colour: string }[];
  symbols: { x: number; y: number }[];
}
/** Draws a picture `wide` millimetres wide with a pen that only takes notes. */
function drawing(picture: Picture, wide: number, high = 66): Drawing {
  // there is no page here to read symbols with
  vi.stubGlobal('document', { createElement: () => ({ content: { firstElementChild: { children: [] } } }) });
  vi.stubGlobal('Path2D', class {});
  const out: Drawing = { words: [], fields: [], symbols: [] };
  const own = {
    font: '', fillStyle: '',
    measureText: (text: string) => ({ width: text.length * Number(/([\d.]+)px/.exec(own.font)![1]) * 0.6 }), // as wide as the real letters, more or less
    fillText: (text: string, x: number, _y: number, most = Infinity) => out.words.push({ text, x, long: own.measureText(text).width, most, colour: own.fillStyle }),
    roundRect: (x: number, _y: number, width: number) => out.fields.push({ x, width, colour: own.fillStyle }),
    translate: (x: number, y: number) => out.symbols.push({ x, y }),
  };
  picture.draw(new Proxy(own, { get: (pen, name) => Reflect.get(pen, name) ?? (() => {}) }) as unknown as Pen, wide, high);
  return out;
}

/** How often a display would be drawn anew, if `at` tells what happens at every moment. */
function drawings(display: CarDisplay | TruckDisplay, seconds: number, at: (t: number) => [mph: number, dash: Dash], fps = 60): number {
  let [shown, count] = ['', 0];
  for (let k = 0; k < seconds * fps; k++) {
    display.update(1 / fps, ...at(k / fps));
    const looks = display.looks();
    if (looks !== shown) count++;
    shown = looks;
  }
  return count;
}

describe('warnings in words', () => {
  it('come when something is wrong, the most important one first', () => {
    expect(warning(50, car())).toBeNull();
    expect(warning(50, truck())).toBeNull();
    const brake = { lamps: { ...DARK, parkingBrake: true } };
    expect(warning(20, car(brake))?.words).toBe('PARKING BRAKE');
    expect(warning(0, car(brake))).toBeNull(); // that is what it is for
    expect(warning(8, car({ ...brake, selector: 'P' }))).toBeNull();
    expect(warning(50, car({ fuel: 0.06 }))).toMatchObject({ words: 'FUEL LOW', urgent: false });
    expect(warning(50, truck({ drum: 500 }))).toMatchObject({ words: 'BRAKES HOT', urgent: false });
    expect(warning(50, truck({ drum: 750 }, { fuel: 0.06 }))).toMatchObject({ words: 'BRAKES TOO HOT', urgent: true });
    expect(warning(50, truck({ drum: 750 }, { lamps: { ...DARK, lowAir: true, parkingBrake: true } }))?.words).toBe('LOW AIR');
  });

  it('tell the driver of either vehicle before the fuel stops falling', () => {
    for (const { vitals } of [PHYSICS.sedan, PHYSICS.truck]) expect(warning(50, car({ fuel: vitals.reserve }))?.words).toBe('FUEL LOW');
  });
});

describe('lamps on a display', () => {
  it.each([['car', () => TestTrack.create()], ['truck', () => TestTrack.truck('empty')]])('tell the driver of the %s how the headlights are switched: green for low beams, blue for high beams', async (_, make) => {
    const t = await make();
    for (const [headlights, tones] of [['off', []], ['low', ['green']], ['high', ['blue']], ['off', []]] as const) {
      t.car.outside.headlights = headlights;
      t.run(0.1);
      const { lamps } = t.car.dash;
      expect((['lowBeams', 'highBeams'] as const).filter((name) => lamps[name]).map((name) => LAMPS[name].tone), headlights).toEqual(tones);
    }
  });

  const lit = (...names: Lamp[]) => ({ ...DARK, ...Object.fromEntries(names.map((name) => [name, true])) });

  it('keep their place while others come and go', () => {
    const lamps = new Telltales();
    expect(lamps.places).toBe(0);
    lamps.update(1 / 60, lit('stabilityOff'));
    expect(lamps.places).toBe(1);
    lamps.update(1 / 60, lit('stabilityOff', 'parkingBrake'));
    expect(lamps.looks()).toMatch(/^stabilityOff,parkingBrake,/);
    expect(lamps.places).toBe(2);
    lamps.update(1 / 60, lit('parkingBrake'));
    expect(lamps.looks()).toMatch(/^,parkingBrake,/);
    expect(lamps.places, 'it still stands where the miles would be').toBe(2);
    lamps.update(1 / 60, lit('parkingBrake', 'lowAir'));
    expect(lamps.looks()).toMatch(/^lowAir,parkingBrake,/);
  });

  it('move up when all of them have been calm for a second', () => {
    const lamps = new Telltales();
    const wait = (seconds: number, names: Lamp[]) => {
      for (let k = 0; k < seconds * 60; k++) lamps.update(1 / 60, lit(...names));
      return lamps.looks();
    };
    wait(5, ['parkingBrake', 'antiLockOff', 'hotBrakes']);
    expect(wait(0.5, ['antiLockOff', 'hotBrakes'])).toMatch(/^,antiLockOff,hotBrakes,/);
    expect(wait(0.9, ['antiLockOff', 'hotBrakes', 'lowAir']), 'another change: the time starts again').toMatch(/^lowAir,antiLockOff,hotBrakes,/);
    expect(wait(0.9, ['hotBrakes'])).toMatch(/^,,hotBrakes,/);
    expect(wait(0.2, ['hotBrakes'])).toMatch(/^hotBrakes,,/);
    expect(lamps.places).toBe(1);
  });

  it('stay on long enough to be seen; the one for stability control blinks', () => {
    const lamps = new Telltales();
    const seen: string[] = [];
    lamps.update(1 / 60, lit('abs'));
    const frames = 1 + repeat(() => lamps.update(1 / 60, DARK), () => !lamps.looks().includes('abs'));
    expect(frames / 60).toBeGreaterThan(0.7);
    expect(frames / 60).toBeLessThan(0.8);
    for (let k = 0; k < 108; k++) { // five flashes
      lamps.update(1 / 60, lit('stability'));
      seen.push(lamps.looks().includes('stability') ? 'on' : 'off');
    }
    const changes = seen.filter((v, k) => k > 0 && v !== seen[k - 1]).length;
    expect(changes).toBeGreaterThanOrEqual(9);
    expect(changes).toBeLessThanOrEqual(11);
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('the driver\'s displays', () => {
  it('show a warning in words beside the lamps that are lit, not in their place', () => {
    /** What is said in words, the lamps that have to be seen beside it, and one that says the same. */
    type Case = [says: string, lamps: Lamp[], same: Lamp | null, mph: number, dash: Dash];
    const cases: Case[] = [
      ['BRAKES HOT', [], 'hotBrakes', 40, truck({ drum: 500 })],
      ['BRAKES HOT', ['abs'], 'hotBrakes', 40, truck({ drum: 500 })],
      ['BRAKES HOT', ['antiLockOff', 'parkingBrake'], 'hotBrakes', 0, truck({ drum: 500 })],
      ['BRAKES TOO HOT', ['parkingBrake'], 'hotBrakes', 0, truck({ drum: 750 })],
      ['TOO HOT', ['antiLockOff', 'parkingBrake'], 'hotBrakes', 0, truck({ drum: 750 })],
      ['LOW AIR', ['parkingBrake'], 'lowAir', 0, truck()],
      ['LOW AIR', ['parkingBrake', 'antiLockOff', 'hotBrakes'], 'lowAir', 30, truck({ drum: 750 })],
      ['PARKING BRAKE', [], 'parkingBrake', 20, car()],
      ['PARK BRAKE', ['stabilityOff'], 'parkingBrake', 20, car()],
      ['FUEL LOW', ['parkingBrake'], null, 0, car({ fuel: 0.05 })],
      ['FUEL LOW', ['parkingBrake', 'stabilityOff'], null, 0, car({ fuel: 0.05 })],
      ['FUEL', ['parkingBrake', 'stabilityOff', 'antiLockOff'], null, 0, car({ fuel: 0.05 })],
    ];
    for (const [says, lamps, same, mph, dash] of cases) {
      const name = `${says} beside ${lamps.join(' and ') || 'nothing'}`;
      for (const lamp of [...lamps, ...(same ? [same] : [])]) dash.lamps[lamp] = true;
      const [display, wide] = dash.truck ? [new TruckDisplay({ air: true, braking: true }), 100] : [new CarDisplay(), 84];
      display.update(1 / 60, mph, dash);
      for (const word of [says.split(' ').at(-1)!, ...lamps]) expect(display.looks(), name).toContain(word);
      const { words, fields, symbols } = drawing(display, wide);
      const [text, field] = [words.at(-1)!, fields.at(-1)!];
      const places = symbols.filter(({ y }) => y > 45).map(({ x }) => x); // the lowest line
      expect(text.text, name).toBe(says);
      expect(places.length, name).toBe(lamps.length);
      for (const x of places) expect(x + 15, `${name}: nothing covers a lamp`).toBeLessThan(field.x);
      expect(field.x + field.width, name).toBeCloseTo(wide - 2, 5);
      expect(text.most, name).toBeLessThan(field.width);
      expect(text.most / text.long, `${name}: share of their width that is left for the letters`).toBeGreaterThan(0.6);
    }
  });

  it('have the miles again when a single lamp is left, whatever was lit first', () => {
    for (const [display, wide, off, dash] of [
      [new CarDisplay(), 84, 'stabilityOff', car], [new TruckDisplay({ air: true, braking: true }), 100, 'antiLockOff', (more: Partial<Dash>) => truck({}, more)],
    ] as const) {
      const after = (seconds: number, ...lamps: Lamp[]) => {
        for (let k = 0; k < seconds * 60; k++) display.update(1 / 60, 0, dash({ lamps: { ...DARK, ...Object.fromEntries(lamps.map((name) => [name, true])) } }));
        return drawing(display, wide).words.some(({ text }) => text === 'mi');
      };
      expect(after(1, 'parkingBrake')).toBe(true);
      expect(after(3, 'parkingBrake', off), 'no room beside two').toBe(false);
      expect(after(2, off)).toBe(true);
    }
  });

  it('are drawn anew only when something in them changes', () => {
    // a minute at a steady speed that trembles a little: only the miles go on, a tenth every 6.5 seconds
    const steady = (t: number): [number, Dash] => [55 + 0.4 * Math.sin(t * 9), car({ odometer: 11204.02 + (55 * t) / 3600, rpm: 1500 + 20 * Math.sin(t * 5) })];
    expect(drawings(new CarDisplay(), 60, steady)).toBeLessThanOrEqual(12);
    // the needles show the air and its pressure on the pedal, so a display beside them does not follow that
    const slowing = (t: number): [number, Dash] => [55, truck({ air: { front: 120 - t, rear: 118 - t, applied: 10 + 5 * Math.sin(t) } })];
    expect(drawings(new TruckDisplay({ air: true, braking: true }), 20, slowing)).toBe(1);
    expect(drawings(new TruckDisplay({ air: false, braking: true }), 20, slowing)).toBeGreaterThan(15);
  });

  it('light up the gear when it is time to change up by hand', () => {
    for (const [display, wide, { redline, truck: more }] of [
      [new CarDisplay(), 84, car()], [new TruckDisplay({ air: true, braking: true }), 100, truck({}, { redline: 2100 })],
    ] as const) {
      /** Colour of the field with the gear, at a share of the red line. */
      const field = (share: number, selector: Dash['selector']) => {
        display.update(1 / 60, 30, car({ rpm: share * redline, redline, selector, gear: 2, ...(more && { truck: more }) }));
        return { looks: display.looks(), colour: drawing(display, wide).fields[0]!.colour };
      };
      const [calm, late] = [field(0.7, 'M'), field(0.92, 'M')];
      expect(late.colour).not.toBe(calm.colour);
      expect(late.looks, 'and that is drawn').not.toBe(calm.looks);
      expect(field(0.88, 'M').colour, 'it does not flicker').toBe(late.colour);
      expect(field(0.8, 'M').colour).toBe(calm.colour);
      expect(field(0.92, 'D').colour, 'the automatic knows by itself').toBe(calm.colour);
    }
  });

  it('of the car shows the speed in yellow when it is too fast', () => {
    const display = new CarDisplay();
    display.update(1 / 60, 67, car());
    const figures = () => drawing(display, 84).words.filter(({ text }) => /^[67]$/.test(text)).map(({ colour }) => colour);
    const [looks, usual] = [display.looks(), figures()];
    display.tooFast = true;
    expect(display.looks(), 'and that is drawn').not.toBe(looks);
    expect(figures()).toEqual(['#fccc2d', '#fccc2d']);
    expect(usual).toEqual(['#edf0ed', '#edf0ed']);
  });

  it('of the truck says in words when there is no trailer, and nothing else beside that', () => {
    const says = (trailer: TruckDash['trailer'], selector: Dash['selector'], gear: number) => {
      const display = new TruckDisplay({ air: true, braking: true });
      display.update(1 / 60, 0, truck({ trailer }, { selector, gear }));
      const words = drawing(display, 100).words.map(({ text }) => text);
      return words.slice(0, words.indexOf('ENG BRAKE')); // the first two lines
    };
    expect(says('on', 'D', 4)).toEqual(['D4', 'AUTO']);
    expect(says('on', 'M', 4)).toEqual(['M4', 'MANUAL']);
    expect(says('on', 'P', 0)).toEqual(['P']);
    expect(says('off', 'D', 4)).toEqual(['D4', 'NO TRAILER']);
    expect(says('off', 'M', 4)).toEqual(['M4', 'NO TRAILER']);
    expect(says('off', 'P', 0)).toEqual(['P', 'NO TRAILER']);
    expect(says('busy', 'P', 0)).toEqual(['P', 'TRAILER', 'WAIT']);
  });

  it('of the truck does not flicker while a gear is changed, and shows a step when auto-drive uses the engine brake', () => {
    const display = new TruckDisplay({ air: true, braking: true });
    const changing = (t: number): [number, Dash] => [40, truck({ engineBrake: 2, retarding: t % 4 > 0.7 })];
    expect(drawings(display, 1, () => [40, truck({ engineBrake: 2, retarding: true })])).toBe(1);
    expect(drawings(display, 20, changing)).toBe(1);
    const auto = new TruckDisplay({ air: true, braking: true });
    auto.update(1 / 60, 40, truck());
    const off = auto.looks();
    auto.update(1 / 60, 40, truck({ retarding: true }));
    expect(auto.looks()).not.toBe(off);
  });
});

describe.skipIf(!hasMap)('the navigation screen', async () => {
  const road = await loadRoad();
  const section = { road, manifest: manifest(), shore: new Uint8Array(1) } as unknown as MapSection;

  function screen(): { map: MapScreen; uniforms: Record<string, { value: unknown }> } {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.133).rotateY(Math.PI), new THREE.MeshStandardMaterial({ name: 'screen' }));
    const map = new MapScreen(FlatPiece.find(new THREE.Group().add(mesh), 'screen')!);
    return { map, uniforms: (mesh.material as unknown as THREE.ShaderMaterial).uniforms };
  }
  /** On the centreline at `s`, facing along the route or back. */
  function at(s: number, direction: 1 | -1, more: Partial<Here> = {}): Here {
    const p = road.at(s);
    const next = { name: 'Bixby Creek Bridge', miles: 0.3 };
    return { x: p.x, z: p.z, heading: p.heading + (direction > 0 ? 0 : Math.PI), s, direction, place: 'Near here', postmile: 57.24, next, clock: 17, ...more };
  }

  it('turns so that ahead is up, whichever way the road runs', () => {
    const { map, uniforms } = screen();
    for (const s of [2000, 9100, 13300, 18000]) {
      for (const direction of [1, -1] as const) {
        map.guide(section, at(s, direction));
        const points = uniforms.road!.value as THREE.Vector2[];
        const here = points.reduce((best, p, k) => (p.length() < points[best]!.length() ? k : best), 0);
        expect(points[here]!.length()).toBeLessThan(0.01);
        // 28 m on, the road has not turned far; it is above, and what lies behind is below
        expect(points[here + 1]!.y, `${s}`).toBeGreaterThan(24);
        expect(Math.abs(points[here + 1]!.x)).toBeLessThan(10);
        expect(points[here - 1]!.y).toBeLessThan(-24);
        // the next landmark lies on that line, 0.3 miles ahead
        const stop = uniforms.stop!.value as THREE.Vector2;
        const nearest = Math.min(...points.map((p) => p.distanceTo(stop)));
        expect(nearest).toBeLessThan(14.1);
      }
    }
  });

  it('keeps right on the right', () => {
    const { map, uniforms } = screen();
    // 100 m to the right of the road, looking along it: the road is on the left
    const p = road.at(9000);
    map.guide(section, { ...at(9000, 1), x: p.x - p.tz * 100, z: p.z + p.tx * 100 });
    const points = uniforms.road!.value as THREE.Vector2[];
    const here = points.reduce((best, q) => (q.length() < best.length() ? q : best));
    expect(here.x).toBeCloseTo(-100, 0);
    expect(here.y).toBeCloseTo(0, 0);
  });

  it('is drawn anew only for new words, and does not waver between two points of the compass', () => {
    const { map } = screen();
    const said = new Set<string>();
    const looks = (heading: number, more: Partial<Here> = {}) => {
      map.guide(section, { ...at(9000, 1, more), heading });
      said.add(map.looks());
      return map.looks();
    };
    expect(looks(Math.PI)).toBe('Bixby Creek Bridge|0.3 mi|Mile 57.2|5:00 PM|4');
    said.clear();
    for (let k = 0; k < 200; k++) looks(Math.PI + Math.PI / 8 + 0.06 * Math.sin(k)); // half way between south and south-west
    expect(said.size).toBe(1);
    expect(looks(Math.PI * 1.25)).toMatch(/5$/);
    expect(looks(0.05)).toMatch(/0$/);
    expect(looks(-0.05)).toMatch(/0$/);
    expect(looks(0, { next: null })).toBe('Near here||Mile 57.2|5:00 PM|0');
  });

  it('has a clock with AM and PM, on the left where the driver of the truck sees it too, and draws it anew once a minute', () => {
    const { map } = screen();
    const said = new Set<string>();
    for (let k = 0; k <= 120; k++) { // two minutes
      map.guide(section, at(9000, 1, { clock: 12.9 + k / 3600 }));
      said.add(map.looks());
    }
    expect(said.size).toBe(3);
    for (const [clock, figures, half] of [[0, '12:00', 'AM'], [9.5, '9:30', 'AM'], [12.75, '12:45', 'PM'], [22.75, '10:45', 'PM']] as const) {
      map.guide(section, at(9000, 1, { clock }));
      const { words, fields } = drawing(map, 236, 133);
      const time = words.find(({ text }) => text === figures)!;
      const behind = words.find(({ text }) => text === half)!;
      expect(behind.x, 'morning or evening stands behind it').toBeGreaterThan(time.x + time.long);
      const field = fields.find(({ x, width }) => x < time.x && x + width > time.x)!;
      const [left, right] = [time.x - field.x, field.x + field.width - behind.x - behind.long];
      expect(left, 'both in the middle').toBeCloseTo(right, 5);
      expect(left, figures).toBeGreaterThan(1);
      expect(field.x + field.width).toBeLessThan(60);
    }
    const { words, fields } = drawing(map, 236, 133);
    const mile = words.find(({ text }) => text === 'Mile 57.2')!;
    const field = fields.find(({ x, width }) => x < mile.x && x + width > mile.x)!;
    expect(field.x + field.width / 2, 'the postmile cannot be taken for the time').toBeCloseTo(mile.x, 5);
    expect(field.width).toBeGreaterThan(mile.most + 2);
  });

  it('shows where the vehicle is from the first moment that somebody looks at it, wherever it was the last time', () => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.133).rotateY(Math.PI), new THREE.MeshStandardMaterial({ name: 'screen' }));
    const cockpit = Cockpit.find(new THREE.Group().add(mesh), {})!;
    const place = () => (mesh.material as unknown as THREE.ShaderMaterial).uniforms.at!.value as THREE.Vector2;
    const [seat, behind] = [new THREE.Vector3(0.3, 0.2, -0.6), new THREE.Vector3(0, 2, -9)];
    const drive = (s: number, eye: THREE.Vector3) => {
      cockpit.update(1 / 60, 50, car(), eye);
      const seen = place().clone();
      cockpit.guide(section, at(s, 1));
      return seen;
    };
    drive(9000, seat);
    drive(9000, seat);
    for (let s = 9000; s <= 9600; s += 100) drive(s, behind);
    expect(place().distanceTo(new THREE.Vector2(road.at(9000).x, road.at(9000).z)), 'it rests while nobody looks').toBeLessThan(0.1);
    expect(drive(9602, seat).distanceTo(new THREE.Vector2(road.at(9600).x, road.at(9600).z))).toBeLessThan(0.1);
  });

  it('begins with the distance: the right end of the one in the truck is not in the picture while one looks ahead', () => {
    const { map } = screen();
    for (const miles of [0.1, 1.5, 12]) {
      map.guide(section, at(9000, 1, { next: { name: 'Bixby Creek Bridge', miles } }));
      const [far, name] = drawing(map, 180, 108).words;
      expect(far!.text).toMatch(/ (mi|ft)$/);
      expect(far!.x).toBeLessThan(10);
      expect(far!.x + far!.long, 'up to here it has to be in the picture: see tractorCabin.test.ts').toBeLessThan(60);
      expect(name!.text).toBe('Bixby Creek Bridge');
      expect(name!.x).toBeGreaterThan(far!.x + far!.long + 3);
      expect(name!.x + Math.min(name!.long, name!.most)).toBeLessThan(175);
    }
    map.guide(section, at(9000, 1, { next: null }));
    expect(drawing(map, 180, 108).words[0]).toMatchObject({ text: 'Near here', x: 7 });
  });
});
