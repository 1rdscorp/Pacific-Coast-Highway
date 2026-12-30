/** The lines that the game sends to the program for the wheel's motor, and what it makes of the answers. */
import { describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { Controls } from '../../src/input/Controls';
import type { Device } from '../../src/input/Devices';
import { shareOf, WheelForce, type WheelWire } from '../../src/input/WheelForce';
import type { Vehicle } from '../../src/vehicles/Vehicle';

const wheel = (id = '346e-0004') => ({ id, board: id, kind: 'wheel', name: 'MOZA R5', index: 0, ready: true, note: null }) as Device;
const vehicle = (torques: number[] = [1, 1]) => {
  const velocity = { x: 0, y: 0, z: 10 };
  return { velocity, rim: { torques, friction: 0.25, damper: 2, stiffness: 1 }, bodies: [{ rigid: { linvel: () => ({ ...velocity }), rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) } }] };
};
const asVehicle = (v: ReturnType<typeof vehicle>) => v as unknown as Vehicle;

function setUp(motor?: 1 | -1) {
  const told: string[] = [];
  let say: (news: string) => void = () => {};
  const wire: WheelWire = { tell: (line) => told.push(line), hear: (listener) => { say = listener; } };
  const controls = new Controls(null as never);
  if (motor) controls.setDevice('346e-0004', { motor });
  const found = vi.fn();
  const force = new WheelForce(controls, found, wire);
  return { told, controls, force, found, say: (news: string) => say(news), last: () => told.at(-1) };
}
const TURNED = { at: 0.1, half: 7.85 };

describe('in a browser', () => {
  it('there is no motor, and nothing goes wrong', () => {
    const force = new WheelForce(new Controls(null as never), () => {}, null);
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    force.tryOut();
    expect(force.motor).toBe('no wire');
  });
});

