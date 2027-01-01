/** What is on the screen in which view: the instruments and the mirrors, by themselves and with the keys for them. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitting, type CameraMode } from '../../src/cameras/CameraRig';
import { SeatCamera } from '../../src/cameras/SeatCamera';
import { Wish } from '../../src/cameras/Wish';
import { DIALS } from '../../src/config/controls';
import { GAUGES } from '../../src/config/gauges';
import { DisplaySwitch, type Lines } from '../../src/game/DisplaySwitch';
import { MirrorSwitch } from '../../src/game/MirrorSwitch';
import { FramePacer } from '../../src/render/FramePacer';
import { Cockpit } from '../../src/vehicles/Cockpit';
import { kindOf, type Vehicle, type VehicleKind } from '../../src/vehicles/Vehicle';
import { parked } from './cabinModel';

const OUTSIDE: CameraMode[] = ['hood', 'chase', 'orbit', 'fly'];
/** Every corner of a part and of what hangs on it, in the scene. */
function cornersOf(part: THREE.Object3D): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  part.updateWorldMatrix(true, true);
  part.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    for (let k = 0; k < at.count; k++) out.push(new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(o.matrixWorld));
  });
  return out;
}

describe('the instruments on the screen', () => {
  const FRAME = 1 / 60;
  const lines = (page: number, drawn = page): Lines => ({ page, drawn });
  const lens = (width = 1280, height = 720, seatView = 55) => new THREE.PerspectiveCamera(fitting(seatView, width / height), width / height, 0.035, 1000);

  /** What a dashboard is made of: names from docs/MODELS.md, and where the middle is as the driver sees it, metres to the right, down and ahead. */
  type Pieces = Record<string, readonly [right: number, down: number, ahead: number]>;
  const CAR: Pieces = { needle_revs: [-0.1, 0.27, 0.65], display: [0, 0.24, 0.66], needle_speed: [0.1, 0.27, 0.65], needle_fuel: [0, 0.33, 0.62] };
  const TRUCK: Pieces = { ...CAR, needle_air_front: [-0.04, 0.34, 0.64], needle_air_rear: [0.04, 0.34, 0.64], needle_braking: [0.18, 0.34, 0.64] };
  const DASH = { car: {}, '4x4': { offroad: {} }, truck: { truck: {} } };
  /** Somebody's own car, 4x4 or truck with such a dashboard. */
  function vehicle(pieces: Pieces, kind: VehicleKind = 'car'): Vehicle {
    const eyes = new THREE.Vector3(0.4, 1.2, 0);
    const object = new THREE.Group();
    for (const [name, [right, down, ahead]] of Object.entries(pieces)) {
      const needle = name.startsWith('needle_');
      // a needle of 4 cm that points up, or a flat piece of 9 x 6 cm that faces the driver
      const shape = needle ? new THREE.BoxGeometry(0.003, 0.04, 0.001).translate(0, 0.02, 0) : new THREE.PlaneGeometry(0.09, 0.06).rotateY(Math.PI);
      const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ name: needle ? 'gauge' : name }));
      if (needle) mesh.name = name;
      mesh.position.set(eyes.x - right, eyes.y - down, eyes.z + ahead);
      object.add(mesh);
    }
    const cockpit = Cockpit.find(object, GAUGES[kind === '4x4' ? 'suv' : kind], kind);
    object.position.set(300, 20, -80);
    object.rotation.y = 2;
    return { object, bodies: [{ object, width: 1.9 }], views: { driver: eyes }, cockpit, dash: DASH[kind] } as unknown as Vehicle;
  }

  /** One of those of the game. */
  async function parkedHere(kind: 'car' | 'suv' | 'open4x4' | 'truck'): Promise<Vehicle> {
    const { object, dash, ...rest } = await parked(kind);
    return { ...rest, object, dash, cockpit: Cockpit.find(object, GAUGES[kind], kindOf(dash)) } as unknown as Vehicle;
  }

  it('go away in the seat when the dashboard can be read, and are there in every other view', () => {
    const s = new DisplaySwitch();
    const car = vehicle(CAR);
    expect(s.update(FRAME, car, 'seat', lens(), lines(720))).toBe(false);
    for (const view of OUTSIDE) expect(s.update(FRAME, car, view, lens(), lines(720)), view).toBe(true);
    expect(s.update(FRAME, vehicle({}), 'seat', lens(), lines(1440)), 'a model without gauges').toBe(true);
    expect(s.update(FRAME, car, 'seat', lens(700, 420), lines(420)), 'a small window').toBe(true);
    expect(s.update(FRAME, car, 'seat', lens(1920, 1080), lines(1080))).toBe(false);
  });

  it('stay as long as something that they say is not on the dashboard', () => {
    const stay = (kind: VehicleKind, { ...pieces }: Pieces, ...missing: string[]) => {
      for (const name of missing) delete pieces[name];
      return new DisplaySwitch().update(FRAME, vehicle(pieces, kind), 'seat', lens(), lines(1080));
    };
    expect(stay('car', CAR)).toBe(false);
    expect(stay('car', CAR, 'display'), 'neither gear nor warning lamps').toBe(true);
    expect(stay('car', CAR, 'needle_revs', 'needle_speed', 'needle_fuel'), 'the display of the car has the speed too').toBe(false);
    expect(stay('4x4', CAR)).toBe(false);
    expect(stay('4x4', CAR, 'display'), 'neither drive nor lockers').toBe(true);
    expect(stay('4x4', CAR, 'needle_revs', 'needle_speed', 'needle_fuel'), 'its display has the speed').toBe(false);
    expect(stay('truck', TRUCK)).toBe(false);
    expect(stay('truck', TRUCK, 'needle_speed'), 'that of the truck has not').toBe(true);
    expect(stay('truck', TRUCK, 'needle_air_front', 'needle_air_rear', 'needle_braking', 'needle_revs'), 'but it can show the air').toBe(false);
  });

  it('come at once when the picture is drawn with too few lines, however large the page is, and go when it has been fine enough for two minutes', () => {
    const s = new DisplaySwitch();
    const truck = vehicle(TRUCK, 'truck');
    /** Whether they are there after so many seconds with so many lines. */
    const after = (seconds: number, drawn: number): boolean => {
      let there = false;
      for (let k = 0; k < seconds; k++) there = s.update(1, truck, 'seat', lens(), lines(720, drawn));
      return there;
    };
    expect(after(1, 612), 'Low draws 85 percent').toBe(false);
    expect(after(1, 367), 'a slow computer 60 percent of that').toBe(true);
    expect(after(110, 612)).toBe(true);
    expect(after(1, 367), 'too coarse once more').toBe(true);
    expect(after(110, 612)).toBe(true);
    expect(after(12, 612)).toBe(false);
    after(1, 367);
    expect(s.update(FRAME, vehicle(CAR), 'seat', lens(), lines(720, 612)), 'another dashboard').toBe(false);
    after(1, 367);
    s.update(FRAME, truck, 'chase', lens(), lines(720, 612));
    expect(after(1, 612), 'back from another view').toBe(false);
  });

  it('wait for nothing when it was the page or the field of view that made the dashboard too small', () => {
    const s = new DisplaySwitch();
    const car = vehicle(CAR);
    const now = (width: number, height: number, seatView = 55) => s.update(FRAME, car, 'seat', lens(width, height, seatView), lines(height, height * 0.85));
    expect([now(1280, 720), now(700, 420), now(1280, 720), now(1280, 720, 80), now(1280, 720)]).toEqual([false, true, false, true, false]);
  });

  /**
   * Ten minutes with the game's own pacer on a computer that needs `full` milliseconds for a picture at its full size, and up to `swing` more or less, as a
   * share, while easy and hard places on the road go by. `look` gets the size at which the picture is drawn, a few times a second.
   */
  function drive(full: number, swing: number, look: (scale: number, seconds: number) => void): void {
    const pacer = new FramePacer();
    for (let [clock, since] = [0, 0]; clock < 600;) {
      const load = 1 + swing * Math.sin((clock / 90) * 2 * Math.PI);
      const gap = Math.max(1000 / 60, 5 + (full - 5) * load * pacer.scale ** 2);
      pacer.frame(gap, 4);
      clock += gap / 1000;
      since += gap / 1000;
      if (since < 0.25) continue;
      look(pacer.scale, since);
      since = 0;
    }
  }

  it.each([
    ['truck', 1280, 720], ['truck', 1366, 657], ['truck', 1536, 730], ['car', 1366, 657],
  ] as const)('come only once on a computer near its limit, in the %s and a window of %i by %i', async (kind, width, height) => {
    const own = await parkedHere(kind);
    const camera = lens(width, height, DIALS[kind === 'car' ? 'seatView' : 'truckSeatView'].start);
    const there = (s: DisplaySwitch, scale: number, seconds: number) => s.update(seconds, own, 'seat', camera, lines(height, Math.floor(height * 0.85 * scale)));
    const probe = new DisplaySwitch();
    const coarse = Array.from({ length: 40 }, (_, k) => 1 - k / 100).find((scale) => there(probe, scale, FRAME))!;
    let dips = 0;
    for (const full of [18, 20, 22, 24, 26, 30]) for (const swing of [0, 0.2, 0.35]) {
      const s = new DisplaySwitch();
      let [on, low, changes] = [false, false, 0];
      drive(full, swing, (scale, seconds) => {
        const now = there(s, scale, seconds);
        if (now !== on) changes++;
        on = now;
        if (!low && scale <= coarse) dips++;
        low = scale <= coarse || (low && scale < coarse + 0.1);
      });
      expect(changes, `${full} ms, ${swing} more or less`).toBeLessThan(2);
    }
    expect(dips, 'how often it was fine again and then too coarse once more').toBeGreaterThan(10);
  });

  it('come back when a dial that says the same is cut off by the edge of the picture, but not for any other', () => {
    const { needle_fuel: fuel, ...rest } = CAR;
    const stay = (pieces: Pieces) => new DisplaySwitch().update(FRAME, vehicle(pieces), 'seat', lens(1280, 720, 45), lines(1080));
    expect(stay(CAR)).toBe(false);
    expect(stay({ ...rest, needle_fuel: [0, 0.6, 0.62] }), 'the fuel is nowhere else either').toBe(false);
    expect(stay({ ...rest, needle_fuel: fuel!, needle_revs: [0, 0.6, 0.62] })).toBe(true);
    expect(stay({ ...rest, needle_fuel: fuel!, needle_revs: [-0.55, 0.27, 0.65] }), 'at the side').toBe(true);
  });

  it('do not come and go while the driver looks round, or with every pixel of the window', () => {
    const s = new DisplaySwitch();
    const car = vehicle(CAR);
    const elsewhere = lens();
    elsewhere.position.set(301.6, 21, -90); // out of the window, looking back
    expect(s.update(FRAME, car, 'seat', elsewhere, lines(720))).toBe(false);
    const heights = Array.from({ length: 700 }, (_, k) => 720 - k);
    const back = heights.find((height) => s.update(FRAME, car, 'seat', lens(), lines(height)))!;
    expect(back).toBeGreaterThan(400);
    expect(back).toBeLessThan(620);
    expect(s.update(FRAME, car, 'seat', lens(), lines(back + 15)), 'and not at once again').toBe(true);
    expect(s.update(FRAME, car, 'seat', lens(), lines(back + 90))).toBe(false);
  });

  it('need a little more room in a 4x4, whose display has smaller letters', () => {
    const least = (kind: VehicleKind) => Array.from({ length: 700 }, (_, k) => 400 + k).find((height) => !new DisplaySwitch().update(FRAME, vehicle(CAR, kind), 'seat', lens(), lines(height)))!;
    expect(least('4x4') / least('car')).toBeGreaterThan(1.05);
    expect(least('4x4')).toBeLessThan(720);
  });

  it.each(['car', 'suv', 'open4x4', 'truck'] as const)('are away in the %s of the game only where all that they say can be read in the cabin', async (kind) => {
    const own = await parkedHere(kind);
    const { object, views } = own;
    const said = kind !== 'truck' ? ['needle_speed', 'needle_revs'] : ['needle_speed', 'needle_revs', 'needle_air_front', 'needle_air_rear', 'needle_braking'];
    let [away, there] = [0, 0];
    for (const [width, height] of [[700, 420], [1024, 600], [1024, 768], [1280, 720], [1366, 657], [1920, 1080], [2560, 1080], [600, 900]] as const) {
      for (const seatView of [35, 40, 45, 50, 55, 62, 70, 80]) {
        const camera = lens(width, height, seatView);
        if (new DisplaySwitch().update(FRAME, own, 'seat', camera, lines(height, height * 0.85))) { there++; continue; }
        away++;
        new SeatCamera().update(camera, FRAME, own, new Wish(), 0, true);
        camera.updateMatrixWorld(true);
        for (const name of said) {
          const needle = object.getObjectByName(name);
          if (!needle) continue; // a model of your own may do without
          const pin = needle.getWorldPosition(new THREE.Vector3());
          const long = Math.max(...cornersOf(needle).map((p) => p.distanceTo(pin)));
          const side = new THREE.Vector3(1, 0, 0).applyQuaternion(object.quaternion);
          for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const tip = pin.clone().addScaledVector(side, x * long).add(new THREE.Vector3(0, y * long * 0.9, 0)).project(camera);
            const where = `${name}, ${width} x ${height}, ${seatView} degrees`;
            expect(Math.abs(tip.x), where).toBeLessThan(1.01);
            expect(Math.abs(tip.y), where).toBeLessThan(1.01);
          }
          const size = ((2 * long) / pin.distanceTo(object.localToWorld(views.driver.clone()))) * (height / 2 / Math.tan((camera.fov * Math.PI) / 360));
          if (name === 'needle_speed') expect(size, `${width} x ${height}, ${seatView} degrees`).toBeGreaterThan(45);
        }
      }
    }
    expect(away).toBeGreaterThan(20);
    expect(there).toBeGreaterThan(8);
    const { start } = DIALS[kind === 'truck' ? 'truckSeatView' : 'seatView'];
    for (const [width, height] of [[1280, 720], [1366, 657], [1536, 730], [1920, 1080]] as const) {
      const there = new DisplaySwitch().update(FRAME, own, 'seat', lens(width, height, start), lines(height, height * 0.85));
      expect(there, `${width} x ${height}, as the game begins`).toBe(false);
    }
  });

  it('come and go with their key, which leaves them to the game again when it would do the same', () => {
    const s = new DisplaySwitch();
    const car = vehicle(CAR);
    const now = (view: CameraMode) => s.update(FRAME, car, view, lens(), lines(720));
    now('seat');
    expect(s.press(), 'on in the seat').toBe(true);
    expect([now('seat'), now('chase')]).toEqual([true, true]);
    now('seat');
    expect(s.press(), 'off again').toBe(false);
    expect([now('seat'), now('chase')], 'as if nothing had been pressed').toEqual([false, true]);
    expect(s.press(), 'off behind the vehicle').toBe(false);
    expect([now('chase'), now('hood'), now('seat')]).toEqual([false, false, false]);
    now('chase');
    expect(s.press()).toBe(true);
    expect([now('chase'), now('seat')]).toEqual([true, false]);
  });
});

