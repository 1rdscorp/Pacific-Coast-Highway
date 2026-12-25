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
import { Cockpit } from '../../src/vehicles/Cockpit';
import type { Vehicle } from '../../src/vehicles/Vehicle';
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
  /** Somebody's own car or truck with such a dashboard. */
  function vehicle(pieces: Pieces, kind: 'car' | 'truck' = 'car'): Vehicle {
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
    const cockpit = Cockpit.find(object, GAUGES[kind]);
    object.position.set(300, 20, -80);
    object.rotation.y = 2;
    return { object, bodies: [{ object, width: 1.9 }], views: { driver: eyes }, cockpit, dash: kind === 'truck' ? { truck: {} } : {} } as unknown as Vehicle;
  }

  it('go away in the seat when the dashboard can be read, and are there in every other view', () => {
    const s = new DisplaySwitch();
    const car = vehicle(CAR);
    expect(s.update(car, 'seat', lens(), lines(720))).toBe(false);
    for (const view of OUTSIDE) expect(s.update(car, view, lens(), lines(720)), view).toBe(true);
    expect(s.update(vehicle({}), 'seat', lens(), lines(1440)), 'a model without gauges').toBe(true);
    expect(s.update(car, 'seat', lens(700, 420), lines(420)), 'a small window').toBe(true);
    expect(s.update(car, 'seat', lens(1920, 1080), lines(1080))).toBe(false);
  });

  it('stay as long as something that they say is not on the dashboard', () => {
    const stay = (kind: 'car' | 'truck', { ...pieces }: Pieces, ...missing: string[]) => {
      for (const name of missing) delete pieces[name];
      return new DisplaySwitch().update(vehicle(pieces, kind), 'seat', lens(), lines(1080));
    };
    expect(stay('car', CAR)).toBe(false);
    expect(stay('car', CAR, 'display'), 'neither gear nor warning lamps').toBe(true);
    expect(stay('car', CAR, 'needle_revs', 'needle_speed', 'needle_fuel'), 'the display of the car has the speed too').toBe(false);
    expect(stay('truck', TRUCK)).toBe(false);
    expect(stay('truck', TRUCK, 'needle_speed'), 'that of the truck has not').toBe(true);
    expect(stay('truck', TRUCK, 'needle_air_front', 'needle_air_rear', 'needle_braking', 'needle_revs'), 'but it can show the air').toBe(false);
  });

  it('stay when the picture is drawn with too few lines, however large the page is', () => {
    const s = new DisplaySwitch();
    const truck = vehicle(TRUCK, 'truck');
    expect(s.update(truck, 'seat', lens(), lines(720, 612)), 'Low draws 85 percent').toBe(false);
    expect(s.update(truck, 'seat', lens(), lines(720, 367)), 'a slow computer 60 percent of that').toBe(true);
    expect(s.update(truck, 'seat', lens(), lines(720, 612))).toBe(false);
  });

  it('come back when a dial that says the same is cut off by the edge of the picture, but not for any other', () => {
    const { needle_fuel: fuel, ...rest } = CAR;
    const stay = (pieces: Pieces) => new DisplaySwitch().update(vehicle(pieces), 'seat', lens(1280, 720, 45), lines(1080));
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
    expect(s.update(car, 'seat', elsewhere, lines(720))).toBe(false);
    const heights = Array.from({ length: 700 }, (_, k) => 720 - k);
    const back = heights.find((height) => s.update(car, 'seat', lens(), lines(height)))!;
    expect(back).toBeGreaterThan(400);
    expect(back).toBeLessThan(620);
    expect(s.update(car, 'seat', lens(), lines(back + 15)), 'and not at once again').toBe(true);
    expect(s.update(car, 'seat', lens(), lines(back + 90))).toBe(false);
  });

  it.each(['car', 'truck'] as const)('are away in the %s of the game only where all that they say can be read in the cabin', async (kind) => {
    const { object, views, ...rest } = await parked(kind);
    const cockpit = Cockpit.find(object, GAUGES[kind])!;
    const own = { ...rest, object, views, cockpit } as unknown as Vehicle;
    const said = kind === 'car' ? ['needle_speed', 'needle_revs'] : ['needle_speed', 'needle_revs', 'needle_air_front', 'needle_air_rear', 'needle_braking'];
    let [away, there] = [0, 0];
    for (const [width, height] of [[700, 420], [1024, 600], [1024, 768], [1280, 720], [1366, 657], [1920, 1080], [2560, 1080], [600, 900]] as const) {
      for (const seatView of [35, 40, 45, 50, 55, 62, 70, 80]) {
        const camera = lens(width, height, seatView);
        if (new DisplaySwitch().update(own, 'seat', camera, lines(height, height * 0.85))) { there++; continue; }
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
    const { start } = DIALS[kind === 'car' ? 'seatView' : 'truckSeatView'];
    for (const [width, height] of [[1280, 720], [1366, 657], [1536, 730], [1920, 1080]] as const) {
      const there = new DisplaySwitch().update(own, 'seat', lens(width, height, start), lines(height, height * 0.85));
      expect(there, `${width} x ${height}, as the game begins`).toBe(false);
    }
  });

  it('come and go with their key, which leaves them to the game again when it would do the same', () => {
    const s = new DisplaySwitch();
    const car = vehicle(CAR);
    const now = (view: CameraMode) => s.update(car, view, lens(), lines(720));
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