describe('in the Windows program', () => {
  it('asks for the very wheel that is in hand, once, and for the only one with a motor if the browser tells no numbers', () => {
    const { force, told } = setUp();
    force.update(1 / 60, null, null);
    force.update(1 / 60, null, wheel('unknown'));
    expect(told).toEqual(['look', 'open 0000 0000']);
    told.length = 0;
    for (let k = 0; k < 5; k++) force.update(1 / 60, null, wheel());
    expect(told).toEqual(['open 346e 0004']);
  });

  it('knows what Windows sees, and who else has the motor', () => {
    const { force, say } = setUp();
    for (const line of ['seen 045e 028e 0 Some Pad', 'seen 346e 0014 1 MOZA R5 Base', 'looked']) say(line);
    expect(force.seen).toEqual([{ maker: '045e', model: '028e', pushes: false, name: 'Some Pad' }, { maker: '346e', model: '0014', pushes: true, name: 'MOZA R5 Base' }]);
    say('looked');
    expect(force.seen).toEqual([]);
    force.update(1 / 60, null, wheel());
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const line of ['error 80070005 start', 'none']) say(line);
    expect(force).toMatchObject({ motor: 'none', trouble: 'taken' });
    say('back');
    expect(force).toMatchObject({ motor: 'new', trouble: null });
    warn.mockRestore();
  });

  it('pushes nothing until it has been tried out which way the motor works', () => {
    const { force, told, say, found, controls } = setUp();
    force.update(1 / 60, null, wheel());
    say('open MOZA R5 Racing Wheel');
    expect(force).toMatchObject({ motor: 'new', name: 'MOZA R5 Racing Wheel' });
    expect(found).toHaveBeenCalledOnce();
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    expect(told.some((line) => line.startsWith('force'))).toBe(false);
    force.tryOut();
    expect(told.slice(-2)).toEqual(['slack', 'try']);
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    expect(told.at(-1)).toBe('try');
    say('tried -1');
    expect(force).toMatchObject({ motor: 'ready', trouble: null });
    expect(controls.device('346e-0004').motor).toBe(-1);
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    expect(told.at(-1)).toMatch(/^force -1 17 /);
  });

  it('knows a wheel again that has been tried out before', () => {
    const { force, say, found } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    expect(force.motor).toBe('ready');
    expect(found).not.toHaveBeenCalled();
  });

  it('says what it was if the try has failed, and one can try again', () => {
    const { force, say, last } = setUp();
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    for (const [news, trouble] of [['tried 0', 'still'], ['tried busy', 'busy'], ['lost', 'gone']] as const) {
      if (force.motor === 'none') say('back');
      force.tryOut();
      expect(last()).toBe('try');
      say(news);
      expect(force.trouble).toBe(trouble);
    }
    expect(force.motor).toBe('none');
  });

  it('sends every tick of the vehicle, with the place of the wheel, and never more than there is', () => {
    const { force, say, last } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const v = vehicle([2, -4, 60]);
    force.update(1 / 60, asVehicle(v), wheel(), TURNED);
    const [word, sign, ms, friction, damper, stiffness, place, ...forces] = last()!.split(' ');
    expect([word, sign, ms, place]).toEqual(['force', '1', '17', '0.1']);
    const share = 0.6 / PHYSICS.rim.full;
    expect(Number(friction)).toBeCloseTo(0.25 * share, 3);
    expect(Number(damper)).toBeCloseTo(2 * share, 3);
    expect(Number(stiffness)).toBeCloseTo(7.85 * share, 3);
    expect(forces.map(Number)).toEqual([expect.closeTo(2 * share, 3), expect.closeTo(-4 * share, 3), expect.closeTo(1, 1)]);
    expect(Number(forces[2])).toBeLessThanOrEqual(1);
    expect(v.rim.torques).toEqual([]);
  });

  it('lets the wheel go slack, once, when nobody drives, when the slider is at 0 and when another one is in hand', () => {
    const { force, say, told, controls } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const drive = () => force.update(1 / 60, asVehicle(vehicle()), wheel(), TURNED);
    for (const stop of [() => force.update(1 / 60, null, wheel()), () => { controls.turn('wheelForce', 0); drive(); drive(); controls.turn('wheelForce', 0.6); }, () => force.update(1 / 60, asVehicle(vehicle()), null)]) {
      drive();
      expect(told.at(-1)).toMatch(/^force/);
      const before = told.length;
      stop();
      expect(told.slice(before)).toEqual(['slack']);
    }
  });

  it('jerks to the side to which a hit throws the front, and not when the vehicle is only put down somewhere else', () => {
    const { force, say, last } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const v = vehicle();
    const push = () => { v.rim.torques.push(0); force.update(1 / 60, asVehicle(v), wheel(), TURNED); return Number(last()!.split(' ').at(-1)); };
    push();
    expect(push()).toBe(0);
    v.velocity.x = 3; // +x is to the left of a vehicle that looks towards +z
    expect(push()).toBeLessThan(-0.1);
    for (let k = 0; k < 20; k++) push();
    expect(push()).toBeCloseTo(0, 5);
    v.velocity.x = -6;
    force.jump();
    expect(push()).toBeCloseTo(0, 5);
  });

  it('asks anew when the program for the motor has ended', () => {
    const { force, say, told } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    say('gone');
    expect(force.motor).toBe('none');
    force.update(1 / 60, null, wheel());
    expect(told.filter((line) => line.startsWith('open'))).toHaveLength(2);
  });
});

it('the strength goes in proportion at first, and bends over instead of cutting off', () => {
  expect(shareOf(4, 1)).toBeCloseTo(0.5, 6);
  expect(shareOf(-4, 0.5)).toBeCloseTo(-0.25, 6);
  const [near, over, far] = [shareOf(6.5, 1), shareOf(8, 1), shareOf(16, 1)];
  expect(near).toBeLessThan(over);
  expect(over).toBeLessThan(far);
  expect(far).toBeLessThanOrEqual(1);
});