describe("the truck's mirrors on the screen", () => {
  const truck = (selector: string) => ({ views: { mirrors: {}, panels: true }, dash: { selector, truck: { trailer: 'on' } }, bodies: [] }) as unknown as Vehicle;

  it('come by themselves in the seat while backing up, as behind the truck, but never while the driver leans out of the window', () => {
    const s = new MirrorSwitch();
    for (const view of ['seat', 'orbit'] as const) {
      expect(s.update(20, truck('D'), view), view).toBe(false);
      expect(s.update(1 / 60, truck('R'), view), view).toBe(true);
      expect(s.update(1 / 60, truck('R'), view, true), 'leaning out').toBe(false);
      expect(s.update(1 / 60, truck('R'), view)).toBe(true);
    }
    s.update(20, truck('D'), 'seat');
    expect(s.press()).toBe(true);
    expect(s.update(1 / 60, truck('D'), 'seat')).toBe(true);
    expect(s.update(1 / 60, truck('D'), 'seat', true)).toBe(false);
  });
});

describe('the dial for the movement of the head', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it('starts at 0 where the system asks for less motion, until the player turns it', async () => {
    const asks = { matches: true };
    vi.stubGlobal('matchMedia', (query: string) => (/reduced-motion: reduce/.test(query) ? asks : { matches: false }));
    vi.resetModules();
    const { Controls } = await import('../../src/input/Controls');
    let kept: string | null = null;
    const place = { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; }, removeItem: () => { kept = null; } };
    const c = new Controls(place);
    expect(c.dial('headMovement')).toBe(0);
    expect(c.dial('seatView')).toBe(55);
    c.turn('headMovement', 0.5); // what everybody else starts with
    expect(c.dial('headMovement')).toBe(0.5);
    expect(new Controls(place).dial('headMovement')).toBe(0.5);
    c.turn('headMovement', c.start('headMovement'));
    expect(c.dial('headMovement')).toBe(0);
    asks.matches = false;
    expect(c.dial('headMovement')).toBe(0.5);
  });
});
